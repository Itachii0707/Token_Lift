import * as cheerio from 'cheerio';
import dns from 'node:dns/promises';
import net from 'node:net';
import { chromium, firefox, type Browser, type BrowserContext, type Page } from 'playwright';
import { clusterColors, normalizeColor, type RawColorSample } from './color.js';
import { parseStaticDesignRules, sliceCssByCoverage, type CssUsedRange } from './css.js';
import { buildComponentBlueprints, type DomSectionSnapshot } from './components.js';
import {
  detectBotWall,
  detectJsShell,
  discoverPagesFromSitemap,
  parseRobotsDisallow,
  pickInnerPages,
} from './crawler.js';
import { parseCssText } from './css.js';
import type {
  BarTransitionSpec,
  ComponentBlueprint,
  ComponentLibrary,
  ComponentStateMatrixEntry,
  ComponentMotionBinding,
  CssTelemetryStats,
  ExtractionLivePreview,
  FontFaceDescriptor,
  GradientToken,
  ImageMetric,
  InteractionDelta,
  ContrastPairSample,
  BrowserExtractionOptions,
  ComputedAnimationToken,
  FormStateToken,
  GsapsTweenSpec,
  JsAnimationEvidence,
  SectionCopyEntry,
  MediaInventoryItem,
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
import { assertSafePublicDestination, fetchPublicPinned, isBlockedIp } from './url.js';
import { exceedsHtmlDepthLimit } from './html-guard.js';
import { computeImageSimilarity } from './screenshot-match.js';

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

export interface PlaywrightCaptureOptions {
  forceSafeMode?: boolean;
  browserOptions?: BrowserExtractionOptions;
  signal?: AbortSignal;
}

export interface BrowserCaptureOutput {
  finalUrl: string;
  title: string;
  pagesScanned: string[];
  pageTitles?: Record<string, string>;
  html?: string;
  stylesheetsLoaded: number;
  colors: ReturnType<typeof clusterColors>;
  contrastSamples?: ContrastPairSample[];
  captureTier?: 'rich' | 'safe-mode' | 'static' | 'manual';
  browserEngine?: 'chromium' | 'firefox';
  locale?: string;
  gradients: GradientToken[];
  cssVariables: Record<string, string>;
  cssVariableScopes?: Record<string, Record<string, string>>;
  cssCoveragePct?: number | null;
  unusedCssBytes?: number;
  unusedCssPct?: number | null;
  orphanedCustomProperties?: number;
  shadowRootsScanned?: number;
  declaredAnimationCount?: number;
  fontFamilies: string[];
  fontFiles: string[];
  fontLoadedFamilies?: string[];
  fontStatuses?: Array<{ family: string; weight?: string; style?: string; status: string }>;
  renderedFonts?: Array<{ family: string; glyphCount: number; isLocal: boolean }>;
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
  computedAnimations?: ComputedAnimationToken[];
  gsapTweens?: GsapsTweenSpec[];
  jsAnimations?: JsAnimationEvidence[];
  formElements?: FormStateToken[];
  mediaInventory?: MediaInventoryItem[];
  framesScanned?: number;
  framesSkipped?: number;
  textCoverage?: { visibleWords: number; capturedWords: number };
  sectionCoverage?: { detected: number; captured: number };
  detectedLibraries?: string[];
  motionAudit?: MotionAuditSummary;
  cssStats?: CssTelemetryStats;
  darkModeColors?: ReturnType<typeof clusterColors>;
  components: ComponentBlueprint[];
  componentStateMatrix?: ComponentStateMatrixEntry[];
  sectionCopy?: SectionCopyEntry[];
  scrollStoryboards?: Array<{ scrollY: number; screenshot: Buffer }>;
  canvasShots?: Array<{ label: string; width?: number; height?: number; screenshot: Buffer }>;
  componentLibrary?: ComponentLibrary[];
  icons: SvgIcon[];
  images: ImageMetric[];
  desktopScreenshot?: Buffer;
  desktopFullPageScreenshot?: Buffer;
  tabletScreenshot?: Buffer;
  previewSimilarityPct?: number;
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
  contrastSamples: ContrastPairSample[];
  shadowRootsScanned: number;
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
  paddingPx: number[];
  marginPx: number[];
  gapPx: number[];
  radii: Array<{ value: string; px: number }>;
  shadows: string[];
  backdropFilters: string[];
  zIndexes: number[];
  containerMaxWidths: string[];
  gridTemplates: string[];
  easings: string[];
  durationsMs: number[];
  sections: DomSectionSnapshot[];
  textCoverage: { visibleWords: number; capturedWords: number };
  sectionCoverage: { detected: number; captured: number };
  textMotion: TextMotionSpec[];
  componentAnimations: ComponentMotionBinding[];
  computedAnimations: ComputedAnimationToken[];
  waapiKeyframes: KeyframeToken[];
  gsapTweens: GsapsTweenSpec[];
  formElements: FormStateToken[];
  mediaInventory: MediaInventoryItem[];
  framesScanned: number;
  framesSkipped: number;
  detectedLibraries: string[];
  interactiveTargets: Array<{
    selector: string;
    elementType: InteractionDelta['elementType'];
    transition: string;
    before: Record<string, string>;
  }>;
}

/**
 * Synthesizes `@keyframes` CSS text from WAAPI `getKeyframes()` frames.
 * Mirrored inline inside the page evaluate (serialized functions cannot
 * capture module scope) — keep the two implementations in sync.
 */
export function keyframesCssText(name: string, frames: Array<Record<string, unknown>>): string {
  const blocks = frames.map((frame) => {
    const pct = typeof frame.offset === 'number' ? `${Math.round(frame.offset * 100)}%` : '0%';
    const decls = Object.entries(frame)
      .filter(([key]) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key))
      .map(([key, value]) => `${key.replace(/([A-Z])/g, '-$1').toLowerCase()}: ${String(value)}`)
      .join('; ');
    const ease =
      typeof frame.easing === 'string' && frame.easing !== 'linear'
        ? `animation-timing-function: ${frame.easing}; `
        : '';
    return `  ${pct} { ${ease}${decls} }`;
  });
  return `@keyframes ${name} {\n${blocks.join('\n')}\n}`;
}

/**
 * Installs a MutationObserver recorder (used via addInitScript before page
 * scripts run) that aggregates style/class mutations per element+property.
 * This observes JS-driven animation (GSAP inline-style tweens, WAAPI style
 * writes, framework state animations) that neither WAAPI inspection nor
 * module-global inspection can see. Self-contained: serialized into the page.
 */
export function tlMutationRecorderInit(): void {
  const w = window as unknown as {
    __tlMut?: Map<string, { hint: string; prop: string; from: string; to: string; count: number }>;
    __tlMutSummary?: () => Array<{ hint: string; prop: string; from: string; to: string; count: number }>;
  };
  if (w.__tlMut) return;
  const map = new Map<string, { hint: string; prop: string; from: string; to: string; count: number }>();
  w.__tlMut = map;
  w.__tlMutSummary = () => Array.from(map.values()).filter((e) => e.count >= 2).slice(0, 40);
  const PROPS = ['transform', 'opacity', 'background-color', 'color', 'translate', 'scale', 'rotate', 'filter', 'clip-path'];
  const hintOf = (el: Element): string => {
    const id = el.id ? `#${el.id}` : '';
    const cls =
      typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  };
  const pending = new Set<Element>();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    for (const el of pending) {
      const cs = getComputedStyle(el);
      const hint = hintOf(el);
      for (const p of PROPS) {
        const key = `${hint}|${p}`;
        const val = cs.getPropertyValue(p);
        const prev = map.get(key);
        if (!prev) map.set(key, { hint, prop: p, from: val, to: val, count: 1 });
        else if (prev.to !== val) {
          prev.to = val;
          prev.count += 1;
        }
      }
      if (map.size > 600) {
        const first = map.keys().next().value;
        if (first) map.delete(first);
      }
    }
    pending.clear();
  };
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes' && r.target instanceof Element) pending.add(r.target);
    }
    if (!scheduled && pending.size > 0) {
      scheduled = true;
      requestAnimationFrame(flush);
    }
  });
  const start = () => {
    try {
      obs.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['style', 'class'] });
    } catch {
      // documentElement may be replaced during navigation; DOMContentLoaded retry below.
    }
  };
  start();
  document.addEventListener('DOMContentLoaded', start, { once: true });
}

export async function installJsAnimationRecorder(page: Page): Promise<void> {
  await page.addInitScript(tlMutationRecorderInit);
}

export async function readJsAnimationEvidence(page: Page): Promise<JsAnimationEvidence[]> {
  return page
    .evaluate(() => {
      const w = window as unknown as {
        __tlMutSummary?: () => Array<{ hint: string; prop: string; from: string; to: string; count: number }>;
      };
      const rows = typeof w.__tlMutSummary === 'function' ? w.__tlMutSummary() : [];
      return rows.map((r) => ({ selectorHint: r.hint, property: r.prop, from: r.from, to: r.to, changes: r.count }));
    })
    .catch(() => []);
}

function classifyDeclaredColorContext(cssProperty?: string): RawColorSample['context'] {
  const prop = (cssProperty ?? '').toLowerCase();
  if (/border|outline|line|stroke|divider/.test(prop)) return 'border';
  if (/text|ink|fg|foreground|muted/.test(prop)) return 'text';
  if (/bg|background|surface|paper|canvas|card/.test(prop)) return 'background';
  return 'accent';
}

function inferBaseGrid(spacingFreq: Map<number, { count: number; pages: Set<string> }>): number {
  // Prefer an explicitly declared --space / --spacing-unit custom property.
  // Otherwise score candidate bases by how much total spacing weight lands on their multiples.
  const total = Array.from(spacingFreq.values()).reduce((s, v) => s + v.count, 0);
  if (total === 0) return 4;
  let bestBase = 4;
  let bestScore = -1;
  for (const base of [4, 8, 12, 16]) {
    const covered = Array.from(spacingFreq.entries())
      .filter(([px]) => px > 0 && px % base === 0)
      .reduce((s, [, info]) => s + info.count, 0);
    // Prefer coarser grids only when they cover nearly as much as 4px,
    // avoiding an 8px grid that drops half the real scale.
    const score = covered / total - (base - 4) * 0.035;
    if (score > bestScore) {
      bestScore = score;
      bestBase = base;
    }
  }
  return bestBase;
}

/** Strips CR/LF (header injection), trims, and caps a user-supplied Cookie header. */
export function sanitizeCookieHeader(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\r\n]+/g, ' ').trim().slice(0, 8192);
  return cleaned || undefined;
}

/**
 * Returns request headers with the Cookie header set only when the request
 * origin exactly matches the extraction target origin. Cross-origin requests
 * (subresources, redirects to other hosts) are returned unchanged.
 */
export function withOriginCookieHeader(
  requestUrl: string,
  headers: Record<string, string>,
  targetOrigin?: string,
  cookieHeader?: string
): Record<string, string> {
  if (!cookieHeader || !targetOrigin) return headers;
  try {
    if (new URL(requestUrl).origin !== targetOrigin) return headers;
  } catch {
    return headers;
  }
  const out: Record<string, string> = { ...headers };
  for (const key of Object.keys(out)) {
    if (key.toLowerCase() === 'cookie') delete out[key];
  }
  out.cookie = cookieHeader;
  return out;
}

