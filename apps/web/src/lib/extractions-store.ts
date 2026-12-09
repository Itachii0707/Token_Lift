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

/**
 * Executes direct Playwright extraction in-process with concurrency queuing and hard timeout protection.
 */
export async function runDirectExtraction(
  id: string,
  url: string,
  viewports: ViewportKind[] = ['desktop'],
  userId = 'usr_demo_studio'
): Promise<void> {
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
    title: url.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    signed_screenshot_url: null,
    tokens: null,
    markdown: null,
    figma: null,
    icons: [],
    is_public: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    user_id: userId,
    versions: [
      {
        id: `v-init-${id}`,
        version_number: 'v1.0.0',
        change_summary: 'Canonical multi-page baseline extraction',
        created_at: new Date().toISOString(),
      },
    ],
  };

  saveLocalExtraction(initialRecord);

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
          async (step, progress) => {
            const current = getLocalExtraction(id) || initialRecord;
            saveLocalExtraction({
              ...current,
              status: 'running',
              step,
              progress,
            });
          },
          2 // Scan landing page + 1 deep link for speedy live response
        ),
        timeoutPromise,
      ]);

      let screenshotUrl: string | null = null;
      if (result.desktopScreenshot) {
        screenshotUrl = `data:image/png;base64,${result.desktopScreenshot.toString('base64')}`;
      }

      const current = getLocalExtraction(id) || initialRecord;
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
        signed_screenshot_url: screenshotUrl,
        pages_scanned: result.tokens.meta.pagesScanned.length,
        error: null,
      });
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
