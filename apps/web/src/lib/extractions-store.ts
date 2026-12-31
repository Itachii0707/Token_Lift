import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { parsePositiveInt } from './runtime-config';
import {
  deleteFromSqlite,
  getFromSqlite,
  readAllFromSqlite,
  upsertToSqlite,
} from './sqlite-store';
import {
  normalizeExtractionUrl,
  computeDriftScore,
  type BrowserExtractionOptions,
  runExtractionPipeline,
  runManualHtmlPipeline,
  type ExtractionLivePreview,
  type SvgIcon,
  type TokensPayload,
  type ViewportKind,
} from '@tokenlift/extractor';

export interface LocalExtractionVersion {
  id: string;
  version_number: string;
  change_summary: string;
  created_at: string;
}

export interface LocalExtractionRecord {
  id: string;
  url: string;
  viewports: ViewportKind[];
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  progress: number;
  error: string | null;
  title: string | null;
  signed_screenshot_url: string | null;
  mobile_screenshot_url?: string | null;
  tablet_screenshot_url?: string | null;
  storyboards?: Array<{ scrollY: number; url: string }>;
  canvasAssets?: Array<{ label: string; width?: number; height?: number; url: string }>;
  live_preview?: ExtractionLivePreview;
  tokens: TokensPayload | null;
  markdown: string | null;
  icons: SvgIcon[] | null;
  is_public: boolean;
  pages_scanned?: number;
  created_at: string;
  updated_at: string;
  user_id?: string;
  versions?: LocalExtractionVersion[];
}

// In-process event emitter for real-time progress broadcast without Redis
export const extractionEvents = new EventEmitter();
extractionEvents.setMaxListeners(100);

const activeAbortControllers = new Map<string, AbortController>();

export function registerExtractionAbort(id: string, controller: AbortController): void {
  activeAbortControllers.set(id, controller);
  ensureCancelSubscriber();
}

export function unregisterExtractionAbort(id: string): void {
  activeAbortControllers.delete(id);
}

export const EXTRACTION_CANCEL_CHANNEL = 'tokenlift:cancel';

let cancelSubscriberStarted = false;

/** Lazily subscribes this instance to cross-instance cancellation broadcasts. */
function ensureCancelSubscriber(): void {
  if (cancelSubscriberStarted || !process.env.REDIS_URL?.trim()) return;
  cancelSubscriberStarted = true;
  void import('./queue')
    .then(async ({ createRedisSubscriber }) => {
      const sub = createRedisSubscriber();
      sub.on('message', (_channel, raw) => {
        try {
          const parsed = JSON.parse(raw) as { id?: unknown };
          if (typeof parsed?.id === 'string') abortLocalExtraction(parsed.id);
        } catch {
          // Ignore malformed cancel messages
        }
      });
      await sub.subscribe(EXTRACTION_CANCEL_CHANNEL);
    })
    .catch(() => {
      cancelSubscriberStarted = false;
    });
}

function abortLocalExtraction(id: string): boolean {
  const controller = activeAbortControllers.get(id);
  if (!controller || controller.signal.aborted) return false;
  controller.abort(new Error('Extraction cancelled by client.'));
  return true;
}

export function requestExtractionCancellation(id: string): boolean {
  const local = abortLocalExtraction(id);
  // Broadcast so other web instances and the worker abort their local pipelines.
  if (process.env.REDIS_URL?.trim()) {
    void import('./queue')
      .then(({ getRedisConnection }) =>
        getRedisConnection().publish(EXTRACTION_CANCEL_CHANNEL, JSON.stringify({ id, ts: Date.now() }))
      )
      .catch(() => {});
  }
  return local;
}

const CACHE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tokenlift-cache')
  : path.resolve(process.cwd(), '.extractions-cache');

const SCREENSHOTS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tokenlift-screenshots')
  : path.resolve(process.cwd(), '.data', 'screenshots');

function safeFileSegment(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '');
}

