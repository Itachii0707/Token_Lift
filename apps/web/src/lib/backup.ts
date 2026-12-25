import { createHash, createHmac } from 'node:crypto';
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

export interface S3BackupConfig {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Custom endpoint for S3-compatible stores (e.g. Cloudflare R2 or Railway Buckets). */
  endpoint?: string;
  /** Use virtual-host style URLs (`https://<bucket>.<endpoint-host>/<key>`). */
  virtualHost?: boolean;
}

export function getS3BackupConfig(env: NodeJS.ProcessEnv = process.env): S3BackupConfig | null {
  const bucket = env.BACKUP_S3_BUCKET?.trim();
  const accessKeyId = env.BACKUP_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.BACKUP_S3_SECRET_ACCESS_KEY?.trim();
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  const endpoint = env.BACKUP_S3_ENDPOINT?.trim() || undefined;
  const urlStyle = env.BACKUP_S3_URL_STYLE?.trim().toLowerCase();
  const virtualHost =
    urlStyle === 'virtual-host' ||
    (urlStyle !== 'path' && Boolean(endpoint && /storageapi\.dev$/i.test(new URL(endpoint).hostname)));
  return {
    bucket,
    region: env.BACKUP_S3_REGION?.trim() || 'auto',
    accessKeyId,
    secretAccessKey,
    endpoint,
    virtualHost,
  };
}

function hmacHex(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/**
 * Builds a SigV4-signed PUT request for an S3-compatible bucket (AWS S3 or R2).
 * Pure/deterministic for a given date so it can be unit-tested with a mock fetch.
 */
export function buildSignedS3Put(input: {
  config: S3BackupConfig;
  key: string;
  body: Buffer;
  date?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, key, body } = input;
  const date = input.date ?? new Date();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash('sha256').update(body).digest('hex');
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  const endpointHost = config.endpoint ? new URL(config.endpoint).host : null;
  const useVirtualHost = !config.endpoint || Boolean(config.virtualHost);
  const host = endpointHost
    ? useVirtualHost
      ? `${config.bucket}.${endpointHost}`
      : endpointHost
    : `${config.bucket}.s3.${config.region}.amazonaws.com`;
  const canonicalUri =
    endpointHost && !useVirtualHost ? `/${config.bucket}/${encodedKey}` : `/${encodedKey}`;
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
  const kDate = hmacHex(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacHex(kDate, config.region);
  const kService = hmacHex(kRegion, 's3');
  const kSigning = hmacHex(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const url =
    endpointHost && !useVirtualHost
      ? `${config.endpoint!.replace(/\/$/, '')}/${config.bucket}/${encodedKey}`
      : `https://${host}/${encodedKey}`;
  return {
    url,
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.byteLength),
    },
  };
}

export interface UploadResult {
  status: 'uploaded' | 'skipped' | 'failed';
  key?: string;
  error?: string;
}

/** Uploads a local snapshot to the configured S3-compatible bucket, if any. */
export async function uploadBackupToS3(
  localPath: string,
  fetchImpl: typeof fetch = fetch
): Promise<UploadResult> {
  const config = getS3BackupConfig();
  if (!config) return { status: 'skipped' };
  try {
    const body = fs.readFileSync(localPath);
    const key = `backups/${path.basename(localPath)}`;
    const signed = buildSignedS3Put({ config, key, body });
    const res = await fetchImpl(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      return { status: 'failed', key, error: `Backup upload responded HTTP ${res.status}` };
    }
    return { status: 'uploaded', key };
  } catch (err) {
    return { status: 'failed', error: err instanceof Error ? err.message : 'Backup upload failed.' };
  }
}
