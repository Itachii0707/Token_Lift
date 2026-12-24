import { colorDifference, normalizeColor } from './color.js';
import type { TokensPayload } from './types.js';

export interface DriftChange {
  category: 'color' | 'typography' | 'spacing' | 'radius' | 'shadow' | 'wcag';
  token: string;
  kind: 'added' | 'removed' | 'changed';
  before?: string;
  after?: string;
}

export interface DriftReport {
  /** 0 = identical tokens, 100 = completely divergent. */
  score: number;
  changes: DriftChange[];
  summary: Record<string, number>;
}

const WEIGHTS: Record<DriftChange['category'], number> = {
  color: 3,
  typography: 2,
  spacing: 1.5,
  radius: 1,
  shadow: 1,
  wcag: 2,
};

function compareSets(
  category: DriftChange['category'],
  baseline: Map<string, string>,
  current: Map<string, string>,
  changes: DriftChange[]
): { changedWeight: number; totalWeight: number } {
  let changedWeight = 0;
  let totalWeight = 0;
  const keys = new Set([...baseline.keys(), ...current.keys()]);
  for (const key of keys) {
    const before = baseline.get(key);
    const after = current.get(key);
    const weight = WEIGHTS[category];
    totalWeight += weight;
    if (before === undefined) {
      changedWeight += weight;
      changes.push({ category, token: key, kind: 'added', after });
    } else if (after === undefined) {
      changedWeight += weight;
      changes.push({ category, token: key, kind: 'removed', before });
    } else if (before !== after) {
      changedWeight += weight;
      changes.push({ category, token: key, kind: 'changed', before, after });
    }
  }
  return { changedWeight, totalWeight };
}

/**
 * Computes a numeric 0–100 drift score and per-token change list between two extractions.
 */
export function computeDriftScore(baseline: TokensPayload, current: TokensPayload): DriftReport {
  const changes: DriftChange[] = [];
  let changedWeight = 0;
  let totalWeight = 0;

  const add = (
    category: DriftChange['category'],
    b: Map<string, string>,
    c: Map<string, string>
  ) => {
    const res = compareSets(category, b, c, changes);
    changedWeight += res.changedWeight;
    totalWeight += res.totalWeight;
  };

  add(
    'color',
    new Map(baseline.colors.map((x) => [`${x.role}:${x.name}`, `${x.hex}@${x.alpha ?? 1}`])),
    new Map(current.colors.map((x) => [`${x.role}:${x.name}`, `${x.hex}@${x.alpha ?? 1}`]))
  );
  add(
    'typography',
    new Map(baseline.fonts.scale.map((x) => [`${x.role}`, `${x.fontFamily}|${x.fontSizePx}|${x.fontWeight}|${x.lineHeight}`])),
    new Map(current.fonts.scale.map((x) => [`${x.role}`, `${x.fontFamily}|${x.fontSizePx}|${x.fontWeight}|${x.lineHeight}`]))
  );
  add(
    'spacing',
    new Map(baseline.layout.spacing.map((x) => [x.name, `${x.px}px`])),
    new Map(current.layout.spacing.map((x) => [x.name, `${x.px}px`]))
  );
  add(
    'radius',
    new Map(baseline.layout.radii.map((x) => [x.name, x.value])),
    new Map(current.layout.radii.map((x) => [x.name, x.value]))
  );
  add(
    'shadow',
    new Map(baseline.layout.shadows.map((x) => [x.name, x.value])),
    new Map(current.layout.shadows.map((x) => [x.name, x.value]))
  );

  const bScore = baseline.wcagAudit?.scorePct;
  const cScore = current.wcagAudit?.scorePct;
  if (bScore !== undefined || cScore !== undefined) {
    totalWeight += WEIGHTS.wcag;
    if (bScore !== cScore) {
      changedWeight += WEIGHTS.wcag;
      changes.push({
        category: 'wcag',
        token: 'scorePct',
        kind: bScore === undefined ? 'added' : cScore === undefined ? 'removed' : 'changed',
        before: bScore !== undefined ? String(bScore) : undefined,
        after: cScore !== undefined ? String(cScore) : undefined,
      });
    }
  }

  const summary: Record<string, number> = {};
  for (const change of changes) {
    summary[change.category] = (summary[change.category] ?? 0) + 1;
  }
  return {
    score: totalWeight > 0 ? Math.round((changedWeight / totalWeight) * 100) : 0,
    changes,
    summary,
  };
}

export interface OffTokenMatch {
  hex: string;
  nearestHex?: string;
  deltaE?: number;
}

/**
 * Checks rendered colors against an official DTCG token file and reports off-token values
 * with their nearest official color (CIEDE2000 ΔE).
 */
export function checkOffTokens(
  tokens: TokensPayload,
  official: Record<string, unknown>
): OffTokenMatch[] {
  const officialHexes = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    if (obj.$type === 'color') {
      const val = obj.$value;
      if (typeof val === 'string') officialHexes.add(val.toLowerCase());
      else if (val && typeof val === 'object') {
        const hex = (val as Record<string, unknown>).hex;
        if (typeof hex === 'string') officialHexes.add(hex.toLowerCase());
        else {
          const comps = (val as Record<string, unknown>).components;
          const space = (val as Record<string, unknown>).colorSpace;
          if (space === 'srgb' && Array.isArray(comps) && comps.length >= 3) {
            const toHex = (n: number) =>
              Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
            officialHexes.add(`#${toHex(Number(comps[0]))}${toHex(Number(comps[1]))}${toHex(Number(comps[2]))}`);
          }
        }
      }
    }
    Object.values(obj).forEach(walk);
  };
  walk(official);

  const refs = Array.from(officialHexes)
    .map((hex) => normalizeColor(hex))
    .filter((c): c is NonNullable<typeof c> => c !== null);
  const off: OffTokenMatch[] = [];
  for (const color of tokens.colors) {
    const rendered = normalizeColor(color.hex);
    if (!rendered) continue;
    if (officialHexes.has(color.hex.toLowerCase())) continue;
    let nearestHex: string | undefined;
    let best = Infinity;
    for (const ref of refs) {
      const d = colorDifference(rendered, ref);
      if (d < best) {
        best = d;
        nearestHex = ref.hex;
      }
    }
    off.push({ hex: color.hex, nearestHex, deltaE: Number.isFinite(best) ? Math.round(best * 100) / 100 : undefined });
  }
  return off;
}
