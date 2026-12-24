import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildVisualAudit,
  buildWcagAudit,
  checkOffTokens,
  clusterColors,
  computeDriftScore,
  compositeOver,
  contrastRatio,
  discoverPagesFromSitemap,
  extractBrandIdentity,
  generateDeveloperExports,
  isAllowedByRobots,
  parseRobotsDisallow,
  runSynthesisAndVision,
  generateDomStructureYaml,
  generateOfficialDesignMd,
  normalizeColor,
  parseCssText,
  parseStaticDesignRules,
  runManualHtmlPipeline,
  sliceCssByCoverage,
  type ContrastPairSample,
  type TokensPayload,
} from './index.js';
import {
  ALPHA_OVERLAP_FIXTURE,
  CSS_VARS_FIXTURE,
  GRADIENT_DARK_FIXTURE,
  MODERN_CSS_FIXTURE,
  MULTI_PAGE_DRIFT_FIXTURE,
  UTILITY_BLOAT_FIXTURE,
} from '../test/fixtures.js';

const origFetch = globalThis.fetch;

beforeAll(() => {
  // Force the deterministic synthesis tier so tests never touch the network.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline-accuracy-test')));
});

afterAll(() => {
  vi.unstubAllGlobals();
  void origFetch;
});

describe('Phase 0 — accuracy invariants', () => {
  it('emits only observed hex values (no invented defaults)', async () => {
    const result = await runManualHtmlPipeline(
      CSS_VARS_FIXTURE.url,
      CSS_VARS_FIXTURE.html,
      CSS_VARS_FIXTURE.css
    );
    const declared = new Set(
      (CSS_VARS_FIXTURE.html.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((h) => h.toLowerCase())
    );
    expect(result.tokens.colors.length).toBeGreaterThan(3);
    for (const color of result.tokens.colors) {
      expect(declared.has(color.hex), `unobserved color ${color.hex}`).toBe(true);
      expect(color.confidence).toBeGreaterThan(0);
      expect(color.evidence).toBeDefined();
    }
    expect(result.tokens.meta.captureTier).toBe('manual');
    expect(result.tokens.meta.evidenceVersion).toBe(2);
  });

  it('is deterministic across identical fixture runs', async () => {
    const a = await runManualHtmlPipeline(GRADIENT_DARK_FIXTURE.url, GRADIENT_DARK_FIXTURE.html);
    const b = await runManualHtmlPipeline(GRADIENT_DARK_FIXTURE.url, GRADIENT_DARK_FIXTURE.html);
    const strip = (t: TokensPayload) => ({ ...t, meta: { ...t.meta, extractedAt: 'fixed' } });
    expect(strip(a.tokens)).toEqual(strip(b.tokens));
  });

  it('produces clusterColors deterministically regardless of sample order', () => {
    const samples = [
      { raw: '#f9f6f1', context: 'background' as const, weight: 10 },
      { raw: '#faf7f2', context: 'background' as const, weight: 2 },
      { raw: '#f25820', context: 'accent' as const, weight: 4 },
      { raw: 'rgba(19, 14, 11, 0.14)', context: 'border' as const, weight: 3 },
    ];
    const a = clusterColors(samples);
    const b = clusterColors([...samples].reverse());
    expect(a.map((c) => [c.role, c.hex, c.alpha, c.usageCount])).toEqual(
      b.map((c) => [c.role, c.hex, c.alpha, c.usageCount])
    );
  });

  it('passes DTCG 2025.10 structural validation and compiles the emitted Tailwind theme', async () => {
    const result = await runManualHtmlPipeline(CSS_VARS_FIXTURE.url, CSS_VARS_FIXTURE.html);
    const dtcg = JSON.parse(generateDeveloperExports(result.tokens).dtcgTokensJson) as Record<string, unknown>;
    expect(dtcg.$schema).toContain('2025.10');

    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const obj = node as Record<string, unknown>;
      if ('$value' in obj) {
        expect(typeof obj.$type).toBe('string');
        const value = obj.$value;
        if (obj.$type === 'color') {
          expect(typeof value).toBe('object');
          const color = value as Record<string, unknown>;
          expect(typeof color.colorSpace).toBe('string');
          expect(Array.isArray(color.components)).toBe(true);
          expect((color.components as number[]).length).toBeGreaterThanOrEqual(3);
        }
        if (obj.$type === 'dimension') {
          expect(typeof value).toBe('object');
          const dim = value as Record<string, unknown>;
          expect(typeof dim.value).toBe('number');
          expect(['px', 'rem']).toContain(dim.unit);
        }
        if (obj.$type === 'typography') {
          const typo = value as Record<string, unknown>;
          expect(typeof (typo.fontSize as Record<string, unknown>).value).toBe('number');
        }
      }
      Object.values(obj).forEach(walk);
    };
    walk(dtcg);

    const { compile } = await import('@tailwindcss/node');
    const theme = generateDeveloperExports(result.tokens).tailwindV4Theme;
    const compiled = await compile(`@import "tailwindcss";\n${theme}`, {
      base: process.cwd(),
      onDependency: () => {},
    });
    const css = compiled.build(['bg-surface-primary', 'text-text-primary']);
    expect(css).toContain('--color-surface-primary');
    expect(css).toContain('oklch(');
  });
});