export async function installSsrfRouteGuard(
  context: BrowserContext,
  options?: { blockImages?: boolean; targetOrigin?: string; cookieHeader?: string }
): Promise<void> {
  const dnsCache = new Map<string, { allowed: boolean; expiresAt: number }>();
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

    // Enforce the same standard-port allowlist as initial URL validation on every
    // redirect/subresource request (blocks https://public-host:2375 style probes).
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
      await route.abort('blockedbyclient');
      return;
    }

    if (TRACKER_OR_NOISE_RE.test(parsed.hostname) || HEAVY_MEDIA_OR_3D_RE.test(parsed.pathname)) {
      await route.abort('blockedbyclient');
      return;
    }

    const host = parsed.hostname.toLowerCase();
    const cached = dnsCache.get(host);
    let allowed: boolean;
    if (cached && cached.expiresAt > Date.now()) {
      allowed = cached.allowed;
    } else {
      try {
        const records = await dns.lookup(host, { all: true });
        allowed = records.length > 0 && records.every((r) => !isBlockedIp(r.address));
      } catch {
        allowed = false;
      }
      dnsCache.set(host, { allowed, expiresAt: Date.now() + 30_000 });
    }

    if (!allowed) {
      await route.abort('blockedbyclient');
      return;
    }

    // Authenticated extraction: inject the session cookie ONLY on the target origin.
    if (options?.cookieHeader && options?.targetOrigin) {
      const headers = withOriginCookieHeader(reqUrl, req.headers(), options.targetOrigin, options.cookieHeader);
      await route.continue({ headers });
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
    const docHeight = Math.min(document.documentElement.scrollHeight, 16000);
    const step = Math.max(400, Math.floor(window.innerHeight * 0.75));
    // Lenis-driven sites hijack window scroll; drive their instance directly
    // so scroll-triggered reveals actually fire during capture.
    const lenis = (window as unknown as { lenis?: { scrollTo: (y: number, o?: Record<string, unknown>) => void } }).lenis;
    const scrollToY = (y: number) => {
      if (lenis?.scrollTo) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    };
    const observedProperties = new Set<string>();
    let scrollRevealCount = 0;

    const header = document.querySelector('header, nav');
    const initialHeaderPos = header ? getComputedStyle(header).position : '';
    const initialHeaderHeight = header ? Math.round(header.getBoundingClientRect().height) : 0;

    const tracked = Array.from(document.querySelectorAll('section, article, main > div')).slice(0, 40);
    const hintOf = (el: Element): string => {
      const id = el.id ? `#${el.id}` : '';
      const cls =
        typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const samples: Array<{ selectorHint: string; scrollY: number; opacity: string; transform: string }> = [];
    const sampled = new Set<number>();
    let prevStyles = tracked.map((el) => {
      const cs = getComputedStyle(el);
      return { opacity: cs.opacity, transform: cs.transform };
    });
    const revealed = new Set<number>();

    for (let y = 0; y <= docHeight; y += step) {
      scrollToY(y);
      await new Promise((r) => setTimeout(r, 120));
      const nextStyles = tracked.map((el) => {
        const cs = getComputedStyle(el);
        return { opacity: cs.opacity, transform: cs.transform };
      });
      for (let i = 0; i < tracked.length; i++) {
        if (revealed.has(i)) continue;
        const changedOpacity = nextStyles[i].opacity !== prevStyles[i].opacity;
        const changedTransform = nextStyles[i].transform !== prevStyles[i].transform;
        if (changedOpacity || changedTransform) {
          revealed.add(i);
          scrollRevealCount++;
          if (!sampled.has(i) && samples.length < 24) {
            sampled.add(i);
            samples.push({
              selectorHint: hintOf(tracked[i]),
              scrollY: y,
              opacity: nextStyles[i].opacity,
              transform: nextStyles[i].transform,
            });
          }
          if (changedOpacity) observedProperties.add('opacity');
          if (changedTransform) observedProperties.add('transform');
        }
      }
      prevStyles = nextStyles;
    }

    // Dwell at the bottom so scroll-triggered lazy content can load/paint, then
    // wait for late webfonts before the caller screenshots or evaluates tokens.
    await new Promise((r) => setTimeout(r, 250));
    await Promise.race([
      document.fonts?.ready ?? Promise.resolve(),
      new Promise((r) => setTimeout(r, 1500)),
    ]);

    const postHeaderPos = header ? getComputedStyle(header).position : '';
    const stickyHeader =
      initialHeaderPos === 'sticky' ||
      initialHeaderPos === 'fixed' ||
      postHeaderPos === 'sticky' ||
      postHeaderPos === 'fixed';

    scrollToY(0);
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
      samples,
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

      const describeSelector = (el: Element): string => {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
        const cls = typeof el.className === 'string'
          ? el.className.trim().split(/\s+/).slice(0, 2).map((c) => `.${c.replace(/[^a-zA-Z0-9_-]/g, '')}`).join('')
          : '';
        return `${tag}${id}${cls}`.slice(0, 80);
      };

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
          selector: describeSelector(entry.el),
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
  const offsets = [120, 360, 720, 1200];
  const scrolledSnapshots: Array<Awaited<ReturnType<typeof readBarsSnapshot>>> = [];
  for (const y of offsets) {
    await page.evaluate((top) => {
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.min(top, maxY), behavior: 'instant' as ScrollBehavior });
    }, y);
    await page.waitForTimeout(140);
    scrolledSnapshots.push(await readBarsSnapshot());
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(80);

  const specs: BarTransitionSpec[] = [];
  for (const base of atZero) {
    const changed = scrolledSnapshots
      .map((snap) => snap.find((m) => m.region === base.region))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
    const mid = changed[changed.length - 1] ?? changed[0];
    const notes: string[] = [];
    let scrollBehavior: BarTransitionSpec['scrollBehavior'] =
      base.position === 'sticky' ? 'sticky' : base.position === 'fixed' ? 'fixed-overlay' : 'static';

    const transformChange = changed.find((m) => m.transform !== base.transform || m.opacity !== base.opacity);
    const heightChange = changed.find((m) => Math.abs(m.height - base.height) >= 4);
    const surfaceChange = changed.find((m) => m.backdrop !== base.backdrop || m.bg !== base.bg);
    if (transformChange) {
      scrollBehavior = 'hide-on-scroll';
      notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} animates transform/opacity on scroll.`);
    } else if (heightChange) {
      scrollBehavior = 'shrink-on-scroll';
      notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} resizes on scroll (${base.height}px -> ${heightChange.height}px).`);
    } else if (surfaceChange) {
      scrollBehavior = 'glass-on-scroll';
      notes.push(`${base.region === 'top-bar' ? 'Top bar' : 'Bottom bar'} shifts surface/blur on scroll (${base.bg} -> ${surfaceChange.bg}).`);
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
      .slice(0, 300)
      .map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: (a.textContent || '').trim().slice(0, 60),
      }));

    const inlineStyles = Array.from(document.querySelectorAll('style'))
      .map((s) => s.textContent || '')
      .filter(Boolean);

    const colorSamples: RawColorSample[] = [];
    const contrastSamples: DomEvaluationPayload['contrastSamples'] = [];
    const typography: DomEvaluationPayload['typography'] = [];
    const spacingPx: number[] = [];
    const paddingPx: number[] = [];
    const marginPx: number[] = [];
    const gapPx: number[] = [];
    const radii: Array<{ value: string; px: number }> = [];

    // Browser-native color resolution handles modern CSS (oklch, lab, color-mix, color(srgb))
    // that regex-based CSS parsers cannot decode.
    const makeProbe = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      return canvas.getContext('2d', { willReadFrequently: true });
    };
    const probeCtx = makeProbe();
    const stackCtx = makeProbe();
    const toHex = (r: number, g: number, b: number) =>
      `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    const resolveCssColor = (value: string): { hex: string; alpha: number } | null => {
      if (!probeCtx || !value || /^(transparent|none|inherit|currentcolor)$/i.test(value.trim())) return null;
      let candidate = value.trim();
      // Chromium keeps light-dark() unresolved in computed styles; canvas cannot parse it.
      const lightDark = candidate.match(/^light-dark\(\s*([\s\S]+?)\s*,\s*([\s\S]+?)\s*\)$/i);
      if (lightDark) {
        candidate = window.matchMedia('(prefers-color-scheme: dark)').matches ? lightDark[2] : lightDark[1];
      }
      probeCtx.globalAlpha = 1;
      probeCtx.clearRect(0, 0, 1, 1);
      // Sentinel detection: assigning an invalid color leaves fillStyle unchanged.
      probeCtx.fillStyle = '#010203';
      probeCtx.fillStyle = candidate;
      if (probeCtx.fillStyle === '#010203') return null;
      probeCtx.clearRect(0, 0, 1, 1);
      probeCtx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = probeCtx.getImageData(0, 0, 1, 1).data;
      if (a === 0) return null;
      return { hex: toHex(r, g, b), alpha: Math.round((a / 255) * 100) / 100 };
    };
    const effectiveBackdrop = (el: Element): { hex: string; alpha: number } => {
      if (!stackCtx) return { hex: '#ffffff', alpha: 1 };
      const chain: Element[] = [];
      let cur: Element | null = el.parentElement;
      while (cur) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      chain.reverse();
      stackCtx.globalAlpha = 1;
      stackCtx.clearRect(0, 0, 1, 1);
      stackCtx.fillStyle = '#ffffff';
      stackCtx.fillRect(0, 0, 1, 1);
      for (const ancestor of chain) {
        const acs = getComputedStyle(ancestor);
        const bg = resolveCssColor(acs.backgroundColor);
        if (bg && bg.alpha > 0) {
          stackCtx.globalAlpha = Number.isFinite(parseFloat(acs.opacity)) ? parseFloat(acs.opacity) : 1;
          stackCtx.fillStyle = bg.hex;
          stackCtx.fillRect(0, 0, 1, 1);
          stackCtx.globalAlpha = 1;
        }
      }
      const [r, g, b] = stackCtx.getImageData(0, 0, 1, 1).data;
      return { hex: toHex(r, g, b), alpha: 1 };
    };
    const selectorHint = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const label = el.getAttribute('aria-label')?.trim().slice(0, 24);
      return `${tag}${cls ? `.${cls}` : ''}${label ? `[aria-label="${label}"]` : ''}`.slice(0, 64);
    };
    const shadows: string[] = [];
    const backdropFilters: string[] = [];
    const zIndexes: number[] = [];
    const containerMaxWidths: string[] = [];
    const gridTemplates: string[] = [];
    const easings: string[] = [];
    const durationsMs: number[] = [];
    const computedAnimations = new Map<string, ComputedAnimationToken>();
    const declaredBindings: ComponentMotionBinding[] = [];
    const declaredSeen = new Set<string>();
    const bindingLayoutProps = new Set([
      'width', 'height', 'top', 'left', 'right', 'bottom', 'inset',
      'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'font-size', 'grid-template-columns', 'flex-basis', 'border-width',
    ]);

    // Traverse open shadow roots so web components are sampled alongside light DOM.
    let shadowRootsScanned = 0;
    const collectElements = (root: ParentNode): Element[] => {
      const out: Element[] = Array.from(root.querySelectorAll('*'));
      const queue = out.filter((el) => el.shadowRoot);
      while (queue.length > 0) {
        const host = queue.shift()!;
        shadowRootsScanned += 1;
        for (const inner of Array.from(host.shadowRoot!.querySelectorAll('*'))) {
          out.push(inner);
          if (inner.shadowRoot) queue.push(inner);
        }
      }
      return out;
    };
    const allElements: Element[] = collectElements(document);

    // Same-origin iframe traversal (cross-origin frames are skipped and counted).
    // Nested frames are followed breadth-first up to 5 documents total.
    let framesScanned = 0;
    let framesSkipped = 0;
    const frameDocs: Document[] = [];
    const frameQueue: HTMLIFrameElement[] = Array.from(document.querySelectorAll('iframe'));
    while (frameQueue.length > 0 && frameDocs.length < 5) {
      const frame = frameQueue.shift()!;
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        doc = null;
      }
      if (!doc) {
        framesSkipped += 1;
        continue;
      }
      framesScanned += 1;
      frameDocs.push(doc);
      allElements.push(...collectElements(doc));
      for (const nested of Array.from(doc.querySelectorAll('iframe')) as HTMLIFrameElement[]) {
        frameQueue.push(nested);
      }
    }

    const visibleElements = allElements
      .filter((el) =>
        /^(html|body|header|nav|main|section|article|footer|div|h[1-6]|p|a|button|input|select|textarea|span|code|pre|svg)$/i.test(el.tagName)
      )
      .slice(0, 1000);

    const seenTypeKeys = new Set<string>();

    for (const el of visibleElements) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

      const areaWeight = Math.min(10, Math.max(1, Math.round((rect.width * rect.height) / 50000)));
      const tag = el.tagName.toLowerCase();
      const hint = selectorHint(el);

      if (cs.backgroundColor) {
        colorSamples.push({
          raw: cs.backgroundColor,
          context: tag === 'button' || el.getAttribute('role') === 'button' ? 'accent' : 'background',
          weight: areaWeight,
          selectorHint: hint,
          evidenceKind: 'computed',
        });
      }
      if (cs.color) {
        colorSamples.push({
          raw: cs.color,
          context: tag === 'a' || tag === 'button' ? 'accent' : 'text',
          weight: 1,
          selectorHint: hint,
          evidenceKind: 'computed',
        });
      }
      if (cs.borderTopWidth !== '0px' && cs.borderTopColor) {
        colorSamples.push({ raw: cs.borderTopColor, context: 'border', weight: 1, selectorHint: hint, evidenceKind: 'computed' });
      }
      if (tag === 'svg') {
        if (cs.fill && cs.fill !== 'none') colorSamples.push({ raw: cs.fill, context: 'svg', weight: 1, selectorHint: hint, evidenceKind: 'computed' });
        if (cs.stroke && cs.stroke !== 'none') colorSamples.push({ raw: cs.stroke, context: 'svg', weight: 1, selectorHint: hint, evidenceKind: 'computed' });
      }

      // Pseudo-element colours (generated icon glyphs, decorative bars, bullets):
      // ::before/::after with real content contribute their computed colours.
      for (const pseudo of ['::before', '::after'] as const) {
        const pcs = getComputedStyle(el, pseudo);
        const content = pcs.content;
        if (!content || content === 'none' || content === 'normal') continue;
        if (pcs.color) {
          colorSamples.push({ raw: pcs.color, context: 'text', weight: 1, selectorHint: `${hint}${pseudo}`, evidenceKind: 'computed' });
        }
        const pseudoBg = resolveCssColor(pcs.backgroundColor);
        if (pseudoBg && pseudoBg.alpha > 0) {
          colorSamples.push({ raw: pcs.backgroundColor, context: 'background', weight: 1, selectorHint: `${hint}${pseudo}`, evidenceKind: 'computed' });
        }
      }

      // Real rendered foreground/background contrast pair for text-bearing elements.
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0
      );
      if (hasDirectText && cs.fontSize && parseFloat(cs.fontSize) > 0) {
        const fg = resolveCssColor(cs.color);
        const ownBg = resolveCssColor(cs.backgroundColor);
        const bg = ownBg && ownBg.alpha >= 0.99 ? ownBg : effectiveBackdrop(el);
        if (fg && bg) {
          const pairKey = `${fg.hex}:${fg.alpha}:${bg.hex}:${tag}`;
          const existing = contrastSamples.find(
            (s) => `${s.foregroundHex}:${s.foregroundAlpha}:${s.backgroundHex}:${s.context}` === pairKey &&
              s.selectorHint === hint
          );
          if (existing) existing.count += 1;
          else if (contrastSamples.length < 240) {
            contrastSamples.push({
              foregroundHex: fg.hex,
              backgroundHex: bg.hex,
              foregroundAlpha: fg.alpha,
              backgroundAlpha: bg.alpha,
              selectorHint: hint,
              state: 'default',
              context: tag === 'a' ? 'link' : tag === 'button' ? 'button' : 'text',
              count: 1,
            });
          }
        }

        // Gradient contrast: test each color stop against the foreground and keep
        // the worst-case ratio in buildWcagAudit.
        if (/gradient\(/i.test(cs.backgroundImage)) {
          const stopMatches = cs.backgroundImage.match(
            /(?:#[0-9a-f]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)|ok(?:lab|lch)\([^)]+\)|lab\([^)]+\)|lch\([^)]+\)|color\([^)]+\)|color-mix\([^;{}]+\))/gi
          ) ?? [];
          for (const rawStop of stopMatches.slice(0, 4)) {
            const stop = resolveCssColor(rawStop);
            if (!stop || !fg || contrastSamples.length >= 300) continue;
            contrastSamples.push({
              foregroundHex: fg.hex,
              backgroundHex: stop.hex,
              foregroundAlpha: fg.alpha,
              backgroundAlpha: stop.alpha,
              selectorHint: `${hint} [gradient]`,
              state: 'default',
              context: tag === 'a' ? 'link' : tag === 'button' ? 'button' : 'text',
              count: 1,
            });
          }
        }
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
        const tKey = `${role}:${sizePx}:${weight}:${cs.fontFamily}:${cs.lineHeight}:${cs.letterSpacing}`;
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

      // Spacing, radii, shadows, layout (separated by box-model role for scale inference)
      for (const propVal of [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft]) {
        const px = Math.round(parseFloat(propVal));
        if (!Number.isNaN(px) && px > 0 && px <= 240) {
          spacingPx.push(px);
          paddingPx.push(px);
        }
      }
      for (const propVal of [cs.marginTop, cs.marginBottom, cs.marginLeft, cs.marginRight]) {
        const px = Math.round(parseFloat(propVal));
        if (!Number.isNaN(px) && px > 0 && px <= 240) {
          spacingPx.push(px);
          marginPx.push(px);
        }
      }
      for (const propVal of [cs.gap, cs.rowGap, cs.columnGap]) {
        const px = Math.round(parseFloat(propVal));
        if (!Number.isNaN(px) && px > 0 && px <= 240) {
          spacingPx.push(px);
          gapPx.push(px);
        }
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

      // Per-element computed CSS animations (running or paused, as rendered).
      if (cs.animationName && cs.animationName !== 'none') {
        const parseTimeMs = (raw: string): number => {
          const t = raw.trim();
          if (!t) return 0;
          return t.endsWith('ms') ? Math.round(parseFloat(t)) : Math.round(parseFloat(t) * 1000);
        };
        const timelineValue = (cs as unknown as { animationTimeline?: string }).animationTimeline;
        const names = cs.animationName.split(',').map((s) => s.trim()).filter(Boolean);
        const durations = cs.animationDuration.split(',');
        const delays = cs.animationDelay.split(',');
        const iterations = cs.animationIterationCount.split(',');
        const timings = cs.animationTimingFunction.split(',').map((s) => s.trim());
        names.forEach((name, idx) => {
          if (name === 'none') return;
          const durationMs = parseTimeMs(durations[idx % durations.length] ?? '0s');
          const delayMs = parseTimeMs(delays[idx % delays.length] ?? '0s');
          const timingFunction = timings[idx % timings.length] ?? 'ease';
          const iterationsValue = (iterations[idx % iterations.length] ?? '1').trim();
          const key = `${name}:${durationMs}:${delayMs}:${timingFunction}:${iterationsValue}:${hint}`;
          const existing = computedAnimations.get(key);
          if (existing) existing.usageCount += 1;
          else if (computedAnimations.size < 60) {
            computedAnimations.set(key, {
              name,
              durationMs,
              delayMs,
              iterations: iterationsValue,
              timingFunction,
              selectorHint: hint,
              usageCount: 1,
              ...(timelineValue && timelineValue !== 'auto' ? { timeline: timelineValue } : {}),
            });
          }
        });
      }

      // Declared CSS transition/animation bindings mapped to component regions.
      // WAAPI sampling alone misses JS-driven and not-currently-running CSS motion.
      {
        const bindingKind = el.closest('header, nav')
          ? 'header'
          : el.closest('footer')
            ? 'footer'
            : el.closest('button, [role="button"]')
              ? 'button'
              : el.closest('h1, h2, h3, p')
                ? 'text'
                : el.closest('article, [class*="card" i]')
                  ? 'card'
                  : el.closest('section')
                    ? 'hero/section'
                    : tag;
        const parseMs = (raw: string): number => {
          const t = raw.trim();
          if (!t) return 0;
          return t.endsWith('ms') ? Math.round(parseFloat(t)) : Math.round(parseFloat(t) * 1000);
        };
        if (cs.transitionDuration && cs.transitionDuration !== '0s' && cs.transitionProperty && cs.transitionProperty !== 'none') {
          const props = cs.transitionProperty.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);
          const durationMs = parseMs(cs.transitionDuration.split(',')[0] ?? '0s');
          const easing = cs.transitionTimingFunction.split(',')[0]?.trim() || 'ease';
          const key = `${bindingKind}:css-transition:${props.join(',')}:${durationMs}:${easing}`;
          if (!declaredSeen.has(key) && declaredBindings.length < 24) {
            declaredSeen.add(key);
            declaredBindings.push({
              componentKind: bindingKind,
              animationName: props.join(', ') || 'transition',
              engine: 'css-transition',
              durationMs,
              easing,
              iterations: '1',
              animatedProperties: props,
              compositorSafe: props.length > 0 && props.every((p) => p !== 'all' && !bindingLayoutProps.has(p)),
            });
          }
        }
        if (cs.animationName && cs.animationName !== 'none') {
          const name = cs.animationName.split(',')[0]?.trim();
          const durationMs = parseMs(cs.animationDuration.split(',')[0] ?? '0s');
          const easing = cs.animationTimingFunction.split(',')[0]?.trim() || 'ease';
          const iterations = (cs.animationIterationCount.split(',')[0] ?? '1').trim();
          if (name) {
            const key = `${bindingKind}:css-animation:${name}:${durationMs}:${easing}`;
            if (!declaredSeen.has(key) && declaredBindings.length < 24) {
              declaredSeen.add(key);
              declaredBindings.push({
                componentKind: bindingKind,
                animationName: name,
                engine: 'css-animation',
                durationMs,
                easing,
                iterations,
                animatedProperties: [],
                compositorSafe: false,
              });
            }
          }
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

      const headingEl = el.querySelector('h1, h2, h3, h4');
      const headingText = headingEl
        ? (headingEl.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90) || undefined
        : undefined;
      const copyText =
        (((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200) ||
          undefined);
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
        headingText,
        copyText,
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
            outline: cs.outline,
            outlineOffset: cs.outlineOffset,
            borderRadius: cs.borderRadius,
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
    const layoutProps = new Set([
      'width', 'height', 'top', 'left', 'right', 'bottom', 'inset',
      'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'font-size', 'grid-template-columns', 'flex-basis', 'border-width',
      'box-shadow', 'background-color', 'background-position', 'filter', 'border-radius',
    ]);
    const waapiKeyframes: KeyframeToken[] = [];
    const seenWaapiKf = new Set<string>();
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
        let engine: ComponentMotionBinding['engine'] = anyAnim.animationName
          ? 'css-animation'
          : anyAnim.transitionProperty
            ? 'css-transition'
            : 'waapi';
        const tlCtor =
          (anim as unknown as { timeline?: { constructor?: { name?: string } } }).timeline?.constructor?.name ?? '';
        if (/scroll|view/i.test(tlCtor)) engine = 'scroll-timeline';

        // Synthesize @keyframes CSS from WAAPI frames (mirrors exported keyframesCssText).
        if (anyAnim.animationName && keyframesList.length > 0 && !seenWaapiKf.has(anyAnim.animationName)) {
          seenWaapiKf.add(anyAnim.animationName);
          const blocks = keyframesList.map((kf) => {
            const rec = kf as unknown as Record<string, unknown>;
            const pct = typeof rec.offset === 'number' ? `${Math.round(rec.offset * 100)}%` : '0%';
            const decls = Object.entries(rec)
              .filter(([k]) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k))
              .map(([k, v]) => `${k.replace(/([A-Z])/g, '-$1').toLowerCase()}: ${String(v)}`)
              .join('; ');
            const ease =
              typeof rec.easing === 'string' && rec.easing !== 'linear'
                ? `animation-timing-function: ${rec.easing}; `
                : '';
            return `  ${pct} { ${ease}${decls} }`;
          });
          waapiKeyframes.push({
            name: anyAnim.animationName,
            cssText: `@keyframes ${anyAnim.animationName} {\n${blocks.join('\n')}\n}`,
          });
        }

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

    // Merge declared CSS transition/animation bindings (deduped, WAAPI wins).
    for (const binding of declaredBindings) {
      const exists = componentAnimations.some(
        (c) => c.componentKind === binding.componentKind && c.animationName === binding.animationName && c.engine === binding.engine
      );
      if (!exists && componentAnimations.length < 32) componentAnimations.push(binding);
    }

    // Form controls sampled in rendered default state (values are never read).
    const formElements: FormStateToken[] = [];
    for (const el of allElements) {
      if (formElements.length >= 40) break;
      const tag = el.tagName.toLowerCase();
      if (tag !== 'input' && tag !== 'select' && tag !== 'textarea' && tag !== 'button') continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const inputEl = el as HTMLInputElement;
      formElements.push({
        elementType: tag as FormStateToken['elementType'],
        inputType: tag === 'input' ? inputEl.type || 'text' : undefined,
        selectorHint: selectorHint(el),
        placeholder: inputEl.placeholder || undefined,
        required: inputEl.required || undefined,
        disabled:
          (el as HTMLButtonElement).disabled ||
          (el as HTMLInputElement).disabled ||
          undefined,
        borderColor: cs.borderColor,
        backgroundColor: cs.backgroundColor,
        color: cs.color,
        borderRadius: cs.borderRadius,
        fontSizePx: Math.round(parseFloat(cs.fontSize)) || 0,
      });
    }

    // Media inventory: images (srcset candidates, loading, intrinsic size) and videos.
    const mediaInventory: MediaInventoryItem[] = [];
    for (const el of allElements) {
      if (mediaInventory.length >= 40) break;
      const tag = el.tagName.toLowerCase();
      if (tag === 'img') {
        const img = el as HTMLImageElement;
        const srcsetCandidates = (img.getAttribute('srcset') || '')
          .split(',')
          .map((part) => part.trim().split(/\s+/)[0])
          .filter(Boolean);
        const rect = el.getBoundingClientRect();
        mediaInventory.push({
          kind: 'image',
          src: img.currentSrc || img.src,
          srcsetCandidates,
          loading: img.getAttribute('loading') || undefined,
          width: img.naturalWidth || Math.round(rect.width),
          height: img.naturalHeight || Math.round(rect.height),
          alt: img.alt || undefined,
        });
      } else if (tag === 'video') {
        const video = el as HTMLVideoElement;
        mediaInventory.push({
          kind: 'video',
          src: video.currentSrc || video.src,
          poster: video.poster || undefined,
          duration: Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null,
          muted: video.muted || undefined,
          loop: video.loop || undefined,
          autoplay: video.autoplay || undefined,
          playsInline: video.playsInline || undefined,
          preload: video.getAttribute('preload') || undefined,
          sources: Array.from(video.querySelectorAll('source'))
            .map((s) => s.getAttribute('src') || '')
            .filter(Boolean)
            .slice(0, 3),
        });
      } else if (tag === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        const rect = el.getBoundingClientRect();
        let glVersion: string | undefined;
        let renderer: string | undefined;
        let uniforms: string[] | undefined;
        try {
          const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as unknown as
            | WebGLRenderingContext
            | null;
          if (gl) {
            glVersion = String(gl.getParameter(gl.VERSION) ?? '') || undefined;
            const dbg = gl.getExtension('WEBGL_debug_renderer_info') as unknown as
              | { UNMASKED_RENDERER_WEBGL?: number }
              | null;
            renderer =
              dbg?.UNMASKED_RENDERER_WEBGL != null
                ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
                : undefined;
            const prog = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
            if (prog) {
              const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
              const names: string[] = [];
              for (let i = 0; i < Math.min(n, 12); i++) {
                const info = gl.getActiveUniform(prog, i);
                if (info) names.push(info.name);
              }
              if (names.length > 0) uniforms = names;
            }
          }
        } catch {
          // Non-WebGL 2D canvas or restricted context — inventory dims only.
        }
        mediaInventory.push({
          kind: 'canvas',
          src: '',
          width: canvas.width || Math.round(rect.width),
          height: canvas.height || Math.round(rect.height),
          alt: selectorHint(el),
          glVersion,
          renderer,
          uniforms,
        });
      } else if (tag === 'iframe') {
        const frame = el as HTMLIFrameElement;
        const rawSrc = frame.getAttribute('src') || '';
        if (/youtube|vimeo|player\.|loom|wistia|dailymotion/i.test(rawSrc)) {
          const rect = el.getBoundingClientRect();
          let absoluteSrc = rawSrc;
          try {
            absoluteSrc = new URL(rawSrc, document.baseURI).href;
          } catch {
            // Keep the raw src attribute value.
          }
          mediaInventory.push({
            kind: 'embed',
            src: absoluteSrc,
            width: Math.round(rect.width) || undefined,
            height: Math.round(rect.height) || undefined,
            alt: selectorHint(el),
          });
        }
      }
    }

    // GSAP tween specs from the live global timeline (best-effort: many sites
    // bundle GSAP module-scoped, in which case this yields nothing and the
    // declared/WAAPI captures above still cover the observable motion).
    const gsapTweens: GsapsTweenSpec[] = [];
    try {
      const g = (window as unknown as { gsap?: { globalTimeline?: { getChildren?: () => unknown[] } } }).gsap;
      const timeline = g?.globalTimeline;
      if (timeline?.getChildren) {
        const META_KEYS = new Set([
          'duration', 'delay', 'ease', 'onComplete', 'onUpdate', 'onStart', 'onRepeat',
          'repeat', 'yoyo', 'stagger', 'scrollTrigger', 'overwrite', 'paused',
          'immediateRender', 'defaults', 'id', 'clearProps',
        ]);
        const walk = (tl: { getChildren?: () => unknown[] }, depth: number): void => {
          if (depth > 4 || gsapTweens.length >= 12) return;
          for (const child of tl.getChildren?.() ?? []) {
            try {
              const c = child as {
                targets?: () => unknown[];
                vars?: Record<string, unknown>;
                duration?: unknown;
                getChildren?: () => unknown[];
              };
              const rawTargets = typeof c.targets === 'function' ? c.targets() : undefined;
              if (Array.isArray(rawTargets) && rawTargets.length > 0 && c.vars) {
                const props: Record<string, string> = {};
                for (const [k, v] of Object.entries(c.vars)) {
                  if (META_KEYS.has(k)) continue;
                  if (typeof v === 'string' || typeof v === 'number') props[k] = String(v);
                  if (Object.keys(props).length >= 6) break;
                }
                const durRaw = typeof c.duration === 'function' ? (c.duration as () => unknown)() : c.duration;
                const trigger = (c.vars as { scrollTrigger?: { start?: unknown; end?: unknown } }).scrollTrigger;
                gsapTweens.push({
                  targets: rawTargets.slice(0, 3).map((t) => (t instanceof Element ? selectorHint(t) : String(t))),
                  durationMs: Math.round((typeof durRaw === 'number' ? durRaw : 0) * 1000),
                  delayMs: Math.round(((c.vars.delay as number) ?? 0) * 1000) || undefined,
                  ease: String(c.vars.ease ?? ''),
                  props,
                  triggerStart: trigger?.start != null ? String(trigger.start) : undefined,
                  triggerEnd: trigger?.end != null ? String(trigger.end) : undefined,
                });
              } else if (typeof c.getChildren === 'function') {
                walk(c as { getChildren?: () => unknown[] }, depth + 1);
              }
            } catch {
              // Skip malformed tween entries
            }
          }
        };
        walk(timeline, 0);
      }
    } catch {
      // No GSAP global timeline reachable — declared/WAAPI captures still apply.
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

    const countWords = (s: string) => s.split(/\s+/).filter(Boolean).length;
    const visibleWords =
      countWords(document.body?.innerText || document.body?.textContent || '') +
      frameDocs.reduce(
        (sum, doc) => sum + countWords(doc.body?.innerText || doc.body?.textContent || ''),
        0
      );
    const capturedWords = typography.reduce((sum, t) => sum + countWords(t.sampleText), 0);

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
      textCoverage: { visibleWords, capturedWords },
      sectionCoverage: { detected: sectionEls.length, captured: sections.length },
      contrastSamples,
      shadowRootsScanned,
      paddingPx,
      marginPx,
      gapPx,
      textMotion,
      componentAnimations,
      computedAnimations: Array.from(computedAnimations.values()),
      waapiKeyframes,
      gsapTweens,
      formElements,
      mediaInventory,
      framesScanned,
      framesSkipped,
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

/** Computed styles of the target's first descendants — JS hover handlers often animate children, not the target itself. */
async function readDescendantProps(
  locator: TargetLocator,
  props: string[]
): Promise<Array<{ hint: string; props: Record<string, string> }>> {
  return locator
    .evaluate((root, list) => {
      const hintOf = (el: Element): string => {
        const id = el.id ? `#${el.id}` : '';
        const cls =
          typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
        return `${el.tagName.toLowerCase()}${id}${cls}`;
      };
      return Array.from(root.querySelectorAll('*'))
        .slice(0, 12)
        .map((el) => {
          const cs = getComputedStyle(el) as unknown as Record<string, string>;
          const out: Record<string, string> = {};
          for (const p of list) out[p] = cs[p] ?? '';
          return { hint: hintOf(el), props: out };
        });
    }, props)
    .catch(() => []);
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

