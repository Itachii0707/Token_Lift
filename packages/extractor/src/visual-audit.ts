import type { TokensPayload } from './types.js';

export interface VisualAuditGap {
  category: 'gradient' | 'imagery' | 'motion' | 'shadow' | 'typography' | 'component';
  detail: string;
  recommendation: string;
}

export interface VisualAuditResult {
  /** Fraction of checked visual signals that are corroborated by extracted tokens. */
  coveragePct: number;
  gaps: VisualAuditGap[];
  notes: string[];
  /** Screenshot palette fidelity (% sampled pixels within ΔE≤8 of a captured token). */
  screenshotMatchPct?: number;
  screenshotSamples?: number;
  /** Re-render preview similarity (% sampled pixels within ΔE≤8 of the original screenshot). */
  previewSimilarityPct?: number;
  /** % of visible page words represented in captured typography samples. */
  textCoveragePct?: number;
  textVisibleWords?: number;
  textCapturedWords?: number;
  /** % of detected sectioning elements captured as section snapshots. */
  layoutCoveragePct?: number;
}

/**
 * Cross-checks vision/screenshot observations against measured tokens and reports
 * visual signals that the DOM pass did not capture (gradients, imagery, glass, motion).
 */
export function buildVisualAudit(
  tokens: TokensPayload,
  screenshotAvailable = false,
  screenshotMatch?: { matchPct: number; samples: number; previewSimilarityPct?: number } | null,
  fidelity?: {
    textCoveragePct: number;
    textVisibleWords: number;
    textCapturedWords: number;
    layoutCoveragePct?: number;
    sectionsDetected?: number;
    sectionsCaptured?: number;
  } | null
): VisualAuditResult {
  const gaps: VisualAuditGap[] = [];
  const notes: string[] = [];
  const visionText = tokens.vision
    ? [
        tokens.vision.layoutSummary,
        tokens.vision.visualStyle,
        tokens.vision.imageryAndIllustration,
        ...tokens.vision.rebuildTips,
      ]
        .join(' ')
        .toLowerCase()
    : '';

  if (!visionText) {
    notes.push('No vision analysis available for visual cross-check.');
  }
  if (!screenshotAvailable) {
    notes.push('No screenshot was captured; visual parity could not be verified.');
  }
  if (tokens.meta.captureTier === 'static' || tokens.meta.captureTier === 'manual') {
    notes.push('Declared-CSS capture only; rendered pixels and states were not inspected.');
  }

  let checks = 0;
  let corroborated = 0;

  if (/gradient/.test(visionText)) {
    checks++;
    if (tokens.gradients.length > 0) corroborated++;
    else {
      gaps.push({
        category: 'gradient',
        detail: 'Vision analysis mentions gradients but no gradient tokens were captured.',
        recommendation: 'Inspect background-image declarations on hero/button elements or re-run in rich browser mode.',
      });
    }
  }
  if (/image|photo|illustration|texture|media/.test(visionText)) {
    checks++;
    if (tokens.images.length > 0) corroborated++;
    else {
      gaps.push({
        category: 'imagery',
        detail: 'Vision analysis mentions imagery or illustration but no image metrics were captured.',
        recommendation: 'Review media placement and aspect ratios manually; canvas/WebGL imagery is not readable via DOM styles.',
      });
    }
  }
  if (/shadow|elevation|depth/.test(visionText)) {
    checks++;
    if (tokens.layout.shadows.length > 0) corroborated++;
    else {
      gaps.push({
        category: 'shadow',
        detail: 'Visual style references elevation/shadows but no box-shadow tokens were found.',
        recommendation: 'Check for filter: drop-shadow() or image-based elevation not exposed as box-shadow.',
      });
    }
  }
  if (/glass|blur|translucen/.test(visionText)) {
    checks++;
    if (tokens.layout.backdropFilters.length > 0) corroborated++;
    else {
      gaps.push({
        category: 'shadow',
        detail: 'Visual style references glass/blur but no backdrop-filter tokens were found.',
        recommendation: 'Inspect semi-transparent overlays and backdrop-filter declarations.',
      });
    }
  }
  if (/motion|kinetic|animat|scroll/.test(visionText)) {
    checks++;
    if (tokens.motion.keyframes.length > 0 || tokens.motion.interactions.length > 0 || (tokens.motion.componentAnimations?.length ?? 0) > 0) {
      corroborated++;
    } else {
      gaps.push({
        category: 'motion',
        detail: 'Vision analysis mentions motion but no keyframes, interactions, or active animations were captured.',
        recommendation: 'Re-run with rich browser mode and scroll/hover probes enabled.',
      });
    }
  }
  if (/hero|grid|card|section|column/.test(visionText)) {
    checks++;
    if (tokens.components.length > 0) corroborated++;
    else {
      gaps.push({
        category: 'component',
        detail: 'Vision analysis describes structural sections but no component blueprints were captured.',
        recommendation: 'Inspect section-level DOM snapshots or supply manual HTML.',
      });
    }
  }

  if (screenshotMatch) {
    notes.push(
      `Screenshot palette match: ${screenshotMatch.matchPct}% of ${screenshotMatch.samples} sampled pixels within ΔE≤8 of a captured token.`
    );
    if (screenshotMatch.previewSimilarityPct != null) {
      notes.push(
        `Preview similarity: ${screenshotMatch.previewSimilarityPct}% of sampled pixels match a token-built preview render.`
      );
    }
  }
  if (fidelity) {
    notes.push(
      `Text coverage: ${fidelity.textCoveragePct}% of visible page words captured (${fidelity.textCapturedWords}/${fidelity.textVisibleWords}).`
    );
    if (fidelity.layoutCoveragePct != null) {
      notes.push(
        `Layout coverage: ${fidelity.layoutCoveragePct}% of detected sections captured (${fidelity.sectionsCaptured ?? 0}/${fidelity.sectionsDetected ?? 0}).`
      );
    }
  }

  return {
    coveragePct: checks > 0 ? Math.round((corroborated / checks) * 100) : 100,
    gaps,
    notes,
    ...(screenshotMatch
      ? {
          screenshotMatchPct: screenshotMatch.matchPct,
          screenshotSamples: screenshotMatch.samples,
          ...(screenshotMatch.previewSimilarityPct != null
            ? { previewSimilarityPct: screenshotMatch.previewSimilarityPct }
            : {}),
        }
      : {}),
    ...(fidelity
      ? {
          textCoveragePct: fidelity.textCoveragePct,
          textVisibleWords: fidelity.textVisibleWords,
          textCapturedWords: fidelity.textCapturedWords,
          ...(fidelity.layoutCoveragePct != null
            ? { layoutCoveragePct: fidelity.layoutCoveragePct }
            : {}),
        }
      : {}),
  };
}
