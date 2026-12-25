import { PNG } from 'pngjs';
import { colorDifference, normalizeColor, type NormalizedColor } from './color.js';

export interface ScreenshotMatchResult {
  /** Percentage (0–100, one decimal) of sampled opaque pixels within ΔE≤8 of a captured token. */
  matchPct: number;
  /** Number of sampled opaque pixels evaluated. */
  samples: number;
  /** Number of those pixels covered by a captured token. */
  covered: number;
}

const MATCH_DELTA_E = 8;
const MAX_SAMPLES = 6000;

/**
 * Palette fidelity of a rendered screenshot vs the extracted colour tokens:
 * what share of sampled screenshot pixels have a captured token within a
 * perceptually small CIEDE2000 distance? This is an honest palette proxy —
 * photos/textures/anti-aliasing legitimately lower it — not a pixel-perfect
 * visual similarity claim.
 */
export function computeScreenshotMatch(
  screenshot: Buffer,
  tokenHexes: string[]
): ScreenshotMatchResult | null {
  try {
    if (!screenshot?.length || tokenHexes.length === 0) return null;
    const tokens: NormalizedColor[] = tokenHexes
      .map((hex) => normalizeColor(hex))
      .filter((c): c is NormalizedColor => c !== null);
    if (tokens.length === 0) return null;

    const png = PNG.sync.read(Buffer.from(screenshot));
    const totalPixels = png.width * png.height;
    if (!totalPixels) return null;
    const step = Math.max(1, Math.floor(totalPixels / MAX_SAMPLES));

    let samples = 0;
    let covered = 0;
    for (let i = 0; i < totalPixels; i += step) {
      const offset = i * 4;
      const alpha = png.data[offset + 3];
      if (alpha < 10) continue;
      samples += 1;
      const hex = `#${png.data[offset].toString(16).padStart(2, '0')}${png.data[offset + 1]
        .toString(16)
        .padStart(2, '0')}${png.data[offset + 2].toString(16).padStart(2, '0')}`;
      const pixel = normalizeColor(hex);
      if (!pixel) continue;
      let best = Infinity;
      for (const token of tokens) {
        const d = colorDifference(pixel, token);
        if (d < best) best = d;
        if (best <= MATCH_DELTA_E) break;
      }
      if (best <= MATCH_DELTA_E) covered += 1;
    }
    if (samples === 0) return null;
    return {
      matchPct: Math.round((covered / samples) * 1000) / 10,
      samples,
      covered,
    };
  } catch {
    return null;
  }
}

/**
 * Pixel similarity between two same-dimension screenshots: percentage of
 * sampled pixel pairs within ΔE≤8. Used for preview-vs-original similarity.
 * Returns null when dimensions differ or either buffer is undecodable.
 */
export function computeImageSimilarity(a: Buffer, b: Buffer): number | null {
  try {
    if (!a?.length || !b?.length) return null;
    const pngA = PNG.sync.read(Buffer.from(a));
    const pngB = PNG.sync.read(Buffer.from(b));
    if (pngA.width !== pngB.width || pngA.height !== pngB.height) return null;
    const totalPixels = pngA.width * pngA.height;
    if (!totalPixels) return null;
    const step = Math.max(1, Math.floor(totalPixels / MAX_SAMPLES));
    let samples = 0;
    let covered = 0;
    for (let i = 0; i < totalPixels; i += step) {
      const offset = i * 4;
      if (pngA.data[offset + 3] < 10 || pngB.data[offset + 3] < 10) continue;
      samples += 1;
      const hexA = `#${pngA.data[offset].toString(16).padStart(2, '0')}${pngA.data[offset + 1]
        .toString(16)
        .padStart(2, '0')}${pngA.data[offset + 2].toString(16).padStart(2, '0')}`;
      const hexB = `#${pngB.data[offset].toString(16).padStart(2, '0')}${pngB.data[offset + 1]
        .toString(16)
        .padStart(2, '0')}${pngB.data[offset + 2].toString(16).padStart(2, '0')}`;
      const na = normalizeColor(hexA);
      const nb = normalizeColor(hexB);
      if (!na || !nb) continue;
      if (colorDifference(na, nb) <= MATCH_DELTA_E) covered += 1;
    }
    if (samples === 0) return null;
    return Math.round((covered / samples) * 1000) / 10;
  } catch {
    return null;
  }
}