type TargetLocator = ReturnType<Page['locator']>;

/**
 * Hover with fallbacks for covered/non-actionable elements (common on
 * animation-heavy pages with overlays/preloaders): real Playwright hover,
 * then a coordinate mouse move, then synthetic mouseenter/mouseover events
 * for JS handlers that never see a genuine hover.
 */
async function hoverLocator(page: Page, locator: TargetLocator): Promise<void> {
  try {
    await locator.hover({ timeout: 2000 });
    return;
  } catch {
    // Covered or detached — try coordinate move below.
  }
  const box = await locator.boundingBox().catch(() => null);
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(120);
    return;
  }
  await dispatchHoverEvents(locator);
}

async function dispatchHoverEvents(locator: TargetLocator): Promise<void> {
  await locator
    .evaluate((el) => {
      for (const type of ['mouseenter', 'mouseover']) {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
      }
    })
    .catch(() => {});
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
    'outline',
    'outlineOffset',
    'borderRadius',
  ];
  const transitionWaitMs = (transition: string): number => {
    const durations = transition.match(/(\d+(?:\.\d+)?)(ms|s)\b/g) ?? [];
    const max = durations.reduce((acc, d) => {
      const ms = d.endsWith('ms') ? parseFloat(d) : parseFloat(d) * 1000;
      return Number.isFinite(ms) ? Math.max(acc, ms) : acc;
    }, 0);
    return Math.min(450, Math.max(60, Math.ceil(max) + 50));
  };

  const startedAt = Date.now();
  for (const target of targets.slice(0, 6)) {
    if (page.isClosed() || Date.now() - startedAt > 12_000) break;
    const locator = page.locator(target.selector).first();
    try {
      await locator.scrollIntoViewIfNeeded({ timeout: 2000 });
      const waitMs = transitionWaitMs(target.transition);

      await page.mouse.move(0, 0);
      await page.waitForTimeout(40);
      const rest = await readElementProps(locator, propsToCompare);
      const childBefore = await readDescendantProps(locator, propsToCompare);
      await hoverLocator(page, locator);
      // Sample mid-transition as well as at the end: JS-driven hovers often
      // animate through intermediate states that settle back near rest.
      await page.waitForTimeout(Math.ceil(waitMs / 2));
      const midProps = await readElementProps(locator, propsToCompare).catch(() => null);
      await page.waitForTimeout(waitMs - Math.ceil(waitMs / 2));
      let hoverProps = await readElementProps(locator, propsToCompare);

      let hoverChanges = diffElementProps(rest, hoverProps, propsToCompare);
      if (midProps) {
        const midChanges = diffElementProps(rest, midProps, propsToCompare).filter(
          (c) => !hoverChanges.some((h) => h.property === c.property)
        );
        hoverChanges = [...hoverChanges, ...midChanges];
      }
      if (hoverChanges.length === 0) {
        // JS-driven hovers (GSAP/mouse handlers) may ignore synthetic
        // Playwright hovers on covered elements — dispatch DOM events too.
        await dispatchHoverEvents(locator);
        await page.waitForTimeout(waitMs);
        hoverProps = await readElementProps(locator, propsToCompare);
        hoverChanges = diffElementProps(rest, hoverProps, propsToCompare);
      }
      // JS-driven hovers often animate descendants (labels/icons inside the
      // target) rather than the target element itself.
      const childAfter = await readDescendantProps(locator, propsToCompare);
      const childChanges = childBefore.flatMap((entry) => {
        const after = childAfter.find((a) => a.hint === entry.hint);
        if (!after) return [];
        return propsToCompare
          .filter((p) => after.props[p] && after.props[p] !== entry.props[p])
          .map((p) => ({ property: `${entry.hint} ${p}`, before: entry.props[p], after: after.props[p] }));
      });
      hoverChanges.push(...childChanges.slice(0, Math.max(0, 8 - hoverChanges.length)));
      if (hoverChanges.length > 0) {
        deltas.push({
          elementType: target.elementType,
          selectorHint: target.elementType,
          trigger: 'hover',
          changes: hoverChanges,
          transition: target.transition,
        });
      }
      let prior = hoverProps;

      const box = await locator.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(Math.min(250, waitMs));
        const activeProps = await readElementProps(locator, propsToCompare);
        const activeChanges = diffElementProps(prior, activeProps, propsToCompare);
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
        prior = activeProps;
      }

      await locator.focus({ timeout: 1500 });
      await page.waitForTimeout(Math.min(200, waitMs));
      const focusProps = await readElementProps(locator, propsToCompare);
      const focusChanges = diffElementProps(prior, focusProps, propsToCompare);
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

const STATE_PROPS = [
  'backgroundColor', 'color', 'borderColor', 'boxShadow', 'transform',
  'opacity', 'textDecorationLine', 'outline', 'outlineOffset', 'borderRadius',
];

/**
 * Captures a full default/hover/active/focus style matrix per interactive element,
 * plus contrast samples for each probed state.
 */
export async function captureComponentStateMatrix(
  page: Page,
  targets: DomEvaluationPayload['interactiveTargets']
): Promise<{ matrix: ComponentStateMatrixEntry[]; contrastSamples: ContrastPairSample[] }> {
  const matrix: ComponentStateMatrixEntry[] = [];
  const contrastSamples: ContrastPairSample[] = [];
  const resolvePair = async (locator: ReturnType<Page['locator']>, state: 'default' | 'hover' | 'active' | 'focus') => {
    const pair = await locator.evaluate((el) => {
      const cs = getComputedStyle(el);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      const toHex = (value: string): string | null => {
        if (!ctx || /^(transparent|rgba\(0,\s*0,\s*0,\s*0\)|none|inherit|currentcolor)$/i.test(value)) return null;
        ctx.fillStyle = '#010203';
        ctx.fillStyle = value;
        if (ctx.fillStyle === '#010203') return null;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
      };
      return { fg: toHex(cs.color), bg: toHex(cs.backgroundColor) };
    });
    if (pair.fg && pair.bg) {
      contrastSamples.push({
        foregroundHex: pair.fg,
        backgroundHex: pair.bg,
        foregroundAlpha: 1,
        backgroundAlpha: 1,
        selectorHint: `${state}`,
        state,
        context: 'button',
        count: 1,
      });
    }
  };

  const startedAt = Date.now();
  for (const target of targets.slice(0, 4)) {
    if (page.isClosed() || Date.now() - startedAt > 8_000) break;
    const locator = page.locator(target.selector).first();
    try {
      await locator.scrollIntoViewIfNeeded({ timeout: 1500 });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(40);
      const defaultProps = await readElementProps(locator, STATE_PROPS);
      await resolvePair(locator, 'default');

      await hoverLocator(page, locator);
      await page.waitForTimeout(180);
      const hoverProps = await readElementProps(locator, STATE_PROPS);
      await resolvePair(locator, 'hover');

      const box = await locator.boundingBox();
      let activeProps = hoverProps;
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(140);
        activeProps = await readElementProps(locator, STATE_PROPS);
        await resolvePair(locator, 'active');
        await page.mouse.move(0, 0);
        await page.mouse.up();
      }

      await locator.focus({ timeout: 1200 });
      await page.waitForTimeout(140);
      const focusProps = await readElementProps(locator, STATE_PROPS);
      await resolvePair(locator, 'focus');

      matrix.push({
        elementType: target.elementType,
        selectorHint: target.elementType,
        states: { default: defaultProps, hover: hoverProps, active: activeProps, focus: focusProps },
      });
    } catch {
      // Skip elements that moved or were covered
    }
  }
  return { matrix, contrastSamples };
}