function saveExtractionScreenshot(id: string, kind: string, buf?: Buffer): string | null {
  if (!buf || buf.byteLength === 0) return null;
  const safeId = safeFileSegment(id);
  if (!safeId) return null;
  try {
    if (!fs.existsSync(SCREENSHOTS_DIR)) {
      fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(SCREENSHOTS_DIR, `${safeId}-${kind}.png`), buf);
    return `/api/extractions/${encodeURIComponent(safeId)}/screenshot?kind=${kind}`;
  } catch {
    return `data:image/png;base64,${buf.toString('base64')}`;
  }
}

export function readExtractionScreenshot(id: string, kind: string): Buffer | null {
  const safeId = safeFileSegment(id);
  if (!safeId) return null;
  const filePath = path.join(SCREENSHOTS_DIR, `${safeId}-${kind}.png`);
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath);
    }
  } catch {
    // Ignore read error
  }
  return null;
}

export function getScreenshotTtlMs(): number {
  const hours = parsePositiveInt(process.env.SCREENSHOT_TTL_HOURS, 168, { min: 1, max: 24 * 365 });
  return hours * 60 * 60 * 1000;
}

/**
 * Deletes screenshot files older than the configured TTL and clears dangling URLs on records.
 * Called from the protected cleanup cron endpoint.
 */
export function cleanupExpiredScreenshots(
  maxAgeMs: number = getScreenshotTtlMs(),
  now: number = Date.now()
): { deletedFiles: number; clearedRecords: number } {
  let deletedFiles = 0;
  const deletedIds = new Set<string>();
  try {
    if (!fs.existsSync(SCREENSHOTS_DIR)) return { deletedFiles: 0, clearedRecords: 0 };
    for (const file of fs.readdirSync(SCREENSHOTS_DIR)) {
      if (!file.endsWith('.png')) continue;
      const fullPath = path.join(SCREENSHOTS_DIR, file);
      try {
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs < maxAgeMs) continue;
        fs.unlinkSync(fullPath);
        deletedFiles += 1;
        deletedIds.add(file.replace(/-(desktop|tablet|mobile)\.png$/, ''));
      } catch {
        // Skip files that vanished or cannot be stat'd
      }
    }
  } catch {
    return { deletedFiles, clearedRecords: 0 };
  }

  let clearedRecords = 0;
  if (deletedIds.size > 0) {
    for (const record of memoryStore.values()) {
      const safeId = safeFileSegment(record.id);
      if (!deletedIds.has(safeId)) continue;
      const patch: Partial<LocalExtractionRecord> = {};
      if (record.signed_screenshot_url?.includes(`/api/extractions/${encodeURIComponent(safeId)}/screenshot`)) {
        patch.signed_screenshot_url = null;
      }
      if (record.mobile_screenshot_url?.includes(`/api/extractions/${encodeURIComponent(safeId)}/screenshot`)) {
        patch.mobile_screenshot_url = null;
      }
      if (record.tablet_screenshot_url?.includes(`/api/extractions/${encodeURIComponent(safeId)}/screenshot`)) {
        patch.tablet_screenshot_url = null;
      }
      if (Object.keys(patch).length > 0) {
        saveLocalExtraction({ ...record, ...patch });
        clearedRecords += 1;
      }
    }
  }
  return { deletedFiles, clearedRecords };
}

function deleteScreenshotFiles(id: string): void {
  const safeId = safeFileSegment(id);
  if (!safeId) return;
  for (const kind of ['desktop', 'tablet', 'mobile'] as const) {
    try {
      const p = path.join(SCREENSHOTS_DIR, `${safeId}-${kind}.png`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // Best-effort cleanup
    }
  }
}

function ensureCacheDir() {
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
  } catch {
    // Best-effort cache directory creation
  }
}

declare global {
   
  var __tokenlift_store: Map<string, LocalExtractionRecord> | undefined;
}

const memoryStore: Map<string, LocalExtractionRecord> =
  globalThis.__tokenlift_store || new Map<string, LocalExtractionRecord>();
globalThis.__tokenlift_store = memoryStore;

let hydratedOnce = false;

