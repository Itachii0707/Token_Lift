import { ViewportKindSchema } from '@tokenlift/extractor/browser';
import { assertSafePublicDestination, normalizeExtractionUrl } from '@tokenlift/extractor/url';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured, WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import { checkRateLimit, enqueueExtractionJob, refundRateLimit } from '@/lib/queue';
import { createSupabaseAdminClient, signScreenshotUrl } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  findRecentLocalExtraction,
  listLocalExtractions,
  runDirectExtraction,
  runManualExtraction,
} from '@/lib/extractions-store';
import { generateWorkspaceId, getActiveWorkspaceId } from '@/lib/workspace';

const StartExtractionSchema = z.object({
  url: z.string().min(1).optional(),
  urls: z.array(z.string().min(1)).min(1).max(4).optional(),
  viewports: z.array(ViewportKindSchema).min(1).max(2).default(['desktop']),
  force: z.boolean().optional().default(false),
  maxPages: z.number().int().min(1).max(5).optional().default(2),
  safeMode: z.boolean().optional().default(false),
  mode: z.enum(['live', 'manual']).optional().default('live'),
  html: z.string().max(1_500_000).optional(),
  css: z.string().max(500_000).optional(),
});

export async function GET() {
  const openAccess = !isSupabaseConfigured();
  const activeWorkspaceId = await getActiveWorkspaceId();
  const supabase = openAccess ? null : await createSupabaseServerClient();
  if (!supabase || openAccess) {
    // Scope history strictly to the caller's browser workspace cookie
    return NextResponse.json({
      extractions: activeWorkspaceId ? listLocalExtractions(activeWorkspaceId) : [],
    });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ extractions: [] });
  }

  const localExtractions = listLocalExtractions(user.id);

  const { data, error } = await supabase
    .from('extractions')
    .select('id, url, viewports, status, step, error, title, screenshot_url, pages_scanned, is_public, created_at, updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ extractions: localExtractions });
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
  return NextResponse.json({ extractions: merged });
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
      res.cookies.set(WORKSPACE_COOKIE_NAME, mintedCookieId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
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
        return NextResponse.json(
          { error: 'Hourly extraction limit reached while queuing batch.' },
          { status: 429 }
        );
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
      void runDirectExtraction(directId, u.toString(), parsed.data.viewports, userId, {
        maxPages: parsed.data.maxPages,
        forceSafeMode: parsed.data.safeMode,
      });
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
    return NextResponse.json(
      { error: 'Hourly extraction limit reached. Please wait a bit before starting another scan.' },
      { status: 429 }
    );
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

  // If Supabase Admin is not configured or in local direct mode, trigger direct in-process extraction
  if (!admin) {
    const directId = `ext_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    void runDirectExtraction(directId, safeUrl.toString(), parsed.data.viewports, userId, {
      maxPages: parsed.data.maxPages,
      forceSafeMode: parsed.data.safeMode,
    });
    return attachWorkspaceCookie(
      NextResponse.json({ id: directId, status: 'running' }, { status: 201 })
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
    void runDirectExtraction(directId, safeUrl.toString(), parsed.data.viewports, userId);
    return attachWorkspaceCookie(
      NextResponse.json({ id: directId, status: 'running' }, { status: 201 })
    );
  }

  try {
    await enqueueExtractionJob({
      extractionId: String(extractionId),
      userId,
      url: safeUrl.toString(),
      viewports: parsed.data.viewports,
    });
  } catch {
    // If queue/Redis is unavailable, fallback to direct in-process extraction for this extractionId
    console.warn('[Extraction] Redis queue unavailable, running direct fallback for', extractionId);
    void runDirectExtraction(String(extractionId), safeUrl.toString(), parsed.data.viewports, userId);
    return attachWorkspaceCookie(
      NextResponse.json({ id: String(extractionId), status: 'running' }, { status: 201 })
    );
  }

  return attachWorkspaceCookie(
    NextResponse.json({ id: extractionId, status: 'queued' }, { status: 201 })
  );
}
