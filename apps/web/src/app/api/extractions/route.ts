import { ViewportKindSchema, type BrowserExtractionOptions } from '@tokenlift/extractor/browser';
import { assertSafePublicDestination, normalizeExtractionUrl } from '@tokenlift/extractor/url';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured, WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import {
  checkRateLimit,
  enqueueExtractionJob,
  refundRateLimit,
  type RateLimitResult,
} from '@/lib/queue';
import { createSupabaseAdminClient, signScreenshotUrl } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  DEFAULT_REUSE_WINDOW_MS,
  findRecentLocalExtraction,
  listLocalExtractions,
  runDirectExtraction,
  runManualExtraction,
} from '@/lib/extractions-store';
import { paginate, parseLimit, decodeCursor } from '@/lib/pagination';
import { shouldSuggestSafeMode } from '@/lib/heavy-site-hint';
import { signWorkspaceCookieSync } from '@/lib/session-crypto';
import { generateWorkspaceId, getActiveWorkspaceId } from '@/lib/workspace';

export const maxDuration = 60;

type SupabaseAdmin = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;

/** True when this user already had 2+ timeout failures for the same site recently — suggest Safe Mode for the next run. */
async function shouldSuggestSafeModeForUser(
  admin: SupabaseAdmin | null,
  normalizedUrl: string,
  userId: string
): Promise<boolean> {
  const localFailures = listLocalExtractions(userId)
    .filter((rec) => rec.status === 'failed')
    .map((rec) => ({ url: rec.url, error: rec.error, created_at: rec.created_at }));
  if (shouldSuggestSafeMode(localFailures, normalizedUrl)) return true;
  if (!admin || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return false;
  const since = new Date(Date.now() - DEFAULT_REUSE_WINDOW_MS).toISOString();
  const { data } = await admin
    .from('extractions')
    .select('url, error, created_at')
    .eq('user_id', userId)
    .eq('status', 'failed')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(20);
  return shouldSuggestSafeMode(data ?? [], normalizedUrl);
}

/**
 * Cross-instance reuse: in-process results are mirrored to Supabase on
 * completion, so a recent done row for the same user + normalized URL +
 * viewports can be returned instantly instead of re-extracting.
 */
async function findRecentSupabaseExtractionId(
  admin: SupabaseAdmin,
  normalizedUrl: string,
  userId: string,
  viewports: string[]
): Promise<string | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return null;
  const since = new Date(Date.now() - DEFAULT_REUSE_WINDOW_MS).toISOString();
  const { data } = await admin
    .from('extractions')
    .select('id, url, viewports')
    .eq('user_id', userId)
    .eq('status', 'done')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(10);
  for (const row of data ?? []) {
    const rowViewports = Array.isArray(row.viewports) ? row.viewports : [];
    if (viewports.some((v) => !rowViewports.includes(v))) continue;
    try {
      if (normalizeExtractionUrl(String(row.url)) === normalizedUrl) return String(row.id);
    } catch {
      // Ignore invalid cached URLs
    }
  }
  return null;
}

/** Map a denied rate-limit result to the right response: strict-mode Redis outage is a 503 misconfiguration, not a user quota. */
function extractionLimitResponse(rate: RateLimitResult, batch = false) {
  if (rate.reason === 'strict-redis-unreachable') {
    return NextResponse.json(
      {
        error:
          'Extraction unavailable: Redis is configured but unreachable and STRICT_RATE_LIMIT fails closed. Fix REDIS_URL or unset STRICT_RATE_LIMIT.',
      },
      { status: 503 }
    );
  }
  return NextResponse.json(
    {
      error: batch
        ? 'Hourly extraction limit reached while queuing batch.'
        : 'Hourly extraction limit reached. Please wait a bit before starting another scan.',
    },
    { status: 429 }
  );
}

function browserOptionsFromBody(body: z.infer<typeof StartExtractionSchema>): BrowserExtractionOptions {
  return {
    sitemap: body.sitemap,
    slow: body.slow,
    locale: body.locale,
    timezone: body.timezone,
    browser: body.browser,
    cookie: body.cookie,
    acceptLanguage: body.locale ? `${body.locale},en;q=0.8` : undefined,
  };
}

