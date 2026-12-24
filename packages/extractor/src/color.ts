import { converter, differenceCiede2000, formatHex, formatHsl, parse, type ColorObject } from 'culori';
import type { ColorRole, ColorToken, TokenEvidenceKind } from './types.js';

const toOklch = converter('oklch');
const toRgb = converter('rgb');
const ciede2000 = differenceCiede2000();

/** ΔE threshold below which two colors are treated as perceptually duplicate. */
export const NEAR_DUPLICATE_DELTA_E = 2.2;

export interface RawColorSample {
  raw: string;
  context: 'background' | 'text' | 'border' | 'accent' | 'svg';
  weight?: number;
  sourcePage?: string;
  selectorHint?: string;
  cssProperty?: string;
  evidenceKind?: TokenEvidenceKind;
  backdropHex?: string;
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
 * Alpha is preserved instead of being flattened to 1 so translucent surfaces and borders
 * never collapse into their opaque counterparts.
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

function asColor(norm: NormalizedColor): ColorObject {
  return { mode: 'rgb', ...(parse(norm.hex) ?? {}), alpha: norm.alpha };
}

/**
 * Simple alpha compositing: S over D, returning an opaque equivalent color.
 */
export function compositeOver(fg: NormalizedColor, bg: NormalizedColor): NormalizedColor {
  const s = toRgb(asColor(fg));
  const d = toRgb(asColor(bg));
  if (s?.r === undefined || s.g === undefined || s.b === undefined ||
      d?.r === undefined || d.g === undefined || d.b === undefined) {
    return { ...fg, alpha: 1 };
  }
  const sa = Math.min(1, Math.max(0, fg.alpha));
  const da = Math.min(1, Math.max(0, bg.alpha));
  const outAlpha = sa + da * (1 - sa);
  if (outAlpha <= 0) return { ...bg, alpha: 1 };
  const mix = (sc: number, dc: number) => (sc * sa + dc * da * (1 - sa)) / outAlpha;
  const composited = toOklch({
    mode: 'rgb',
    r: mix(s.r, d.r),
    g: mix(s.g, d.g),
    b: mix(s.b, d.b),
    alpha: 1,
  });
  const hex = formatHex(composited ?? asColor(bg))?.toLowerCase() ?? bg.hex;
  const norm = normalizeColor(hex);
  return norm ? { ...norm, alpha: 1 } : { ...fg, alpha: 1 };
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

/** CIEDE2000 ΔE with an alpha penalty so translucent shades stay distinct from opaque ink. */
export function colorDifference(a: NormalizedColor, b: NormalizedColor): number {
  return ciede2000(asColor(a), asColor(b)) + Math.abs(a.alpha - b.alpha) * 40;
}

interface ExactColorEntry {
  rep: NormalizedColor;
  usageCount: number;
  contextCounts: Record<string, number>;
  sourcePages: Set<string>;
  selectorHints: Set<string>;
  cssProperties: Set<string>;
  evidenceKinds: Set<TokenEvidenceKind>;
}

interface ColorCluster {
  rep: NormalizedColor;
  usageCount: number;
  contextCounts: Record<string, number>;
  sourcePages: Set<string>;
  selectorHints: Set<string>;
  cssProperties: Set<string>;
  evidenceKinds: Set<TokenEvidenceKind>;
}

function emptyCluster(rep: NormalizedColor): ColorCluster {
  return {
    rep,
    usageCount: 0,
    contextCounts: {},
    sourcePages: new Set(),
    selectorHints: new Set(),
    cssProperties: new Set(),
    evidenceKinds: new Set(),
  };
}

/**
 * Returns the dominant observed color as the cluster representative.
 * Averaging centroids would emit hex values that were never actually rendered.
 */
function centroidOf(entries: ExactColorEntry[]): NormalizedColor {
  return entries.reduce((best, entry) =>
    entry.usageCount > best.usageCount || (entry.usageCount === best.usageCount && entry.rep.hex < best.rep.hex)
      ? entry
      : best
  ).rep;
}

function mergeInto(target: ColorCluster, source: ColorCluster): void {
  if (source.usageCount > target.usageCount) target.rep = source.rep;
  target.usageCount += source.usageCount;
  for (const [k, v] of Object.entries(source.contextCounts)) {
    target.contextCounts[k] = (target.contextCounts[k] ?? 0) + v;
  }
  source.sourcePages.forEach((p) => target.sourcePages.add(p));
  source.selectorHints.forEach((s) => target.selectorHints.add(s));
  source.cssProperties.forEach((p) => target.cssProperties.add(p));
  source.evidenceKinds.forEach((e) => target.evidenceKinds.add(e));
}

/**
 * Deterministically clusters DOM/CSS color samples using weighted OKLab k-means++ seeding
 * and CIEDE2000 near-duplicate merging, then assigns evidence-scored semantic roles.
 */
export function clusterColors(samples: RawColorSample[], maxColors = 18): ColorToken[] {
  // 1. Aggregate exact (hex, alpha) keys deterministically.
  const exact = new Map<string, ExactColorEntry>();
  for (const sample of samples) {
    const norm = normalizeColor(sample.raw);
    if (!norm) continue;
    const key = `${norm.hex}@${norm.alpha}`;
    const weight = Math.max(0, sample.weight ?? 1);
    let entry = exact.get(key);
    if (!entry) {
      entry = {
        rep: norm,
        usageCount: 0,
        contextCounts: {},
        sourcePages: new Set(),
        selectorHints: new Set(),
        cssProperties: new Set(),
        evidenceKinds: new Set(),
      };
      exact.set(key, entry);
    }
    entry.usageCount += weight;
    entry.contextCounts[sample.context] = (entry.contextCounts[sample.context] ?? 0) + weight;
    if (sample.sourcePage) entry.sourcePages.add(sample.sourcePage);
    if (sample.selectorHint) entry.selectorHints.add(sample.selectorHint.toLowerCase());
    if (sample.cssProperty) entry.cssProperties.add(sample.cssProperty.toLowerCase());
    if (sample.evidenceKind) entry.evidenceKinds.add(sample.evidenceKind);
  }

  const sortedEntries = Array.from(exact.values()).sort(
    (a, b) => b.usageCount - a.usageCount || a.rep.hex.localeCompare(b.rep.hex) || a.rep.alpha - b.rep.alpha
  );
  if (sortedEntries.length === 0) return [];

  // 2. Deterministic farthest-point seeding in perceptual CIEDE2000 space.
  const seedLimit = Math.min(Math.max(maxColors, 6), sortedEntries.length);
  const seeds: ExactColorEntry[] = [sortedEntries[0]];
  while (seeds.length < seedLimit) {
    let best: ExactColorEntry | null = null;
    let bestScore = -1;
    for (const candidate of sortedEntries) {
      if (seeds.includes(candidate)) continue;
      const minDist = Math.min(...seeds.map((s) => colorDifference(candidate.rep, s.rep)));
      const score = minDist * Math.log1p(candidate.usageCount);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best || bestScore <= 0.01) break;
    seeds.push(best);
  }

  // 3. Weighted assignment + centroid refinement (2 iterations).
  let buckets = seeds.map((seed) => [seed]);
  for (let iter = 0; iter < 2; iter++) {
    const reps = buckets.map((bucket) => centroidOf(bucket));
    const next: ExactColorEntry[][] = reps.map(() => []);
    for (const entry of sortedEntries) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < reps.length; i++) {
        const dist = colorDifference(entry.rep, reps[i]);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      next[bestIdx].push(entry);
    }
    buckets = next.filter((b) => b.length > 0);
  }

  const clusters = buckets.map((bucket) => {
    const cluster = emptyCluster(centroidOf(bucket));
    for (const entry of bucket) {
      cluster.usageCount += entry.usageCount;
      for (const [k, v] of Object.entries(entry.contextCounts)) {
        cluster.contextCounts[k] = (cluster.contextCounts[k] ?? 0) + v;
      }
      entry.sourcePages.forEach((p) => cluster.sourcePages.add(p));
      entry.selectorHints.forEach((s) => cluster.selectorHints.add(s));
      entry.cssProperties.forEach((p) => cluster.cssProperties.add(p));
      entry.evidenceKinds.forEach((e) => cluster.evidenceKinds.add(e));
    }
    return cluster;
  });

  // 4. Merge perceptually duplicate clusters (CIEDE2000 ΔE < 2.2 and matching alpha).
  const merged: ColorCluster[] = [];
  for (const cluster of clusters.sort((a, b) => b.usageCount - a.usageCount || a.rep.hex.localeCompare(b.rep.hex))) {
    const duplicate = merged.find(
      (m) => colorDifference(m.rep, cluster.rep) < NEAR_DUPLICATE_DELTA_E && Math.abs(m.rep.alpha - cluster.rep.alpha) < 0.05
    );
    if (duplicate) mergeInto(duplicate, cluster);
    else merged.push(cluster);
  }

  merged.sort((a, b) => b.usageCount - a.usageCount || a.rep.hex.localeCompare(b.rep.hex));

  // 5. Evidence-scored semantic role assignment.
  const assignedRoles = new Set<ColorRole>();
  const tokens: ColorToken[] = [];
  const candidates: Array<{ cluster: ColorCluster; role: ColorRole; score: number; reason: string }> = [];

  const scoreRole = (c: ColorCluster, role: ColorRole): { score: number; reason: string } | null => {
    const { l, c: chroma } = c.rep;
    const bgScore = c.contextCounts.background ?? 0;
    const textScore = c.contextCounts.text ?? 0;
    const borderScore = c.contextCounts.border ?? 0;
    const accentScore = (c.contextCounts.accent ?? 0) + (c.contextCounts.svg ?? 0);
    const hints = Array.from(c.selectorHints);
    const vars = Array.from(c.cssProperties);

    const hasHint = (re: RegExp) => hints.some((h) => re.test(h)) || vars.some((v) => re.test(v));

    if (role === 'surface-primary' || role === 'surface-secondary' || role === 'surface-elevated') {
      if (chroma >= 0.06 || c.rep.alpha < 0.9) return null;
      let score = bgScore * 1.5;
      const reasons = [`${bgScore} background observations`];
      if (hasHint(/--(bg|background|surface|paper|canvas|card)/)) {
        score += 8;
        reasons.push('declared surface custom property');
      }
      if (l > 0.9 || l < 0.25) {
        score += 3;
        reasons.push('extreme lightness typical of a canvas');
      }
      if (role !== 'surface-primary') score -= 2;
      return score > 0 ? { score, reason: reasons.join(', ') } : null;
    }

    if (role === 'text-primary' || role === 'text-muted') {
      if (chroma >= 0.06 || c.rep.alpha < 0.9) return null;
      if (textScore <= 0 && !hasHint(/--(text|ink|fg|foreground|muted)/)) return null;
      let score = textScore * 1.4;
      const reasons = [`${textScore} text observations`];
      if (hasHint(/--(text|ink|fg|foreground)/)) {
        score += 7;
        reasons.push('declared text custom property');
      }
      if (role === 'text-primary' && (l < 0.38 || l > 0.85)) {
        score += 4;
        reasons.push('strong ink/luminance contrast');
      }
      if (role === 'text-muted' && l >= 0.38 && l <= 0.85) {
        score += 3;
        reasons.push('intermediate lightness for secondary copy');
      }
      return score > 0 ? { score, reason: reasons.join(', ') } : null;
    }

    if (role === 'border-subtle') {
      if (borderScore <= 0 || chroma >= 0.06) return null;
      let score = borderScore * 1.2;
      const reasons = [`${borderScore} border observations`];
      if (hasHint(/--(border|line|outline|stroke)/)) {
        score += 6;
        reasons.push('declared border custom property');
      }
      return { score, reason: reasons.join(', ') };
    }

    if (role === 'status-success' || role === 'status-warning' || role === 'status-error') {
      const hueRanges: Record<string, [number, number]> = {
        'status-success': [125, 170],
        'status-error': [10, 45],
        'status-warning': [60, 105],
      };
      const [minH, maxH] = hueRanges[role];
      if (chroma < 0.08 || c.rep.h < minH || c.rep.h > maxH) return null;
      const score = accentScore * 0.5 + (hasHint(/--(success|danger|error|warning|destructive)/) ? 8 : 0);
      return score > 0 ? { score, reason: `status hue band (${c.rep.h}°) with sufficient chroma` } : null;
    }

    if (role === 'accent-primary' || role === 'accent-secondary') {
      if (chroma < 0.06 && accentScore <= 0 && !hasHint(/--(accent|brand|primary|signal)/)) return null;
      let score = chroma * 40 + accentScore * 1.6;
      const reasons = [`chroma ${chroma}, ${accentScore} accent observations`];
      if (hasHint(/(logo|brand|cta|primary|button)/)) {
        score += 10;
        reasons.push('logo/brand/CTA context');
      }
      if (hasHint(/--(brand|accent|primary|signal)/)) {
        score += 8;
        reasons.push('declared brand custom property');
      }
      if (role === 'accent-secondary') score -= 3;
      return score > 0 ? { score, reason: reasons.join(', ') } : null;
    }

    return null;
  };

  const roleOrder: ColorRole[] = [
    'surface-primary',
    'text-primary',
    'accent-primary',
    'surface-secondary',
    'text-muted',
    'border-subtle',
    'accent-secondary',
    'surface-elevated',
    'status-success',
    'status-error',
    'status-warning',
  ];

  for (const role of roleOrder) {
    const scored = merged
      .map((cluster) => ({ cluster, role, ...scoreRole(cluster, role) }))
      .filter((x): x is { cluster: ColorCluster; role: ColorRole; score: number; reason: string } => x.score !== undefined)
      .sort((a, b) => b.score - a.score);
    if (scored[0]) candidates.push(scored[0]);
  }

  const accentCandidates = candidates
    .filter((c) => c.role === 'accent-primary' || c.role === 'accent-secondary')
    .sort((a, b) => b.score - a.score);
  const primaryAccent = accentCandidates[0];

  for (const cluster of merged.slice(0, maxColors)) {
    const best = candidates
      .filter((c) => c.cluster === cluster && !assignedRoles.has(c.role))
      .sort((a, b) => b.score - a.score)[0];
    const role: ColorRole = best ? best.role : 'palette';
    if (best) assignedRoles.add(role);

    const contexts = Object.entries(cluster.contextCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
    const pages = Array.from(cluster.sourcePages);
    const introducedOn = pages[0];
    const inheritedBy = pages.slice(1);
    const evidenceKind: TokenEvidenceKind = cluster.evidenceKinds.has('computed')
      ? 'computed'
      : cluster.evidenceKinds.has('css-declared')
        ? 'css-declared'
        : 'inferred';
    const confidence = best
      ? Math.min(0.99, Math.max(0.5, Math.round((best.score / (best.score + 4)) * 100) / 100))
      : 0.35;
    const reason = best?.reason ?? 'Observed without a strong semantic signal';

    const runnerUp =
      role === 'accent-primary' && primaryAccent && primaryAccent.cluster !== cluster
        ? { hex: primaryAccent.cluster.rep.hex, role: primaryAccent.role, reason: primaryAccent.reason }
        : undefined;

    tokens.push({
      name: tokens.some((t) => t.name === role) ? `palette-${tokens.length + 1}` : role === 'palette' ? `palette-${tokens.length + 1}` : role,
      role,
      hex: cluster.rep.hex,
      hsl: cluster.rep.hsl,
      oklch: cluster.rep.oklch,
      alpha: cluster.rep.alpha,
      usageCount: Math.round(cluster.usageCount),
      contexts,
      confidence,
      evidenceKind,
      evidence: {
        kind: evidenceKind,
        confidence,
        selector: Array.from(cluster.selectorHints)[0],
        cssProperty: Array.from(cluster.cssProperties)[0],
        reason,
      },
      ...(runnerUp ? { runnerUp } : {}),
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
