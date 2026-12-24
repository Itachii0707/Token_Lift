#!/usr/bin/env node
/**
 * TokenLift local backup.
 *
 * - SQLite: consistent snapshot via `VACUUM INTO` (safe under WAL) into
 *   `.backups/tokenlift-<timestamp>.db`.
 * - Postgres (optional): when DATABASE_URL is set and `pg_dump` is available,
 *   also writes `.backups/postgres-<timestamp>.sql`. Missing pg_dump is a
 *   warning, not a failure, so local SQLite-only setups still get a backup.
 *
 * Usage: npm run backup
 * Restore (SQLite): stop the app, copy the backup over the live DB path.
 * Restore (Postgres): psql "$DATABASE_URL" < backup.sql
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupsDir = path.join(root, '.backups');
fs.mkdirSync(backupsDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outputs = [];

// SQLite snapshot (primary local store)
const dataDir = process.env.TOKENLIFT_DATA_DIR?.trim()
  ? path.resolve(process.env.TOKENLIFT_DATA_DIR)
  : path.join(root, 'apps/web/.data');
const dbPath = path.join(dataDir, 'tokenlift.db');
if (fs.existsSync(dbPath)) {
  const backupPath = path.join(backupsDir, `tokenlift-${stamp}.db`);
  const req = createRequire(import.meta.url);
  const { DatabaseSync } = req('node:sqlite');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`);
  } finally {
    db.close?.();
  }
  outputs.push(backupPath);
  console.log(`[backup] SQLite snapshot: ${backupPath}`);
} else {
  console.log(`[backup] No SQLite DB at ${dbPath}; skipping SQLite snapshot.`);
}

// Postgres dump (hosted Supabase/Postgres path), best-effort
if (process.env.DATABASE_URL?.trim()) {
  const dumpPath = path.join(backupsDir, `postgres-${stamp}.sql`);
  try {
    execFileSync('pg_dump', ['--dbname', process.env.DATABASE_URL, '--file', dumpPath], {
      stdio: 'inherit',
    });
    outputs.push(dumpPath);
    console.log(`[backup] Postgres dump: ${dumpPath}`);
  } catch (err) {
    console.warn(
      `[backup] pg_dump unavailable or failed (${err instanceof Error ? err.message : err}); skipping Postgres dump.`
    );
  }
}

if (outputs.length === 0) {
  console.error('[backup] Nothing was backed up. Start the app once to create storage, then re-run.');
  process.exit(1);
}
console.log(`[backup] Complete (${outputs.length} file${outputs.length === 1 ? '' : 's'}).`);
