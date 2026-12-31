import { buildDesignFindings, buildWcagAudit } from './audit.js';
import { extractBrandIdentity } from './brand.js';
import { buildVisualAudit } from './visual-audit.js';
import { classifyPageType } from './crawler.js';
import { generateDesignSystemMarkdown } from './exports/markdown.js';
import { generateDeveloperExports } from './exports/formats.js';
import {
  captureSiteWithPlaywright,
  runManualHtmlCapture,
  type BrowserCaptureOutput,
  type ProgressCallback,
} from './playwright-runner.js';
import { runSynthesisAndVision } from './synthesize.js';
import { computeScreenshotMatch } from './screenshot-match.js';
import type { BrowserExtractionOptions, SvgIcon, TokensPayload, ViewportKind } from './types.js';

export interface ExtractionPipelineResult {
  tokens: TokensPayload;
  markdown: string;
  icons: SvgIcon[];
  desktopScreenshot?: Buffer;
  tabletScreenshot?: Buffer;
  mobileScreenshot?: Buffer;
  scrollStoryboards?: Array<{ scrollY: number; screenshot: Buffer }>;
  canvasShots?: Array<{ label: string; width?: number; height?: number; screenshot: Buffer }>;
}

async function assemblePipelineResult(
  url: string,
  viewports: ViewportKind[],
  capture: BrowserCaptureOutput,
  onProgress?: ProgressCallback
): Promise<ExtractionPipelineResult> {
  await onProgress?.('Synthesizing design rules & screenshot analysis', 78);
  const { synthesis, vision } = await runSynthesisAndVision(capture);
  const wcagAudit = buildWcagAudit(capture.colors, capture.contrastSamples);
  const findings = buildDesignFindings({
    colors: capture.colors,
    spacing: capture.spacing,
    radii: capture.radii,
    typeScale: capture.typeScale,
    baseGridPx: capture.baseGridPx,
    wcagAudit,
    cssStats: capture.cssStats,
    motionAudit: capture.motionAudit,
  });

  const tokens: TokensPayload = {
    meta: {
      url,
      finalUrl: capture.finalUrl,
      title: capture.title,
      extractedAt: new Date().toISOString(),
      viewports,
      pagesScanned: capture.pagesScanned,
      stylesheetsLoaded: capture.stylesheetsLoaded,
      captureTier: capture.captureTier ?? 'rich',
      browserEngine: capture.browserEngine,
      locale: capture.locale,
      authoredVariables: Object.fromEntries(
        Object.entries(capture.cssVariables).filter(([, v]) =>
          /^(#|rgba?\(|hsla?\(|ok(?:lab|lch)\(|lab\(|lch\(|color\()/i.test(v.trim())
        )
      ),
      shadowRootsScanned: capture.cssStats?.shadowRootsScanned ?? 0,
      warnings: [
        ...((capture.cssStats?.shadowRootsScanned ?? 0) > 0
          ? [`Scanned ${capture.cssStats?.shadowRootsScanned} open shadow root(s).`]
          : []),
        ...(capture.captureTier === 'static' || capture.captureTier === 'manual'
          ? ['Static/manual capture: values are derived from declared CSS, not live computed styles; WCAG pairs are estimated.']
          : []),
        ...(capture.captureTier === 'safe-mode'
          ? ['Safe Mode capture: WebGL/media and interactive probes were disabled.']
          : []),
        ...(capture.cssCoveragePct != null && capture.cssCoveragePct < 15
          ? ['Low CSS coverage was observed; declared CSS may include unused rules.']
          : []),
      ],
      evidenceVersion: 2,
    },
    colors: capture.colors,
    gradients: capture.gradients,
    cssVariables: capture.cssVariables,
    cssVariableScopes: capture.cssVariableScopes,
    fonts: {
      families: capture.fontFamilies,
      fontFiles: capture.fontFiles,
      fontDescriptors: capture.fontDescriptors,
      scale: capture.typeScale,
      modularRatio: capture.modularRatio,
      h1ToBodyRatio: capture.modularRatio,
      loadedFamilies: capture.fontLoadedFamilies,
      fontStatuses: capture.fontStatuses,
      renderedFamilies: capture.renderedFonts,
    },
    layout: {
      baseGridPx: capture.baseGridPx,
      spacing: capture.spacing,
      containerMaxWidths: capture.containerMaxWidths,
      gridTemplates: capture.gridTemplates,
      breakpoints: capture.breakpoints,
      radii: capture.radii,
      shadows: capture.shadows,
      backdropFilters: capture.backdropFilters,
      zIndexLayers: capture.zIndexLayers,
    },
    motion: {
      easings: capture.easings,
      durations: capture.durations,
      keyframes: capture.keyframes,
      interactions: capture.interactions,
      scroll: capture.scroll,
      bars: capture.bars,
      textMotion: capture.textMotion,
      componentAnimations: capture.componentAnimations,
      computedAnimations: capture.computedAnimations,
      gsapTweens: capture.gsapTweens,
      jsAnimations: capture.jsAnimations,
      detectedLibraries: capture.detectedLibraries,
      motionAudit: capture.motionAudit,
    },
    components: capture.components,
    componentStateMatrix: capture.componentStateMatrix,
    sectionCopy: capture.sectionCopy,
    componentLibrary: capture.componentLibrary,
    wcagAudit,
    cssStats: capture.cssStats,
    findings,
    darkModeColors: capture.darkModeColors,
    pageSpecs: capture.pagesScanned.map((pageUrl) => {
      const pageColors = capture.colors.filter((c) =>
        c.sourcePages ? c.sourcePages.includes(pageUrl) : c.sourcePage === pageUrl
      );
      const pageTypeScale = capture.typeScale.filter((t) =>
        t.sourcePages ? t.sourcePages.includes(pageUrl) : t.sourcePage === pageUrl
      );
      const pageSpacing = capture.spacing.filter((s) =>
        s.sourcePages ? s.sourcePages.includes(pageUrl) : s.sourcePage === pageUrl
      );
      const pageComponents = capture.components.filter((b) =>
        b.sourcePages ? b.sourcePages.includes(pageUrl) : b.sourcePage === pageUrl
      );

      const uniqueTokens = [
        ...pageColors
          .filter(
            (c) =>
              (c.sourcePages?.length === 1 && c.sourcePages[0] === pageUrl) ||
              (c.sourcePage === pageUrl && !c.sourcePages)
          )
          .map((c) => `color:${c.name}`),
        ...pageTypeScale
          .filter(
            (t) =>
              (t.sourcePages?.length === 1 && t.sourcePages[0] === pageUrl) ||
              (t.sourcePage === pageUrl && !t.sourcePages)
          )
          .map((t) => `typography:${t.role}`),
      ];

      return {
        url: pageUrl,
        type: classifyPageType(pageUrl, capture.pageTitles?.[pageUrl] ?? capture.title),
        tokensCount: {
          colors: pageColors.length,
          typography: pageTypeScale.length,
          spacing: pageSpacing.length,
          components: pageComponents.length,
        },
        uniqueTokens,
        components: pageComponents,
      };
    }),
    responsiveMap: {
      viewports,
      overrides: capture.typeScale
        .filter(
          (t) =>
            (t.mobileFontSizePx && t.mobileFontSizePx !== t.fontSizePx) ||
            (t.tabletFontSizePx && t.tabletFontSizePx !== t.fontSizePx)
        )
        .map((t) => ({
          role: t.role,
          property: 'fontSize',
          desktop: `${t.fontSizePx}px`,
          mobile: `${t.mobileFontSizePx ?? t.fontSizePx}px`,
          ...(t.tabletFontSizePx ? { tablet: `${t.tabletFontSizePx}px` } : {}),
        })),
    },
    images: capture.images,
    formElements: capture.formElements,
    mediaInventory: capture.mediaInventory,
    framesScanned: capture.framesScanned,
    framesSkipped: capture.framesSkipped,
    vision,
    synthesis,
  };

  const matchSource = capture.desktopFullPageScreenshot ?? capture.desktopScreenshot;
  const baseMatch = matchSource
    ? computeScreenshotMatch(matchSource, tokens.colors.map((c) => c.hex))
    : null;
  const screenshotMatch =
    baseMatch || capture.previewSimilarityPct != null
      ? {
          matchPct: baseMatch?.matchPct ?? 0,
          samples: baseMatch?.samples ?? 0,
          previewSimilarityPct: capture.previewSimilarityPct,
        }
      : null;
  const fidelity =
    capture.textCoverage || capture.sectionCoverage
      ? {
          textCoveragePct:
            capture.textCoverage && capture.textCoverage.visibleWords > 0
              ? Math.round((capture.textCoverage.capturedWords / capture.textCoverage.visibleWords) * 1000) / 10
              : 0,
          textVisibleWords: capture.textCoverage?.visibleWords ?? 0,
          textCapturedWords: capture.textCoverage?.capturedWords ?? 0,
          layoutCoveragePct:
            capture.sectionCoverage && capture.sectionCoverage.detected > 0
              ? Math.round((capture.sectionCoverage.captured / capture.sectionCoverage.detected) * 100)
              : undefined,
          sectionsDetected: capture.sectionCoverage?.detected,
          sectionsCaptured: capture.sectionCoverage?.captured,
        }
      : null;
  tokens.visualAudit = buildVisualAudit(
    tokens,
    Boolean(capture.desktopScreenshot || capture.mobileScreenshot),
    screenshotMatch,
    fidelity
  );
  tokens.designMdLint = generateDeveloperExports(tokens).designMdLint;
  tokens.brand = extractBrandIdentity(capture.html ?? '', capture.finalUrl, tokens.colors);

  // Theme × viewport structured deltas from dark emulation and mobile typography.
  const darkByKey = new Map((capture.darkModeColors ?? []).map((c) => [`${c.role}:${c.name}`, c.hex]));
  const overrideByRole = new Map(
    (tokens.responsiveMap?.overrides ?? []).map((o) => [o.role, { desktop: o.desktop, mobile: o.mobile }])
  );
  const deltaKeys = new Set<string>([...darkByKey.keys(), ...overrideByRole.keys()]);
  const deltas = Array.from(deltaKeys).map((key) => {
    const light = tokens.colors.find((c) => `${c.role}:${c.name}` === key)?.hex;
    const responsive = overrideByRole.get(key.split(':')[0]);
    return {
      token: key,
      ...(light ? { light } : {}),
      ...(darkByKey.has(key) ? { dark: darkByKey.get(key) } : {}),
      ...(responsive ? { desktop: responsive.desktop, mobile: responsive.mobile } : {}),
    };
  });
  tokens.themeMatrix = {
    themes: capture.darkModeColors?.length ? ['light', 'dark'] : ['light'],
    viewports,
    deltas,
  };

  // Compact per-page DOM structure for AI layout rebuilds.
  tokens.domStructure = {
    version: 1,
    pages: (tokens.pageSpecs ?? []).map((spec) => ({
      url: spec.url,
      type: spec.type,
      sections: capture.components
        .filter((b) => !b.sourcePage || b.sourcePage === spec.url || b.sourcePages?.includes(spec.url))
        .map((b) => ({
          name: b.name,
          kind: b.kind,
          layout: b.layout,
          anatomy: b.anatomy,
        })),
    })),
  };

  await onProgress?.('Generating Markdown artifacts', 92);
  const markdown = generateDesignSystemMarkdown(tokens);

  await onProgress?.('Completed', 100);
  return {
    tokens,
    markdown,
    icons: capture.icons,
    desktopScreenshot: capture.desktopScreenshot,
    tabletScreenshot: capture.tabletScreenshot,
    mobileScreenshot: capture.mobileScreenshot,
    scrollStoryboards: capture.scrollStoryboards,
    canvasShots: capture.canvasShots,
  };
}

/**
 * Orchestrates the complete 6-phase extraction pipeline from public URL to AI artifacts.
 */
export async function runExtractionPipeline(
  url: string,
  viewports: ViewportKind[] = ['desktop'],
  onProgress?: ProgressCallback,
  maxPages = 5,
  options?: { forceSafeMode?: boolean; browserOptions?: BrowserExtractionOptions; signal?: AbortSignal }
): Promise<ExtractionPipelineResult> {
  const capture = await captureSiteWithPlaywright(url, viewports, onProgress, maxPages, options);
  return assemblePipelineResult(url, viewports, capture, onProgress);
}

/**
 * Runs the extraction pipeline on user-supplied HTML & CSS (free bypass for strict 403 WAF websites).
 */
export async function runManualHtmlPipeline(
  url: string,
  html: string,
  extraCss?: string,
  onProgress?: ProgressCallback
): Promise<ExtractionPipelineResult> {
  const capture = await runManualHtmlCapture(url, html, extraCss, onProgress);
  return assemblePipelineResult(url, ['desktop'], capture, onProgress);
}
