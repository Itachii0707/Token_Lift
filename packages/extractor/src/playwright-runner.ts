import * as cheerio from 'cheerio';
import dns from 'node:dns/promises';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { clusterColors, normalizeColor, type RawColorSample } from './color.js';
import { buildComponentBlueprints, type DomSectionSnapshot } from './components.js';
import { detectBotWall, detectJsShell, pickInnerPages } from './crawler.js';
import { parseCssText } from './css.js';
import type {
  BarTransitionSpec,
  ComponentBlueprint,
  ComponentLibrary,
  ComponentMotionBinding,
  CssTelemetryStats,
  ExtractionLivePreview,
  FontFaceDescriptor,
  GradientToken,
  ImageMetric,
  InteractionDelta,
  KeyframeToken,
  MotionAuditSummary,
  RadiusToken,
  ScrollBehaviorToken,
  ShadowToken,
  SpacingToken,
  SvgIcon,
  TextMotionSpec,
  TypographyToken,
  ViewportKind,
} from './types.js';
import { assertSafePublicDestination, isBlockedIp } from './url.js';

const TRACKER_OR_NOISE_RE =
  /doubleclick\.net|googletagmanager\.com|google-analytics\.com|facebook\.net|hotjar\.com|intercom\.io|crisp\.chat|drift\.com|hubspot\.com|zendesk\.com|tawk\.to|ads\.|adservice\./i;

export const HEAVY_MEDIA_OR_3D_RE =
  /\.(mp4|webm|mov|m4v|avi|mkv|mp3|wav|ogg|m3u8|ts|glb|gltf|hdr|exr|ktx2|bin|fbx|obj|usdz|splinecode)(\?|$)/i;

export function isRecoverableBrowserFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/access denied|cloudflare|captcha|bot protection|anti-bot|verify you are human|http 403|http 429|private network|blocked target|could not resolve/i.test(msg)) {
    return false;
  }
  return /crash|has been closed|target closed|protocol error|timeout|oom|memory|net::err_/i.test(msg);
}

export interface BrowserCaptureOutput {
  finalUrl: string;
  title: string;
  pagesScanned: string[];
  stylesheetsLoaded: number;
  colors: ReturnType<typeof clusterColors>;
  gradients: GradientToken[];
  cssVariables: Record<string, string>;
  fontFamilies: string[];
  fontFiles: string[];
  fontDescriptors?: FontFaceDescriptor[];
  typeScale: TypographyToken[];
  modularRatio?: number;
  baseGridPx: number;
  spacing: SpacingToken[];
  containerMaxWidths: string[];
  gridTemplates: string[];
  breakpoints: string[];
  radii: RadiusToken[];
  shadows: ShadowToken[];
  backdropFilters: string[];
  zIndexLayers: number[];
  easings: Array<{ name: string; value: string; usageCount: number }>;
  durations: Array<{ name: string; ms: number; value: string; usageCount: number }>;
  keyframes: KeyframeToken[];
  interactions: InteractionDelta[];
  scroll: ScrollBehaviorToken;
  bars?: BarTransitionSpec[];
  textMotion?: TextMotionSpec[];
  componentAnimations?: ComponentMotionBinding[];
  detectedLibraries?: string[];
  motionAudit?: MotionAuditSummary;
  cssStats?: CssTelemetryStats;
  darkModeColors?: ReturnType<typeof clusterColors>;
  components: ComponentBlueprint[];
  componentLibrary?: ComponentLibrary[];
  icons: SvgIcon[];
  images: ImageMetric[];
  desktopScreenshot?: Buffer;
  mobileScreenshot?: Buffer;
}

export type ProgressCallback = (
  step: string,
  progress: number,
  preview?: ExtractionLivePreview
) => Promise<void> | void;

interface DomEvaluationPayload {
  title: string;
  links: Array<{ href: string; text: string }>;
  inlineStyles: string[];
  colorSamples: RawColorSample[];
  typography: Array<{
    role: TypographyToken['role'];
    fontFamily: string;
    fontSizePx: number;
    fontWeight: number;
    lineHeight: string;
    letterSpacing: string;
    textTransform: string;
    sampleText: string;
  }>;
  spacingPx: number[];
  radii: Array<{ value: string; px: number }>;
  shadows: string[];
  backdropFilters: string[];
  zIndexes: number[];
  containerMaxWidths: string[];
  gridTemplates: string[];
  easings: string[];
  durationsMs: number[];
  sections: DomSectionSnapshot[];
  textMotion: TextMotionSpec[];
  componentAnimations: ComponentMotionBinding[];
  detectedLibraries: string[];
  interactiveTargets: Array<{
    selector: string;
    elementType: InteractionDelta['elementType'];
    transition: string;
    before: Record<string, string>;
  }>;
}

function inferBaseGrid(spacingValues: number[]): number {
  const counts4 = spacingValues.filter((v) => v > 0 && v % 4 === 0).length;
  const counts8 = spacingValues.filter((v) => v > 0 && v % 8 === 0).length;
  if (spacingValues.length > 0 && counts8 / spacingValues.length > 0.65) return 8;
  if (spacingValues.length > 0 && counts4 / spacingValues.length > 0.5) return 4;
  return 4;
}

async function installSsrfRouteGuard(
  context: BrowserContext,
  options?: { blockImages?: boolean }
): Promise<void> {
  const dnsCache = new Map<string, boolean>();
  const blockImages = Boolean(options?.blockImages);

  await context.route('**/*', async (route) => {
    const req = route.request();
    const reqUrl = req.url();
    const resType = req.resourceType();
    if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl.startsWith('about:')) {
      await route.continue();
      return;
    }

    if (resType === 'media' || (blockImages && resType === 'image')) {
      await route.abort('blockedbyclient');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(reqUrl);
    } catch {
      await route.abort('blockedbyclient');
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      await route.abort('blockedbyclient');
      return;
    }

    if (TRACKER_OR_NOISE_RE.test(parsed.hostname) || HEAVY_MEDIA_OR_3D_RE.test(parsed.pathname)) {
      await route.abort('blockedbyclient');
      return;
    }

    const host = parsed.hostname.toLowerCase();
    let allowed = dnsCache.get(host);
    if (allowed === undefined) {
      try {
        const records = await dns.lookup(host, { all: true });
        allowed = records.length > 0 && records.every((r) => !isBlockedIp(r.address));
      } catch {
        allowed = false;
      }
      dnsCache.set(host, allowed);
    }

    if (!allowed) {
      await route.abort('blockedbyclient');
      return;
    }

    await route.continue();
  });
}

export async function stripNoiseElements(page: Page): Promise<void> {
  await page.evaluate(() => {
    const noiseSelectors = [
      '[id*="cookie" i]',
      '[class*="cookie" i]',
      '[id*="consent" i]',
      '[class*="consent" i]',
      '[aria-label*="cookie" i]',
      'iframe[src*="intercom" i]',
      'iframe[src*="drift" i]',
      'iframe[src*="crisp" i]',
      'iframe[src*="zendesk" i]',
      'iframe[src*="doubleclick" i]',
      '#onetrust-banner-sdk',
      '.cc-window',
    ];
    for (const sel of noiseSelectors) {
      document.querySelectorAll(sel).forEach((el) => el.remove());
    }
  });
}

