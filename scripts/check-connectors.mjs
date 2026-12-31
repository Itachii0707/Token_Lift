#!/usr/bin/env node
/**
 * TokenLift connector doctor.
 *
 * Reports, per connector (Supabase, Postgres, Redis, S3 backups, Sentry, Vercel
 * runtime, app health), whether it is configured and — where a safe probe
 * exists — reachable. Secret *values* are never printed, only presence/length
 * classes. Reads process.env plus apps/web/.env.local (process env wins).
 *
 * Usage:
 *   npm run connectors:check
 *   npm run connectors:check -- --strict          # exit 1 if any required item is missing
 *   npm run connectors:check -- --url https://your-app.example  # also probe /api/health + /api/ready
 *
 * Exit codes: 0 = no FAIL (missing optional/required-for-prod are WARN),
 *             1 = a configured connector is malformed/unreachable, or --strict with missing required items.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const urlFlagIndex = args.indexOf('--url');
const appUrl = urlFlagIndex >= 0 ? args[urlFlagIndex + 1]?.replace(/\/$/, '') : null;

function loadDotEnvLocal() {
  const envLocal = path.join(root, 'apps/web/.env.local');
  const merged = { ...process.env };
  if (fs.existsSync(envLocal)) {
    for (const line of fs.readFileSync(envLocal, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      const [, key, rawValue] = match;
      if (merged[key]) continue;
      merged[key] = rawValue.replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return merged;
}

const env = loadDotEnvLocal();
const lines = [];
let failures = 0;
let missingRequired = 0;

function report(status, name, detail) {
  lines.push(`[${status}] ${name}: ${detail}`);
  if (status === 'FAIL') failures += 1;
  if (status === 'MISSING-REQUIRED') missingRequired += 1;
}

const present = (name) => Boolean(env[name]?.trim());
const isPlaceholder = (value) => !value || value.includes('your-') || value.includes('your_') || value === 'changeme';

async function probe(url, init = {}, timeoutMs = 6000) {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'unreachable' };
  }
}

// --- AUTH_SECRET ---------------------------------------------------------------
if (!present('AUTH_SECRET')) {
  report('MISSING-REQUIRED', 'AUTH_SECRET', 'not set (required ≥32 chars in production; generate: openssl rand -hex 32)');
} else if (env.AUTH_SECRET.trim().length < 32) {
  report('FAIL', 'AUTH_SECRET', `set but too short (${env.AUTH_SECRET.trim().length} chars, need ≥32)`);
} else {
  report('PASS', 'AUTH_SECRET', `set (${env.AUTH_SECRET.trim().length} chars)`);
}

// --- CRON_SECRET ---------------------------------------------------------------
report(
  present('CRON_SECRET') ? 'PASS' : 'WARN',
  'CRON_SECRET',
  present('CRON_SECRET') ? 'set — cron endpoints enabled' : 'not set — /api/cron/* returns 503 (fail-closed)'
);

// --- Supabase ------------------------------------------------------------------
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
const supabaseService = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const hasSupabase =
  Boolean(supabaseUrl && supabaseAnon && supabaseService) &&
  !isPlaceholder(supabaseUrl) &&
  !isPlaceholder(supabaseAnon);
if (!hasSupabase) {
  report(
    'MISSING-REQUIRED',
    'Supabase',
    'NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY missing or placeholder — app runs in local/SQLite open mode'
  );
} else {
  let parsedHost = 'invalid URL';
  try {
    parsedHost = new URL(supabaseUrl).host;
  } catch {
    report('FAIL', 'Supabase', 'NEXT_PUBLIC_SUPABASE_URL is not a valid URL');
  }
  if (parsedHost !== 'invalid URL') {
    const rest = await probe(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/`, {
      headers: { apikey: supabaseAnon, Authorization: `Bearer ${supabaseAnon}` },
    });
    if (rest.ok) {
      report('PASS', 'Supabase', `configured (host ${parsedHost}), REST reachable (HTTP ${rest.status})`);
    } else {
      report('FAIL', 'Supabase', `configured (host ${parsedHost}) but REST unreachable: ${rest.error}`);
    }
  }
}

// --- Postgres DATABASE_URL -------------------------------------------------------
if (!present('DATABASE_URL')) {
  report('WARN', 'DATABASE_URL', 'not set (optional when Supabase is configured; used for durable-storage check + pg_dump backups)');
} else {
  try {
    const protocol = new URL(env.DATABASE_URL.trim()).protocol;
    const ok = protocol === 'postgres:' || protocol === 'postgresql:';
    report(ok ? 'PASS' : 'FAIL', 'DATABASE_URL', ok ? `set (${protocol})` : `unexpected protocol ${protocol}`);
  } catch {
    report('FAIL', 'DATABASE_URL', 'set but not a valid URL');
  }
}

// --- Redis -----------------------------------------------------------------------
const redisUrl = env.REDIS_URL?.trim() ?? '';
if (!redisUrl) {
  report('WARN', 'Redis', 'REDIS_URL not set — in-process direct extraction + memory rate limits (worker requires Redis in production)');
} else if (!/^rediss?:\/\//i.test(redisUrl)) {
  report('FAIL', 'Redis', 'REDIS_URL must start with redis:// or rediss://');
} else {
  try {
    const { default: IORedis } = await import('ioredis');
    const client = new IORedis(redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 4000, lazyConnect: true });
    try {
      const pong = await Promise.race([
        client.ping(),
        new Promise((_resolve, reject) => setTimeout(() => reject(new Error('ping timeout')), 4000)),
      ]);
      report(pong === 'PONG' ? 'PASS' : 'FAIL', 'Redis', pong === 'PONG' ? 'configured and PING → PONG' : `unexpected ping reply: ${String(pong)}`);
    } finally {
      client.disconnect();
    }
  } catch (err) {
    report('FAIL', 'Redis', `configured but unreachable: ${err instanceof Error ? err.message : 'connection failed'}`);
  }
}
// --- Rate-limit Redis (optional, dedicated) ----------------------------------
const rateLimitRedisUrl = env.RATE_LIMIT_REDIS_URL?.trim() ?? '';
if (!rateLimitRedisUrl) {
  report(
    'WARN',
    'RATE_LIMIT_REDIS_URL',
    'not set — quotas are per-instance in-memory (set a free Upstash rediss:// URL for cross-instance quotas without a worker)'
  );
} else if (!/^rediss?:\/\//i.test(rateLimitRedisUrl)) {
  report('FAIL', 'RATE_LIMIT_REDIS_URL', 'must start with redis:// or rediss://');
} else {
  try {
    const { default: IORedis } = await import('ioredis');
    const client = new IORedis(rateLimitRedisUrl, { maxRetriesPerRequest: 1, connectTimeout: 4000, lazyConnect: true });
    try {
      const pong = await Promise.race([
        client.ping(),
        new Promise((_resolve, reject) => setTimeout(() => reject(new Error('ping timeout')), 4000)),
      ]);
      report(pong === 'PONG' ? 'PASS' : 'FAIL', 'RATE_LIMIT_REDIS_URL', pong === 'PONG' ? 'configured and PING → PONG' : `unexpected ping reply: ${String(pong)}`);
    } finally {
      client.disconnect();
    }
  } catch (err) {
    report('FAIL', 'RATE_LIMIT_REDIS_URL', `configured but unreachable: ${err instanceof Error ? err.message : 'connection failed'}`);
  }
}
report(
  env.STRICT_RATE_LIMIT === 'true' ? 'PASS' : 'WARN',
  'STRICT_RATE_LIMIT',
  env.STRICT_RATE_LIMIT === 'true' ? 'true — rate limits fail closed without Redis' : 'not true — set true in production once Redis is live'
);

// --- S3 backups ------------------------------------------------------------------
const s3Keys = ['BACKUP_S3_BUCKET', 'BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY'];
const missingS3 = s3Keys.filter((key) => !present(key));
report(
  missingS3.length === 0 ? 'PASS' : 'WARN',
  'S3 backups',
  missingS3.length === 0
    ? `bucket configured (${env.BACKUP_S3_BUCKET.trim()}, region ${env.BACKUP_S3_REGION?.trim() || 'auto'})`
    : `not configured (missing ${missingS3.join(', ')}) — local snapshots only`
);

// --- Sentry ----------------------------------------------------------------------
if (!present('SENTRY_DSN')) {
  report('WARN', 'Sentry', 'SENTRY_DSN not set — error reporting is console-only');
} else {
  try {
    const host = new URL(env.SENTRY_DSN.trim()).host;
    report('PASS', 'Sentry', `DSN configured (host ${host})`);
  } catch {
    report('FAIL', 'Sentry', 'SENTRY_DSN is not a valid URL');
  }
}

// --- Runtime platform --------------------------------------------------------------
report(
  'PASS',
  'Runtime',
  env.VERCEL
    ? `Vercel runtime detected (region ${env.VERCEL_REGION ?? 'unknown'}) — filesystem ephemeral, Supabase required for durable storage`
    : env.RENDER
      ? 'Render runtime detected — disk at TOKENLIFT_DATA_DIR must be persistent or use Supabase'
      : 'local/self-hosted runtime'
);

// --- App health probes (optional) ---------------------------------------------------
if (appUrl) {
  for (const route of ['/api/health', '/api/ready']) {
    const result = await probe(`${appUrl}${route}`);
    if (result.ok) {
      report(result.status < 400 ? 'PASS' : 'FAIL', `App ${route}`, `HTTP ${result.status}`);
    } else {
      report('FAIL', `App ${route}`, `unreachable: ${result.error}`);
    }
  }
}

console.log('TokenLift connector check');
console.log('-------------------------');
for (const line of lines) console.log(line);
const summary = `failures=${failures} missingRequired=${missingRequired}`;
console.log(`\n${summary}`);
if (failures > 0 || (strict && missingRequired > 0)) {
  console.log('VERDICT: FAIL');
  process.exit(1);
}
console.log('VERDICT: PASS (warnings allowed unless --strict)');