const StartExtractionSchema = z.object({
  url: z.string().min(1).optional(),
  urls: z.array(z.string().min(1)).min(1).max(4).optional(),
  viewports: z.array(ViewportKindSchema).min(1).max(3).default(['desktop']),
  force: z.boolean().optional().default(false),
  maxPages: z.number().int().min(1).max(10).optional().default(4),
  safeMode: z.boolean().optional().default(false),
  sitemap: z.boolean().optional().default(false),
  slow: z.boolean().optional().default(false),
  locale: z.string().max(35).optional(),
  timezone: z.string().max(64).optional(),
  browser: z.enum(['chromium', 'firefox']).optional(),
  mode: z.enum(['live', 'manual']).optional().default('live'),
  // Session cookie for authenticated pages. Origin-scoped at capture time and
  // never persisted or logged; CR/LF rejected (header-injection guard).
  cookie: z
    .string()
    .max(8192)
    .regex(/^[^\r\n]*$/, 'Cookie header must be a single line')
    .optional(),
  html: z.string().max(1_500_000).optional(),
  css: z.string().max(500_000).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = parseLimit(url.searchParams.get('limit'));
  const offset = decodeCursor(url.searchParams.get('cursor'));
  if (limit === null || offset === null) {
    return NextResponse.json({ error: 'Invalid limit or cursor parameter.' }, { status: 400 });
  }
  const headers = { 'Cache-Control': 'private, no-store' };
  const pageResponse = (items: Array<Record<string, unknown>>) => {
    const page = paginate(items, limit, offset);
    return NextResponse.json(
      { extractions: page.items, total: page.total, limit: page.limit, nextCursor: page.nextCursor },
      { headers }
    );
  };

  const openAccess = !isSupabaseConfigured();
  const activeWorkspaceId = await getActiveWorkspaceId();
  const supabase = openAccess ? null : await createSupabaseServerClient();
  if (!supabase || openAccess) {
    // Scope history strictly to the caller's browser workspace cookie
    const items = (activeWorkspaceId ? listLocalExtractions(activeWorkspaceId) : []) as unknown as Array<Record<string, unknown>>;
    return pageResponse(items);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { extractions: [], total: 0, limit, nextCursor: null },
      { headers }
    );
  }

  const localExtractions = listLocalExtractions(user.id);

  const { data, error } = await supabase
    .from('extractions')
    .select('id, url, viewports, status, step, error, title, screenshot_url, pages_scanned, is_public, created_at, updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return pageResponse(localExtractions as unknown as Array<Record<string, unknown>>);
  }

  const items = await Promise.all(
    (data ?? []).map(async (row) => ({
      ...row,
      signed_screenshot_url: await signScreenshotUrl(row.screenshot_url),
    }))
  );

  // Merge local extractions with database extractions (prevent duplicate IDs)
  const existingIds = new Set(items.map((i) => i.id));
  const merged = [...items];
  for (const loc of localExtractions) {
    if (!existingIds.has(loc.id)) {
      merged.push({
        id: loc.id,
        url: loc.url,
        viewports: loc.viewports,
        status: loc.status,
        step: loc.step,
        error: loc.error,
        title: loc.title,
        screenshot_url: null,
        signed_screenshot_url: loc.signed_screenshot_url,
        pages_scanned: loc.pages_scanned ?? 1,
        is_public: loc.is_public,
        created_at: loc.created_at,
        updated_at: loc.updated_at,
      });
    }
  }

  merged.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return pageResponse(merged as unknown as Array<Record<string, unknown>>);
}

