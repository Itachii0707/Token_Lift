import { describe, expect, it } from 'vitest';
import {
  findBenchmarkRegressions,
  medianOf,
  medianPaletteMatch,
  type BenchmarkSiteResult,
} from './benchmark.js';

function site(partial: Partial<BenchmarkSiteResult>): BenchmarkSiteResult {
  return {
    site: 'example',
    url: 'https://example.com',
    category: 'test',
    status: 'ok',
    ...partial,
  };
}

describe('benchmark helpers', () => {
  it('computes medians including the even-count average', () => {
    expect(medianOf([])).toBeNull();
    expect(medianOf([5])).toBe(5);
    expect(medianOf([1, 3, 2])).toBe(2);
    expect(medianOf([90, 80, 100, 70])).toBe(85);
    expect(medianOf([Number.NaN, 10])).toBe(10);
  });

  it('flags palette/preview drops over the threshold only', () => {
    const baseline = [site({ paletteMatchPct: 95, previewSimilarityPct: 90 })];
    const current = [site({ paletteMatchPct: 88, previewSimilarityPct: 89 })];
    const regressions = findBenchmarkRegressions(baseline, current);
    expect(regressions).toEqual([
      { site: 'example', metric: 'paletteMatchPct', baseline: 95, current: 88, dropPts: 7 },
    ]);
  });

  it('ignores errored/missing metrics and computes median palette match', () => {
    const baseline = [site({ paletteMatchPct: 95, previewSimilarityPct: 90 })];
    const current = [
      site({ status: 'error', error: 'timeout', paletteMatchPct: null, previewSimilarityPct: null }),
      site({ site: 'other', paletteMatchPct: 70, previewSimilarityPct: 60 }),
      site({ site: 'third', paletteMatchPct: 90, previewSimilarityPct: 80 }),
    ];
    expect(findBenchmarkRegressions(baseline, current)).toEqual([]);
    expect(medianPaletteMatch(current)).toBe(80);
    expect(medianPaletteMatch([])).toBeNull();
  });
});
