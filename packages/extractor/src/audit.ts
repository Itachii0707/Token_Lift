import { compositeOver, normalizeColor } from './color.js';
import type {
  ColorToken,
  ContrastPairSample,
  CssTelemetryStats,
  DesignFinding,
  MotionAuditSummary,
  RadiusToken,
  SpacingToken,
  TypographyToken,
  WcagAuditSummary,
  WcagContrastPair,
} from './types.js';

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3 || clean.length === 4
      ? clean
          .slice(0, 3)
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return null;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return null;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function relativeLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const lin = rgb.map((ch) => {
    const s = ch / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/**
 * Computes WCAG 2.2 contrast ratio (1..21) between two hex colors.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  if (lumA === null || lumB === null) return 1;
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

function makePair(
  id: string,
  label: string,
  fg: string,
  bg: string,
  options?: { state?: WcagContrastPair['state']; estimated?: boolean; selectorHint?: string }
): WcagContrastPair {
  const ratio = contrastRatio(fg, bg);
  const aaNormal = ratio >= 4.5;
  const aaaNormal = ratio >= 7.0;
  const aaLarge = ratio >= 3.0;
  return {
    id,
    pairLabel: label,
    foregroundHex: fg,
    backgroundHex: bg,
    ratio,
    aaNormal,
    aaaNormal,
    aaLarge,
    suggestion: aaNormal
      ? undefined
      : `Ratio ${ratio}:1 falls below WCAG 4.5:1 AA normal text. Darken or lighten foreground relative to ${bg}.`,
    ...(options?.state ? { state: options.state } : {}),
    ...(options?.estimated ? { estimated: true } : {}),
    ...(options?.selectorHint ? { selectorHint: options.selectorHint } : {}),
  };
}

function summarizePairs(pairs: WcagContrastPair[]): WcagAuditSummary {
  const passedCount = pairs.filter((p) => p.aaNormal).length;
  const totalChecked = pairs.length;
  const scorePct = totalChecked > 0 ? Math.round((passedCount / totalChecked) * 100) : 100;
  const measured = pairs.filter((p) => !p.estimated);
  const measuredPassed = measured.filter((p) => p.aaNormal).length;
  return {
    scorePct,
    passedCount,
    totalChecked,
    pairs,
    auditVersion: 2,
    measuredPairsCount: measured.length,
    estimatedPairsCount: pairs.length - measured.length,
    measuredScorePct:
      measured.length > 0 ? Math.round((measuredPassed / measured.length) * 100) : null,
  };
}

/**
 * Builds a WCAG 2.2 AA/AAA contrast audit. When real DOM contrast samples are supplied,
 * every pair comes from an actually rendered foreground/background combination (with
 * alpha flattened over its backdrop). Otherwise falls back to semantic role pairs that
 * are explicitly marked `estimated: true`.
 */
export function buildWcagAudit(
  colors: ColorToken[],
  samples?: ContrastPairSample[]
): WcagAuditSummary {
  if (samples && samples.length > 0) {
    const grouped = new Map<string, { sample: ContrastPairSample; count: number }>();
    for (const sample of samples) {
      const key = `${sample.foregroundHex}:${sample.backgroundHex}:${sample.foregroundAlpha}:${sample.backgroundAlpha}:${sample.state ?? 'default'}`;
      const prev = grouped.get(key);
      if (prev) prev.count += sample.count;
      else grouped.set(key, { sample, count: sample.count });
    }

    const pairs = Array.from(grouped.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 30)
      .map(({ sample, count }, idx) => {
        const bgNorm = normalizeColor(sample.backgroundHex);
        const fgNorm = normalizeColor(sample.foregroundHex);
        if (!bgNorm || !fgNorm) return null;
        const white = normalizeColor('#ffffff')!;
        const bg =
          sample.backgroundAlpha < 1
            ? compositeOver({ ...bgNorm, alpha: sample.backgroundAlpha }, white)
            : bgNorm;
        const fg =
          sample.foregroundAlpha < 1 ? compositeOver({ ...fgNorm, alpha: sample.foregroundAlpha }, bg) : fgNorm;
        const state = sample.state ?? 'default';
        const label = `${sample.context} (${fg.hex} / ${bg.hex})${state !== 'default' ? ` [${state}]` : ''}`;
        return makePair(`dom-${idx + 1}`, label, fg.hex, bg.hex, {
          state,
          selectorHint: sample.selectorHint,
        });
      })
      .filter((p): p is WcagContrastPair => p !== null);

    if (pairs.length > 0) return summarizePairs(pairs);
  }

  const findRole = (role: ColorToken['role']) => colors.find((c) => c.role === role)?.hex;
  const surface = findRole('surface-primary') ?? '#ffffff';
  const card = findRole('surface-secondary') ?? surface;
  const text = findRole('text-primary') ?? '#111111';
  const muted = findRole('text-muted') ?? text;
  const accent = findRole('accent-primary');

  const candidatePairs: Array<{ id: string; label: string; fg?: string; bg?: string }> = [
    { id: 'text-on-surface', label: 'Primary Text / Surface', fg: text, bg: surface },
    { id: 'muted-on-surface', label: 'Muted Text / Surface', fg: muted, bg: surface },
    { id: 'text-on-card', label: 'Primary Text / Card', fg: text, bg: card },
  ];

  if (accent) {
    candidatePairs.push({
      id: 'accent-on-surface',
      label: 'Accent / Surface',
      fg: accent,
      bg: surface,
    });
    const accentLum = relativeLuminance(accent) ?? 0.3;
    const buttonInk = accentLum > 0.35 ? text : surface;
    candidatePairs.push({
      id: 'button-ink-on-accent',
      label: 'Button Ink / Accent Fill',
      fg: buttonInk,
      bg: accent,
    });
  }

  const pairs: WcagContrastPair[] = candidatePairs
    .filter((p): p is { id: string; label: string; fg: string; bg: string } => Boolean(p.fg && p.bg))
    .map((p) => makePair(p.id, p.label, p.fg, p.bg, { estimated: true }));

  return summarizePairs(pairs);
}

function rgbDistance(hexA: string, hexB: string): number {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return 999;
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/**
 * Generates Dembrandt + Project Wallace quality findings & token hygiene warnings.
 */
export function buildDesignFindings(input: {
  colors: ColorToken[];
  spacing: SpacingToken[];
  radii: RadiusToken[];
  typeScale: TypographyToken[];
  baseGridPx: number;
  wcagAudit: WcagAuditSummary;
  cssStats?: CssTelemetryStats;
  motionAudit?: MotionAuditSummary;
}): DesignFinding[] {
  const findings: DesignFinding[] = [];

  for (const pair of input.wcagAudit.pairs.filter((p) => !p.estimated)) {
    if (!pair.aaNormal) {
      findings.push({
        id: `finding-wcag-${pair.id}`,
        category: 'contrast',
        severity: pair.aaLarge ? 'warning' : 'critical',
        title: `Low contrast: ${pair.pairLabel} (${pair.ratio}:1)`,
        detail: `${pair.foregroundHex} on ${pair.backgroundHex} fails WCAG 2.2 AA normal text (requires >= 4.5:1).`,
        recommendation: pair.suggestion || 'Increase luminance separation between foreground and background tokens.',
      });
    }
  }

  // Near-duplicate hex colors (excluding tiny palettes)
  for (let i = 0; i < Math.min(input.colors.length, 10); i++) {
    for (let j = i + 1; j < Math.min(input.colors.length, 10); j++) {
      const a = input.colors[i];
      const b = input.colors[j];
      if (a.hex.toLowerCase() === b.hex.toLowerCase()) continue;
      if (rgbDistance(a.hex, b.hex) < 18) {
        findings.push({
          id: `finding-dup-${i}-${j}`,
          category: 'color-duplicate',
          severity: 'info',
          title: `Near-duplicate colors (${a.hex} vs ${b.hex})`,
          detail: `${a.name} and ${b.name} are perceptually close and increase palette entropy.`,
          recommendation: `Consolidate to ${a.usageCount >= b.usageCount ? a.hex : b.hex} to keep the palette cohesive.`,
        });
        break;
      }
    }
  }

  // Off-scale spacing tokens
  const offScale = input.spacing.filter((s) => s.px > 0 && s.px % input.baseGridPx !== 0);
  if (offScale.length > 0) {
    findings.push({
      id: 'finding-spacing-drift',
      category: 'spacing-drift',
      severity: 'info',
      title: `Off-grid spacing values (${offScale.length})`,
      detail: `Values ${offScale.slice(0, 4).map((s) => `${s.px}px`).join(', ')} sit outside the ${input.baseGridPx}px rhythm.`,
      recommendation: `Snap padding/margin steps to multiples of ${input.baseGridPx}px in tokens.css.`,
    });
  }

  // Radius sprawl
  if (input.radii.length > 4) {
    findings.push({
      id: 'finding-radius-sprawl',
      category: 'radius-sprawl',
      severity: 'warning',
      title: `Border-radius sprawl (${input.radii.length} distinct radii)`,
      detail: `Observed ${input.radii.map((r) => r.value).join(', ')}.`,
      recommendation: 'Standardize components to 2–3 radius tiers (sm / md / pill).',
    });
  }

  // Motion layout thrashing
  if (input.motionAudit && input.motionAudit.layoutTriggeringCount > 0) {
    findings.push({
      id: 'finding-motion-perf',
      category: 'motion-perf',
      severity: 'warning',
      title: `${input.motionAudit.layoutTriggeringCount} layout/paint animations detected`,
      detail: 'Active animations mutate layout or paint properties instead of pure compositor transform/opacity.',
      recommendation: 'Migrate width/height/top/left animations to GPU-composited transform and opacity.',
    });
  }

  // Excessive !important declarations
  if (input.cssStats && input.cssStats.importantCount > 12) {
    findings.push({
      id: 'finding-css-important',
      category: 'css-bloat',
      severity: 'warning',
      title: `High !important specificity overrides (${input.cssStats.importantCount}x)`,
      detail: `${input.cssStats.importantCount} CSS declarations use !important across ${input.cssStats.totalRules} rules.`,
      recommendation: 'Replace specificity overrides with cascade layers (@layer) or scoped design tokens.',
    });
  }

  return findings;
}