export async function progressiveScrollAndObserve(page: Page): Promise<ScrollBehaviorToken> {
  return page.evaluate(async () => {
    const docHeight = Math.min(document.documentElement.scrollHeight, 12000);
    const step = Math.max(400, Math.floor(window.innerHeight * 0.75));
    const observedProperties = new Set<string>();
    let scrollRevealCount = 0;

    const header = document.querySelector('header, nav');
    const initialHeaderPos = header ? getComputedStyle(header).position : '';
    const initialHeaderHeight = header ? Math.round(header.getBoundingClientRect().height) : 0;

    const tracked = Array.from(document.querySelectorAll('section, article, main > div')).slice(0, 40);
    const beforeStyles = tracked.map((el) => {
      const cs = getComputedStyle(el);
      return { opacity: cs.opacity, transform: cs.transform };
    });

    for (let y = 0; y <= docHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      await new Promise((r) => setTimeout(r, 120));
    }

    for (let i = 0; i < tracked.length; i++) {
      const cs = getComputedStyle(tracked[i]);
      if (cs.opacity !== beforeStyles[i].opacity) {
        observedProperties.add('opacity');
        scrollRevealCount++;
      }
      if (cs.transform !== beforeStyles[i].transform) {
        observedProperties.add('transform');
        scrollRevealCount++;
      }
    }

    const postHeaderPos = header ? getComputedStyle(header).position : '';
    const stickyHeader =
      initialHeaderPos === 'sticky' ||
      initialHeaderPos === 'fixed' ||
      postHeaderPos === 'sticky' ||
      postHeaderPos === 'fixed';

    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    await new Promise((r) => setTimeout(r, 100));

    const notes: string[] = [];
    if (stickyHeader) notes.push(`Sticky/fixed navigation (${initialHeaderHeight || 64}px height).`);
    if (scrollRevealCount > 0) {
      notes.push(`Detected ${scrollRevealCount} scroll-triggered ${Array.from(observedProperties).join('/')} transitions.`);
    }

    return {
      stickyHeader,
      stickyHeaderHeightPx: stickyHeader && initialHeaderHeight > 0 ? initialHeaderHeight : undefined,
      scrollRevealCount,
      observedProperties: Array.from(observedProperties),
      notes,
    };
  });
}

/**
 * Inspects Top Bar (header/nav) and Bottom Bar (footer/fixed dock) transitions across scroll states.
 */
