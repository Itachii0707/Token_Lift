import { converter, formatHex, formatHsl, parse } from 'culori';
import type { ColorRole, ColorToken } from './types.js';

const toOklch = converter('oklch');

export interface RawColorSample {
  raw: string;
  context: 'background' | 'text' | 'border' | 'accent' | 'svg';
  weight?: number;
  sourcePage?: string;
}

export interface NormalizedColor {
  hex: string;
  hsl: string;
  oklch: string;
  l: number;
  c: number;
  h: number;
  alpha: number;
}

function round(n: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

/**
 * Converts any valid CSS color string to normalized HEX, HSL, and OKLCH representations.
 * Returns null for transparent or unparseable values.
 */
export function normalizeColor(raw: string): NormalizedColor | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none' || trimmed === 'inherit' || trimmed === 'currentcolor') {
    return null;
  }

  const parsed = parse(trimmed);
  if (!parsed) return null;

  const alpha = parsed.alpha ?? 1;
  if (alpha < 0.05) return null;

  const opaque = { ...parsed, alpha: 1 };
  const hex = formatHex(opaque)?.toLowerCase();
  const hsl = formatHsl(opaque);
  const ok = toOklch(opaque);
  if (!hex || !hsl || !ok) return null;

  const l = round(ok.l ?? 0, 3);
  const c = round(ok.c ?? 0, 3);
  const h = round(ok.h ?? 0, 1);

  return {
    hex,
    hsl,
    oklch: `oklch(${l} ${c} ${Number.isFinite(h) ? h : 0})`,
    l,
    c,
    h: Number.isFinite(h) ? h : 0,
    alpha: round(alpha, 2),
  };
}

/**
 * Perceptual distance in OKLCH space so near-identical shades cluster cleanly.
 */
export function oklchDistance(a: NormalizedColor, b: NormalizedColor): number {
  const dl = a.l - b.l;
  const ha = (a.h * Math.PI) / 180;
  const hb = (b.h * Math.PI) / 180;
  const da = a.c * Math.cos(ha) - b.c * Math.cos(hb);
  const db = a.c * Math.sin(ha) - b.c * Math.sin(hb);
  return Math.sqrt(dl * dl + da * da + db * db);
}

interface ColorCluster {
  rep: NormalizedColor;
  usageCount: number;
  contextCounts: Record<string, number>;
  sourcePages: Set<string>;
}

/**
 * Deduplicates raw DOM/CSS color samples in OKLCH space and maps top colors to semantic roles.
 */
export function clusterColors(samples: RawColorSample[], maxColors = 18): ColorToken[] {
  const clusters: ColorCluster[] = [];

  for (const sample of samples) {
    const norm = normalizeColor(sample.raw);
    if (!norm) continue;

    const weight = sample.weight ?? 1;
    let matched: ColorCluster | undefined;
    for (const cluster of clusters) {
      if (oklchDistance(cluster.rep, norm) < 0.045) {
        matched = cluster;
        break;
      }
    }

    if (matched) {
      matched.usageCount += weight;
      matched.contextCounts[sample.context] = (matched.contextCounts[sample.context] ?? 0) + weight;
      if (sample.sourcePage) matched.sourcePages.add(sample.sourcePage);
    } else {
      clusters.push({
        rep: norm,
        usageCount: weight,
        contextCounts: { [sample.context]: weight },
        sourcePages: new Set(sample.sourcePage ? [sample.sourcePage] : []),
      });
    }
  }

  clusters.sort((a, b) => b.usageCount - a.usageCount);

  const assignedRoles = new Set<ColorRole>();
  const tokens: ColorToken[] = [];

  const pickRole = (c: ColorCluster): { role: ColorRole; name: string } => {
    const { l, c: chroma, h } = c.rep;
    const bgScore = c.contextCounts.background ?? 0;
    const textScore = c.contextCounts.text ?? 0;
    const borderScore = c.contextCounts.border ?? 0;
    const accentScore = (c.contextCounts.accent ?? 0) + (c.contextCounts.svg ?? 0);

    // Primary & secondary surfaces (very light or very dark backgrounds with low chroma)
    if (bgScore >= textScore && chroma < 0.05) {
      if (!assignedRoles.has('surface-primary')) {
        assignedRoles.add('surface-primary');
        return { role: 'surface-primary', name: 'surface-primary' };
      }
      if (!assignedRoles.has('surface-secondary')) {
        assignedRoles.add('surface-secondary');
        return { role: 'surface-secondary', name: 'surface-secondary' };
      }
      if (!assignedRoles.has('surface-elevated')) {
        assignedRoles.add('surface-elevated');
        return { role: 'surface-elevated', name: 'surface-elevated' };
      }
    }

    // Text roles
    if (textScore > bgScore && chroma < 0.06) {
      if (!assignedRoles.has('text-primary') && (l < 0.38 || l > 0.85)) {
        assignedRoles.add('text-primary');
        return { role: 'text-primary', name: 'text-primary' };
      }
      if (!assignedRoles.has('text-muted')) {
        assignedRoles.add('text-muted');
        return { role: 'text-muted', name: 'text-muted' };
      }
    }

    // Border subtle
    if (borderScore > 0 && chroma < 0.05 && !assignedRoles.has('border-subtle')) {
      assignedRoles.add('border-subtle');
      return { role: 'border-subtle', name: 'border-subtle' };
    }

    // High-chroma accents & status hues
    if (chroma >= 0.08 || accentScore > 0) {
      if (!assignedRoles.has('accent-primary')) {
        assignedRoles.add('accent-primary');
        return { role: 'accent-primary', name: 'accent-primary' };
      }
      if (!assignedRoles.has('accent-secondary') && chroma >= 0.07) {
        assignedRoles.add('accent-secondary');
        return { role: 'accent-secondary', name: 'accent-secondary' };
      }
      if (h >= 125 && h <= 170 && chroma >= 0.08 && !assignedRoles.has('status-success')) {
        assignedRoles.add('status-success');
        return { role: 'status-success', name: 'status-success' };
      }
      if (h >= 10 && h <= 45 && chroma >= 0.12 && !assignedRoles.has('status-error')) {
        assignedRoles.add('status-error');
        return { role: 'status-error', name: 'status-error' };
      }
      if (h >= 60 && h <= 105 && chroma >= 0.1 && !assignedRoles.has('status-warning')) {
        assignedRoles.add('status-warning');
        return { role: 'status-warning', name: 'status-warning' };
      }
    }

    return { role: 'palette', name: `palette-${tokens.length + 1}` };
  };

  for (const cluster of clusters.slice(0, maxColors)) {
    const { role, name } = pickRole(cluster);
    const contexts = Object.entries(cluster.contextCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);

    const pages = Array.from(cluster.sourcePages);
    const introducedOn = pages[0];
    const inheritedBy = pages.slice(1);
    tokens.push({
      name,
      role,
      hex: cluster.rep.hex,
      hsl: cluster.rep.hsl,
      oklch: cluster.rep.oklch,
      usageCount: Math.round(cluster.usageCount),
      contexts,
      ...(pages.length > 0
        ? {
            sourcePage: introducedOn,
            sourcePages: pages,
            provenance: { introducedOn, inheritedBy },
          }
        : {}),
    });
  }

  return tokens;
}
