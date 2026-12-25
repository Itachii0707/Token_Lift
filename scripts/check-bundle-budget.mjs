#!/usr/bin/env node
/**
 * Landing bundle budget check (Phase 8).
 *
 * Parses the Next.js build route table (e.g. captured via `npm run build | tee`)
 * and fails when the landing page (`/`) First Load JS exceeds the budget.
 *
 * Usage: node scripts/check-bundle-budget.mjs <build-output.txt> [budgetKB=400]
 */
import fs from 'node:fs';

const file = process.argv[2];
const budgetKb = Number(process.argv[3] ?? '400');
if (!file || !Number.isFinite(budgetKb)) {
  console.error('Usage: node scripts/check-bundle-budget.mjs <build-output.txt> [budgetKB=400]');
  process.exit(2);
}

const rawBuffer = fs.readFileSync(file);
// Build logs may be UTF-8 (CI bash tee) or UTF-16LE (PowerShell Tee-Object, no BOM).
// Try both decodings and keep whichever contains the route table.
const candidates = [rawBuffer.toString('utf8'), rawBuffer.toString('utf16le')];
const decoded =
  candidates.find((c) => /\/ [\d.]+ kB [\d.]+ kB/.test(c.replace(/\s+/g, ' '))) ?? candidates[0];
const text = decoded.replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ');
// Route table line for "/": "○ / <route-size> kB <first-load> kB"
// (fallback without the ○ glyph for logs captured in odd encodings).
const match =
  text.match(/○ \/ ([\d.]+) kB ([\d.]+) kB/) ?? text.match(/\/ ([\d.]+) kB ([\d.]+) kB/);
if (!match) {
  console.error('Could not find the "/" route in the build output — is this a full Next build log?');
  process.exit(1);
}

const routeKb = Number(match[1]);
const firstLoadKb = Number(match[2]);
console.log(`Landing route JS: ${routeKb} kB · First Load JS: ${firstLoadKb} kB (budget ${budgetKb} kB)`);
if (firstLoadKb > budgetKb) {
  console.log(`VERDICT: FAIL — first-load JS exceeds the ${budgetKb} kB budget by ${Math.round((firstLoadKb - budgetKb) * 10) / 10} kB`);
  process.exit(1);
}
console.log('VERDICT: PASS');