export async function observeBarTransitions(page: Page): Promise<BarTransitionSpec[]> {
  const readBarsSnapshot = async () =>
    page.evaluate(() => {
      const topEl = document.querySelector('header, [role="banner"], nav');
      const bottomEl =
        document.querySelector('[class*="bottom-bar" i], [class*="tabbar" i], [class*="floating-dock" i]') ||
        document.querySelector('footer, [role="contentinfo"]');

      const out: Array<{
        region: 'top-bar' | 'bottom-bar';
        selector: string;
        position: string;
        height: number;
        transform: string;
        opacity: string;
        bg: string;
        backdrop?: string;
        transition?: string;
        itemHoverTransitions: string[];
      }> = [];

      for (const entry of [
        { region: 'top-bar' as const, el: topEl },
        { region: 'bottom-bar' as const, el: bottomEl },
      ]) {
        if (!entry.el) continue;
        const cs = getComputedStyle(entry.el);
        const rect = entry.el.getBoundingClientRect();
        const hoverSeen = new Set<string>();
        const items = Array.from(entry.el.querySelectorAll('a, button')).slice(0, 12);
        for (const item of items) {
          const ics = getComputedStyle(item);
          if (ics.transitionDuration && ics.transitionDuration !== '0s' && ics.transitionProperty !== 'none') {
            hoverSeen.add(`${ics.transitionProperty} ${ics.transitionDuration} ${ics.transitionTimingFunction}`);
          }
        }
        out.push({
          region: entry.region,
          selector: entry.el.tagName.toLowerCase(),
          position: cs.position,
          height: Math.round(rect.height),
          transform: cs.transform,
          opacity: cs.opacity,
          bg: cs.backgroundColor,
          backdrop: cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : undefined,
          transition:
            cs.transitionProperty && cs.transitionProperty !== 'none' && cs.transitionDuration !== '0s'
              ? `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction}`
              : undefined,
          itemHoverTransitions: Array.from(hoverSeen).slice(0, 4),
        });
      }
      return out;
    });

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(80);
  const atZero = await readBarsSnapshot();

  await page.evaluate(() => {
    const midY = Math.min(360, Math.max(120, Math.floor(document.documentElement.scrollHeight * 0.25)));
    window.scrollTo({ top: midY, behavior: 'instant' as ScrollBehavior });
  });
  await page.waitForTimeout(140);
  const atMid = await readBarsSnapshot();

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(80);

  const specs: BarTransitionSpec[] = [];
  for (const base of atZero) {
    const mid = atMid.find((m) => m.region === base.region);
    const notes: string[] = [];
    let scrollBehavior: BarTransitionSpec['scrollBehavior'] =
      base.position === 'sticky' ? 'sticky' : base.position === 'fixed' ? 'fixed-overlay' : 'static';

    if (mid) {
      if (mid.transform !== base.transform || mid.opacity !== base.opacity) {
        scrollBehavior = 'hide-on-scroll';
        notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} animates transform/opacity on scroll.`);
      } else if (Math.abs(mid.height - base.height) >= 4) {
        scrollBehavior = 'shrink-on-scroll';
        notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} resizes on scroll (${base.height}px -> ${mid.height}px).`);
      } else if (mid.backdrop !== base.backdrop || mid.bg !== base.bg) {
        scrollBehavior = 'glass-on-scroll';
        notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} shifts surface/blur on scroll (${base.bg} -> ${mid.bg}).`);
      }
    }
    if (base.backdrop) notes.push(`Backdrop filter: ${base.backdrop}.`);

    specs.push({
      region: base.region,
      selector: base.selector,
      position: base.position,
      heightPx: base.height,
      scrollBehavior,
      transition: base.transition || mid?.transition,
      backdropFilter: mid?.backdrop || base.backdrop,
      initialBackground: base.bg,
      scrolledBackground: mid?.bg,
      itemHoverTransitions: base.itemHoverTransitions,
      notes,
    });
  }

  return specs;
}

export async function evaluateDomTokens(page: Page): Promise<DomEvaluationPayload> {
  return page.evaluate(() => {
    const title = document.title || location.hostname;
    const links = Array.from(document.querySelectorAll('a[href]'))
      .slice(0, 120)
      .map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: (a.textContent || '').trim().slice(0, 60),
      }));

    const inlineStyles = Array.from(document.querySelectorAll('style'))
      .map((s) => s.textContent || '')
      .filter(Boolean);

    const colorSamples: Array<{ raw: string; context: 'background' | 'text' | 'border' | 'accent' | 'svg'; weight: number }> = [];
    const typography: DomEvaluationPayload['typography'] = [];
    const spacingPx: number[] = [];
    const radii: Array<{ value: string; px: number }> = [];
    const shadows: string[] = [];
    const backdropFilters: string[] = [];
    const zIndexes: number[] = [];
    const containerMaxWidths: string[] = [];
    const gridTemplates: string[] = [];
    const easings: string[] = [];
    const durationsMs: number[] = [];

    const visibleElements = Array.from(document.querySelectorAll('body, header, nav, main, section, article, footer, div, h1, h2, h3, h4, h5, h6, p, a, button, input, span, code, pre, svg'))
      .slice(0, 750);

    const seenTypeKeys = new Set<string>();

    for (const el of visibleElements) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

      const areaWeight = Math.min(10, Math.max(1, Math.round((rect.width * rect.height) / 50000)));
      const tag = el.tagName.toLowerCase();

      if (cs.backgroundColor) {
        colorSamples.push({
          raw: cs.backgroundColor,
          context: tag === 'button' || el.getAttribute('role') === 'button' ? 'accent' : 'background',
          weight: areaWeight,
        });
      }
      if (cs.color) {
        colorSamples.push({
          raw: cs.color,
          context: tag === 'a' || tag === 'button' ? 'accent' : 'text',
          weight: 1,
        });
      }
      if (cs.borderTopWidth !== '0px' && cs.borderTopColor) {
        colorSamples.push({ raw: cs.borderTopColor, context: 'border', weight: 1 });
      }
      if (tag === 'svg') {
        if (cs.fill && cs.fill !== 'none') colorSamples.push({ raw: cs.fill, context: 'svg', weight: 1 });
        if (cs.stroke && cs.stroke !== 'none') colorSamples.push({ raw: cs.stroke, context: 'svg', weight: 1 });
      }

      // Typography
      const roleMap: Record<string, DomEvaluationPayload['typography'][number]['role']> = {
        h1: 'h1',
        h2: 'h2',
        h3: 'h3',
        h4: 'h4',
        h5: 'h5',
        h6: 'h6',
        p: 'body',
        button: 'button',
        code: 'code',
        pre: 'code',
      };
      let role = roleMap[tag];
      if (!role && tag === 'a' && el.closest('nav, header')) role = 'nav';
      if (!role && (tag === 'span' || tag === 'small') && parseFloat(cs.fontSize) <= 13) role = 'caption';

      if (role) {
        const sizePx = Math.round(parseFloat(cs.fontSize) * 10) / 10;
        const weight = parseInt(cs.fontWeight, 10) || 400;
        const tKey = `${role}:${sizePx}:${weight}`;
        if (!seenTypeKeys.has(tKey) && sizePx > 0) {
          seenTypeKeys.add(tKey);
          typography.push({
            role,
            fontFamily: cs.fontFamily,
            fontSizePx: sizePx,
            fontWeight: weight,
            lineHeight: cs.lineHeight,
            letterSpacing: cs.letterSpacing,
            textTransform: cs.textTransform,
            sampleText: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 48),
          });
        }
      }

      // Spacing, radii, shadows, layout
      for (const propVal of [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft, cs.marginTop, cs.marginBottom, cs.gap, cs.rowGap, cs.columnGap]) {
        const px = Math.round(parseFloat(propVal));
        if (!Number.isNaN(px) && px > 0 && px <= 240) spacingPx.push(px);
      }

      if (cs.borderRadius && cs.borderRadius !== '0px') {
        const px = Math.round(parseFloat(cs.borderRadius));
        if (!Number.isNaN(px) && px > 0) radii.push({ value: cs.borderRadius, px });
      }
      if (cs.boxShadow && cs.boxShadow !== 'none') shadows.push(cs.boxShadow);
      if (cs.backdropFilter && cs.backdropFilter !== 'none') backdropFilters.push(cs.backdropFilter);

      const z = parseInt(cs.zIndex, 10);
      if (!Number.isNaN(z) && z > 0 && z < 100000) zIndexes.push(z);

      if (cs.maxWidth && cs.maxWidth !== 'none' && cs.maxWidth.endsWith('px')) {
        const mw = parseFloat(cs.maxWidth);
        if (mw >= 640 && mw <= 1800) containerMaxWidths.push(`${Math.round(mw)}px`);
      }
      if (cs.display.includes('grid') && cs.gridTemplateColumns && cs.gridTemplateColumns !== 'none') {
        gridTemplates.push(cs.gridTemplateColumns);
      }

      if (cs.transitionTimingFunction) easings.push(cs.transitionTimingFunction);
      if (cs.transitionDuration && cs.transitionDuration !== '0s') {
        for (const part of cs.transitionDuration.split(',')) {
          const t = part.trim();
          const ms = t.endsWith('ms') ? Math.round(parseFloat(t)) : Math.round(parseFloat(t) * 1000);
          if (ms > 0 && ms <= 5000) durationsMs.push(ms);
        }
      }
    }

    // Semantic sections
    const sections: DomSectionSnapshot[] = [];
    const sectionEls = Array.from(document.querySelectorAll('header, nav, main > section, main > div, section, article, footer')).slice(0, 30);
    sectionEls.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      if (rect.height < 40 || rect.width < 120) return;
      const cs = getComputedStyle(el);
      const tag = el.tagName.toLowerCase();
      let kind: DomSectionSnapshot['kind'] = 'section';
      if (tag === 'header' || tag === 'nav') kind = 'header';
      else if (tag === 'footer') kind = 'footer';
      else if (idx <= 2 && el.querySelector('h1')) kind = 'hero';
      else if (/pricing/i.test(el.className + ' ' + el.id)) kind = 'pricing';
      else if (el.querySelector('form')) kind = 'form';
      else if (cs.display.includes('grid') && el.children.length >= 2) kind = 'feature-grid';
      else if (tag === 'article' || /card/i.test(el.className)) kind = 'card';

      sections.push({
        kind,
        tag,
        display: cs.display,
        gridTemplateColumns: cs.gridTemplateColumns !== 'none' ? cs.gridTemplateColumns : undefined,
        flexDirection: cs.display.includes('flex') ? cs.flexDirection : undefined,
        childCount: el.children.length,
        hasForm: Boolean(el.querySelector('form, input')),
        hasHeading: Boolean(el.querySelector('h1, h2, h3')),
        hasButton: Boolean(el.querySelector('button, a[href]')),
        hasImage: Boolean(el.querySelector('img, picture, video')),
        paddingPx: `${cs.paddingTop} ${cs.paddingRight}`,
        gapPx: cs.gap === 'normal' ? '0px' : cs.gap,
        backgroundHex: cs.backgroundColor,
        borderRadius: cs.borderRadius,
      });
    });

    // Interactive targets for Playwright hover/focus/active delta capture (prioritizing bars + CTAs)
    const interactiveTargets: DomEvaluationPayload['interactiveTargets'] = [];
    const seenInteractive = new Set<Element>();
    const prioritizedGroups = [
      Array.from(document.querySelectorAll('header a[href], header button, nav a[href]')).slice(0, 3),
      Array.from(document.querySelectorAll('footer a[href], footer button')).slice(0, 2),
      Array.from(document.querySelectorAll('button, [role="button"], input')).slice(0, 5),
      Array.from(document.querySelectorAll('a[href]')).slice(0, 6),
    ];
    let taggedIdx = 0;

    for (const group of prioritizedGroups) {
      for (const el of group) {
        if (interactiveTargets.length >= 12) break;
        if (seenInteractive.has(el)) continue;
        seenInteractive.add(el);

        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 16) continue;

        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;

        const marker = `tl-probe-${taggedIdx++}`;
        el.setAttribute('data-tl-probe', marker);

        const tag = el.tagName.toLowerCase();
        const elementType: InteractionDelta['elementType'] =
          tag === 'input'
            ? 'input'
            : tag === 'button' || el.getAttribute('role') === 'button'
              ? 'button'
              : el.closest('nav, header')
                ? 'nav-item'
                : 'link';

        interactiveTargets.push({
          selector: `[data-tl-probe="${marker}"]`,
          elementType,
          transition: `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction}`,
          before: {
            backgroundColor: cs.backgroundColor,
            color: cs.color,
            borderColor: cs.borderColor,
            boxShadow: cs.boxShadow,
            transform: cs.transform,
            opacity: cs.opacity,
            textDecorationLine: cs.textDecorationLine,
          },
        });
      }
    }

    // Text, font, and word-level animation detection
    const textMotion: TextMotionSpec[] = [];
    const seenTextMotion = new Set<string>();
    const textEls = Array.from(
      document.querySelectorAll('h1, h2, h3, p, a, [class*="split" i], [class*="word" i], [class*="char" i], [data-char]')
    ).slice(0, 120);

    for (const el of textEls) {
      if (textMotion.length >= 12) break;
      const cs = getComputedStyle(el);
      const tag = el.tagName.toLowerCase();
      const sampleText = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!sampleText) continue;

      const animName = cs.animationName && cs.animationName !== 'none' ? cs.animationName : undefined;
      const transProp = cs.transitionProperty && cs.transitionProperty !== 'none' ? cs.transitionProperty : '';
      const hasTrans = Boolean(transProp && cs.transitionDuration && cs.transitionDuration !== '0s');
      const hasSplitChild = Boolean(
        el.querySelector('span[class*="word" i], span[class*="char" i], span[class*="line" i], [data-word], [data-char]')
      );
      const bgClip = cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text';

      let effectType: TextMotionSpec['effectType'] | null = null;
      const props: string[] = [];

      if (hasSplitChild) {
        effectType = 'kinetic-split';
        props.push('transform', 'opacity', 'clip-path');
      } else if (bgClip && cs.backgroundImage !== 'none') {
        effectType = 'gradient-clip';
        props.push('background-clip', 'background-position');
      } else if (transProp.includes('font-variation-settings')) {
        effectType = 'variable-axis';
        props.push('font-variation-settings');
      } else if (animName) {
        effectType = 'keyframe';
        props.push('animation');
      } else if (hasTrans && (tag === 'a' || tag === 'h1' || tag === 'h2' || tag === 'span')) {
        effectType = transProp.includes('transform') || transProp.includes('width') ? 'hover-underline' : 'color-shift';
        props.push(...transProp.split(',').map((p) => p.trim()).slice(0, 3));
      }

      if (effectType) {
        const k = `${tag}:${effectType}:${animName ?? transProp}`;
        if (!seenTextMotion.has(k)) {
          seenTextMotion.add(k);
          textMotion.push({
            role: tag,
            sampleText,
            effectType,
            properties: props,
            transition: hasTrans ? `${cs.transitionProperty} ${cs.transitionDuration} ${cs.transitionTimingFunction}` : undefined,
            animationName: animName,
          });
        }
      }
    }

    // WAAPI + running CSS animations mapped to semantic component regions
    const componentAnimations: ComponentMotionBinding[] = [];
    const seenCompAnim = new Set<string>();
    const layoutProps = new Set(['width', 'height', 'top', 'left', 'right', 'bottom', 'margin', 'padding', 'font-size']);
    try {
      const running = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
      for (const anim of running.slice(0, 40)) {
        const eff = anim.effect as KeyframeEffect | null;
        const target = eff?.target instanceof Element ? eff.target : null;
        if (!target) continue;

        const kind = target.closest('header, nav')
          ? 'header'
          : target.closest('footer')
            ? 'footer'
            : target.closest('button, [role="button"]')
              ? 'button'
              : target.closest('h1, h2, h3, p')
                ? 'text'
                : target.closest('article, [class*="card" i]')
                  ? 'card'
                  : target.closest('section')
                    ? 'hero/section'
                    : target.tagName.toLowerCase();

        const timing = eff?.getTiming?.() ?? {};
        const durationMs = typeof timing.duration === 'number' ? Math.round(timing.duration) : 0;
        const easing = typeof timing.easing === 'string' ? timing.easing : 'linear';
        const iterations = timing.iterations === Infinity ? 'infinite' : String(timing.iterations ?? 1);
        const keyframesList = typeof eff?.getKeyframes === 'function' ? eff.getKeyframes() : [];
        const propsSet = new Set<string>();
        for (const kf of keyframesList) {
          for (const key of Object.keys(kf)) {
            if (!['offset', 'easing', 'composite', 'computedOffset'].includes(key)) {
              propsSet.add(key);
            }
          }
        }
        const animatedProperties = Array.from(propsSet).slice(0, 6);
        const compositorSafe = animatedProperties.every((p) => !layoutProps.has(p));

        const anyAnim = anim as Animation & { animationName?: string; transitionProperty?: string };
        const animName = anyAnim.animationName || anyAnim.transitionProperty || anim.id || 'waapi-motion';
        const engine: ComponentMotionBinding['engine'] = anyAnim.animationName
          ? 'css-animation'
          : anyAnim.transitionProperty
            ? 'css-transition'
            : 'waapi';

        const key = `${kind}:${animName}:${engine}`;
        if (!seenCompAnim.has(key) && componentAnimations.length < 18) {
          seenCompAnim.add(key);
          componentAnimations.push({
            componentKind: kind,
            animationName: animName,
            engine,
            durationMs,
            easing,
            iterations,
            animatedProperties,
            compositorSafe,
          });
        }
      }
    } catch {
      // Ignore environments without full WAAPI support
    }

    // Animation & 3D library detection
    const detectedLibraries: string[] = [];
    const win = window as unknown as Record<string, unknown>;
    if (win.gsap || document.querySelector('[class*="gsap" i]')) detectedLibraries.push('GSAP');
    if (win.ScrollTrigger) detectedLibraries.push('GSAP ScrollTrigger');
    if (win.Lenis || document.documentElement.classList.contains('lenis')) detectedLibraries.push('Lenis Smooth Scroll');
    if (document.querySelector('[data-framer-appear-id], [style*="--framer"]')) detectedLibraries.push('Framer Motion');
    if (document.querySelector('canvas[data-engine*="three" i]') || document.querySelectorAll('canvas').length > 0) {
      detectedLibraries.push('Canvas / WebGL');
    }
    if (document.querySelector('lottie-player, [class*="lottie" i]')) detectedLibraries.push('Lottie');

    return {
      title,
      links,
      inlineStyles,
      colorSamples,
      typography,
      spacingPx,
      radii,
      shadows,
      backdropFilters,
      zIndexes,
      containerMaxWidths,
      gridTemplates,
      easings,
      durationsMs,
      sections,
      textMotion,
      componentAnimations,
      detectedLibraries,
      interactiveTargets,
    };
  });
}

async function readElementProps(
  locator: ReturnType<Page['locator']>,
  props: string[]
): Promise<Record<string, string>> {
  return locator.evaluate((el, list) => {
    const cs = getComputedStyle(el) as unknown as Record<string, string>;
    const out: Record<string, string> = {};
    for (const p of list) out[p] = cs[p] ?? '';
    return out;
  }, props);
}

function diffElementProps(
  before: Record<string, string>,
  after: Record<string, string>,
  props: string[]
) {
  return props
    .filter((p) => after[p] && after[p] !== before[p])
    .map((p) => ({ property: p, before: before[p], after: after[p] }));
}

export async function captureInteractionDeltas(
  page: Page,
  targets: DomEvaluationPayload['interactiveTargets']
): Promise<InteractionDelta[]> {
  const deltas: InteractionDelta[] = [];
  const propsToCompare = [
    'backgroundColor',
    'color',
    'borderColor',
    'boxShadow',
    'transform',
    'opacity',
    'textDecorationLine',
  ];

  for (const target of targets.slice(0, 8)) {
    if (page.isClosed()) break;
    const locator = page.locator(target.selector).first();
    try {
      await locator.scrollIntoViewIfNeeded({ timeout: 2000 });
      await locator.hover({ timeout: 2000 });
      await page.waitForTimeout(260);

      const hoverChanges = diffElementProps(
        target.before,
        await readElementProps(locator, propsToCompare),
        propsToCompare
      );
      if (hoverChanges.length > 0) {
        deltas.push({
          elementType: target.elementType,
          selectorHint: target.elementType,
          trigger: 'hover',
          changes: hoverChanges,
          transition: target.transition,
        });
      }

      const box = await locator.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(100);
        const activeChanges = diffElementProps(
          target.before,
          await readElementProps(locator, propsToCompare),
          propsToCompare
        );
        // Move pointer off the target before mouseup so links/buttons do not fire navigation clicks
        await page.mouse.move(0, 0);
        await page.mouse.up();
        if (activeChanges.length > 0) {
          deltas.push({
            elementType: target.elementType,
            selectorHint: target.elementType,
            trigger: 'active',
            changes: activeChanges,
            transition: target.transition,
          });
        }
      }

      await locator.focus({ timeout: 1500 });
      await page.waitForTimeout(120);
      const focusChanges = diffElementProps(
        target.before,
        await readElementProps(locator, propsToCompare),
        propsToCompare
      );
      if (focusChanges.length > 0) {
        deltas.push({
          elementType: target.elementType,
          selectorHint: target.elementType,
          trigger: 'focus',
          changes: focusChanges,
          transition: target.transition,
        });
      }
    } catch {
      // Element moved, detached, or covered — safely skip
    }
  }

  return deltas;
}

async function launchChromium(safeMode = false): Promise<Browser> {
  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    '--no-first-run',
  ];
  if (safeMode) {
    args.push('--disable-webgl', '--disable-webgl2', '--disable-3d-apis', '--blink-settings=imagesEnabled=false');
  }
  try {
    return await chromium.launch({ headless: true, args });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/executable doesn't exist|executable/i.test(msg)) {
      return chromium.launch({ headless: true, channel: 'chrome', args });
    }
    throw err;
  }
}

async function safeFetchPublicText(
  rawUrl: string,
  timeoutMs = 15_000,
  headers?: Record<string, string>
): Promise<{ status: number; finalUrl: string; text: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    await assertSafePublicDestination(currentUrl);
    const res = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        throw new Error(`Blocked ambiguous redirect from ${currentUrl}`);
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return {
      status: res.status,
      finalUrl: res.url || currentUrl,
      text: await res.text(),
    };
  }
  throw new Error('Too many redirects while fetching target URL.');
}

async function buildStaticCaptureFromHtml(
  finalUrl: string,
  html: string,
  extraCss?: string,
  fetchLinkedStyles = true
): Promise<BrowserCaptureOutput> {
  const $ = cheerio.load(html);
  const title = $('title').first().text().trim() || new URL(finalUrl).hostname;

  const inlineStyles: string[] = [];
  if (extraCss?.trim()) {
    inlineStyles.push(extraCss.slice(0, 750_000));
  }
  $('style').each((_, el) => {
    const text = $(el).text();
    if (text && text.length < 750_000) inlineStyles.push(text);
  });

  const cssTexts: Array<{ url: string; css: string }> = [];
  if (fetchLinkedStyles) {
    const stylesheetHrefs: string[] = [];
    $('link[rel*="stylesheet" i]').each((_, el) => {
      const href = $(el).attr('href');
      if (href) {
        try {
          stylesheetHrefs.push(new URL(href, finalUrl).toString());
        } catch {
          // Ignore malformed link href
        }
      }
    });

    for (const href of Array.from(new Set(stylesheetHrefs)).slice(0, 12)) {
      try {
        const cssRes = await safeFetchPublicText(href, 5000);
        if (cssRes.status >= 200 && cssRes.status < 400 && cssRes.text.length < 750_000) {
          cssTexts.push({ url: href, css: cssRes.text });
        }
      } catch {
        // Ignore unreachable or blocked external stylesheet
      }
    }
  }

  const cssVariables: Record<string, string> = {};
  const breakpointSet = new Set<string>();
  const keyframes: KeyframeToken[] = [];
  const seenKeyframes = new Set<string>();
  const easingCounts = new Map<string, number>();
  const durationCounts = new Map<number, number>();
  const gradientMap = new Map<string, GradientToken>();
  const fontFiles = new Set<string>();
  const fontDescriptors: FontFaceDescriptor[] = [];
  const rawColorSamples: RawColorSample[] = [];
  let totalRules = 0;
  let totalDeclarations = 0;
  let importantCount = 0;
  let selectorCount = 0;

  const ingest = (css: string, base: string) => {
    const parsed = parseCssText(css, base);
    totalRules += parsed.ruleCount;
    totalDeclarations += parsed.declarationCount;
    importantCount += parsed.importantCount;
    selectorCount += parsed.selectorCount;
    Object.assign(cssVariables, parsed.cssVariables);
    parsed.breakpoints.forEach((b) => breakpointSet.add(b));
    parsed.fontFiles.forEach((f) => fontFiles.add(f));
    for (const fd of parsed.fontDescriptors) {
      if (fontDescriptors.length < 24) fontDescriptors.push(fd);
    }
    for (const kf of parsed.keyframes) {
      if (!seenKeyframes.has(kf.name)) {
        seenKeyframes.add(kf.name);
        keyframes.push(kf);
      }
    }
    parsed.easings.forEach((c, k) => easingCounts.set(k, (easingCounts.get(k) ?? 0) + c));
    parsed.durationsMs.forEach((c, k) => durationCounts.set(k, (durationCounts.get(k) ?? 0) + c));
    parsed.gradients.forEach((g, k) => gradientMap.set(k, g));
    for (const raw of parsed.rawColors.slice(0, 80)) {
      rawColorSamples.push({ raw, context: 'accent', weight: 1, sourcePage: finalUrl });
    }
  };

  for (const item of cssTexts) ingest(item.css, item.url);
  for (const css of inlineStyles) ingest(css, finalUrl);

  const fontFamilies = Array.from(new Set(fontDescriptors.map((d) => d.family).filter(Boolean))).slice(0, 10);
  if (fontFamilies.length === 0) fontFamilies.push('system-ui');

  const typeScale: TypographyToken[] = [
    {
      role: 'h1',
      fontFamily: fontFamilies[0],
      fontSize: '40px',
      fontSizePx: 40,
      fontWeight: 600,
      lineHeight: '1.1',
      letterSpacing: '-0.02em',
      sampleText: $('h1').first().text().trim().slice(0, 80) || title,
      sourcePage: finalUrl,
      sourcePages: [finalUrl],
    },
    {
      role: 'body',
      fontFamily: fontFamilies[0],
      fontSize: '16px',
      fontSizePx: 16,
      fontWeight: 400,
      lineHeight: '1.5',
      letterSpacing: '0',
      sampleText: $('p').first().text().trim().slice(0, 80) || title,
      sourcePage: finalUrl,
      sourcePages: [finalUrl],
    },
  ];

  const { blueprints, componentLibrary, icons, images } = buildComponentBlueprints([], html);
  const clusteredColors = clusterColors(rawColorSamples);

  return {
    finalUrl,
    title,
    pagesScanned: [finalUrl],
    stylesheetsLoaded: cssTexts.length,
    colors: clusteredColors,
    gradients: Array.from(gradientMap.values()).slice(0, 8),
    cssVariables,
    fontFamilies,
    fontFiles: Array.from(fontFiles).slice(0, 20),
    fontDescriptors,
    typeScale,
    baseGridPx: 4,
    spacing: [
      { name: 'space-1', px: 8, rem: '0.5rem', usageCount: 1, sourcePage: finalUrl, sourcePages: [finalUrl] },
      { name: 'space-2', px: 16, rem: '1rem', usageCount: 1, sourcePage: finalUrl, sourcePages: [finalUrl] },
      { name: 'space-3', px: 24, rem: '1.5rem', usageCount: 1, sourcePage: finalUrl, sourcePages: [finalUrl] },
    ],
    containerMaxWidths: ['1280px'],
    gridTemplates: [],
    breakpoints: Array.from(breakpointSet),
    radii: [],
    shadows: [],
    backdropFilters: [],
    zIndexLayers: [],
    easings: Array.from(easingCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, usageCount], i) => ({ name: `ease-${i + 1}`, value, usageCount })),
    durations: Array.from(durationCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([ms, usageCount], i) => ({ name: `duration-${i + 1}`, ms, value: `${ms}ms`, usageCount })),
    keyframes: keyframes.slice(0, 12),
    interactions: [],
    scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] },
    bars: [],
    textMotion: [],
    componentAnimations: [],
    detectedLibraries: [],
    motionAudit: {
      compositorOnlyCount: 0,
      layoutTriggeringCount: 0,
      prefersReducedMotionSupported: false,
      notes: ['Captured via static HTML & stylesheet parser.'],
    },
    cssStats: {
      totalStylesheets: cssTexts.length,
      totalRules,
      totalDeclarations,
      uniqueSelectors: selectorCount,
      importantCount,
      customPropertiesCount: Object.keys(cssVariables).length,
      uniqueColorCount: clusteredColors.length,
      uniqueFontSizeCount: typeScale.length,
      maxZIndex: 0,
    },
    components: blueprints,
    componentLibrary,
    icons,
    images,
  };
}

async function fetchStaticFallback(
  targetUrl: URL,
  onProgress?: ProgressCallback
): Promise<BrowserCaptureOutput> {
  await onProgress?.('Extracting stylesheet & HTML tokens (static fallback)', 45);
  const res = await safeFetchPublicText(targetUrl.toString(), 15_000, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  });
  const $ = cheerio.load(res.text);
  const title = $('title').first().text().trim() || targetUrl.hostname;
  const botReason = detectBotWall(res.text, title, res.status);
  if (botReason) {
    throw new Error(botReason);
  }
  return buildStaticCaptureFromHtml(res.finalUrl, res.text);
}

/**
 * Extracts tokens directly from user-pasted HTML/CSS (useful when target sites enforce strict 403 WAF blocks).
 */
export async function runManualHtmlCapture(
  rawUrl: string,
  html: string,
  extraCss?: string,
  onProgress?: ProgressCallback
): Promise<BrowserCaptureOutput> {
  await onProgress?.('Parsing pasted HTML & stylesheets', 42);
  let normalizedUrl = 'https://manual-import.local/';
  try {
    normalizedUrl = rawUrl.trim().startsWith('http') ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    new URL(normalizedUrl);
  } catch {
    normalizedUrl = 'https://manual-import.local/';
  }
  return buildStaticCaptureFromHtml(normalizedUrl, html, extraCss, false);
}

/**
 * Runs Phases 1–4 of the extraction pipeline in an isolated Playwright Chromium instance,
 * automatically falling back to low-memory Safe Mode (WebGL/3D/media disabled) and static CSS extraction
 * if a heavy 3D/canvas page exceeds container renderer limits.
 */
export async function captureSiteWithPlaywright(
  rawUrl: string,
  viewports: ViewportKind[],
  onProgress?: ProgressCallback,
  maxPages = 5,
  options?: { forceSafeMode?: boolean }
): Promise<BrowserCaptureOutput> {
  await onProgress?.('Validating public address', 8);
  const { url: targetUrl } = await assertSafePublicDestination(rawUrl);

  if (options?.forceSafeMode) {
    try {
      return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, Math.min(maxPages, 2), true);
    } catch (safeErr) {
      if (!isRecoverableBrowserFailure(safeErr)) throw safeErr;
      return await fetchStaticFallback(targetUrl, onProgress);
    }
  }

  try {
    return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, maxPages, false);
  } catch (richErr) {
    if (!isRecoverableBrowserFailure(richErr)) {
      throw richErr;
    }
    console.warn(`[Extractor] Rich browser pass crashed/timed out for ${targetUrl.toString()}, retrying in Safe Mode:`, richErr);
    await onProgress?.('Retrying in low-memory safe mode (WebGL/media disabled)', 22);
    try {
      return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, Math.min(maxPages, 2), true);
    } catch (safeErr) {
      if (!isRecoverableBrowserFailure(safeErr)) {
        throw safeErr;
      }
      console.warn(`[Extractor] Safe Mode browser pass failed for ${targetUrl.toString()}, using static HTML/CSS fallback:`, safeErr);
      return await fetchStaticFallback(targetUrl, onProgress);
    }
  }
}

async function runPlaywrightCaptureAttempt(
  targetUrl: URL,
  viewports: ViewportKind[],
  onProgress: ProgressCallback | undefined,
  maxPages: number,
  safeMode: boolean
): Promise<BrowserCaptureOutput> {
  let browser: Browser | null = null;
  try {
    await onProgress?.(safeMode ? 'Launching low-memory safe browser' : 'Launching sandboxed browser', 15);
    browser = await launchChromium(safeMode);

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      deviceScaleFactor: 1,
      reducedMotion: safeMode ? 'reduce' : 'no-preference',
    });

    if (safeMode) {
      await context.addInitScript(() => {
        const origGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...rest: unknown[]
        ) {
          if (typeof type === 'string' && /webgl|bitmaprenderer/i.test(type)) {
            return null;
          }
          return origGetContext.apply(this, [type, ...rest] as Parameters<typeof origGetContext>);
        } as typeof HTMLCanvasElement.prototype.getContext;
      });
    }

    await installSsrfRouteGuard(context, { blockImages: safeMode });
    let page = await context.newPage();

    const interceptedCssTexts: Array<{ url: string; css: string }> = [];
    const interceptedFonts = new Set<string>();

    const attachPageListeners = (targetPage: Page) => {
      targetPage.on('response', async (res) => {
        try {
          const resUrl = res.url();
          const ct = (res.headers()['content-type'] || '').toLowerCase();
          if ((ct.includes('text/css') || /\.css(\?|$)/i.test(resUrl)) && interceptedCssTexts.length < 28) {
            const text = await res.text();
            if (text && text.length < 750_000) {
              interceptedCssTexts.push({ url: resUrl, css: text });
            }
          }
          if (ct.includes('font') || /\.(woff2?|ttf|otf)(\?|$)/i.test(resUrl)) {
            interceptedFonts.add(resUrl);
          }
        } catch {
          // Ignore streaming or aborted responses
        }
      });
    };
    attachPageListeners(page);

    await onProgress?.('Loading page and hydrating DOM', 26);
    let response: import('playwright').Response | null = null;
    let lastErr: unknown = null;
    // Retry initial page load once on transient network or renderer failures
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await page.goto(targetUrl.toString(), {
          waitUntil: 'domcontentloaded',
          timeout: 45_000,
        });
        break;
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 800));
        if (attempt === 0) {
          try {
            if (!page.isClosed()) await page.close().catch(() => {});
            page = await context.newPage();
            attachPageListeners(page);
          } catch {
            // Keep existing page if context cannot allocate another
          }
        }
      }
    }
    if (!response) {
      throw lastErr ?? new Error('Failed to load target page.');
    }

    const statusCode = response.status() ?? 200;
    try {
      await page.waitForLoadState('networkidle', { timeout: safeMode ? 4_000 : 8_000 });
    } catch {
      // Sites with long-polling connections never hit networkidle; proceed after DOM settles
    }
    await page.waitForTimeout(safeMode ? 350 : 750);

    const initialHtml = await page.content();
    const initialTitle = await page.title();
    const botReason = detectBotWall(initialHtml, initialTitle, statusCode);
    if (botReason) {
      throw new Error(botReason);
    }

    // Detect empty client-rendered SPA shells and wait for hydration
    if (detectJsShell(initialHtml)) {
      await onProgress?.('Waiting for SPA hydration', 30);
      try {
        await page.waitForLoadState('networkidle', { timeout: safeMode ? 6_000 : 12_000 });
      } catch {
        // SPA may never reach networkidle; proceed after additional settle time
      }
      await page.waitForTimeout(safeMode ? 600 : 1200);
    }

    await stripNoiseElements(page).catch(() => {});
    await onProgress?.('Scrolling & capturing scroll animations', 38);
    const scrollInfo = await progressiveScrollAndObserve(page).catch(
      (): ScrollBehaviorToken => ({ stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] })
    );
    const bars = await observeBarTransitions(page).catch(() => []);

    let desktopScreenshot: Buffer | undefined;
    if (viewports.includes('desktop') && !safeMode) {
      try {
        desktopScreenshot = await page.screenshot({ type: 'png', fullPage: false, timeout: 10_000 });
      } catch {
        // Proceed with DOM/CSS tokens even if screenshot compositor stalls on heavy canvas sites
      }
    }

    await onProgress?.('Extracting computed tokens & interactions', 50);
    const desktopEval = await evaluateDomTokens(page);
    const finalHtml = await page.content().catch(() => initialHtml);
    const primaryUrl = page.url();
    const previewFonts = Array.from(
      new Set(
        desktopEval.typography
          .flatMap((t) => t.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')))
          .filter((f) => f && !['sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system'].includes(f.toLowerCase()))
      )
    ).slice(0, 4);
    const previewColors = clusterColors(desktopEval.colorSamples).length;
    const previewIcons = (finalHtml.match(/<svg\b/gi) || []).length;
    const previewThumb =
      desktopScreenshot && desktopScreenshot.byteLength < 350_000
        ? `data:image/png;base64,${desktopScreenshot.toString('base64')}`
        : undefined;
    await onProgress?.('Extracting computed tokens & interactions', 54, {
      title: desktopEval.title,
      finalUrl: primaryUrl,
      fonts: previewFonts,
      colorsCount: previewColors,
      iconsCount: previewIcons,
      stageTag: safeMode ? 'safe-mode' : 'rich',
      desktopThumbnailDataUrl: previewThumb,
    });
    const interactions = safeMode
      ? []
      : await captureInteractionDeltas(page, desktopEval.interactiveTargets).catch(() => []);

    // Emulate prefers-color-scheme: dark briefly to detect dual-theme surface/text overrides
    let darkModeColors: ReturnType<typeof clusterColors> | undefined;
    try {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.waitForTimeout(220);
      const darkSamples = await page.evaluate(() => {
        const samples: Array<{ raw: string; context: 'background' | 'text' | 'border' | 'accent'; weight: number }> = [];
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const rootBg = getComputedStyle(document.documentElement).backgroundColor;
        const bodyColor = getComputedStyle(document.body).color;
        if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)') samples.push({ raw: bodyBg, context: 'background', weight: 12 });
        else if (rootBg && rootBg !== 'rgba(0, 0, 0, 0)') samples.push({ raw: rootBg, context: 'background', weight: 12 });
        if (bodyColor) samples.push({ raw: bodyColor, context: 'text', weight: 10 });
        const els = Array.from(document.querySelectorAll('a, button, header, main, [class*="card" i]')).slice(0, 24);
        for (const el of els) {
          const cs = getComputedStyle(el);
          if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
            samples.push({ raw: cs.backgroundColor, context: el.matches('button, a') ? 'accent' : 'background', weight: 3 });
          }
          if (cs.color) samples.push({ raw: cs.color, context: 'text', weight: 2 });
        }
        return samples;
      });
      await page.emulateMedia({ colorScheme: 'light' });
      const lightSurface = clusterColors(desktopEval.colorSamples).find((c) => c.role === 'surface-primary')?.hex;
      const clusteredDark = clusterColors(darkSamples.map((s) => ({ ...s, sourcePage: primaryUrl })));
      const darkSurface = clusteredDark.find((c) => c.role === 'surface-primary')?.hex;
      if (darkSurface && lightSurface && darkSurface !== lightSurface) {
        darkModeColors = clusteredDark.slice(0, 8);
      }
    } catch {
      // Dark emulation optional
    }

    // Inner-page crawl on desktop context before freeing desktop memory for mobile pass
    const pagesScanned = [primaryUrl];
    const pageEvaluations: Array<{ url: string; eval: DomEvaluationPayload }> = [
      { url: primaryUrl, eval: desktopEval },
    ];
    const allColorSamples: RawColorSample[] = desktopEval.colorSamples.map((s) => ({
      ...s,
      sourcePage: primaryUrl,
    }));
    const allSections: DomSectionSnapshot[] = desktopEval.sections.map((s) => ({
      ...s,
      sourcePage: primaryUrl,
    }));
    const allHtmlChunks = [finalHtml];
    const allInlineStyles: Array<{ css: string; base: string }> = desktopEval.inlineStyles.map((css) => ({
      css,
      base: primaryUrl,
    }));

    const innerUrls = pickInnerPages(new URL(primaryUrl), desktopEval.links, Math.max(0, maxPages - 1));
    if (innerUrls.length > 0) {
      await onProgress?.(`Scanning ${innerUrls.length} inner pages`, 66);
      for (const innerUrl of innerUrls) {
        let innerEval: DomEvaluationPayload | null = null;
        let scannedUrl = innerUrl;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            if (page.isClosed()) {
              page = await context.newPage();
              attachPageListeners(page);
            }
            await page.goto(innerUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 });
            await page.waitForTimeout(450);
            await stripNoiseElements(page).catch(() => {});
            innerEval = await evaluateDomTokens(page);
            scannedUrl = page.url() || innerUrl;
            break;
          } catch {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
        if (!innerEval) {
          continue;
        }
        pagesScanned.push(scannedUrl);
        pageEvaluations.push({ url: scannedUrl, eval: innerEval });
        allColorSamples.push(
          ...innerEval.colorSamples.map((s) => ({ ...s, sourcePage: scannedUrl }))
        );
        allSections.push(
          ...innerEval.sections.map((s) => ({ ...s, sourcePage: scannedUrl }))
        );
        allInlineStyles.push(
          ...innerEval.inlineStyles.map((css) => ({ css, base: scannedUrl }))
        );
        allHtmlChunks.push(await page.content().catch(() => ''));
      }
    }

    // Free desktop context BEFORE opening mobile context so both viewports never share container RAM
    await context.close().catch(() => {});

    // Mobile pass (if requested) for responsive typography deltas & mobile screenshot
    const mobileFontMap = new Map<string, number>();
    let mobileScreenshot: Buffer | undefined;
    if (viewports.includes('mobile')) {
      try {
        await onProgress?.('Inspecting mobile viewport (390x844)', 72);
        const mobileContext = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          reducedMotion: safeMode ? 'reduce' : 'no-preference',
          userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
        });
        await installSsrfRouteGuard(mobileContext, { blockImages: safeMode });
        const mobilePage = await mobileContext.newPage();
        await mobilePage.goto(primaryUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });
        try {
          await mobilePage.waitForLoadState('networkidle', { timeout: 5_000 });
        } catch {
          // Proceed
        }
        await stripNoiseElements(mobilePage).catch(() => {});
        if (!safeMode) {
          mobileScreenshot = await mobilePage.screenshot({ type: 'png', fullPage: false, timeout: 10_000 }).catch(() => undefined);
        }
        const mobileEval = await evaluateDomTokens(mobilePage);
        for (const t of mobileEval.typography) {
          mobileFontMap.set(t.role, t.fontSizePx);
        }
        await mobileContext.close().catch(() => {});
      } catch {
        // Mobile viewport failure must not fail the whole extraction; desktop data is sufficient
      }
    }

    // Parse all intercepted + inline CSS and 1 level of @import
    const cssVariables: Record<string, string> = {};
    const breakpointSet = new Set<string>();
    const keyframes: KeyframeToken[] = [];
    const seenKeyframes = new Set<string>();
    const easingCounts = new Map<string, number>();
    const durationCounts = new Map<number, number>();
    const gradientMap = new Map<string, GradientToken>();
    const importQueue: string[] = [];
    const fontDescriptors: FontFaceDescriptor[] = [];
    const seenDescriptors = new Set<string>();
    const detectedLibrarySet = new Set<string>(desktopEval.detectedLibraries);
    let supportsReducedMotion = false;
    let totalRules = 0;
    let totalDeclarations = 0;
    let importantCount = 0;
    let selectorCount = 0;

    const ingestParsedCss = (css: string, base?: string) => {
      const parsed = parseCssText(css, base);
      totalRules += parsed.ruleCount;
      totalDeclarations += parsed.declarationCount;
      importantCount += parsed.importantCount;
      selectorCount += parsed.selectorCount;
      Object.assign(cssVariables, parsed.cssVariables);
      parsed.breakpoints.forEach((b) => breakpointSet.add(b));
      parsed.fontFiles.forEach((f) => interceptedFonts.add(f));
      parsed.importUrls.forEach((u) => importQueue.push(u));
      if (parsed.hasPropertyRule) detectedLibrarySet.add('CSS @property');
      if (parsed.hasScrollTimeline) detectedLibrarySet.add('CSS scroll-timeline');
      if (parsed.supportsReducedMotion) supportsReducedMotion = true;
      for (const fd of parsed.fontDescriptors) {
        const dk = `${fd.family}:${fd.weight ?? ''}:${fd.style ?? ''}`;
        if (!seenDescriptors.has(dk) && fontDescriptors.length < 24) {
          seenDescriptors.add(dk);
          fontDescriptors.push(fd);
        }
      }
      for (const kf of parsed.keyframes) {
        if (!seenKeyframes.has(kf.name)) {
          seenKeyframes.add(kf.name);
          keyframes.push(kf);
        }
      }
      parsed.easings.forEach((c, k) => easingCounts.set(k, (easingCounts.get(k) ?? 0) + c));
      parsed.durationsMs.forEach((c, k) => durationCounts.set(k, (durationCounts.get(k) ?? 0) + c));
      parsed.gradients.forEach((g, k) => {
        const prev = gradientMap.get(k);
        if (prev) prev.usageCount += g.usageCount;
        else gradientMap.set(k, g);
      });
      const sourcePage = base && pagesScanned.includes(base) ? base : pagesScanned[0];
      for (const raw of parsed.rawColors) {
        allColorSamples.push({ raw, context: 'accent', weight: 1, sourcePage });
      }
    };

    for (const item of interceptedCssTexts) ingestParsedCss(item.css, item.url);
    for (const item of allInlineStyles) ingestParsedCss(item.css, item.base);

    // Fetch up to 6 unique @import stylesheets (1 level deep) with SSRF check
    for (const importUrl of Array.from(new Set(importQueue)).slice(0, 6)) {
      try {
        await assertSafePublicDestination(importUrl);
        const res = await fetch(importUrl, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const css = await res.text();
          ingestParsedCss(css, importUrl);
        }
      } catch {
        // Ignore blocked or unreachable @import
      }
    }

    // Aggregate typography across all scanned pages with per-page attribution
    const typeScaleMap = new Map<string, TypographyToken & { _pages: Set<string> }>();
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const t of ev.typography) {
        const key = `${t.role}:${t.fontSizePx}:${t.fontWeight}`;
        const existing = typeScaleMap.get(key);
        if (existing) {
          existing._pages.add(pageUrl);
        } else {
          typeScaleMap.set(key, {
            role: t.role,
            fontFamily: t.fontFamily,
            fontSize: `${t.fontSizePx}px`,
            fontSizePx: t.fontSizePx,
            mobileFontSizePx: mobileFontMap.get(t.role),
            fontWeight: t.fontWeight,
            lineHeight: t.lineHeight,
            letterSpacing: t.letterSpacing,
            textTransform: t.textTransform !== 'none' ? t.textTransform : undefined,
            sampleText: t.sampleText,
            sourcePage: pageUrl,
            _pages: new Set([pageUrl]),
          });
        }
      }
    }
    const typeScale: TypographyToken[] = Array.from(typeScaleMap.values()).map(({ _pages, ...token }) => {
      const pages = Array.from(_pages);
      const intro = token.sourcePage || pages[0] || primaryUrl;
      return {
        ...token,
        sourcePages: pages,
        breakpoint:
          token.mobileFontSizePx && token.mobileFontSizePx !== token.fontSizePx ? ('shared' as const) : ('desktop' as const),
        provenance: {
          introducedOn: intro,
          inheritedBy: pages.filter((p) => p !== intro),
        },
      };
    });

    const h1 = typeScale.find((t) => t.role === 'h1')?.fontSizePx;
    const body = typeScale.find((t) => t.role === 'body')?.fontSizePx;
    const modularRatio = h1 && body && body > 0 ? Math.round((h1 / body) * 100) / 100 : undefined;

    const fontFamilies = Array.from(
      new Set(
        typeScale
          .flatMap((t) => t.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')))
          .filter((f) => f && !['sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system'].includes(f.toLowerCase()))
      )
    ).slice(0, 10);

    // Aggregate spacing, radii, shadows across all scanned pages
    const allSpacingPx = pageEvaluations.flatMap((p) => p.eval.spacingPx);
    const baseGridPx = inferBaseGrid(allSpacingPx);
    const spacingFreq = new Map<number, { count: number; pages: Set<string> }>();
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const px of ev.spacingPx) {
        const prev = spacingFreq.get(px);
        if (prev) {
          prev.count += 1;
          prev.pages.add(pageUrl);
        } else {
          spacingFreq.set(px, { count: 1, pages: new Set([pageUrl]) });
        }
      }
    }
    const spacing: SpacingToken[] = Array.from(spacingFreq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 12)
      .sort((a, b) => a[0] - b[0])
      .map(([px, info], i) => {
        const pages = Array.from(info.pages);
        const intro = pages[0] || primaryUrl;
        return {
          name: `space-${i + 1}`,
          px,
          rem: `${Math.round((px / 16) * 1000) / 1000}rem`,
          usageCount: info.count,
          sourcePage: intro,
          sourcePages: pages,
          provenance: {
            introducedOn: intro,
            inheritedBy: pages.filter((p) => p !== intro),
          },
        };
      });

    const radiiFreq = new Map<number, { value: string; count: number; pages: Set<string> }>();
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const r of ev.radii) {
        const prev = radiiFreq.get(r.px);
        if (prev) {
          prev.count += 1;
          prev.pages.add(pageUrl);
        } else {
          radiiFreq.set(r.px, { value: r.value, count: 1, pages: new Set([pageUrl]) });
        }
      }
    }
    const radii: RadiusToken[] = Array.from(radiiFreq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .sort((a, b) => a[0] - b[0])
      .map(([px, info], i) => {
        const pages = Array.from(info.pages);
        const intro = pages[0] || primaryUrl;
        return {
          name: i === 0 ? 'radius-sm' : i === 1 ? 'radius-md' : `radius-${i + 1}`,
          value: info.value,
          px,
          usageCount: info.count,
          sourcePage: intro,
          sourcePages: pages,
          provenance: {
            introducedOn: intro,
            inheritedBy: pages.filter((p) => p !== intro),
          },
        };
      });

    const shadowFreq = new Map<string, { count: number; pages: Set<string> }>();
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const s of ev.shadows) {
        const prev = shadowFreq.get(s);
        if (prev) {
          prev.count += 1;
          prev.pages.add(pageUrl);
        } else {
          shadowFreq.set(s, { count: 1, pages: new Set([pageUrl]) });
        }
      }
    }
    const shadows: ShadowToken[] = Array.from(shadowFreq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .map(([value, info], i) => {
        const pages = Array.from(info.pages);
        const intro = pages[0] || primaryUrl;
        return {
          name: `shadow-${i + 1}`,
          value,
          usageCount: info.count,
          sourcePage: intro,
          sourcePages: pages,
          provenance: {
            introducedOn: intro,
            inheritedBy: pages.filter((p) => p !== intro),
          },
        };
      });

    for (const { eval: ev } of pageEvaluations) {
      for (const e of ev.easings) easingCounts.set(e, (easingCounts.get(e) ?? 0) + 1);
      for (const d of ev.durationsMs) durationCounts.set(d, (durationCounts.get(d) ?? 0) + 1);
    }

    const easings = Array.from(easingCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, usageCount], i) => ({ name: `ease-${i + 1}`, value, usageCount }));

    const durations = Array.from(durationCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .sort((a, b) => a[0] - b[0])
      .map(([ms, usageCount], i) => ({ name: `duration-${i + 1}`, ms, value: `${ms}ms`, usageCount }));

    // Normalize section background hexes
    const normalizedSections = allSections.map((s) => ({
      ...s,
      backgroundHex: s.backgroundHex ? normalizeColor(s.backgroundHex)?.hex : undefined,
    }));

    const { blueprints, componentLibrary, icons, images } = buildComponentBlueprints(
      normalizedSections,
      allHtmlChunks.join('\n')
    );

    const compositorOnlyCount = desktopEval.componentAnimations.filter((a) => a.compositorSafe).length;
    const layoutTriggeringCount = desktopEval.componentAnimations.filter((a) => !a.compositorSafe).length;
    const motionAuditNotes: string[] = [];
    if (compositorOnlyCount > 0) {
      motionAuditNotes.push(`${compositorOnlyCount} active animation(s) run on compositor properties (transform/opacity).`);
    }
    if (layoutTriggeringCount > 0) {
      motionAuditNotes.push(`${layoutTriggeringCount} active animation(s) mutate layout/paint properties (consider transforming instead).`);
    }
    if (supportsReducedMotion) {
      motionAuditNotes.push('Stylesheets honor @media (prefers-reduced-motion) accessibility fallback.');
    }

    const motionAudit: MotionAuditSummary = {
      compositorOnlyCount,
      layoutTriggeringCount,
      prefersReducedMotionSupported: supportsReducedMotion,
      notes: motionAuditNotes,
    };

    const clusteredColors = clusterColors(allColorSamples);
    const zIndexLayers = Array.from(new Set(desktopEval.zIndexes)).sort((a, b) => a - b).slice(0, 10);
    const cssStats: CssTelemetryStats = {
      totalStylesheets: interceptedCssTexts.length,
      totalRules,
      totalDeclarations,
      uniqueSelectors: selectorCount,
      importantCount,
      customPropertiesCount: Object.keys(cssVariables).length,
      uniqueColorCount: clusteredColors.length,
      uniqueFontSizeCount: new Set(typeScale.map((t) => t.fontSizePx)).size,
      maxZIndex: zIndexLayers.length > 0 ? zIndexLayers[zIndexLayers.length - 1] : 0,
    };

    return {
      finalUrl: pagesScanned[0],
      title: desktopEval.title,
      pagesScanned,
      stylesheetsLoaded: interceptedCssTexts.length,
      colors: clusteredColors,
      darkModeColors,
      gradients: Array.from(gradientMap.values()).sort((a, b) => b.usageCount - a.usageCount).slice(0, 8),
      cssVariables,
      fontFamilies,
      fontFiles: Array.from(interceptedFonts).slice(0, 20),
      fontDescriptors,
      typeScale,
      modularRatio,
      baseGridPx,
      spacing,
      containerMaxWidths: Array.from(new Set(desktopEval.containerMaxWidths)).slice(0, 5),
      gridTemplates: Array.from(new Set(desktopEval.gridTemplates)).slice(0, 6),
      breakpoints: Array.from(breakpointSet),
      radii,
      shadows,
      backdropFilters: Array.from(new Set(desktopEval.backdropFilters)).slice(0, 5),
      zIndexLayers,
      easings,
      durations,
      keyframes: keyframes.slice(0, 12),
      interactions,
      scroll: scrollInfo,
      bars,
      textMotion: desktopEval.textMotion,
      componentAnimations: desktopEval.componentAnimations,
      detectedLibraries: Array.from(detectedLibrarySet),
      motionAudit,
      cssStats,
      components: blueprints,
      componentLibrary,
      icons,
      images,
      desktopScreenshot,
      mobileScreenshot,
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