function hydrateFromDisk(force = false) {
  if (hydratedOnce && !force) return;
  hydratedOnce = true;
  try {
    ensureCacheDir();
    // 1. Load records already persisted in built-in SQLite DB
    for (const rec of readAllFromSqlite()) {
      if (rec && rec.id) {
        memoryStore.set(rec.id, rec);
      }
    }
    // 2. Import any newer/unindexed JSON cache files into SQLite
    if (fs.existsSync(CACHE_DIR)) {
      const files = fs.readdirSync(CACHE_DIR);
      for (const file of files) {
        if (file.endsWith('.json')) {
          try {
            const raw = fs.readFileSync(path.join(CACHE_DIR, file), 'utf-8');
            const rec = JSON.parse(raw) as LocalExtractionRecord;
            if (rec && rec.id && !memoryStore.has(rec.id)) {
              memoryStore.set(rec.id, rec);
              upsertToSqlite(rec);
            }
          } catch {
            // Ignore corrupted cache file
          }
        }
      }
    }
  } catch {
    // Ignore disk read errors
  }
}

hydrateFromDisk();

export function saveLocalExtraction(record: LocalExtractionRecord): void {
  record.updated_at = new Date().toISOString();
  memoryStore.set(record.id, record);
  extractionEvents.emit(`progress:${record.id}`, {
    extractionId: record.id,
    status: record.status,
    step: record.step,
    progress: record.progress,
    error: record.error ?? undefined,
  });

  // SQLite is the single durable store; JSON mirror files are imported once for legacy
  // compatibility but no longer duplicated on every progress update.
  upsertToSqlite(record);
}

export function getLocalExtraction(id: string): LocalExtractionRecord | null {
  const mem = memoryStore.get(id);
  if (mem) return mem;

  const fromDb = getFromSqlite(id);
  if (fromDb) {
    memoryStore.set(id, fromDb);
    return fromDb;
  }

  try {
    const filePath = path.join(CACHE_DIR, `${id}.json`);
    if (fs.existsSync(filePath)) {
      const rec = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as LocalExtractionRecord;
      memoryStore.set(id, rec);
      return rec;
    }
  } catch {
    // Disk read failed
  }

  return null;
}