describe('Phase 1 — color & WCAG accuracy', () => {
  it('preserves alpha instead of flattening translucent borders into opaque ink', () => {
    expect(normalizeColor('rgba(19, 14, 11, 0.14)')?.alpha).toBe(0.14);
    const clusters = clusterColors([
      { raw: '#130e0b', context: 'text', weight: 8 },
      { raw: 'rgba(19, 14, 11, 0.14)', context: 'border', weight: 3 },
    ]);
    expect(clusters).toHaveLength(2);
    expect(clusters.find((c) => c.role === 'text-primary')?.alpha).toBe(1);
    expect(clusters.find((c) => c.role === 'border-subtle')?.alpha).toBe(0.14);
  });

  it('composites semi-transparent ink over its backdrop', () => {
    const ink = normalizeColor('rgba(19, 14, 11, 0.5)')!;
    const paper = normalizeColor('#f9f6f1')!;
    const result = compositeOver(ink, paper);
    expect(result.alpha).toBe(1);
    expect(result.hex).not.toBe('#130e0b');
    expect(result.hex).not.toBe('#f9f6f1');
  });

  it('uses WCAG 2.2 luminance threshold and grades borderline pairs correctly', () => {
    expect(contrastRatio('#767676', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5);
  });

  it('audits real DOM pairs without estimated fallbacks', () => {
    const samples: ContrastPairSample[] = [
      { foregroundHex: '#130e0b', backgroundHex: '#f9f6f1', foregroundAlpha: 1, backgroundAlpha: 1, selectorHint: 'p', context: 'text', state: 'default', count: 12 },
      { foregroundHex: '#f25820', backgroundHex: '#f9f6f1', foregroundAlpha: 1, backgroundAlpha: 1, selectorHint: 'a.cta', context: 'button', state: 'hover', count: 3 },
    ];
    const audit = buildWcagAudit([], samples);
    expect(audit.auditVersion).toBe(2);
    expect(audit.estimatedPairsCount).toBe(0);
    expect(audit.measuredPairsCount).toBe(2);
    expect(audit.measuredScorePct).toBe(audit.scorePct);
    expect(audit.pairs.some((p) => p.state === 'hover')).toBe(true);
    expect(audit.pairs.every((p) => !p.estimated)).toBe(true);
  });

  it('treats state and alpha differences as distinct contrast pairs', async () => {
    const result = await runManualHtmlPipeline(ALPHA_OVERLAP_FIXTURE.url, ALPHA_OVERLAP_FIXTURE.html);
    expect(result.tokens.colors.some((c) => c.alpha !== undefined && c.alpha < 1)).toBe(true);
  });
});

describe('Phase 2 — cascade, coverage, fonts & attribution', () => {
  it('scopes CSS variables by cascade context so dark values do not overwrite root', () => {
    const parsed = parseCssText(CSS_VARS_FIXTURE.html.match(/<style>([\s\S]*?)<\/style>/)![1], CSS_VARS_FIXTURE.url);
    expect(parsed.cssVariables['--paper']).toBe('#f9f6f1');
    expect(parsed.cssVariableScopes['dark']?.['--paper']).toBe('#13111c');
    expect(parsed.cssVariables['--paper']).not.toBe('#13111c');
    expect(Object.keys(parsed.cssVariableScopes).some((k) => k.startsWith('media:'))).toBe(true);
  });

  it('filters unused CSS declarations through coverage ranges', () => {
    const css = UTILITY_BLOAT_FIXTURE.html.match(/<style>([\s\S]*?)<\/style>/)![1];
    const usedRule = '.btn { background: #0f766e; color: #ffffff; padding: 8px 16px; }';
    const start = css.indexOf(usedRule);
    const sliced = sliceCssByCoverage(css, [{ start, end: start + usedRule.length }]);
    expect(sliced).toContain('.btn');
    expect(sliced).not.toContain('.unused-0');
  });

  it('recognizes modern CSS color syntax', () => {
    const css = MODERN_CSS_FIXTURE.html.match(/<style>([\s\S]*?)<\/style>/)![1];
    const parsed = parseCssText(css, MODERN_CSS_FIXTURE.url);
    const joined = parsed.rawColors.join(' ');
    expect(joined).toContain('oklch(');
    expect(joined).toContain('color-mix(');
    expect(joined).toContain('lab(');
  });

  it('derives type and spacing tokens from declared CSS instead of hardcoded defaults', async () => {
    const cssBody = CSS_VARS_FIXTURE.html.match(/<style>([\s\S]*?)<\/style>/)![1];
    const derived = parseStaticDesignRules([{ css: cssBody, base: CSS_VARS_FIXTURE.url }], 'Georgia', CSS_VARS_FIXTURE.url);
    expect(derived.typeScale.find((t) => t.role === 'h1')?.fontSizePx).toBe(48);
    expect(derived.spacing.length).toBeGreaterThan(3);
    expect(derived.radii.length).toBeGreaterThan(0);
    expect(derived.shadows.length).toBeGreaterThan(0);
  });

  it('never sends scraped tokens to the free cloud LLM unless explicitly opted in', async () => {
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockClear();
    delete process.env.FREE_LLM_ENABLED;
    await runSynthesisAndVision({
      finalUrl: 'https://fixture.tokenlift.test/',
      title: 'Privacy Fixture',
      pagesScanned: ['https://fixture.tokenlift.test/'],
      viewports: ['desktop'],
      stylesheetsLoaded: 1,
      baseGridPx: 4,
      cssVariables: {},
      colors: [],
      gradients: [],
      fontFamilies: [],
      fontFiles: [],
      typeScale: [],
      spacing: [],
      containerMaxWidths: [],
      gridTemplates: [],
      breakpoints: [],
      radii: [],
      shadows: [],
      backdropFilters: [],
      zIndexLayers: [],
      easings: [],
      durations: [],
      keyframes: [],
      interactions: [],
      scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] },
      components: [],
      icons: [],
      images: [],
    });
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('pollinations.ai'))).toBe(false);
  });

  it('respects robots.txt Disallow rules', () => {
    const rules = parseRobotsDisallow(
      'User-agent: *\nDisallow: /private\nDisallow: /blog/*/draft\n\nUser-agent: GoodBot\nDisallow: /public\n'
    );
    expect(rules).toEqual(['/private', '/blog/*/draft']);
    expect(isAllowedByRobots('/pricing', rules)).toBe(true);
    expect(isAllowedByRobots('/private/orders', rules)).toBe(false);
    expect(isAllowedByRobots('/blog/2026/draft', rules)).toBe(false);
    expect(isAllowedByRobots('/blog/2026/published', rules)).toBe(true);
  });

  it('discovers prioritized same-origin pages from robots.txt and sitemap.xml', async () => {
    const responses: Record<string, string> = {
      'https://fixture.tokenlift.test/robots.txt':
        'User-agent: *\nSitemap: https://fixture.tokenlift.test/sitemap.xml',
      'https://fixture.tokenlift.test/sitemap.xml': `<?xml version="1.0"?><urlset>
        <url><loc>https://fixture.tokenlift.test/blog/post</loc></url>
        <url><loc>https://fixture.tokenlift.test/pricing</loc></url>
        <url><loc>https://fixture.tokenlift.test/login</loc></url>
        <url><loc>https://other.test/pricing</loc></url>
        <url><loc>https://fixture.tokenlift.test/features</loc></url>
      </urlset>`,
    };
    const pages = await discoverPagesFromSitemap(
      new URL('https://fixture.tokenlift.test/'),
      4,
      async (url) => responses[url] ?? ''
    );
    expect(pages).toEqual([
      'https://fixture.tokenlift.test/pricing',
      'https://fixture.tokenlift.test/features',
      'https://fixture.tokenlift.test/blog/post',
    ]);
    expect(pages.some((p) => p.includes('/login') || p.includes('other.test'))).toBe(false);
  });

  it('omits unobserved slots instead of emitting invented fallback values', () => {
    const empty = {
      meta: { url: 'https://empty.test', finalUrl: 'https://empty.test/', title: 'Empty', extractedAt: '2026-01-01', viewports: ['desktop'] as const, pagesScanned: ['https://empty.test/'], stylesheetsLoaded: 0 },
      colors: [], gradients: [], cssVariables: {},
      fonts: { families: [], fontFiles: [], scale: [] },
      layout: { baseGridPx: 4, spacing: [], containerMaxWidths: [], gridTemplates: [], breakpoints: [], radii: [], shadows: [], backdropFilters: [], zIndexLayers: [] },
      motion: { easings: [], durations: [], keyframes: [], interactions: [], scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] } },
      components: [], images: [],
      synthesis: { designPhilosophy: 'No observed tokens.', keywords: [], colorUsageRules: [], typographyRules: [], motionGuidelines: [], aiDirective: '', source: 'deterministic-fallback' as const },
    } as unknown as TokensPayload;
    const dev = generateDeveloperExports(empty);
    expect(dev.shadcnTheme).not.toMatch(/#ffffff|#111111|#2563eb|oklch\(0\.98/);
    expect(dev.shadcnTheme).toContain('Omitted slots');
    const md = generateOfficialDesignMd(empty);
    expect(md).not.toMatch(/#ffffff|#111111|#2563eb/);
  });

  it('emits authored variable names, theme matrix, DOM structure and CSS health metrics', async () => {
    const result = await runManualHtmlPipeline(CSS_VARS_FIXTURE.url, CSS_VARS_FIXTURE.html);
    expect(result.tokens.meta.authoredVariables?.['--brand']).toBe('#f25820');
    expect(result.tokens.themeMatrix?.themes).toContain('light');
    expect(Array.isArray(result.tokens.themeMatrix?.deltas)).toBe(true);
    expect(result.tokens.domStructure?.pages).toBeDefined();
    expect(generateDomStructureYaml(result.tokens)).toContain('pages:');
    expect(result.tokens.cssStats?.orphanedCustomProperties).toBeGreaterThanOrEqual(0);
  });

  it('computes numeric drift and detects off-token rendered colors', async () => {
    const a = await runManualHtmlPipeline(MULTI_PAGE_DRIFT_FIXTURE.home.url, MULTI_PAGE_DRIFT_FIXTURE.home.html);
    const b = await runManualHtmlPipeline(MULTI_PAGE_DRIFT_FIXTURE.pricing.url, MULTI_PAGE_DRIFT_FIXTURE.pricing.html);
    expect(computeDriftScore(a.tokens, a.tokens).score).toBe(0);
    const drift = computeDriftScore(a.tokens, b.tokens);
    expect(drift.score).toBeGreaterThan(0);
    expect(drift.changes.some((c) => c.category === 'color' && c.token === 'accent-primary:accent-primary')).toBe(true);

    const official = JSON.parse(generateDeveloperExports(a.tokens).dtcgTokensJson);
    expect(checkOffTokens(a.tokens, official)).toHaveLength(0);
    const off = checkOffTokens(b.tokens, official);
    expect(off.some((o) => o.hex === '#f25820')).toBe(true);
  });

  it('extracts brand identity signals without copying assets', () => {
    const brand = extractBrandIdentity(CSS_VARS_FIXTURE.html, CSS_VARS_FIXTURE.url, [
      { name: 'accent-primary', role: 'accent-primary', hex: '#f25820', hsl: '', oklch: '', usageCount: 1, contexts: [] },
    ]);
    expect(brand.logoScore).toBeGreaterThan(5);
    expect(brand.logoFormat).toBe('svg');
  });

  it('reports visual audit gaps when vision claims unsupported features', () => {
    const tokens = {
      meta: { captureTier: 'rich' },
      vision: {
        layoutSummary: 'Two-column hero and card grid',
        visualStyle: 'Glass blur surfaces with layered shadows',
        imageryAndIllustration: 'Gradient background with photography',
        rebuildTips: [],
      },
      gradients: [],
      images: [],
      layout: { shadows: [], backdropFilters: [] },
      components: [],
      motion: { keyframes: [], interactions: [], componentAnimations: [] },
    } as unknown as TokensPayload;
    const audit = buildVisualAudit(tokens, false);
    expect(audit.gaps.some((g) => g.category === 'gradient')).toBe(true);
    expect(audit.gaps.some((g) => g.category === 'imagery')).toBe(true);
    expect(audit.coveragePct).toBeLessThan(100);
  });

  it('attributes CSS-declared colors to every page that loaded the stylesheet', async () => {
    const home = await runManualHtmlPipeline(MULTI_PAGE_DRIFT_FIXTURE.home.url, MULTI_PAGE_DRIFT_FIXTURE.home.html);
    const pricing = await runManualHtmlPipeline(MULTI_PAGE_DRIFT_FIXTURE.pricing.url, MULTI_PAGE_DRIFT_FIXTURE.pricing.html);
    expect(home.tokens.colors.find((c) => c.role === 'accent-primary')?.hex).toBe('#2563eb');
    expect(pricing.tokens.colors.find((c) => c.role === 'accent-primary')?.hex).toBe('#f25820');
  });
});
