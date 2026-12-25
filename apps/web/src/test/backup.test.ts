import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const { DatabaseSync } = req('node:sqlite') as {
  DatabaseSync: new (
    p: string,
    opts?: Record<string, unknown>
  ) => { exec(sql: string): void; prepare(sql: string): { get(...args: unknown[]): unknown }; close?: () => void };
};

const originalDataDir = process.env.TOKENLIFT_DATA_DIR;
const tempDirs: string[] = [];

afterEach(() => {
  if (originalDataDir === undefined) delete process.env.TOKENLIFT_DATA_DIR;
  else process.env.TOKENLIFT_DATA_DIR = originalDataDir;
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  }
});

describe('backup snapshot + restore drill', () => {
  it('snapshots the live DB and the snapshot can be opened and read (restore)', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokenlift-backup-test-'));
    tempDirs.push(dataDir);
    process.env.TOKENLIFT_DATA_DIR = dataDir;

    const liveDb = new DatabaseSync(path.join(dataDir, 'tokenlift.db'));
    liveDb.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);');
    liveDb.prepare('INSERT INTO notes (body) VALUES (?)').get('restore-me');
    liveDb.close?.();

    const { backupSqliteNow } = await import('@/lib/backup');
    const result = backupSqliteNow();
    expect(result.status).toBe('created');
    expect(result.path).toBeTruthy();

    const restored = new DatabaseSync(result.path!, { readOnly: true });
    try {
      const row = restored.prepare('SELECT body FROM notes WHERE id = 1').get() as { body: string };
      expect(row.body).toBe('restore-me');
    } finally {
      restored.close?.();
    }
  });

  it('skips S3 upload when no bucket is configured', async () => {
    delete process.env.BACKUP_S3_BUCKET;
    delete process.env.BACKUP_S3_ACCESS_KEY_ID;
    delete process.env.BACKUP_S3_SECRET_ACCESS_KEY;
    const { uploadBackupToS3 } = await import('@/lib/backup');
    expect(await uploadBackupToS3('/does/not/exist.db')).toEqual({ status: 'skipped' });
  });

  it('builds a deterministic SigV4-signed PUT request', async () => {
    const { buildSignedS3Put } = await import('@/lib/backup');
    const body = Buffer.from('snapshot-bytes');
    const signed = buildSignedS3Put({
      config: {
        bucket: 'tokenlift-backups',
        region: 'auto',
        accessKeyId: 'AKIATEST',
        secretAccessKey: 'testsecret',
        endpoint: 'https://acct.r2.cloudflarestorage.com',
      },
      key: 'backups/tokenlift-2026-01-01.db',
      body,
      date: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(signed.url).toBe(
      'https://acct.r2.cloudflarestorage.com/tokenlift-backups/backups/tokenlift-2026-01-01.db'
    );
    expect(signed.headers['x-amz-content-sha256']).toBe(
      createHash('sha256').update(body).digest('hex')
    );
    expect(signed.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIATEST\/20260101\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
    expect(signed.headers['x-amz-date']).toBe('20260101T000000Z');
  });

  it('supports virtual-host style endpoints (Railway/Tigris S3)', async () => {
    const { buildSignedS3Put } = await import('@/lib/backup');
    const body = Buffer.from('snapshot-bytes');
    const signed = buildSignedS3Put({
      config: {
        bucket: 'tokenlift-backups-test',
        region: 'auto',
        accessKeyId: 'AKIATEST',
        secretAccessKey: 'testsecret',
        endpoint: 'https://t3.storageapi.dev',
        virtualHost: true,
      },
      key: 'backups/tokenlift-2026-01-01.db',
      body,
      date: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(signed.url).toBe(
      'https://tokenlift-backups-test.t3.storageapi.dev/backups/tokenlift-2026-01-01.db'
    );
  });
});