export function listLocalExtractions(userId?: string): LocalExtractionRecord[] {
  // Refresh from disk in case external script or another worker wrote files
  hydrateFromDisk();
  const records = Array.from(memoryStore.values());
  if (!userId) {
    return records.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  return records
    .filter((r) => r.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const DEFAULT_REUSE_WINDOW_MS =
  parsePositiveInt(process.env.REUSE_WINDOW_DAYS, 7, { min: 1, max: 365 }) * 24 * 60 * 60 * 1000;

/**
 * Finds a recent completed extraction for the same normalized URL & user within the reuse window.
 */
export function findRecentLocalExtraction(
  normalizedUrl: string,
  userId?: string,
  viewports?: ViewportKind[],
  maxAgeMs = DEFAULT_REUSE_WINDOW_MS
): LocalExtractionRecord | null {
  const cutoff = Date.now() - maxAgeMs;
  const candidates = listLocalExtractions(userId);
  for (const rec of candidates) {
    if (rec.status !== 'done') continue;
    const createdMs = Date.parse(rec.created_at || '');
    if (!Number.isFinite(createdMs) || createdMs < cutoff) continue;
    if (viewports && viewports.some((v) => !rec.viewports.includes(v))) continue;
    try {
      if (normalizeExtractionUrl(rec.url) === normalizedUrl) {
        return rec;
      }
    } catch {
      // Ignore invalid cached URLs
    }
  }
  return null;
}

export function deleteLocalExtraction(id: string): boolean {
  memoryStore.delete(id);
  deleteFromSqlite(id);
  deleteScreenshotFiles(id);
  try {
    const filePath = path.join(CACHE_DIR, `${id}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  } catch {
    return false;
  }
}

function pruneStaleLocalExtractions(): void {
  const all = Array.from(memoryStore.values());
  if (all.length <= 60) return;
  const cutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const stale = all.filter(
    (rec) =>
      rec.id.startsWith('ext_live_') &&
      !rec.is_public &&
      Date.parse(rec.updated_at || rec.created_at || '') < cutoffMs
  );
  for (const rec of stale.slice(0, 20)) {
    deleteLocalExtraction(rec.id);
  }
}

const MAX_CONCURRENT_BROWSERS = parsePositiveInt(process.env.MAX_CONCURRENT_EXTRACTIONS, 1, {
  min: 1,
  max: 16,
});
const DEFAULT_DIRECT_TIMEOUT_MS = process.env.VERCEL ? 50_000 : 150_000;
const DIRECT_JOB_TIMEOUT_MS = parsePositiveInt(
  process.env.EXTRACTION_TIMEOUT_MS,
  DEFAULT_DIRECT_TIMEOUT_MS,
  {
    min: 5_000,
    max: 600_000,
  }
);

/**
 * Fire-and-forget webhook notification. The payload is intentionally compact so webhook
 * receivers never download full token payloads they did not ask for.
 */
function fireExtractionWebhook(userId: string, event: 'extraction.completed' | 'extraction.failed', record: LocalExtractionRecord): void {
  if (!userId) return;
  const payload = {
    extractionId: record.id,
    url: record.url,
    status: record.status,
    title: record.title,
    error: record.error ?? null,
    pagesScanned: record.pages_scanned ?? null,
    version: record.versions?.[0]?.version_number ?? null,
    summary: record.versions?.[0]?.change_summary ?? null,
  };
  void import('./automation-store')
    .then(({ dispatchWebhookEvent }) => dispatchWebhookEvent(userId, event, payload))
    .catch(() => {});
}

/**
 * In-process extractions run on whichever serverless instance took the POST,
 * so their local record is invisible to detail polling on other instances.
 * Mirror terminal results to Supabase (same fields the worker writes) so the
 * hosted detail page can render them cross-instance. Fire-and-forget: local
 * saves stay synchronous and never block on the network.
 */
const SUPABASE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function syncDirectExtractionToSupabase(
  record: LocalExtractionRecord,
  screenshots?: {
    desktop?: Buffer | null;
    tablet?: Buffer | null;
    mobile?: Buffer | null;
    storyboards?: Array<{ scrollY: number; screenshot: Buffer }>;
    canvases?: Array<{ label: string; width?: number; height?: number; screenshot: Buffer }>;
  }
): Promise<void> {
  if (!SUPABASE_UUID_RE.test(record.user_id ?? '')) return Promise.resolve();
  return import('./supabase/admin')
    .then(async ({ createSupabaseAdminClient }) => {
      const admin = createSupabaseAdminClient();
      if (!admin) return;
      const done = record.status === 'done';
      // Mirror the worker's storage layout so hosted detail pages can sign
      // screenshot URLs cross-instance instead of relying on instance-local files.
      let screenshotPath: string | null = null;
      let tabletScreenshotPath: string | null = null;
      const uploads: Array<[string, Buffer | null | undefined]> = [
        [`${record.user_id}/${record.id}/desktop.png`, screenshots?.desktop],
        [`${record.user_id}/${record.id}/tablet.png`, screenshots?.tablet],
        [`${record.user_id}/${record.id}/mobile.png`, screenshots?.mobile],
      ];
      for (const [storagePath, buffer] of uploads) {
        if (!buffer) continue;
        try {
          const { error: uploadError } = await admin.storage
            .from('screenshots')
            .upload(storagePath, buffer, { contentType: 'image/png', upsert: true });
          if (!uploadError) {
            if (storagePath.endsWith('/desktop.png')) screenshotPath = storagePath;
            if (storagePath.endsWith('/tablet.png')) tabletScreenshotPath = storagePath;
          }
        } catch {
          // Screenshot upload is best-effort; tokens/markdown still sync below.
        }
      }
      const storyboardPaths: Array<{ scrollY: number; storagePath: string }> = [];
      for (const sb of screenshots?.storyboards ?? []) {
        try {
          const storagePath = `${record.user_id}/${record.id}/scroll-${sb.scrollY}.png`;
          const { error: sbError } = await admin.storage
            .from('screenshots')
            .upload(storagePath, sb.screenshot, { contentType: 'image/png', upsert: true });
          if (!sbError) storyboardPaths.push({ scrollY: sb.scrollY, storagePath });
        } catch {
          // Storyboard upload is best-effort.
        }
      }
      const canvasPaths: Array<{ label: string; width?: number; height?: number; storagePath: string }> = [];
      for (const [i, cs] of (screenshots?.canvases ?? []).entries()) {
        try {
          const storagePath = `${record.user_id}/${record.id}/canvas-${i + 1}.png`;
          const { error: cvError } = await admin.storage
            .from('screenshots')
            .upload(storagePath, cs.screenshot, { contentType: 'image/png', upsert: true });
          if (!cvError) canvasPaths.push({ label: cs.label, width: cs.width, height: cs.height, storagePath });
        } catch {
          // Canvas upload is best-effort.
        }
      }
      const { error } = await admin.from('extractions').upsert(
        {
          id: record.id,
          user_id: record.user_id,
          url: record.url,
          viewports: record.viewports,
          status: done ? 'done' : 'failed',
          step: done ? 'Completed' : 'Extraction failed',
          error: record.error ?? null,
          title: record.title,
          tokens: record.tokens
            ? {
                ...record.tokens,
                ...(storyboardPaths.length > 0 ? { storyboards: storyboardPaths } : {}),
                ...(canvasPaths.length > 0 ? { canvasAssets: canvasPaths } : {}),
              }
            : record.tokens,
          markdown: record.markdown,
          icons: record.icons,
          screenshot_url: screenshotPath,
          tablet_screenshot_url: tabletScreenshotPath,
          pages_scanned: record.pages_scanned ?? record.tokens?.meta?.pagesScanned?.length ?? 1,
          is_public: record.is_public ?? false,
        },
        { onConflict: 'id' }
      );
      if (error) console.warn('[DirectExtraction] Supabase sync failed:', error.message);
    })
    .catch(() => {});
}

/** Throttled progress mirror so cross-instance detail pages show real steps, not a stale queued row. */
const lastProgressSyncAt = new Map<string, number>();
function syncDirectProgressToSupabase(id: string, userId: string, step: string): void {
  if (!SUPABASE_UUID_RE.test(userId)) return;
  const now = Date.now();
  if (now - (lastProgressSyncAt.get(id) ?? 0) < 2000) return;
  lastProgressSyncAt.set(id, now);
  void import('./supabase/admin')
    .then(async ({ createSupabaseAdminClient }) => {
      const admin = createSupabaseAdminClient();
      if (!admin) return;
      await admin.from('extractions').update({ status: 'running', step }).eq('id', id);
    })
    .catch(() => {});
}

let activeBrowserCount = 0;
const waitQueue: Array<() => void> = [];

async function acquireBrowserSlot(): Promise<() => void> {
  if (activeBrowserCount < MAX_CONCURRENT_BROWSERS) {
    activeBrowserCount += 1;
    return () => {
      activeBrowserCount = Math.max(0, activeBrowserCount - 1);
      const next = waitQueue.shift();
      if (next) next();
    };
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeBrowserCount += 1;
      resolve();
    });
  });
  return () => {
    activeBrowserCount = Math.max(0, activeBrowserCount - 1);
    const next = waitQueue.shift();
    if (next) next();
  };
}

export interface DirectExtractionOptions {
  maxPages?: number;
  forceSafeMode?: boolean;
  browserOptions?: BrowserExtractionOptions;
  onCompleteSummary?: (resultTokens: TokensPayload) => Partial<LocalExtractionRecord>;
  /** @internal Overall deadline (epoch ms) shared across the automatic Safe-Mode retry. */
  deadlineEpochMs?: number;
}

/**
 * Executes direct Playwright extraction in-process with concurrency queuing and hard timeout protection.
 */
export async function runDirectExtraction(
  id: string,
  url: string,
  viewports: ViewportKind[] = ['desktop'],
  userId = 'usr_demo_studio',
  options?: DirectExtractionOptions
): Promise<void> {
  const existing = getLocalExtraction(id);
  const initialRecord: LocalExtractionRecord = {
    id,
    url,
    viewports,
    status: activeBrowserCount >= MAX_CONCURRENT_BROWSERS ? 'queued' : 'running',
    step:
      activeBrowserCount >= MAX_CONCURRENT_BROWSERS
        ? 'Queued (waiting for browser slot)...'
        : 'Launching sandboxed browser...',
    progress: 10,
    error: null,
    title: existing?.title || url.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    signed_screenshot_url: existing?.signed_screenshot_url ?? null,
    mobile_screenshot_url: existing?.mobile_screenshot_url ?? null,
    tablet_screenshot_url: existing?.tablet_screenshot_url ?? null,
    live_preview: undefined,
    tokens: existing?.tokens ?? null,
    markdown: existing?.markdown ?? null,
    icons: existing?.icons ?? [],
    is_public: existing?.is_public ?? false,
    created_at: existing?.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    user_id: userId,
    versions: existing?.versions ?? [
      {
        id: `v-init-${id}`,
        version_number: 'v1.0.0',
        change_summary: 'Canonical multi-page baseline extraction',
        created_at: new Date().toISOString(),
      },
    ],
  };

  saveLocalExtraction(initialRecord);

  // Overall budget starts now (slot wait counts) so the Safe-Mode retry and its
  // terminal sync always finish before the serverless function cap.
  const overallDeadline = options?.deadlineEpochMs ?? Date.now() + DIRECT_JOB_TIMEOUT_MS;

  const maxPages = Math.min(5, Math.max(1, options?.maxPages ?? 2));

  const abortController = new AbortController();
  registerExtractionAbort(id, abortController);

  // Run asynchronously without blocking the caller unless it awaits this
  // function's promise (route handlers use next/server after() so serverless
  // instances stay alive until the extraction settles instead of freezing
  // mid-run after the response is sent).
  return (async () => {
    const release = await acquireBrowserSlot();
    let retryInSafeMode = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Split the overall budget: a first (rich) attempt gets ~45% so the
    // automatic Safe-Mode retry still finishes — and syncs a terminal record —
    // before the serverless function cap kills the instance mid-flight.
    // (overallDeadline is computed at function entry above.)
    try {
      if (abortController.signal.aborted) throw abortController.signal.reason;
      const remainingMs = Math.max(5_000, overallDeadline - Date.now());
      const attemptTimeoutMs = options?.forceSafeMode
        ? remainingMs
        : Math.min(remainingMs, Math.max(10_000, Math.floor(DIRECT_JOB_TIMEOUT_MS * 0.45)));
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Extraction timed out before the website finished rendering.')),
          attemptTimeoutMs
        );
      });

      const result = await Promise.race([
        runExtractionPipeline(
          url,
          viewports,
          async (step, progress, preview) => {
            // The pipeline can keep reporting progress briefly after an abort
            // wins the race in Promise.race below. Never resurrect a terminal
            // record (or write progress for a cancelled run) as 'running' —
            // that produced zombie records stuck in 'running' forever.
            if (abortController.signal.aborted) return;
            const current = getLocalExtraction(id) || initialRecord;
            if (current.status === 'done' || current.status === 'failed') return;
            const mergedPreview = preview
              ? { ...(current.live_preview || {}), ...preview }
              : current.live_preview;
            const updated: LocalExtractionRecord = {
              ...current,
              status: 'running',
              step,
              progress,
              live_preview: mergedPreview,
            };
            saveLocalExtraction(updated);
            syncDirectProgressToSupabase(id, userId, step);
            if (preview) {
              extractionEvents.emit(`progress:${id}`, {
                extractionId: id,
                status: 'running',
                step,
                progress,
                preview: mergedPreview,
              });
            }
          },
          maxPages,
          {
            forceSafeMode: options?.forceSafeMode,
            browserOptions: options?.browserOptions,
            signal: abortController.signal,
          }
        ),
        timeoutPromise,
        new Promise<never>((_, reject) => {
          abortController.signal.addEventListener(
            'abort',
            () => reject(abortController.signal.reason),
            { once: true }
          );
        }),
      ]);

      const desktopUrl = saveExtractionScreenshot(id, 'desktop', result.desktopScreenshot);
      const tabletUrl = saveExtractionScreenshot(id, 'tablet', result.tabletScreenshot);
      const mobileUrl = saveExtractionScreenshot(id, 'mobile', result.mobileScreenshot);
      const storyboardUrls = (result.scrollStoryboards ?? []).flatMap((sb) => {
        const u = saveExtractionScreenshot(id, `scroll-${sb.scrollY}`, sb.screenshot);
        return u ? [{ scrollY: sb.scrollY, url: u }] : [];
      });
      const canvasAssetUrls = (result.canvasShots ?? []).flatMap((cs, i) => {
        const u = saveExtractionScreenshot(id, `canvas-${i + 1}`, cs.screenshot);
        return u ? [{ label: cs.label, width: cs.width, height: cs.height, url: u }] : [];
      });

      const current = getLocalExtraction(id) || initialRecord;
      const extraPatch = options?.onCompleteSummary ? options.onCompleteSummary(result.tokens) : {};
      const completed: LocalExtractionRecord = {
        ...current,
        status: 'done',
        step: 'Completed',
        progress: 100,
        title: result.tokens.meta.title || current.title,
        tokens: result.tokens,
        markdown: result.markdown,
        icons: result.icons,
        signed_screenshot_url: desktopUrl,
        mobile_screenshot_url: mobileUrl,
        tablet_screenshot_url: tabletUrl,
        storyboards: storyboardUrls.length > 0 ? storyboardUrls : undefined,
        canvasAssets: canvasAssetUrls.length > 0 ? canvasAssetUrls : undefined,
        live_preview: undefined,
        pages_scanned: result.tokens.meta.pagesScanned.length,
        error: null,
        ...extraPatch,
      };
      if (completed.tokens && (storyboardUrls.length > 0 || canvasAssetUrls.length > 0)) {
        completed.tokens = {
          ...completed.tokens,
          ...(storyboardUrls.length > 0 ? { storyboards: storyboardUrls } : {}),
          ...(canvasAssetUrls.length > 0 ? { canvasAssets: canvasAssetUrls } : {}),
        };
      }
      saveLocalExtraction(completed);
      await syncDirectExtractionToSupabase(completed, {
        desktop: result.desktopScreenshot,
        tablet: result.tabletScreenshot,
        mobile: result.mobileScreenshot,
        storyboards: result.scrollStoryboards,
        canvases: result.canvasShots,
      });
      fireExtractionWebhook(userId, 'extraction.completed', completed);
      pruneStaleLocalExtractions();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const retryable =
        /timed out|timeout|browserType\.launch|executable|Chromium distribution|page crashed|target closed|has been closed/i.test(
          rawMsg
        );
      if (!options?.forceSafeMode && retryable) {
        // One automatic Safe Mode retry (images/WebGL off, shorter hydration
        // budgets) before surfacing failure — heavy animation-rich pages
        // regularly exceed rich-mode budgets on serverless instances. Abort
        // the abandoned first attempt so its browser work stops competing
        // with the retry for the remaining budget.
        abortController.abort(err instanceof Error ? err : undefined);
        retryInSafeMode = true;
        console.warn(`[DirectExtraction] Retrying in Safe Mode for ${url}:`, rawMsg);
      } else {
        console.error(`[DirectExtraction] Failed for ${url}:`, err);
        const current = getLocalExtraction(id) || initialRecord;
        const errorMsg = /page crashed|target closed|has been closed/i.test(rawMsg)
          ? 'The target website overloaded the headless browser renderer.'
          : rawMsg || 'Extraction failed: the website refused connection or timed out.';
        const failed: LocalExtractionRecord = {
          ...current,
          status: 'failed',
          step: 'Extraction failed',
          progress: 100,
          error: errorMsg,
        };
        saveLocalExtraction(failed);
        await syncDirectExtractionToSupabase(failed);
        fireExtractionWebhook(userId, 'extraction.failed', failed);
      }
    } finally {
      unregisterExtractionAbort(id);
      if (timer) clearTimeout(timer);
      release();
    }
    if (retryInSafeMode) {
      await runDirectExtraction(id, url, viewports, userId, {
        ...options,
        forceSafeMode: true,
        deadlineEpochMs: overallDeadline,
      });
    }
  })();
}

/**
 * Extracts tokens synchronously from pasted HTML/CSS for WAF-protected websites.
 */
export async function runManualExtraction(
  id: string,
  url: string,
  html: string,
  extraCss: string | undefined,
  userId: string
): Promise<LocalExtractionRecord> {
  const result = await runManualHtmlPipeline(url, html, extraCss);
  const now = new Date().toISOString();
  const record: LocalExtractionRecord = {
    id,
    url,
    viewports: ['desktop'],
    status: 'done',
    step: 'Completed (Manual HTML/CSS)',
    progress: 100,
    error: null,
    title: result.tokens.meta.title || url,
    signed_screenshot_url: null,
    mobile_screenshot_url: null,
    tablet_screenshot_url: null,
    tokens: result.tokens,
    markdown: result.markdown,
    icons: result.icons,
    is_public: false,
    pages_scanned: 1,
    created_at: now,
    updated_at: now,
    user_id: userId,
    versions: [
      {
        id: `v-init-${id}`,
        version_number: 'v1.0.0',
        change_summary: 'Manual HTML/CSS extraction',
        created_at: now,
      },
    ],
  };
  saveLocalExtraction(record);
  fireExtractionWebhook(userId, 'extraction.completed', record);
  return record;
}

/**
 * Re-scans an existing local extraction and appends a quantified diff snapshot to its version history.
 */
export function rescanLocalExtraction(
  existing: LocalExtractionRecord,
  userId: string,
  options?: { maxPages?: number; forceSafeMode?: boolean }
): void {
  const prevColors = new Set((existing.tokens?.colors ?? []).map((c) => c.hex.toLowerCase()));
  const prevScore = existing.tokens?.wcagAudit?.scorePct ?? 0;
  const existingVersions = existing.versions ?? [
    {
      id: `v-init-${existing.id}`,
      version_number: 'v1.0.0',
      change_summary: 'Baseline extraction',
      created_at: existing.created_at,
    },
  ];

  void runDirectExtraction(existing.id, existing.url, existing.viewports, userId, {
    maxPages: options?.maxPages,
    forceSafeMode: options?.forceSafeMode,
    onCompleteSummary: (newTokens) => {
      const nextColors = new Set(newTokens.colors.map((c) => c.hex.toLowerCase()));
      const added = Array.from(nextColors).filter((h) => !prevColors.has(h)).length;
      const removed = Array.from(prevColors).filter((h) => !nextColors.has(h)).length;
      const wcagDelta = (newTokens.wcagAudit?.scorePct ?? 0) - prevScore;
      const deltaStr = wcagDelta === 0 ? 'WCAG unchanged' : `WCAG ${wcagDelta > 0 ? '+' : ''}${wcagDelta}%`;
      const driftScore = existing.tokens ? computeDriftScore(existing.tokens, newTokens).score : null;
      const scoreStr = driftScore === null ? '' : `, drift ${driftScore}/100`;
      const summary = `Re-scan diff: +${added}/-${removed} colors, ${deltaStr}${scoreStr}`;
      return {
        versions: [
          {
            id: `v-rescan-${Date.now()}`,
            version_number: `v1.${existingVersions.length}.0`,
            change_summary: summary,
            created_at: new Date().toISOString(),
          },
          ...existingVersions,
        ],
      };
    },
  });
}
