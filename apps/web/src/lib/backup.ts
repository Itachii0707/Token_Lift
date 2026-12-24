import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { getDbPath } from './sqlite-store';

export interface BackupResult {
  status: 'created' | 'skipped' | 'failed';
  path?: string;
  error?: string;
}

/**
 * Consistent SQLite snapshot via `VACUUM INTO`, written next to the live DB
 * (`<data-dir>/backups/`) so it lands on the same persistent volume in Docker
 * deployments. Best-effort: callers (cron cleanup) report but never fail on it.
 */
export function backupSqliteNow(): BackupResult {
  try {
    const dbPath = getDbPath();
    if (!fs.existsSync(dbPath)) return { status: 'skipped' };
    const backupsDir = path.join(path.dirname(dbPath), 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(backupsDir, `tokenlift-${stamp}.db`);
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as {
      DatabaseSync: new (p: string, opts?: Record<string, unknown>) => {
        exec(sql: string): void;
        close?: () => void;
      };
    };
    const db = new mod.DatabaseSync(dbPath, { readOnly: true });
    try {
      db.exec(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
    } finally {
      db.close?.();
    }
    return { status: 'created', path: target };
  } catch (err) {
    return { status: 'failed', error: err instanceof Error ? err.message : 'Backup failed.' };
  }
}
