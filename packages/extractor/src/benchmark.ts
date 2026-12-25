/**
 * Benchmark helpers for the real-site fidelity corpus (scripts/benchmark-sites.mjs).
 * Pure functions only — the script owns extraction and I/O.
 */

export interface BenchmarkSiteResult {
  site: string;
  url: string;
  category: string;
  status: 'ok' | 'error';
  error?: string;
  durationMs?: number;
  paletteMatchPct?: number | null;
  previewSimilarityPct?: number | null;
  textCoveragePct?: number | null;
  layoutCoveragePct?: number | null;
  colors?: number;
}

export interface BenchmarkRegression {
  site: string;
  metric: 'paletteMatchPct' | 'previewSimilarityPct';
  baseline: number;
  current: number;
  dropPts: number;
}

export function medianOf(values: number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

/** Flags per-site palette/preview drops greater than `thresholdPts` vs baseline. */
export function findBenchmarkRegressions(
  baseline: BenchmarkSiteResult[],
  current: BenchmarkSiteResult[],
  thresholdPts = 5
): BenchmarkRegression[] {
  const bySite = new Map(baseline.map((r) => [r.site, r]));
  const regressions: BenchmarkRegression[] = [];
  for (const result of current) {
    const base = bySite.get(result.site);
    if (!base || result.status !== 'ok' || base.status !== 'ok') continue;
    for (const metric of ['paletteMatchPct', 'previewSimilarityPct'] as const) {
      const b = base[metric];
      const c = result[metric];
      if (b == null || c == null) continue;
      const drop = Math.round((b - c) * 10) / 10;
      if (drop > thresholdPts) {
        regressions.push({ site: result.site, metric, baseline: b, current: c, dropPts: drop });
      }
    }
  }
  return regressions;
}

export function medianPaletteMatch(results: BenchmarkSiteResult[]): number | null {
  return medianOf(
    results
      .filter((r) => r.status === 'ok' && r.paletteMatchPct != null)
      .map((r) => r.paletteMatchPct as number)
  );
}
