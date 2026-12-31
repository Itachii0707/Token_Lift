#!/usr/bin/env node
/**
 * Weekly Supabase usage check for Tokenlift's free-tier headroom.
 *
 * Reports extraction row counts (total + by status) and total bytes stored in
 * the `screenshots` bucket (in-process extraction now syncs screenshots there).
 * Warns past SUPABASE_STORAGE_WARN_MB (default 400) and fails past
 * SUPABASE_STORAGE_FAIL_MB (default 900; free storage is 1 GB).
 *
 * Required env: SUPABASE_SERVICE_ROLE_KEY (NEXT_PUBLIC_SUPABASE_URL optional,
 * defaults to the hosted project). Run locally or via
 * .github/workflows/weekly-supabase-check.yml (needs the service-role secret).
 * Summary is also appended to $GITHUB_STEP_SUMMARY when present.
 */
import fs from 'node:fs';

const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://zjwusmotkwzbopvuyeym.supabase.co'
).replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_WARN_MB = Number(process.env.SUPABASE_STORAGE_WARN_MB || 400);
const STORAGE_FAIL_MB = Number(process.env.SUPABASE_STORAGE_FAIL_MB || 900);
const MAX_FOLDERS = 500;
const MAX_OBJECTS = 5000;

if (!SERVICE_KEY) {
  console.error('SUPABASE_SERVICE_ROLE_KEY is required (set it in env or GitHub secrets).');
  process.exit(2);
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
};

async function countRows(query) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/extractions?select=id&${query}`, {
    headers: { ...headers, Prefer: 'count=exact', Range: '0-0' },
  });
  if (!res.ok) throw new Error(`count query failed: HTTP ${res.status}`);
  const range = res.headers.get('content-range') ?? '';
  const total = Number(range.split('/')[1] ?? NaN);
  return Number.isFinite(total) ? total : 0;
}

async function listFolder(prefix) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/screenshots`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ prefix, limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }),
  });
  if (!res.ok) throw new Error(`storage list failed at "${prefix || '/'}": HTTP ${res.status}`);
  return res.json();
}

async function measureStorage() {
  let bytes = 0;
  let objects = 0;
  let foldersVisited = 0;
  let truncated = false;
  const paths = [];
  const queue = [''];
  while (queue.length > 0) {
    if (foldersVisited >= MAX_FOLDERS || objects >= MAX_OBJECTS) {
      truncated = true;
      break;
    }
    const prefix = queue.shift();
    foldersVisited += 1;
    const items = await listFolder(prefix);
    for (const item of items) {
      if (item.id === null) {
        queue.push(prefix + item.name + '/');
      } else {
        objects += 1;
        const size = Number(item.metadata?.size ?? 0);
        bytes += size;
        paths.push({ path: prefix + item.name, size });
      }
      if (objects >= MAX_OBJECTS) break;
    }
  }
  return { bytes, objects, truncated, paths };
}

const lines = [];
const note = (s) => {
  lines.push(s);
  console.log(s);
};

note(`Supabase usage check — ${SUPABASE_URL}`);
const [total, done, failed, running] = await Promise.all([
  countRows(''),
  countRows('status=eq.done'),
  countRows('status=eq.failed'),
  countRows('status=eq.running'),
]);
note(`Extractions: total=${total} done=${done} failed=${failed} running=${running}`);

const storage = await measureStorage();
const storageMb = Math.round((storage.bytes / (1024 * 1024)) * 10) / 10;
note(
  `Screenshots bucket: ${storage.objects} objects, ${storageMb} MB` +
    (storage.truncated ? ' (traversal capped — usage may be higher)' : '')
);

// Orphans: storage objects whose extraction row no longer exists (deleted
// users/rows cascade in the DB, but storage objects are not cascaded).
try {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/extractions?select=id&limit=5000`, { headers });
  if (res.ok) {
    const rows = await res.json();
    const ids = new Set(rows.map((r) => r.id));
    const orphans = storage.paths.filter((p) => !ids.has(p.path.split('/')[1]));
    const orphanMb = Math.round((orphans.reduce((s, p) => s + p.size, 0) / (1024 * 1024)) * 10) / 10;
    note(`Orphaned storage objects (extraction deleted): ${orphans.length} (${orphanMb} MB)`);
  }
} catch {
  note('Orphaned storage objects: check unavailable');
}

let verdict = 'PASS';
if (storageMb > STORAGE_FAIL_MB) verdict = 'FAIL';
else if (storageMb > STORAGE_WARN_MB || total > 5000) verdict = 'WARN';
note(
  `Thresholds: warn >${STORAGE_WARN_MB} MB storage or >5000 rows; fail >${STORAGE_FAIL_MB} MB (free storage 1 GB) → ${verdict}`
);

const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  const md = [
    '## Supabase usage check',
    '',
    ...lines.map((l) => `- ${l}`),
    '',
    `**Verdict: ${verdict}**`,
    '',
  ].join('\n');
  fs.appendFileSync(summaryPath, md);
}

process.exit(verdict === 'FAIL' ? 1 : 0);
