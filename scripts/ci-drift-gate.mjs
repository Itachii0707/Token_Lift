#!/usr/bin/env node
/**
 * TokenLift CI design drift gate.
 * Extracts a URL, compares against a pinned baseline, checks off-token rendered values,
 * and exits 1 when drift exceeds the configured threshold.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  checkOffTokens,
  computeDriftScore,
  generateDeveloperExports,
  runExtractionPipeline,
} from '../packages/extractor/dist/index.js';

process.env.FREE_LLM_ENABLED = 'false';

function parseArgs(argv) {
  const flags = new Map();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      flags.set(argv[i].slice(2), argv[++i] ?? '');
    }
  }
  return flags;
}

function renderHtml(report, offTokens) {
  const rows = report.changes
    .map(
      (c) =>
        `<tr><td>${c.category}</td><td>${c.token}</td><td>${c.kind}</td><td>${c.before ?? '—'}</td><td>${c.after ?? '—'}</td></tr>`
    )
    .join('\n');
  const offRows = offTokens
    .map((o) => `<tr><td>${o.hex}</td><td>${o.nearestHex ?? '—'}</td><td>${o.deltaE ?? '—'}</td></tr>`)
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>TokenLift Drift Report</title>
<style>body{font-family:system-ui,sans-serif;margin:2rem;color:#171614;background:#faf9f5}table{border-collapse:collapse;width:100%;font-family:ui-monospace,monospace;font-size:12px}td,th{border:1px solid #d6d3cd;padding:6px;text-align:left}h1{font-family:Georgia,serif}</style>
</head><body><h1>TokenLift Drift Report — ${report.score}/100</h1>
<p>${report.changes.length} token changes across ${Object.keys(report.summary).length} categories.</p>
<h2>Changes</h2><table><thead><tr><th>Category</th><th>Token</th><th>Kind</th><th>Before</th><th>After</th></tr></thead><tbody>${rows}</tbody></table>
${offTokens.length ? `<h2>Off-Token Rendered Values (${offTokens.length})</h2><table><thead><tr><th>Rendered</th><th>Nearest</th><th>ΔE</th></tr></thead><tbody>${offRows}</tbody></table>` : ''}
</body></html>`;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const url = flags.get('url');
  assert.ok(url, '--url is required');

  const maxDrift = Number(flags.get('max-drift') ?? '0');
  const maxOffToken = Number(flags.get('max-off-token') ?? '0');
  const baselinePath = flags.get('baseline');
  const tokensPath = flags.get('tokens');

  const { tokens } = await runExtractionPipeline(
    url,
    ['desktop'],
    undefined,
    Number(flags.get('crawl') ?? '4'),
    { browserOptions: { sitemap: flags.has('sitemap'), slow: flags.has('slow') } }
  );

  let report = { score: 0, changes: [], summary: {} };
  if (baselinePath) {
    try {
      const baseline = JSON.parse(await fs.readFile(baselinePath, 'utf8'));
      report = computeDriftScore(baseline, tokens);
    } catch (err) {
      if (!flags.has('approve') || (err && err.code !== 'ENOENT')) {
        throw err;
      }
    }
  }
  const offTokens = tokensPath
    ? checkOffTokens(tokens, JSON.parse(await fs.readFile(tokensPath, 'utf8')))
    : [];

  if (flags.has('approve') && baselinePath) {
    await fs.mkdir(path.dirname(baselinePath), { recursive: true });
    await fs.writeFile(baselinePath, JSON.stringify(tokens, null, 2), 'utf8');
  }
  if (flags.has('save')) {
    await fs.mkdir(path.dirname(flags.get('save')), { recursive: true });
    await fs.writeFile(flags.get('save'), JSON.stringify(tokens, null, 2), 'utf8');
  }
  if (flags.has('html')) {
    await fs.mkdir(path.dirname(flags.get('html')), { recursive: true });
    await fs.writeFile(flags.get('html'), renderHtml(report, offTokens), 'utf8');
  }

  const summary = {
    url: tokens.meta.finalUrl,
    captureTier: tokens.meta.captureTier,
    driftScore: report.score,
    changes: report.changes.length,
    summary: report.summary,
    offTokenCount: offTokens.length,
    passed: report.score <= maxDrift && offTokens.length <= maxOffToken,
  };
  if (flags.has('json-only')) {
    process.stdout.write(`${JSON.stringify({ ...summary, changes: report.changes, offTokens }, null, 2)}\n`);
  } else {
    process.stdout.write(
      `TokenLift drift: ${report.score}/100 (${report.changes.length} changes) · off-token: ${offTokens.length} · ${summary.passed ? 'PASS' : 'FAIL'}\n`
    );
    for (const c of report.changes) {
      process.stdout.write(`  [${c.category}] ${c.token}: ${c.before ?? '—'} -> ${c.after ?? '—'}\n`);
    }
  }

  if (!summary.passed) process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`TokenLift drift gate error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