async function launchBrowser(
  engine: 'chromium' | 'firefox',
  safeMode = false,
  cdpEndpoint?: string,
  hostResolverRules?: string
): Promise<{ browser: Browser; engine: 'chromium' | 'firefox' }> {
  const cdp = cdpEndpoint || process.env.BROWSER_CDP_ENDPOINT;
  if (engine === 'chromium' && cdp) {
    return { browser: await chromium.connectOverCDP(cdp), engine: 'chromium' };
  }
  if (engine === 'firefox') {
    return { browser: await firefox.launch({ headless: true }), engine: 'firefox' };
  }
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
  if (hostResolverRules) {
    // Pin the validated host to the DNS-resolved public IP, closing the
    // check-then-connect DNS rebinding window.
    args.push(`--host-resolver-rules=${hostResolverRules}`);
  }
  // Serverless (Vercel/AWS Lambda) has no locally installed Chromium: use the
  // bundled @sparticuz/chromium binary so in-process extraction works without
  // an external worker. Falls through to the standard launch attempts below.
  let serverlessError: unknown = null;
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      const sparticuz = (await import('@sparticuz/chromium')).default;
      const executablePath = await sparticuz.executablePath();
      return {
        browser: await chromium.launch({ args: [...sparticuz.args, ...args], executablePath }),
        engine: 'chromium',
      };
    } catch (err) {
      serverlessError = err;
      console.error('[extractor] Serverless Chromium launch failed, falling back:', err);
    }
  }
  try {
    return { browser: await chromium.launch({ headless: true, args }), engine: 'chromium' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/executable doesn't exist|executable/i.test(msg)) {
      try {
        return { browser: await chromium.launch({ headless: true, channel: 'chrome', args }), engine: 'chromium' };
      } catch (channelErr) {
        if (serverlessError) {
          const smsg = serverlessError instanceof Error ? serverlessError.message : String(serverlessError);
          const cmsg = channelErr instanceof Error ? channelErr.message : String(channelErr);
          throw new Error(`Serverless Chromium (@sparticuz/chromium) failed: ${smsg} | fallback: ${cmsg}`);
        }
        throw channelErr;
      }
    }
    throw err;
  }
}

