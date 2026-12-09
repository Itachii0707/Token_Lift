import { buildDesignFindings, buildWcagAudit } from './audit.js';
import { classifyPageType } from './crawler.js';
import { generateFigmaPayload } from './exports/figma.js';
import { generateDesignSystemMarkdown } from './exports/markdown.js';
import {
  captureSiteWithPlaywright,
  runManualHtmlCapture,
  type BrowserCaptureOutput,
  type ProgressCallback,
} from './playwright-runner.js';
import { runSynthesisAndVision } from './synthesize.js';
import type { FigmaPayload, SvgIcon, TokensPayload, ViewportKind } from './types.js';

export interface ExtractionPipelineResult {
  tokens: TokensPayload;
  markdown: string;
  figma: FigmaPayload;
  icons: SvgIcon[];
  desktopScreenshot?: Buffer;
  mobileScreenshot?: Buffer;
}

async function assemblePipelineResult(
  url: string,
  viewports: ViewportKind[],
  capture: BrowserCaptureOutput,
  onProgress?: ProgressCallback
): Promise<ExtractionPipelineResult> {
  await onProgress?.('Synthesizing design rules & screenshot analysis', 78);
  const { synthesis, vision } = await runSynthesisAndVision(capture);
  const wcagAudit = buildWcagAudit(capture.colors);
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
    },
    colors: capture.colors,
    gradients: capture.gradients,
    cssVariables: capture.cssVariables,
    fonts: {
      families: capture.fontFamilies,
      fontFiles: capture.fontFiles,
      fontDescriptors: capture.fontDescriptors,
      scale: capture.typeScale,
      modularRatio: capture.modularRatio,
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
      detectedLibraries: capture.detectedLibraries,
      motionAudit: capture.motionAudit,
    },
    components: capture.components,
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
          .filter((t) => t.sourcePages?.length === 1 && t.sourcePages[0] === pageUrl)
          .map((t) => `typography:${t.role}`),
      ];

      return {
        url: pageUrl,
        type: classifyPageType(pageUrl, capture.title),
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
        .filter((t) => t.mobileFontSizePx && t.mobileFontSizePx !== t.fontSizePx)
        .map((t) => ({
          role: t.role,
          property: 'fontSize',
          desktop: `${t.fontSizePx}px`,
          mobile: `${t.mobileFontSizePx}px`,
        })),
    },
    images: capture.images,
    vision,
    synthesis,
  };

  await onProgress?.('Generating Markdown & Figma artifacts', 92);
  const markdown = generateDesignSystemMarkdown(tokens);
  const figma = generateFigmaPayload(tokens, capture.icons);

  await onProgress?.('Completed', 100);
  return {
    tokens,
    markdown,
    figma,
    icons: capture.icons,
    desktopScreenshot: capture.desktopScreenshot,
    mobileScreenshot: capture.mobileScreenshot,
  };
}

/**
 * Orchestrates the complete 6-phase extraction pipeline from public URL to AI & Figma artifacts.
 */
export async function runExtractionPipeline(
  url: string,
  viewports: ViewportKind[] = ['desktop'],
  onProgress?: ProgressCallback,
  maxPages = 5,
  options?: { forceSafeMode?: boolean }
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
