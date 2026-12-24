import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type { LocalExtractionRecord } from './extractions-store';

interface SqliteDbLike {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Array<Record<string, unknown>>;
  };
}

let cachedDb: SqliteDbLike | null | undefined;

export function getDbPath(): string {
  const configured = process.env.TOKENLIFT_DATA_DIR?.trim();
  const dataDir =
    configured
      ? path.resolve(configured)
      : process.env.VERCEL
        ? path.join(os.tmpdir(), 'tokenlift-data')
        : path.resolve(process.cwd(), '.data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'tokenlift.db');
}

export function getSqliteDb(): SqliteDbLike | null {
  return getDb();
}

function getDb(): SqliteDbLike | null {
  if (cachedDb !== undefined) return cachedDb;
  try {
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as { DatabaseSync: new (p: string) => SqliteDbLike };
    const db = new mod.DatabaseSync(getDbPath());
    // Durability + multi-process safety: WAL lets the web server and worker read while
    // writing, and busy_timeout avoids immediate SQLITE_BUSY failures under contention.
    try {
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
      db.exec('PRAGMA busy_timeout = 5000;');
    } catch {
      // PRAGMA support can be unavailable on exotic SQLite builds; safe to continue.
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS extractions (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT,
        status TEXT NOT NULL,
        step TEXT NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        user_id TEXT,
        is_public INTEGER NOT NULL DEFAULT 0,
        pages_scanned INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        email TEXT PRIMARY KEY,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        extraction_id TEXT NOT NULL,
        url TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        next_run_at TEXT NOT NULL,
        last_run_at TEXT,
        max_pages INTEGER,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS webhooks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        url TEXT NOT NULL,
        events_json TEXT NOT NULL,
        secret TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id TEXT PRIMARY KEY,
        webhook_id TEXT NOT NULL,
        event TEXT NOT NULL,
        url TEXT NOT NULL,
        status TEXT NOT NULL,
        status_code INTEGER,
        error TEXT,
        delivered_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_extractions_created_at ON extractions(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_extractions_user_created_at ON extractions(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_extractions_status_updated_at ON extractions(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_schedules_due ON schedules(enabled, next_run_at);
      CREATE INDEX IF NOT EXISTS idx_webhooks_user ON webhooks(user_id, active);
      CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_delivered ON webhook_deliveries(delivered_at DESC);
    `);
    cachedDb = db;
    return db;
  } catch {
    cachedDb = null;
    return null;
  }
}

export function isSqliteActive(): boolean {
  return getDb() !== null;
}

export function upsertToSqlite(record: LocalExtractionRecord): void {
  const db = getDb();
  if (!db) return;
  try {
    const stmt = db.prepare(`
      INSERT INTO extractions (
        id, url, title, status, step, progress, error, user_id,
        is_public, pages_scanned, created_at, updated_at, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        url = excluded.url,
        title = excluded.title,
        status = excluded.status,
        step = excluded.step,
        progress = excluded.progress,
        error = excluded.error,
        user_id = excluded.user_id,
        is_public = excluded.is_public,
        pages_scanned = excluded.pages_scanned,
        updated_at = excluded.updated_at,
        payload_json = excluded.payload_json
    `);
    stmt.run(
      record.id,
      record.url,
      record.title ?? null,
      record.status,
      record.step,
      record.progress,
      record.error ?? null,
      record.user_id ?? 'usr_demo_studio',
      record.is_public ? 1 : 0,
      record.pages_scanned ?? record.tokens?.meta.pagesScanned.length ?? 1,
      record.created_at,
      record.updated_at,
      JSON.stringify(record)
    );
  } catch {
    // Graceful no-op; JSON disk cache acts as secondary store
  }
}

export function getFromSqlite(id: string): LocalExtractionRecord | null {
  const db = getDb();
  if (!db) return null;
  try {
    const row = db.prepare('SELECT payload_json FROM extractions WHERE id = ?').get(id);
    if (!row || typeof row.payload_json !== 'string') return null;
    return JSON.parse(row.payload_json) as LocalExtractionRecord;
  } catch {
    return null;
  }
}

export function readAllFromSqlite(): LocalExtractionRecord[] {
  const db = getDb();
  if (!db) return [];
  try {
    const rows = db.prepare('SELECT payload_json FROM extractions ORDER BY created_at DESC').all();
    const out: LocalExtractionRecord[] = [];
    for (const row of rows) {
      if (typeof row.payload_json === 'string') {
        try {
          out.push(JSON.parse(row.payload_json) as LocalExtractionRecord);
        } catch {
          // Ignore malformed row
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function deleteFromSqlite(id: string): void {
  const db = getDb();
  if (!db) return;
  try {
    db.prepare('DELETE FROM extractions WHERE id = ?').run(id);
  } catch {
    // Graceful no-op
  }
}

export interface LocalUserRow {
  email: string;
  id: string;
  name: string;
  password_hash: string;
  created_at: string;
}

export function findLocalUserByEmail(email: string): LocalUserRow | null {
  const db = getDb();
  if (!db) return null;
  try {
    const row = db
      .prepare('SELECT email, id, name, password_hash, created_at FROM users WHERE email = ?')
      .get(email.toLowerCase());
    if (!row || typeof row.email !== 'string') return null;
    return row as unknown as LocalUserRow;
  } catch {
    return null;
  }
}

export function createLocalUser(user: {
  email: string;
  id: string;
  name: string;
  passwordHash: string;
}): boolean {
  const db = getDb();
  if (!db) return false;
  try {
    db.prepare(
      'INSERT INTO users (email, id, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.email.toLowerCase(), user.id, user.name, user.passwordHash, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}