/**
 * Adaptive hydration: waits for meaningful visible content and loaded fonts instead of
 * relying on a fixed timeout. Returns after content stabilizes or the budget expires.
 */
async function waitForHydration(page: Page, slow = false, safeMode = false): Promise<boolean> {
  const budgetMs = safeMode ? 2500 : slow ? 24000 : 6000;
  const start = Date.now();
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  while (Date.now() - start < budgetMs) {
    const visibleChars = await page
      .evaluate(() => {
        const body = document.body;
        if (!body) return 0;
        return (body.innerText || body.textContent || '').replace(/\s+/g, ' ').trim().length;
      })
      .catch(() => 0);
    if (visibleChars >= 500) {
      await page.waitForTimeout(safeMode ? 150 : 350);
      return true;
    }
    await page.waitForTimeout(250);
  }
  return false;
}

async function safeFetchPublicText(
  rawUrl: string,
  timeoutMs = 15_000,
  headers?: Record<string, string>,
  maxBytes = 5_000_000
): Promise<{ status: number; finalUrl: string; text: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    // Pinned fetch: each redirect hop re-validates DNS and connects only to the
    // validated IPs, closing the rebinding window between check and connect.
    const res = await fetchPublicPinned(currentUrl, {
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
    const declaredLength = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error(`Response from ${currentUrl} exceeds the ${maxBytes}-byte safety cap.`);
    }
    // Stream with a hard byte cap so a hostile multi-GB/slow-drip body cannot OOM the process.
    if (!res.body) {
      return { status: res.status, finalUrl: res.url || currentUrl, text: '' };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Response from ${currentUrl} exceeds the ${maxBytes}-byte safety cap.`);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return {
      status: res.status,
      finalUrl: res.url || currentUrl,
      text,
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
  if (exceedsHtmlDepthLimit(html)) {
    throw new Error('Page HTML nesting exceeds the safety limit; refusing to parse.');
  }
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
        const cssRes = await safeFetchPublicText(href, 5000, undefined, 1_000_000);
        if (cssRes.status >= 200 && cssRes.status < 400 && cssRes.text.length < 750_000) {
          cssTexts.push({ url: href, css: cssRes.text });
        }
      } catch {
        // Ignore unreachable or blocked external stylesheet
      }
    }
  }

  const cssVariables: Record<string, string> = {};
  const cssVariableScopes: Record<string, Record<string, string>> = {};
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
    for (const [scope, vars] of Object.entries(parsed.cssVariableScopes)) {
      Object.assign((cssVariableScopes[scope] ??= {}), vars);
    }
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
    for (const entry of parsed.rawColorEntries.slice(0, 200)) {
      rawColorSamples.push({
        raw: entry.raw,
        context: classifyDeclaredColorContext(entry.cssProperty),
        weight: 1,
        sourcePage: finalUrl,
        cssProperty: entry.cssProperty ?? base,
        evidenceKind: 'css-declared',
      });
    }
  };

  const allStaticCss: Array<{ css: string; base: string }> = [
    ...cssTexts.map((t) => ({ css: t.css, base: t.url })),
    ...inlineStyles.map((css) => ({ css, base: finalUrl })),
  ];
  for (const item of allStaticCss) ingest(item.css, item.base);

  const fontFamilies = Array.from(new Set(fontDescriptors.map((d) => d.family).filter(Boolean))).slice(0, 10);
  if (fontFamilies.length === 0) fontFamilies.push('system-ui');

  const derived = parseStaticDesignRules(allStaticCss, fontFamilies[0], finalUrl);
  const typeScale: TypographyToken[] = derived.typeScale.map((t) => ({
    ...t,
    sampleText:
      (t.role === 'h1' ? $('h1').first().text() : $('p').first().text()).trim().slice(0, 80) ||
      undefined,
  }));

  const { blueprints, componentLibrary, icons, images } = buildComponentBlueprints([], html);
  const clusteredColors = clusterColors(rawColorSamples);

  return {
    finalUrl,
    title,
    pagesScanned: [finalUrl],
    stylesheetsLoaded: cssTexts.length,
    colors: clusteredColors,
    contrastSamples: [],
    captureTier: 'static',
    html,
    gradients: Array.from(gradientMap.values()).slice(0, 8),
    cssVariables,
    cssVariableScopes,
    fontFamilies,
    fontFiles: Array.from(fontFiles).slice(0, 20),
    fontDescriptors,
    typeScale,
    baseGridPx: 4,
    spacing: derived.spacing,
    containerMaxWidths: derived.containerMaxWidths,
    gridTemplates: [],
    breakpoints: Array.from(breakpointSet),
    radii: derived.radii,
    shadows: derived.shadows,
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
      orphanedCustomProperties: (() => {
        const css = allStaticCss.map((x) => x.css).join('\n');
        return Object.keys(cssVariables).filter((v) => !css.includes(`var(${v}`)).length;
      })(),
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
  const $ = exceedsHtmlDepthLimit(res.text) ? cheerio.load('') : cheerio.load(res.text);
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
  return { ...(await buildStaticCaptureFromHtml(normalizedUrl, html, extraCss, false)), captureTier: 'manual' };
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
  options?: PlaywrightCaptureOptions
): Promise<BrowserCaptureOutput> {
  if (options?.signal?.aborted) {
    throw new Error('Extraction cancelled.');
  }
  await onProgress?.('Validating public address', 8);
  const { url: targetUrl, addresses } = await assertSafePublicDestination(rawUrl);
  const host = targetUrl.hostname.replace(/^\[|\]$/g, '');
  const pinnedIp = net.isIP(host) === 0 ? addresses.find((ip) => !isBlockedIp(ip)) : undefined;
  const hostResolverRules = pinnedIp
    ? `MAP ${host} ${pinnedIp},EXCLUDE localhost`
    : 'MAP * ~NOTFOUND,EXCLUDE localhost';

  if (options?.forceSafeMode) {
    try {
      return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, Math.min(maxPages, 2), true, options?.browserOptions, hostResolverRules, options?.signal);
    } catch (safeErr) {
      if (!isRecoverableBrowserFailure(safeErr)) throw safeErr;
      return await fetchStaticFallback(targetUrl, onProgress);
    }
  }

  try {
    return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, maxPages, false, options?.browserOptions, hostResolverRules, options?.signal);
  } catch (richErr) {
    if (!isRecoverableBrowserFailure(richErr)) {
      throw richErr;
    }
    console.warn(`[Extractor] Rich browser pass crashed/timed out for ${targetUrl.toString()}, retrying in Safe Mode:`, richErr);
    await onProgress?.('Retrying in low-memory safe mode (WebGL/media disabled)', 22);
    try {
      return await runPlaywrightCaptureAttempt(targetUrl, viewports, onProgress, Math.min(maxPages, 2), true, options?.browserOptions, hostResolverRules, options?.signal);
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
  safeMode: boolean,
  browserOptions?: BrowserExtractionOptions,
  hostResolverRules?: string,
  signal?: AbortSignal
): Promise<BrowserCaptureOutput> {
  let browser: Browser | null = null;
  let engine: 'chromium' | 'firefox' = 'chromium';
  let removeAbortListener: (() => void) | null = null;
  try {
    await onProgress?.(safeMode ? 'Launching low-memory safe browser' : 'Launching sandboxed browser', 15);
    const launched = await launchBrowser(
      browserOptions?.browser ?? 'chromium',
      safeMode,
      browserOptions?.cdpEndpoint,
      hostResolverRules
    );
    browser = launched.browser;
    engine = launched.engine;
    const onAbort = () => {
      void browser?.close().catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    removeAbortListener = () => signal?.removeEventListener('abort', onAbort);

    const headers: Record<string, string> = {
      ...(browserOptions?.extraHeaders ?? {}),
      ...(browserOptions?.acceptLanguage ? { 'Accept-Language': browserOptions.acceptLanguage } : {}),
    };
    // Cookie credentials must never ride along on every request (extraHTTPHeaders
    // would leak them to third-party subresources). They are injected per-request
    // by the route guard, scoped to the target origin only (see below).
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'cookie') delete headers[key];
    }
    const cookieHeader = sanitizeCookieHeader(browserOptions?.cookie);
    const targetOrigin = targetUrl.origin;
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      deviceScaleFactor: 1,
      reducedMotion: safeMode ? 'reduce' : 'no-preference',
      ...(browserOptions?.locale ? { locale: browserOptions.locale } : {}),
      ...(browserOptions?.timezone ? { timezoneId: browserOptions.timezone } : {}),
      ...(Object.keys(headers).length > 0 ? { extraHTTPHeaders: headers } : {}),
    });

    await context.addInitScript(tlMutationRecorderInit);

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

    await installSsrfRouteGuard(context, { blockImages: safeMode, targetOrigin, cookieHeader });
    let page = await context.newPage();

    const interceptedCssTexts: Array<{ url: string; css: string; pageUrl: string }> = [];
    const interceptedFonts = new Set<string>();
    const stylesheetPageMap = new Map<string, Set<string>>();
    const cssCoverageByUrl = new Map<string, CssUsedRange[]>();
    let currentPageUrl = targetUrl.toString();
    let coverageActive = false;

    const attachPageListeners = (targetPage: Page) => {
      targetPage.on('response', async (res) => {
        try {
          const resUrl = res.url();
          const ct = (res.headers()['content-type'] || '').toLowerCase();
          if ((ct.includes('text/css') || /\.css(\?|$)/i.test(resUrl)) && interceptedCssTexts.length < 60) {
            if (!interceptedCssTexts.some((c) => c.url === resUrl)) {
              const declaredCssBytes = Number(res.headers()['content-length'] ?? '');
              if (Number.isFinite(declaredCssBytes) && declaredCssBytes > 750_000) {
                const pages = stylesheetPageMap.get(resUrl) ?? new Set<string>();
                pages.add(currentPageUrl);
                stylesheetPageMap.set(resUrl, pages);
                return;
              }
              const text = await res.text();
              if (text && text.length < 750_000) {
                interceptedCssTexts.push({ url: resUrl, css: text, pageUrl: currentPageUrl });
              }
            }
            const pages = stylesheetPageMap.get(resUrl) ?? new Set<string>();
            pages.add(currentPageUrl);
            stylesheetPageMap.set(resUrl, pages);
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

    try {
      await page.coverage.startCSSCoverage();
      coverageActive = true;
    } catch {
      // CSS coverage is Chromium-only and best-effort
    }

    const captureStartedAt = Date.now();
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
      await page.waitForLoadState('networkidle', { timeout: safeMode ? 3_000 : 5_000 });
    } catch {
      // Sites with long-polling connections never hit networkidle; proceed after DOM settles
    }
    const hydrated = await waitForHydration(page, browserOptions?.slow, safeMode);
    currentPageUrl = page.url();

    const initialHtml = await page.content();
    const initialTitle = await page.title();
    const botReason = detectBotWall(initialHtml, initialTitle, statusCode);
    if (botReason) {
      throw new Error(botReason);
    }

    // Detect empty client-rendered SPA shells and wait for hydration
    if (detectJsShell(initialHtml) || !hydrated) {
      await onProgress?.('Waiting for SPA hydration', 30);
      await waitForHydration(page, browserOptions?.slow, safeMode);
    }

    await stripNoiseElements(page).catch(() => {});
    await onProgress?.('Scrolling & capturing scroll animations', 38);
    const scrollInfo = await progressiveScrollAndObserve(page).catch(
      (): ScrollBehaviorToken => ({ stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] })
    );
    const bars = await observeBarTransitions(page).catch(() => []);

    let desktopScreenshot: Buffer | undefined;
    let desktopFullPageScreenshot: Buffer | undefined;
    let scrollStoryboards: Array<{ scrollY: number; screenshot: Buffer }> = [];
    let canvasShots: Array<{ label: string; width?: number; height?: number; screenshot: Buffer }> = [];
    if (viewports.includes('desktop') && !safeMode) {
      try {
        desktopScreenshot = await page.screenshot({ type: 'png', fullPage: false, timeout: 10_000 });
      } catch {
        // Proceed with DOM/CSS tokens even if screenshot compositor stalls on heavy canvas sites
      }
      // Full-page capture feeds the palette-match metric (not stored/displayed):
      // viewport-only pixels under-represent below-the-fold colours.
      try {
        // Full-page capture is only for the palette-match metric; skip the very
        // expensive encode on extremely tall pages (viewport shot is the fallback).
        const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
        if (pageHeight <= 9000) {
          desktopFullPageScreenshot = await page.screenshot({ type: 'png', fullPage: true, timeout: 12_000 });
        }
      } catch {
        // Infinite/heavy pages can fail full-page capture; viewport shot still applies.
      }
    }

    // Scroll storyboard + per-canvas captures (rich mode only): visual rebuild
    // references for sections below the fold and canvas/WebGL surfaces whose
    // rendering cannot be expressed as CSS tokens.
    if (viewports.includes('desktop') && !safeMode) {
      try {
        const maxScroll = await page.evaluate(
          () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        );
        if (maxScroll >= 300) {
          for (const frac of [0.35, 0.7, 1]) {
            if (Date.now() - captureStartedAt > 24_000) break;
            const y = Math.round(maxScroll * frac);
            await page.evaluate((yy) => {
              const l = (
                window as unknown as { lenis?: { scrollTo: (v: number, o?: Record<string, unknown>) => void } }
              ).lenis;
              if (l?.scrollTo) l.scrollTo(yy, { immediate: true, force: true });
              else window.scrollTo(0, yy);
            }, y);
            await page.waitForTimeout(450);
            const shot = await page.screenshot({ type: 'png', timeout: 8_000 }).catch(() => null);
            if (shot) scrollStoryboards.push({ scrollY: y, screenshot: shot });
          }
          await page.evaluate(() => {
            const l = (
              window as unknown as { lenis?: { scrollTo: (v: number, o?: Record<string, unknown>) => void } }
            ).lenis;
            if (l?.scrollTo) l.scrollTo(0, { immediate: true, force: true });
            else window.scrollTo(0, 0);
          });
          await page.waitForTimeout(250);
        }
      } catch {
        // Storyboard is best-effort reference material.
      }
      try {
        const canvases = page.locator('canvas');
        const count = await canvases.count();
        for (let i = 0; i < Math.min(count, 3); i++) {
          const loc = canvases.nth(i);
          const box = await loc.boundingBox().catch(() => null);
          if (!box || box.width < 80 || box.height < 80) continue;
          const shot = await loc.screenshot({ timeout: 8_000 }).catch(() => null);
          if (shot) {
            canvasShots.push({
              label: `canvas-${canvasShots.length + 1}`,
              width: Math.round(box.width),
              height: Math.round(box.height),
              screenshot: shot,
            });
          }
        }
      } catch {
        // Canvas captures are best-effort reference material.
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
    // Interaction/state capture runs in Safe Mode too (time-budgeted inside
    // each capture) — Safe Mode is the reliable path on serverless hosting, so
    // it must not lose hover/focus evidence.
    // Elapsed-aware trimming: on slow/heavy captures, spend the remaining
    // budget on finishing instead of exhaustive interaction probing.
    const elapsedBeforeInteractions = Date.now() - captureStartedAt;
    const interactions = await captureInteractionDeltas(
      page,
      desktopEval.interactiveTargets.slice(0, elapsedBeforeInteractions > 18_000 ? 3 : 6)
    ).catch(() => []);
    const stateMatrixResult =
      elapsedBeforeInteractions > 25_000
        ? { matrix: [] as ComponentStateMatrixEntry[], contrastSamples: [] as ContrastPairSample[] }
        : await captureComponentStateMatrix(page, desktopEval.interactiveTargets).catch(() => ({
            matrix: [] as ComponentStateMatrixEntry[],
            contrastSamples: [] as ContrastPairSample[],
          }));
    const jsAnimations = await readJsAnimationEvidence(page);

    if (coverageActive) {
      try {
        for (const entry of await page.coverage.stopCSSCoverage()) {
          cssCoverageByUrl.set(entry.url, entry.ranges.map((r) => ({ start: r.start, end: r.end })));
        }
      } catch {
        // Best-effort coverage
      }
      coverageActive = false;
    }

    const loadedFonts = await page
      .evaluate(() =>
        Array.from(document.fonts).map((f) => ({
          family: f.family.replace(/^["']|["']$/g, ''),
          weight: f.weight,
          style: f.style,
          status: f.status,
        }))
      )
      .catch(() => []);

    // CDP reports the actual painted platform font (unlike computed font-family).
    let renderedFonts: Array<{ family: string; glyphCount: number; isLocal: boolean }> = [];
    if (engine === 'chromium' && !safeMode) {
      try {
        const cdp = await context.newCDPSession(page);
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
          nodeId: root.nodeId,
          selector: 'h1, h2, p, button, a, span',
        });
        for (const nodeId of nodeIds.slice(0, 12)) {
          const res = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
          for (const font of res.fonts) {
            renderedFonts.push({
              family: font.familyName,
              glyphCount: font.glyphCount,
              isLocal: font.isCustomFont === false,
            });
          }
        }
        await cdp.detach();
      } catch {
        // CDP font inspection is best-effort
      }
    }

    // Emulate the opposite color scheme briefly to detect dual-theme surface/text overrides.
    let darkModeColors: ReturnType<typeof clusterColors> | undefined;
    try {
      const initialDark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
      await page.emulateMedia({ colorScheme: initialDark ? 'light' : 'dark' });
      await page.waitForTimeout(260);
      const darkSamples = await page.evaluate(() => {
        const samples: Array<{ raw: string; context: 'background' | 'text' | 'border' | 'accent'; weight: number }> = [];
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const rootBg = getComputedStyle(document.documentElement).backgroundColor;
        const bodyColor = getComputedStyle(document.body).color;
        if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)') samples.push({ raw: bodyBg, context: 'background', weight: 12 });
        else if (rootBg && rootBg !== 'rgba(0, 0, 0, 0)') samples.push({ raw: rootBg, context: 'background', weight: 12 });
        if (bodyColor) samples.push({ raw: bodyColor, context: 'text', weight: 10 });
        const els = Array.from(document.querySelectorAll('a, button, header, main, [class*="card" i], p, h1, h2, section')).slice(0, 60);
        for (const el of els) {
          const cs = getComputedStyle(el);
          if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
            samples.push({ raw: cs.backgroundColor, context: el.matches('button, a') ? 'accent' : 'background', weight: 3 });
          }
          if (cs.color) samples.push({ raw: cs.color, context: 'text', weight: 2 });
        }
        return samples;
      });
      await page.emulateMedia({ colorScheme: initialDark ? 'dark' : 'light' });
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
    const pageTitles: Record<string, string> = { [primaryUrl]: desktopEval.title };
    const pageEvaluations: Array<{ url: string; eval: DomEvaluationPayload }> = [
      { url: primaryUrl, eval: desktopEval },
    ];
    const allColorSamples: RawColorSample[] = desktopEval.colorSamples.map((s) => ({
      ...s,
      sourcePage: primaryUrl,
    }));
    const allContrastSamples: ContrastPairSample[] = [
      ...desktopEval.contrastSamples.map((s) => ({ ...s, sourcePage: primaryUrl })),
      ...stateMatrixResult.contrastSamples.map((s) => ({ ...s, sourcePage: primaryUrl })),
    ];
    const allSections: DomSectionSnapshot[] = desktopEval.sections.map((s) => ({
      ...s,
      sourcePage: primaryUrl,
    }));
    const allHtmlChunks = [finalHtml];
    const allInlineStyles: Array<{ css: string; base: string }> = desktopEval.inlineStyles.map((css) => ({
      css,
      base: primaryUrl,
    }));

    const desiredInnerCount = Math.max(0, maxPages - 1);
    let disallowRules: string[] = [];
    try {
      const robotsRes = await safeFetchPublicText(`${new URL(primaryUrl).origin}/robots.txt`, 3000);
      if (robotsRes.status >= 200 && robotsRes.status < 400) {
        disallowRules = parseRobotsDisallow(robotsRes.text);
      }
    } catch {
      // robots.txt is optional
    }
    let innerUrls = pickInnerPages(new URL(primaryUrl), desktopEval.links, desiredInnerCount, disallowRules);
    if (browserOptions?.sitemap && desiredInnerCount > 0) {
      const sitemapUrls = await discoverPagesFromSitemap(new URL(primaryUrl), desiredInnerCount * 2);
      innerUrls = Array.from(new Set([...sitemapUrls, ...innerUrls])).slice(0, desiredInnerCount);
    }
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
              if (coverageActive) await page.coverage.startCSSCoverage().catch(() => {});
            }
            await page.goto(innerUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 });
            currentPageUrl = page.url();
            await page.evaluate(() => document.fonts?.ready).catch(() => {});
            await page.waitForTimeout(450);
            await stripNoiseElements(page).catch(() => {});
            innerEval = await evaluateDomTokens(page);
            scannedUrl = page.url() || innerUrl;
            currentPageUrl = scannedUrl;
            if (coverageActive) {
              try {
                for (const entry of await page.coverage.stopCSSCoverage()) {
                  const prev = cssCoverageByUrl.get(entry.url) ?? [];
                  const merged = [...prev, ...entry.ranges.map((r) => ({ start: r.start, end: r.end }))];
                  cssCoverageByUrl.set(entry.url, merged);
                }
                await page.coverage.startCSSCoverage();
              } catch {
                // Best-effort per-page coverage
              }
            }
            break;
          } catch {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
        if (!innerEval) {
          continue;
        }
        pagesScanned.push(scannedUrl);
        pageTitles[scannedUrl] = innerEval.title;
        pageEvaluations.push({ url: scannedUrl, eval: innerEval });
        allColorSamples.push(
          ...innerEval.colorSamples.map((s) => ({ ...s, sourcePage: scannedUrl }))
        );
        allContrastSamples.push(
          ...innerEval.contrastSamples.map((s) => ({ ...s, sourcePage: scannedUrl }))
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

    if (coverageActive) {
      await page.coverage.stopCSSCoverage().catch(() => {});
      coverageActive = false;
    }

    // Free desktop context BEFORE opening mobile context so both viewports never share container RAM
    await context.close().catch(() => {});

    // Mobile pass (if requested) for responsive typography deltas & mobile screenshot
    const mobileFontMap = new Map<string, number>();
    const tabletFontMap = new Map<string, number>();
    let mobileScreenshot: Buffer | undefined;
    let tabletScreenshot: Buffer | undefined;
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
        await installSsrfRouteGuard(mobileContext, { blockImages: safeMode, targetOrigin, cookieHeader });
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
        await mobilePage.evaluate(() => document.fonts?.ready).catch(() => {});
        const mobileEval = await evaluateDomTokens(mobilePage);
        for (const t of mobileEval.typography) {
          // Match desktop tokens by role + family + weight, not role alone.
          const key = `${t.role}:${t.fontFamily}:${t.fontWeight}`;
          if (!mobileFontMap.has(key)) mobileFontMap.set(key, t.fontSizePx);
          mobileFontMap.set(`role:${t.role}`, t.fontSizePx);
        }
        await mobileContext.close().catch(() => {});
      } catch {
        // Mobile viewport failure must not fail the whole extraction; desktop data is sufficient
      }
    }

    // Tablet pass (if requested) for mid-breakpoint typography deltas & screenshot
    if (viewports.includes('tablet')) {
      try {
        await onProgress?.('Inspecting tablet viewport (768x1024)', 76);
        const tabletContext = await browser.newContext({
          viewport: { width: 768, height: 1024 },
          hasTouch: true,
          reducedMotion: safeMode ? 'reduce' : 'no-preference',
        });
        await installSsrfRouteGuard(tabletContext, { blockImages: safeMode, targetOrigin, cookieHeader });
        const tabletPage = await tabletContext.newPage();
        await tabletPage.goto(primaryUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });
        try {
          await tabletPage.waitForLoadState('networkidle', { timeout: 5_000 });
        } catch {
          // Proceed
        }
        await stripNoiseElements(tabletPage).catch(() => {});
        if (!safeMode) {
          tabletScreenshot = await tabletPage
            .screenshot({ type: 'png', fullPage: false, timeout: 10_000 })
            .catch(() => undefined);
        }
        await tabletPage.evaluate(() => document.fonts?.ready).catch(() => {});
        const tabletEval = await evaluateDomTokens(tabletPage);
        for (const t of tabletEval.typography) {
          const key = `${t.role}:${t.fontFamily}:${t.fontWeight}`;
          if (!tabletFontMap.has(key)) tabletFontMap.set(key, t.fontSizePx);
          tabletFontMap.set(`role:${t.role}`, t.fontSizePx);
        }
        await tabletContext.close().catch(() => {});
      } catch {
        // Tablet viewport failure must not fail the whole extraction
      }
    }

    // Parse all intercepted + inline CSS and 1 level of @import
    const cssVariables: Record<string, string> = {};
    const cssVariableScopes: Record<string, Record<string, string>> = {};
    let totalCssBytes = 0;
    let usedCssBytes = 0;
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
      for (const [scope, vars] of Object.entries(parsed.cssVariableScopes)) {
        Object.assign((cssVariableScopes[scope] ??= {}), vars);
      }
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
      const attributionPages: string[] = base ? Array.from(stylesheetPageMap.get(base) ?? []) : [];
      const pages = new Set<string>(attributionPages.filter((p) => pagesScanned.includes(p)));
      if (pages.size === 0) pages.add(pagesScanned[0]);
      for (const sourcePage of pages) {
        for (const entry of parsed.rawColorEntries) {
          allColorSamples.push({
            raw: entry.raw,
            context: classifyDeclaredColorContext(entry.cssProperty),
            weight: 1,
            sourcePage,
            cssProperty: entry.cssProperty ?? base,
            evidenceKind: 'css-declared',
          });
        }
      }
    };

    // Filter declared CSS through Playwright coverage so unused framework rules cannot
    // inflate the token histogram. Coverage ranges are merged across all scanned pages.
    for (const item of interceptedCssTexts) {
      totalCssBytes += item.css.length;
      const ranges = cssCoverageByUrl.get(item.url);
      const css = ranges?.length ? sliceCssByCoverage(item.css, ranges) : item.css;
      usedCssBytes += css.length;
      ingestParsedCss(css, item.url);
    }
    for (const item of allInlineStyles) ingestParsedCss(item.css, item.base);

    // Fetch up to 6 unique @import stylesheets (1 level deep) via the redirect-revalidating,
    // size-capped fetcher so a 302 to an internal/metadata host is re-validated per hop.
    for (const importUrl of Array.from(new Set(importQueue)).slice(0, 6)) {
      try {
        const fetched = await safeFetchPublicText(importUrl, 4000, undefined, 1_000_000);
        if (fetched.status >= 200 && fetched.status < 400 && fetched.text.length < 750_000) {
          ingestParsedCss(fetched.text, importUrl);
        }
      } catch {
        // Ignore blocked or unreachable @import
      }
    }

    // Aggregate typography across all scanned pages with per-page attribution
    const typeScaleMap = new Map<string, TypographyToken & { _pages: Set<string> }>();
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const t of ev.typography) {
        const key = `${t.role}:${t.fontSizePx}:${t.fontWeight}:${t.fontFamily}:${t.lineHeight}:${t.letterSpacing}`;
        const existing = typeScaleMap.get(key);
        if (existing) {
          existing._pages.add(pageUrl);
        } else {
          typeScaleMap.set(key, {
            role: t.role,
            fontFamily: t.fontFamily,
            fontSize: `${t.fontSizePx}px`,
            fontSizePx: t.fontSizePx,
            mobileFontSizePx:
              mobileFontMap.get(`${t.role}:${t.fontFamily}:${t.fontWeight}`) ??
              mobileFontMap.get(`role:${t.role}`),
            tabletFontSizePx:
              tabletFontMap.get(`${t.role}:${t.fontFamily}:${t.fontWeight}`) ??
              tabletFontMap.get(`role:${t.role}`),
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

    // Aggregate spacing by frequency with box-model weighting (padding/gap outrank margins).
    const spacingFreq = new Map<number, { count: number; pages: Set<string> }>();
    const addSpacing = (px: number, weight: number, pageUrl: string) => {
      const prev = spacingFreq.get(px);
      if (prev) {
        prev.count += weight;
        prev.pages.add(pageUrl);
      } else {
        spacingFreq.set(px, { count: weight, pages: new Set([pageUrl]) });
      }
    };
    for (const { url: pageUrl, eval: ev } of pageEvaluations) {
      for (const px of ev.paddingPx) addSpacing(px, 2, pageUrl);
      for (const px of ev.gapPx) addSpacing(px, 2, pageUrl);
      for (const px of ev.marginPx) addSpacing(px, 1, pageUrl);
    }
    const declaredSpaceScale = Object.keys(cssVariables)
      .filter((k) => /^--(space|spacing)(-|\d)/i.test(k))
      .map((k) => parseFloat(cssVariables[k]))
      .filter((px) => Number.isFinite(px) && px > 0 && px <= 240);
    for (const px of declaredSpaceScale) {
      const rounded = Math.round(px);
      if (spacingFreq.has(rounded)) spacingFreq.get(rounded)!.count += 3;
      else spacingFreq.set(rounded, { count: 3, pages: new Set([pagesScanned[0]]) });
    }
    const baseGridPx = inferBaseGrid(spacingFreq);
    const spacing: SpacingToken[] = Array.from(spacingFreq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 16)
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

    if (keyframes.length > 0) {
      motionAuditNotes.push(`${keyframes.length} @keyframes block(s) declared across stylesheets.`);
    }
    const motionAudit: MotionAuditSummary = {
      compositorOnlyCount,
      layoutTriggeringCount,
      prefersReducedMotionSupported: supportsReducedMotion,
      declaredAnimationCount: keyframes.length,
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
      cssCoveragePct: totalCssBytes > 0 ? Math.round((usedCssBytes / totalCssBytes) * 1000) / 10 : null,
      unusedCssBytes: Math.max(0, totalCssBytes - usedCssBytes),
      unusedCssPct: totalCssBytes > 0 ? Math.round((1 - usedCssBytes / totalCssBytes) * 1000) / 10 : null,
      orphanedCustomProperties: (() => {
        const combinedCss = interceptedCssTexts.map((c) => c.css).join('\n');
        return Object.keys(cssVariables).filter((v) => !combinedCss.includes(`var(${v}`)).length;
      })(),
      shadowRootsScanned: pageEvaluations.reduce((sum, p) => sum + p.eval.shadowRootsScanned, 0),
      declaredAnimationCount: keyframes.length,
    };

    // Preview similarity: render a token-built preview page at the desktop
    // viewport and pixel-compare it with the original screenshot (same dims).
    let previewSimilarityPct: number | undefined;
    if (desktopScreenshot && !safeMode) {
      try {
        const escapeHtml = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const byRole = (role: string) => clusteredColors.find((c) => c.role === role)?.hex;
        const surface = byRole('surface-primary') ?? clusteredColors[0]?.hex ?? '#ffffff';
        const text = byRole('text-primary') ?? '#171614';
        const accent = byRole('accent-primary') ?? text;
        const h1Token = typeScale.find((t) => t.role === 'h1');
        const bodyToken = typeScale.find((t) => t.role === 'body');
        const fontFamily = (h1Token?.fontFamily ?? fontFamilies[0] ?? 'system-ui').split(',')[0].trim();
        const previewHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
          * { margin: 0; box-sizing: border-box; }
          body { background: ${surface}; color: ${text}; font-family: ${escapeHtml(fontFamily)}, system-ui, sans-serif; padding: 64px 48px; }
          h1 { font-size: ${Math.min(72, Math.max(24, h1Token?.fontSizePx ?? 40))}px; line-height: 1.1; margin-bottom: 24px; }
          p { font-size: ${Math.min(24, Math.max(13, bodyToken?.fontSizePx ?? 16))}px; line-height: 1.6; max-width: 640px; margin-bottom: 32px; }
          button { background: ${accent}; color: #ffffff; border: 0; border-radius: ${radii[0]?.value ?? '6px'}; padding: 14px 28px; font-size: 16px; font-weight: 600; }
          .card { margin-top: 40px; border: 1px solid ${text}; border-radius: ${radii[0]?.value ?? '6px'}; padding: 24px; max-width: 640px; }
        </style></head><body>
          <h1>${escapeHtml(h1Token?.sampleText || desktopEval.title || 'Heading')}</h1>
          <p>${escapeHtml(bodyToken?.sampleText || 'Body text captured from the source page.')}</p>
          <button type="button">Get started</button>
          <div class="card"><p style="margin:0">${escapeHtml(desktopEval.title || '')}</p></div>
        </body></html>`;
        const previewContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        try {
          const previewPage = await previewContext.newPage();
          await previewPage.setContent(previewHtml, { waitUntil: 'load', timeout: 10_000 });
          await previewPage.evaluate(() => document.fonts?.ready).catch(() => {});
          const previewShot = await previewPage.screenshot({ type: 'png', fullPage: false, timeout: 10_000 });
          previewSimilarityPct = computeImageSimilarity(desktopScreenshot, previewShot) ?? undefined;
        } finally {
          await previewContext.close().catch(() => {});
        }
      } catch {
        previewSimilarityPct = undefined;
      }
    }

    return {
      finalUrl: pagesScanned[0],
      title: desktopEval.title,
      pagesScanned,
      pageTitles,
      html: finalHtml.slice(0, 500_000),
      stylesheetsLoaded: interceptedCssTexts.length,
      colors: clusteredColors,
      contrastSamples: allContrastSamples,
      captureTier: safeMode ? 'safe-mode' : 'rich',
      browserEngine: engine,
      ...(browserOptions?.locale ? { locale: browserOptions.locale } : {}),
      darkModeColors,
      gradients: Array.from(gradientMap.values()).sort((a, b) => b.usageCount - a.usageCount).slice(0, 8),
      cssVariables,
      cssVariableScopes,
      fontFamilies,
      fontFiles: Array.from(interceptedFonts).slice(0, 20),
      fontLoadedFamilies: Array.from(
        new Set(loadedFonts.filter((f) => f.status === 'loaded').map((f) => f.family))
      ),
      fontStatuses: loadedFonts,
      renderedFonts,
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
      keyframes: Array.from(
        new Map(
          [...keyframes, ...(desktopEval.waapiKeyframes ?? [])].map((k) => [k.name, k] as const)
        ).values()
      ).slice(0, 16),
      interactions,
      scroll: scrollInfo,
      bars,
      textMotion: desktopEval.textMotion,
      componentAnimations: desktopEval.componentAnimations,
      computedAnimations: desktopEval.computedAnimations,
      jsAnimations,
      gsapTweens: desktopEval.gsapTweens,
      formElements: desktopEval.formElements,
      mediaInventory: desktopEval.mediaInventory,
      framesScanned: desktopEval.framesScanned,
      framesSkipped: desktopEval.framesSkipped,
      textCoverage: desktopEval.textCoverage,
      sectionCoverage: desktopEval.sectionCoverage,
      detectedLibraries: Array.from(detectedLibrarySet),
      motionAudit,
      cssStats,
      components: blueprints,
      componentStateMatrix: stateMatrixResult.matrix,
      sectionCopy: desktopEval.sections
        .filter((s): s is DomSectionSnapshot & { copyText: string } => Boolean(s.copyText))
        .slice(0, 20)
        .map((s) => ({ kind: s.kind, heading: s.headingText, text: s.copyText, sourcePage: primaryUrl })),
      componentLibrary,
      icons,
      images,
      desktopScreenshot,
      desktopFullPageScreenshot,
      scrollStoryboards,
      canvasShots,
      tabletScreenshot,
      previewSimilarityPct,
      mobileScreenshot,
    };
  } finally {
    removeAbortListener?.();
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
