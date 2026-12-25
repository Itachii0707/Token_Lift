#!/usr/bin/env node
/**
 * Real-site fidelity benchmark (Phase 2 of FIDELITY_FRONTEND_PLAN.md).
 *
 * Extracts a fixed corpus of representative public sites (desktop only, 1 page)
 * and records palette-match %, preview similarity %, text/layout coverage.
 * Compares against benchmarks/baseline.json and flags regressions > 5pts.
 *
 * Usage:
 *   node scripts/benchmark-sites.mjs                     # report vs baseline (exit 0 unless --strict fails)
 *   node scripts/benchmark-sites.mjs --update-baseline   # rewrite benchmarks/baseline.json from this run
 *   node scripts/benchmark-sites.mjs --only stripe,docs  # substring filter (quick local runs)
 *   node scripts/benchmark-sites.mjs --strict            # exit 1 on regression or median palette < 80
 *
 * Requires the extractor dist build: npm run build --workspace=@tokenlift/extractor
 * Latest run results are always written to benchmarks/latest.json (gitignored).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findBenchmarkRegressions,
  medianPaletteMatch,
  runExtractionPipeline,
} from '../packages/extractor/dist/index.js';

process.env.FREE_LLM_ENABLED = 'false';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(root, 'benchmarks/baseline.json');
const latestPath = path.join(root, 'benchmarks/latest.json');

const SITES = [
  { site: 'example-com', url: 'https://example.com', category: 'calibration' },
  { site: 'stripe', url: 'https://stripe.com', category: 'marketing' },
  { site: 'vercel', url: 'https://vercel.com', category: 'saas' },
  { site: 'linear', url: 'https://linear.app', category: 'saas-app' },
  { site: 'nextjs-docs', url: 'https://nextjs.org/docs', category: 'docs' },
  { site: 'mdn-css', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS', category: 'reference' },
  { site: 'shopify', url: 'https://www.shopify.com', category: 'commerce' },
  { site: 'wikipedia', url: 'https://www.wikipedia.org', category: 'encyclopedia' },
];

const args = process.argv.slice(2);
const updateBaseline = args.includes('--update-baseline');
const strict = args.includes('--strict');
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean) : null;

const selected = only
  ? SITES.filter((s) => only.some((term) => s.site.includes(term) || s.category.includes(term) || s.url.includes(term)))
  : SITES;

function fmt(value) {
  return value == null ? '—' : String(value);
}

const results = [];
for (const site of selected) {
  const started = Date.now();
  try {
    console.log(`[benchmark] ${site.site} (${site.url}) …`);
    const { tokens } = await runExtractionPipeline(site.url, ['desktop'], undefined, 1);
    results.push({
      site: site.site,
      url: site.url,
      category: site.category,
      status: 'ok',
      durationMs: Date.now() - started,
      paletteMatchPct: tokens.visualAudit?.screenshotMatchPct ?? null,
      previewSimilarityPct: tokens.visualAudit?.previewSimilarityPct ?? null,
      textCoveragePct: tokens.visualAudit?.textCoveragePct ?? null,
      layoutCoveragePct: tokens.visualAudit?.layoutCoveragePct ?? null,
      colors: tokens.colors.length,
    });
  } catch (err) {
    results.push({
      site: site.site,
      url: site.url,
      category: site.category,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - started,
    });
  }
}

fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
fs.writeFileSync(latestPath, JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2));

let baseline = [];
if (fs.existsSync(baselinePath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    baseline = Array.isArray(parsed.results) ? parsed.results : [];
  } catch {
    baseline = [];
  }
}

const regressions = findBenchmarkRegressions(baseline, results, 5);
const median = medianPaletteMatch(results);

const rows = results.map((r) => ({
  site: r.site,
  status: r.status,
  palette: fmt(r.paletteMatchPct),
  preview: fmt(r.previewSimilarityPct),
  text: fmt(r.textCoveragePct),
  layout: fmt(r.layoutCoveragePct),
  colors: fmt(r.colors),
  ms: r.durationMs,
}));
console.table(rows);
console.log(`Median palette match: ${median ?? '—'} (threshold 80)`);
if (regressions.length > 0) {
  console.log(`⚠️ Regressions >5pts vs baseline (${regressions.length}):`);
  for (const r of regressions) {
    console.log(`  ${r.site} ${r.metric}: ${r.baseline} → ${r.current} (-${r.dropPts}pts)`);
  }
} else if (baseline.length > 0) {
  console.log('No regressions >5pts vs baseline.');
} else {
  console.log('No baseline yet — run with --update-baseline to record one.');
}

const summaryMd = [
  '### Real-site fidelity benchmark',
  '',
  `Median palette match: **${median ?? '—'}** (threshold 80) · sites ok: ${results.filter((r) => r.status === 'ok').length}/${results.length}`,
  regressions.length
    ? `\n⚠️ Regressions >5pts:\n${regressions.map((r) => `- ${r.site} ${r.metric}: ${r.baseline} → ${r.current}`).join('\n')}`
    : '\nNo regressions >5pts vs baseline.',
  '',
  '| site | status | palette % | preview % | text % | layout % | colors |',
  '|---|---|---|---|---|---|---|',
  ...results.map(
    (r) =>
      `| ${r.site} | ${r.status} | ${fmt(r.paletteMatchPct)} | ${fmt(r.previewSimilarityPct)} | ${fmt(r.textCoveragePct)} | ${fmt(r.layoutCoveragePct)} | ${fmt(r.colors)} |`
  ),
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summaryMd}\n`);
}

if (updateBaseline) {
  fs.writeFileSync(baselinePath, JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2));
  console.log(`Baseline written: ${baselinePath}`);
}

const failed = regressions.length > 0 || (median != null && median < 80);
if (strict && failed) {
  console.log('VERDICT: FAIL (--strict)');
  process.exit(1);
}
console.log('VERDICT: PASS (report mode)');
