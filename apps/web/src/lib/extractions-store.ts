import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import {
  deleteFromSqlite,
  getFromSqlite,
  readAllFromSqlite,
  upsertToSqlite,
} from './sqlite-store';
import {
  normalizeExtractionUrl,
  runExtractionPipeline,
  runManualHtmlPipeline,
  type ExtractionLivePreview,
  type FigmaPayload,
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
  live_preview?: ExtractionLivePreview;
  tokens: TokensPayload | null;
  markdown: string | null;
  figma: FigmaPayload | null;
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

const CACHE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tokenlift-cache')
  : path.resolve(process.cwd(), '.extractions-cache');

const SCREENSHOTS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tokenlift-screenshots')
  : path.resolve(process.cwd(), '.data', 'screenshots');

function safeFileSegment(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '');
}

function saveExtractionScreenshot(id: string, kind: 'desktop' | 'mobile', buf?: Buffer): string | null {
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

export function readExtractionScreenshot(id: string, kind: 'desktop' | 'mobile'): Buffer | null {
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

function deleteScreenshotFiles(id: string): void {
  const safeId = safeFileSegment(id);
  if (!safeId) return;
  for (const kind of ['desktop', 'mobile'] as const) {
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
  // eslint-disable-next-line no-var
  var __tokenlift_store: Map<string, LocalExtractionRecord> | undefined;
}

const memoryStore: Map<string, LocalExtractionRecord> =
  globalThis.__tokenlift_store || new Map<string, LocalExtractionRecord>();
globalThis.__tokenlift_store = memoryStore;

function hydrateFromDisk() {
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

  upsertToSqlite(record);

  try {
    ensureCacheDir();
    fs.writeFileSync(
      path.join(CACHE_DIR, `${record.id}.json`),
      JSON.stringify(record, null, 2),
      'utf-8'
    );
  } catch {
    // Best-effort disk persistence
  }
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

const DEFAULT_REUSE_WINDOW_MS = Number(process.env.REUSE_WINDOW_DAYS || '7') * 24 * 60 * 60 * 1000;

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

const MAX_CONCURRENT_BROWSERS = Math.max(1, Number(process.env.MAX_CONCURRENT_EXTRACTIONS || '1'));
const DIRECT_JOB_TIMEOUT_MS = Number(process.env.EXTRACTION_TIMEOUT_MS || '150000');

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
  onCompleteSummary?: (resultTokens: TokensPayload) => Partial<LocalExtractionRecord>;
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
    live_preview: undefined,
    tokens: existing?.tokens ?? null,
    markdown: existing?.markdown ?? null,
    figma: existing?.figma ?? null,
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

  const maxPages = Math.min(5, Math.max(1, options?.maxPages ?? 2));

  // Run asynchronously without blocking response
  (async () => {
    const release = await acquireBrowserSlot();
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Extraction timed out before the website finished rendering.')),
          DIRECT_JOB_TIMEOUT_MS
        );
      });

      const result = await Promise.race([
        runExtractionPipeline(
          url,
          viewports,
          async (step, progress, preview) => {
            const current = getLocalExtraction(id) || initialRecord;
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
          { forceSafeMode: options?.forceSafeMode }
        ),
        timeoutPromise,
      ]);

      const desktopUrl = saveExtractionScreenshot(id, 'desktop', result.desktopScreenshot);
      const mobileUrl = saveExtractionScreenshot(id, 'mobile', result.mobileScreenshot);

      const current = getLocalExtraction(id) || initialRecord;
      const extraPatch = options?.onCompleteSummary ? options.onCompleteSummary(result.tokens) : {};
      saveLocalExtraction({
        ...current,
        status: 'done',
        step: 'Completed',
        progress: 100,
        title: result.tokens.meta.title || current.title,
        tokens: result.tokens,
        markdown: result.markdown,
        figma: result.figma,
        icons: result.icons,
        signed_screenshot_url: desktopUrl,
        mobile_screenshot_url: mobileUrl,
        live_preview: undefined,
        pages_scanned: result.tokens.meta.pagesScanned.length,
        error: null,
        ...extraPatch,
      });
      pruneStaleLocalExtractions();
    } catch (err) {
      console.error(`[DirectExtraction] Failed for ${url}:`, err);
      const current = getLocalExtraction(id) || initialRecord;
      const rawMsg = err instanceof Error ? err.message : '';
      const errorMsg = /page crashed|target closed|has been closed/i.test(rawMsg)
        ? 'The target website overloaded the headless browser renderer.'
        : rawMsg || 'Extraction failed: the website refused connection or timed out.';
      saveLocalExtraction({
        ...current,
        status: 'failed',
        step: 'Extraction failed',
        progress: 100,
        error: errorMsg,
      });
    } finally {
      if (timer) clearTimeout(timer);
      release();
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
    tokens: result.tokens,
    markdown: result.markdown,
    figma: result.figma,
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
      const summary = `Re-scan diff: +${added}/-${removed} colors, ${deltaStr}`;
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