export async function POST(req: Request) {
  const openAccess = !isSupabaseConfigured();
  let user: { id: string } | null = null;
  const supabase = openAccess ? null : await createSupabaseServerClient();
  if (supabase) {
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    user = authUser;
  }

  // Hosted (Supabase) mode must never fall through to shared-anonymous compute:
  // unauthenticated requests get an explicit 401 instead of free extraction.
  if (!openAccess && !user) {
    return NextResponse.json(
      { error: 'Authentication required to start an extraction.' },
      { status: 401 }
    );
  }

  let activeWorkspaceId = openAccess ? await getActiveWorkspaceId() : user?.id ?? null;
  let mintedCookieId: string | null = null;
  if (openAccess && !activeWorkspaceId) {
    activeWorkspaceId = generateWorkspaceId();
    mintedCookieId = activeWorkspaceId;
  }

  const userId = activeWorkspaceId || 'usr_anonymous';
  const trustedIp =
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  // Bind rate limits strictly to verified user/existing workspace cookie so header spoofing cannot evade quotas;
  // fall back to IP only when minting a fresh anonymous cookie.
  const rateKey = user?.id || (!mintedCookieId ? userId : trustedIp ? `ip:${trustedIp}` : userId);

  const attachWorkspaceCookie = (res: NextResponse) => {
    if (mintedCookieId) {
      const isHttps =
        req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
      res.cookies.set(WORKSPACE_COOKIE_NAME, signWorkspaceCookieSync(mintedCookieId), {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
        secure: isHttps,
      });
    }
    return res;
  };

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = StartExtractionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input.' }, { status: 400 });
  }

  // Handle Manual HTML/CSS fallback submission (zero browser required)
  if (parsed.data.mode === 'manual') {
    const rawHtml = parsed.data.html?.trim() || '';
    const manualUrl = parsed.data.url?.trim() || 'https://manual-import.local/';
    if (rawHtml.length < 20) {
      return NextResponse.json(
        { error: 'Please paste valid page HTML (at least 20 characters).' },
        { status: 400 }
      );
    }
    // Manual mode still runs a synchronous parse + optional LLM synthesis; count it
    // against the same hourly quota as live extraction.
    const manualRate = await checkRateLimit(rateKey);
    if (!manualRate.allowed) {
      return extractionLimitResponse(manualRate);
    }
    const directId = `ext_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = await runManualExtraction(directId, manualUrl, rawHtml, parsed.data.css, userId);
    return attachWorkspaceCookie(
      NextResponse.json({ id: record.id, status: record.status }, { status: 201 })
    );
  }

  // Handle Batch URL submission (up to 4 URLs queued cleanly)
  if (parsed.data.urls && parsed.data.urls.length > 0) {
    const validatedUrls: URL[] = [];
    for (const raw of parsed.data.urls) {
      const rate = await checkRateLimit(rateKey);
      if (!rate.allowed) {
        return extractionLimitResponse(rate, true);
      }
      try {
        const res = await assertSafePublicDestination(raw);
        validatedUrls.push(res.url);
      } catch (err) {
        await refundRateLimit(rateKey);
        return NextResponse.json(
          { error: err instanceof Error ? err.message : `Invalid or blocked URL: ${raw}` },
          { status: 400 }
        );
      }
    }
    const ids: string[] = [];
    for (const u of validatedUrls) {
      const directId = `ext_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      after(() =>
        runDirectExtraction(directId, u.toString(), parsed.data.viewports, userId, {
        maxPages: parsed.data.maxPages,
        forceSafeMode: parsed.data.safeMode,
        browserOptions: browserOptionsFromBody(parsed.data),
      })
    );
      ids.push(directId);
    }
    return attachWorkspaceCookie(
      NextResponse.json({ ids, id: ids[0], status: 'queued' }, { status: 201 })
    );
  }

  if (!parsed.data.url) {
    return NextResponse.json({ error: 'Please enter a website URL.' }, { status: 400 });
  }

  const rate = await checkRateLimit(rateKey);
  if (!rate.allowed) {
    return extractionLimitResponse(rate);
  }

  let safeUrl: URL;
  let normalizedUrl: string;
  try {
    const res = await assertSafePublicDestination(parsed.data.url);
    safeUrl = res.url;
    normalizedUrl = normalizeExtractionUrl(safeUrl.toString());
  } catch (err) {
    await refundRateLimit(rateKey);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid or blocked URL.' },
      { status: 400 }
    );
  }

  if (!parsed.data.force) {
    const reused = findRecentLocalExtraction(normalizedUrl, userId, parsed.data.viewports);
    if (reused) {
      await refundRateLimit(rateKey);
      return attachWorkspaceCookie(
        NextResponse.json({ id: reused.id, status: 'done', reused: true }, { status: 200 })
      );
    }
  }

  const admin = createSupabaseAdminClient();

  if (!parsed.data.force && admin) {
    const reusedRemoteId = await findRecentSupabaseExtractionId(
      admin,
      normalizedUrl,
      userId,
      parsed.data.viewports
    );
    if (reusedRemoteId) {
      await refundRateLimit(rateKey);
      return attachWorkspaceCookie(
        NextResponse.json({ id: reusedRemoteId, status: 'done', reused: true }, { status: 200 })
      );
    }
  }

  const suggestedSafeMode =
    !parsed.data.safeMode && (await shouldSuggestSafeModeForUser(admin, normalizedUrl, userId));

  // If Supabase Admin is not configured or in local direct mode, trigger direct in-process extraction
  if (!admin) {
    const directId = `ext_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    after(() =>
      runDirectExtraction(directId, safeUrl.toString(), parsed.data.viewports, userId, {
      maxPages: parsed.data.maxPages,
      forceSafeMode: parsed.data.safeMode,
      browserOptions: browserOptionsFromBody(parsed.data),
    })
    );
    return attachWorkspaceCookie(
      NextResponse.json(
        { id: directId, status: 'running', ...(suggestedSafeMode ? { suggestedSafeMode: true } : {}) },
        { status: 201 }
      )
    );
  }

  const { data: extractionId, error: rpcError } = await admin.rpc('start_extraction', {
    p_user_id: userId,
    p_url: safeUrl.toString(),
    p_viewports: parsed.data.viewports,
  });

  if (rpcError || !extractionId) {
    // If DB RPC is not available, gracefully fallback to direct in-process extraction!
    console.warn('[Extraction] Supabase start_extraction RPC unavailable, running direct fallback:', rpcError?.message);
    const directId = `ext_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    after(() =>
      runDirectExtraction(directId, safeUrl.toString(), parsed.data.viewports, userId, {
      maxPages: parsed.data.maxPages,
      forceSafeMode: parsed.data.safeMode,
      browserOptions: browserOptionsFromBody(parsed.data),
    })
    );
    return attachWorkspaceCookie(
      NextResponse.json(
        { id: directId, status: 'running', ...(suggestedSafeMode ? { suggestedSafeMode: true } : {}) },
        { status: 201 }
      )
    );
  }

  try {
    await enqueueExtractionJob({
      extractionId: String(extractionId),
      userId,
      url: safeUrl.toString(),
      viewports: parsed.data.viewports,
      maxPages: parsed.data.maxPages,
      safeMode: parsed.data.safeMode,
      browserOptions: browserOptionsFromBody(parsed.data),
    });
  } catch {
    // If queue/Redis is unavailable, fallback to direct in-process extraction for this extractionId
    console.warn('[Extraction] Redis queue unavailable, running direct fallback for', extractionId);
    after(() =>
      runDirectExtraction(String(extractionId), safeUrl.toString(), parsed.data.viewports, userId, {
      maxPages: parsed.data.maxPages,
      forceSafeMode: parsed.data.safeMode,
      browserOptions: browserOptionsFromBody(parsed.data),
    })
    );
    return attachWorkspaceCookie(
      NextResponse.json(
        { id: String(extractionId), status: 'running', ...(suggestedSafeMode ? { suggestedSafeMode: true } : {}) },
        { status: 201 }
      )
    );
  }

  return attachWorkspaceCookie(
    NextResponse.json(
      { id: extractionId, status: 'queued', ...(suggestedSafeMode ? { suggestedSafeMode: true } : {}) },
      { status: 201 }
    )
  );
}
