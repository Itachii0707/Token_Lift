#!/usr/bin/env node
/**
 * Phase 0 accuracy report: runs deterministic fixtures through the built extractor
 * and prints observed/estimated ratios, determinism, and WCAG grounding.
 * Requires `npm run build --workspace=@tokenlift/extractor` first.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runManualHtmlPipeline,
  buildWcagAudit,
  clusterColors,
  computeDriftScore,
  generateDeveloperExports,
} from '../packages/extractor/dist/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(root, 'packages/extractor/test');

// Minimal TS fixture reader: strip types via simple evaluation of exported object literals.
import fs from 'node:fs';
const fixtureSource = fs.readFileSync(path.join(fixturesDir, 'fixtures.ts'), 'utf8');
const withoutTypes = fixtureSource.replace(/^export const /gm, 'const ');
const exportedNames = Array.from(fixtureSource.matchAll(/export const (\w+)/g), (m) => m[1]);
const fixtures = new Function(`${withoutTypes}\nreturn { ${exportedNames.join(', ')} };`)();

const origFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('offline-accuracy-report'); };

const cases = [
  ['css-vars', fixtures.CSS_VARS_FIXTURE, false],
  ['utility-bloat', fixtures.UTILITY_BLOAT_FIXTURE, false],
  ['alpha-overlap', fixtures.ALPHA_OVERLAP_FIXTURE, false],
  ['gradient-dark', fixtures.GRADIENT_DARK_FIXTURE, false],
  // Modern color functions resolve to computed hexes rather than literal hex strings.
  ['modern-css', fixtures.MODERN_CSS_FIXTURE, true],
  ['drift-home', fixtures.MULTI_PAGE_DRIFT_FIXTURE.home, false],
  ['drift-pricing', fixtures.MULTI_PAGE_DRIFT_FIXTURE.pricing, false],
];

let allPass = true;
const rows = [];
try {
  for (const [name, fixture, computedColorFunctions] of cases) {
    const first = await runManualHtmlPipeline(fixture.url, fixture.html, fixture.css);
    const second = await runManualHtmlPipeline(fixture.url, fixture.html, fixture.css);
    const strip = (t) => ({ ...t, meta: { ...t.meta, extractedAt: 'fixed' } });
    const deterministic = JSON.stringify(strip(first.tokens)) === JSON.stringify(strip(second.tokens));

    const declared = new Set((fixture.html.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((h) => h.toLowerCase()));
    const observed = computedColorFunctions
      ? first.tokens.colors.filter((c) => Boolean(c.evidence?.cssProperty)).length
      : first.tokens.colors.filter((c) => declared.has(c.hex)).length;
    const observedPct = first.tokens.colors.length ? Math.round((observed / first.tokens.colors.length) * 100) : 100;
    const audit = first.tokens.wcagAudit ?? buildWcagAudit(first.tokens.colors, first.tokens.contrastSamples);
    const designMdLint = generateDeveloperExports(first.tokens).designMdLint;
    const selfDrift = computeDriftScore(first.tokens, second.tokens).score;
    const pass =
      deterministic &&
      observedPct === 100 &&
      first.tokens.meta.evidenceVersion === 2 &&
      designMdLint.passed &&
      selfDrift === 0;
    allPass = allPass && pass;
    rows.push({
      fixture: name,
      colors: first.tokens.colors.length,
      observed: `${observedPct}%`,
      type: first.tokens.fonts.scale.length,
      spacing: first.tokens.layout.spacing.length,
      wcagPairs: audit.pairs.length,
      estimated: audit.estimatedPairsCount ?? 0,
      designMdLint: `${designMdLint.score}/100`,
      grounded: designMdLint.passed ? 'yes' : 'NO',
      selfDrift,
      deterministic: deterministic ? 'yes' : 'NO',
      result: pass ? 'PASS' : 'FAIL',
    });
  }
} finally {
  globalThis.fetch = origFetch;
}

console.table(rows);
const summary = {
  fixtures: rows.length,
  passed: rows.filter((r) => r.result === 'PASS').length,
  deterministic: rows.every((r) => r.deterministic === 'yes'),
  allObservedColors: rows.every((r) => r.observed === '100%'),
  status: rows.every((r) => r.result === 'PASS') ? 'pass' : 'fail',
  allDesignMdGrounded: rows.every((r) => r.grounded === 'yes'),
  allSelfDriftZero: rows.every((r) => r.selfDrift === 0),
};
console.log('Accuracy summary:', summary);
assert.equal(allPass, true, 'Accuracy invariants failed — see table above');
console.log('VERDICT: PASS');
