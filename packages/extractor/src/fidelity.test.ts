import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { exceedsHtmlDepthLimit, maxHtmlDepth } from './html-guard.js';
import { computeImageSimilarity, computeScreenshotMatch } from './screenshot-match.js';
import { buildVisualAudit } from './visual-audit.js';
import type { TokensPayload } from './types.js';
import { ViewportKindSchema } from './types.js';

function solidPng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = pixel(x, y);
      png.data[idx] = r;
      png.data[idx + 1] = g;
      png.data[idx + 2] = b;
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

describe('screenshot palette match', () => {
  it('reports 100% when every pixel matches a captured token', () => {
    const buffer = solidPng(20, 20, () => [255, 0, 0]);
    const result = computeScreenshotMatch(buffer, ['#ff0000']);
    expect(result).not.toBeNull();
    expect(result!.matchPct).toBe(100);
    expect(result!.samples).toBeGreaterThan(0);
  });

  it('reports ~50% when half the pixels match no token', () => {
    const buffer = solidPng(20, 20, (x) => (x < 10 ? [255, 0, 0] : [0, 0, 255]));
    const result = computeScreenshotMatch(buffer, ['#ff0000']);
    expect(result).not.toBeNull();
    expect(result!.matchPct).toBeGreaterThanOrEqual(45);
    expect(result!.matchPct).toBeLessThanOrEqual(55);
  });

  it('returns null for invalid buffers and empty token lists', () => {
    expect(computeScreenshotMatch(Buffer.from('not-a-png'), ['#ff0000'])).toBeNull();
    const buffer = solidPng(4, 4, () => [0, 0, 0]);
    expect(computeScreenshotMatch(buffer, [])).toBeNull();
  });
});

describe('image similarity + tablet viewport', () => {
  it('scores identical images 100 and half-different images ~50', () => {
    const red = solidPng(20, 20, () => [255, 0, 0]);
    const halfBlue = solidPng(20, 20, (x) => (x < 10 ? [255, 0, 0] : [0, 0, 255]));
    expect(computeImageSimilarity(red, red)).toBe(100);
    const half = computeImageSimilarity(red, halfBlue);
    expect(half).not.toBeNull();
    expect(half!).toBeGreaterThanOrEqual(45);
    expect(half!).toBeLessThanOrEqual(55);
  });

  it('returns null for dimension mismatch', () => {
    const a = solidPng(10, 10, () => [0, 0, 0]);
    const b = solidPng(20, 10, () => [0, 0, 0]);
    expect(computeImageSimilarity(a, b)).toBeNull();
  });

  it('accepts tablet as a viewport kind', () => {
    expect(ViewportKindSchema.parse('tablet')).toBe('tablet');
    expect(() => ViewportKindSchema.parse('watch')).toThrow();
  });
});

describe('fidelity metrics in visual audit', () => {
  const stubTokens = {
    meta: { captureTier: 'rich' },
    colors: [],
    gradients: [],
    images: [],
    layout: { shadows: [] },
    motion: { keyframes: [], interactions: [], componentAnimations: [] },
    components: [],
  } as unknown as TokensPayload;

  it('surfaces text/layout coverage fields and notes when provided', () => {
    const audit = buildVisualAudit(stubTokens, true, null, {
      textCoveragePct: 42.5,
      textVisibleWords: 1000,
      textCapturedWords: 425,
      layoutCoveragePct: 80,
      sectionsDetected: 5,
      sectionsCaptured: 4,
    });
    expect(audit.textCoveragePct).toBe(42.5);
    expect(audit.layoutCoveragePct).toBe(80);
    expect(audit.notes.some((n) => n.includes('Text coverage: 42.5%'))).toBe(true);
    expect(audit.notes.some((n) => n.includes('Layout coverage: 80%'))).toBe(true);
  });

  it('omits fidelity fields when not provided (static/manual captures)', () => {
    const audit = buildVisualAudit(stubTokens, false, null, null);
    expect(audit.textCoveragePct).toBeUndefined();
    expect(audit.layoutCoveragePct).toBeUndefined();
  });
});

describe('html depth guard', () => {
  it('measures nesting depth and flags pathological markup', () => {
    expect(maxHtmlDepth('<div><p>hi</p></div>')).toBe(2);
    expect(maxHtmlDepth('<div><br><img src="x"></div>')).toBe(1);
    const deep = `<div>${'<span>'.repeat(600)}x${'</span>'.repeat(600)}</div>`;
    expect(exceedsHtmlDepthLimit(deep)).toBe(true);
    expect(exceedsHtmlDepthLimit('<div><p>ok</p></div>')).toBe(false);
  });
});
