import { describe, expect, it, vi } from 'vitest';
import {
  assertSafePublicDestination,
  buildComponentBlueprints,
  buildDesignFindings,
  buildFilesZip,
  buildSvgBundleZip,
  buildWcagAudit,
  buildWebsiteBundleZip,
  classifyPageType,
  classifyUiStyleProfile,
  clusterColors,
  consolidateComponentLibrary,
  detectBotWall,
  detectDesignDrift,
  detectJsShell,
  generateComponentJsxSnippet,
  generateDesignSystemMarkdown,
  generateDeveloperExports,
  generateFigmaPayload,
  generateOfficialDesignMd,
  generatePageSpecMarkdown,
  HEAVY_MEDIA_OR_3D_RE,
  isBlockedIp,
  isRecoverableBrowserFailure,
  normalizeColor,
  normalizeExtractionUrl,
  parseCssText,
  pickInnerPages,
  runManualHtmlPipeline,
  sanitizeSvg,
  toReactSvg,
  validatePublicUrl,
  type PageSpec,
  type TokensPayload,
} from './index.js';

describe('SSRF URL & IP safety', () => {
  it('blocks loopback, RFC1918, cloud metadata, and IPv4-mapped IPv6 addresses', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('10.0.0.5')).toBe(true);
    expect(isBlockedIp('172.16.10.1')).toBe(true);
    expect(isBlockedIp('192.168.1.1')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('fe80::1')).toBe(true);
    expect(isBlockedIp('104.21.45.12')).toBe(false);
    expect(isBlockedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('rejects unsafe URLs and single-label internal hosts', () => {
    expect(() => validatePublicUrl('http://localhost:3000')).toThrow();
    expect(() => validatePublicUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validatePublicUrl('ftp://example.com')).toThrow();
    expect(() => validatePublicUrl('https://user:pass@example.com')).toThrow();
    expect(() => validatePublicUrl('http://redis:6379')).toThrow();
    expect(validatePublicUrl('stripe.com').toString()).toBe('https://stripe.com/');
  });

  it('rejects DNS records that resolve to private IPs', async () => {
    await expect(
      assertSafePublicDestination('https://rebind.example.com', async () => [
        { address: '127.0.0.1', family: 4 },
      ])
    ).rejects.toThrow(/private network/i);

    const ok = await assertSafePublicDestination('https://stripe.com', async () => [
      { address: '104.18.2.10', family: 4 },
    ]);
    expect(ok.addresses).toEqual(['104.18.2.10']);
  });
});

describe('Color normalization & OKLCH clustering', () => {
  it('normalizes hex/rgb/oklch and clusters similar shades', () => {
    const norm = normalizeColor('rgb(242, 88, 32)');
    expect(norm?.hex).toBe('#f25820');
    expect(norm?.oklch).toMatch(/^oklch\(/);

    const clustered = clusterColors([
      { raw: '#f9f6f1', context: 'background', weight: 10, sourcePage: 'https://example.com/' },
      { raw: '#faf7f2', context: 'background', weight: 2, sourcePage: 'https://example.com/pricing' },
      { raw: '#130e0b', context: 'text', weight: 8, sourcePage: 'https://example.com/' },
      { raw: '#f25820', context: 'accent', weight: 4, sourcePage: 'https://example.com/pricing' },
      { raw: 'rgba(19, 14, 11, 0.14)', context: 'border', weight: 3, sourcePage: 'https://example.com/' },
    ]);

    expect(clustered.some((c) => c.role === 'surface-primary')).toBe(true);
    expect(clustered.some((c) => c.role === 'text-primary')).toBe(true);
    expect(clustered.some((c) => c.role === 'accent-primary')).toBe(true);
    // Near-duplicate surfaces (#f9f6f1 & #faf7f2) merged into one cluster with multi-page attribution
    const surfaces = clustered.filter((c) => c.role === 'surface-primary');
    expect(surfaces).toHaveLength(1);
    expect(surfaces[0].usageCount).toBe(12);
    expect(surfaces[0].sourcePage).toBe('https://example.com/');
    expect(surfaces[0].sourcePages).toEqual(['https://example.com/', 'https://example.com/pricing']);

    const accent = clustered.find((c) => c.role === 'accent-primary');
    expect(accent?.sourcePage).toBe('https://example.com/pricing');
    expect(accent?.sourcePages).toEqual(['https://example.com/pricing']);
  });
});

describe('CSS AST parser', () => {
  it('extracts variables, keyframes, breakpoints, gradients, easings, and fonts', () => {
    const css = `
      @import url('/fonts.css');
      @font-face { font-family: 'Instrument Serif'; src: url('/assets/instrument.woff2') format('woff2'); }
      :root { --accent: #f25820; --radius: 4px; }
      @media (min-width: 768px) { .card { transition: transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1); } }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      .hero { background-image: linear-gradient(135deg, #f9f6f1, #f25820); }
    `;
    const parsed = parseCssText(css, 'https://example.com/styles.css');
    expect(parsed.cssVariables['--accent']).toBe('#f25820');
    expect(parsed.breakpoints).toContain('(min-width: 768px)');
    expect(parsed.keyframes[0]?.name).toBe('fadeIn');
    expect(parsed.easings.get('cubic-bezier(0.2, 0.8, 0.2, 1)')).toBe(1);
    expect(parsed.durationsMs.get(220)).toBe(1);
    expect(parsed.fontFiles[0]).toBe('https://example.com/assets/instrument.woff2');
    expect(parsed.importUrls[0]).toBe('https://example.com/fonts.css');
    expect(parsed.gradients.size).toBe(1);
  });
});

describe('Crawler & bot-wall heuristics', () => {
  it('detects bot walls and empty JS shells', () => {
    expect(detectBotWall('<html><title>Just a moment...</title></html>', 'Just a moment...', 403)).toBeTruthy();
    expect(detectBotWall('<html><body>Hello world</body></html>', 'Home', 200)).toBeNull();
    expect(detectJsShell('<html><body><div id="root"></div><script src="/app.js"></script></body></html>')).toBe(true);
  });

  it('picks priority inner pages and skips auth/legal paths', () => {
    const picked = pickInnerPages(new URL('https://example.com/'), [
      { href: '/login', text: 'Login' },
      { href: '/privacy', text: 'Privacy' },
      { href: '/pricing', text: 'Pricing' },
      { href: '/features', text: 'Features' },
      { href: 'https://other.com/pricing', text: 'External' },
    ]);
    expect(picked).toEqual(['https://example.com/pricing', 'https://example.com/features']);
  });

  it('distinguishes recoverable renderer crashes from bot walls and filters heavy 3D/media binaries', () => {
    expect(isRecoverableBrowserFailure(new Error('page.waitForTimeout: Page crashed'))).toBe(true);
    expect(isRecoverableBrowserFailure(new Error('Target page, context or browser has been closed'))).toBe(true);
    expect(isRecoverableBrowserFailure(new Error('Site returned an access denied page.'))).toBe(false);
    expect(isRecoverableBrowserFailure(new Error('Blocked by Cloudflare security challenge.'))).toBe(false);

    expect(HEAVY_MEDIA_OR_3D_RE.test('/gl/models/disco-02.glb')).toBe(true);
    expect(HEAVY_MEDIA_OR_3D_RE.test('/hdri/studio.hdr')).toBe(true);
    expect(HEAVY_MEDIA_OR_3D_RE.test('/video/hero.mp4?v=1')).toBe(true);
    expect(HEAVY_MEDIA_OR_3D_RE.test('/styles/main.css')).toBe(false);
    expect(HEAVY_MEDIA_OR_3D_RE.test('/fonts/mona.woff2')).toBe(false);
  });
});

describe('Component parsing, SVG sanitization & exporters', () => {
  it('strips dangerous tags/handlers from inline SVGs and generates all export formats', async () => {
    const dirty = `<svg viewBox="0 0 24 24" width="24" height="24" fill="red" onclick="alert(1)"><script>evil()</script><style>@import url(https://evil.test)</style><animate attributeName="href" to="javascript:alert(1)"/><path d="M0 0h24v24H0z"/></svg>`;
    const clean = sanitizeSvg(dirty, 0);
    expect(clean?.svg).not.toContain('script');
    expect(clean?.svg).not.toContain('onclick');
    expect(clean?.svg).not.toContain('<style');
    expect(clean?.svg).not.toContain('<animate');
    expect(clean?.svg).not.toContain('javascript:');
    expect(clean?.svg).toContain('<path');

    const breakout = `<svg fill='"><img src=x onerror=alert(1)>' viewBox="0 0 24 24" width="24" height="24"><path d="M0 0h24v24H0z"/></svg>`;
    const safeBreakout = sanitizeSvg(breakout, 1);
    expect(safeBreakout?.svg).not.toContain('onerror');
    expect(safeBreakout?.svg).toContain('fill="currentColor"');

    const { blueprints, icons } = buildComponentBlueprints(
      [
        {
          kind: 'hero',
          tag: 'section',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          childCount: 2,
          hasForm: false,
          hasHeading: true,
          hasButton: true,
          hasImage: true,
          paddingPx: '64px 24px',
          gapPx: '32px',
          backgroundHex: '#f9f6f1',
          borderRadius: '4px',
          sourcePage: 'https://example.com/',
        },
        {
          kind: 'hero',
          tag: 'section',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          childCount: 2,
          hasForm: false,
          hasHeading: true,
          hasButton: true,
          hasImage: true,
          paddingPx: '64px 24px',
          gapPx: '32px',
          backgroundHex: '#f9f6f1',
          borderRadius: '4px',
          sourcePage: 'https://example.com/features',
        },
      ],
      `<html><body>${dirty}</body></html>`
    );

    expect(blueprints).toHaveLength(1);
    expect(blueprints[0].sourcePage).toBe('https://example.com/');
    expect(blueprints[0].sourcePages).toEqual(['https://example.com/', 'https://example.com/features']);
    expect(icons).toHaveLength(1);

    const mockTokens: TokensPayload = {
      meta: {
        url: 'https://example.com',
        finalUrl: 'https://example.com/',
        title: 'Example Spec',
        extractedAt: '2026-11-25T00:00:00.000Z',
        viewports: ['desktop'],
        pagesScanned: ['https://example.com/'],
        stylesheetsLoaded: 2,
      },
      colors: [
        { name: 'surface-primary', role: 'surface-primary', hex: '#f9f6f1', hsl: 'hsl(38, 44%, 96%)', oklch: 'oklch(0.975 0.008 85)', usageCount: 20, contexts: ['background'], sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
        { name: 'text-primary', role: 'text-primary', hex: '#130e0b', hsl: 'hsl(23, 27%, 6%)', oklch: 'oklch(0.17 0.01 60)', usageCount: 18, contexts: ['text'], sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
        { name: 'accent-primary', role: 'accent-primary', hex: '#f25820', hsl: 'hsl(16, 89%, 54%)', oklch: 'oklch(0.66 0.2 38)', usageCount: 8, contexts: ['accent'], sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
      ],
      gradients: [],
      cssVariables: { '--paper': '#f9f6f1' },
      fonts: {
        families: ['Instrument Serif', 'IBM Plex Sans'],
        fontFiles: [],
        scale: [
          { role: 'h1', fontFamily: 'Instrument Serif', fontSize: '64px', fontSizePx: 64, fontWeight: 400, lineHeight: '61px', letterSpacing: '-0.02em' },
          { role: 'body', fontFamily: 'IBM Plex Sans', fontSize: '16px', fontSizePx: 16, fontWeight: 400, lineHeight: '24px', letterSpacing: '0px' },
        ],
        modularRatio: 4,
      },
      layout: {
        baseGridPx: 4,
        spacing: [{ name: 'space-1', px: 8, rem: '0.5rem', usageCount: 10 }],
        containerMaxWidths: ['1152px'],
        gridTemplates: ['1fr 1fr'],
        breakpoints: ['(min-width: 768px)'],
        radii: [{ name: 'radius-sm', value: '4px', px: 4, usageCount: 5 }],
        shadows: [],
        backdropFilters: [],
        zIndexLayers: [10],
      },
      motion: {
        easings: [{ name: 'ease-1', value: 'cubic-bezier(0.2, 0.8, 0.2, 1)', usageCount: 3 }],
        durations: [{ name: 'duration-1', ms: 180, value: '180ms', usageCount: 3 }],
        keyframes: [],
        interactions: [],
        scroll: { stickyHeader: true, stickyHeaderHeightPx: 64, scrollRevealCount: 0, observedProperties: [], notes: [] },
      },
      components: blueprints,
      images: [],
      synthesis: {
        designPhilosophy: 'Editorial spec sheet aesthetic.',
        keywords: ['editorial', 'spec-sheet'],
        colorUsageRules: ['Use #f9f6f1 for paper background.'],
        typographyRules: ['Pair Instrument Serif display with IBM Plex Sans body.'],
        motionGuidelines: ['Crisp 180ms transitions.'],
        aiDirective: 'Follow these exact tokens.',
        source: 'deterministic-fallback',
      },
    };

    const md = generateDesignSystemMarkdown(mockTokens);
    expect(md).toContain('# design.md — Full Website Design & Motion Specification: Example Spec');
    expect(md).toContain('--color-surface-primary: #f9f6f1;');
    expect(md).toContain('AI 1-to-1 Rebuild Directive');
    expect(md).toContain('## 10. Per-Page Token Attribution');
    expect(md).toContain('### https://example.com/');

    const figma = generateFigmaPayload(mockTokens, icons);
    expect(figma.variables.filter((v) => v.type === 'COLOR')).toHaveLength(3);
    expect(figma.variables.length).toBeGreaterThanOrEqual(3);
    expect(figma.frames).toHaveLength(1);
    expect(figma.icons).toHaveLength(1);

    const devExports = generateDeveloperExports(mockTokens);
    expect(devExports.tailwindV4Theme).toContain('@theme');
    expect(devExports.shadcnTheme).toContain('--background:');
    expect(JSON.parse(devExports.styleDictionaryJson).color['surface-primary'].value).toBe('#f9f6f1');

    const zip = await buildSvgBundleZip(icons);
    expect(zip.byteLength).toBeGreaterThan(50);

    const pluginZip = await buildFilesZip([
      { name: 'manifest.json', content: '{"name":"Tokenlift"}' },
    ]);
    expect(pluginZip.byteLength).toBeGreaterThan(30);
  });

  it('detects cross-page color, typography, and component drift', () => {
    const drift = detectDesignDrift({
      pagesScanned: ['https://example.com/', 'https://example.com/pricing'],
      colors: [
        { name: 'accent-primary', role: 'accent-primary', hex: '#2563eb', hsl: '', oklch: '', usageCount: 10, contexts: ['accent'], sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
        { name: 'accent-secondary', role: 'accent-secondary', hex: '#f25820', hsl: '', oklch: '', usageCount: 4, contexts: ['accent'], sourcePage: 'https://example.com/pricing', sourcePages: ['https://example.com/pricing'] },
      ],
      typeScale: [
        { role: 'h1', fontFamily: 'Inter', fontSize: '48px', fontSizePx: 48, fontWeight: 600, lineHeight: '52px', letterSpacing: '-0.02em', sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
        { role: 'h1', fontFamily: 'Inter', fontSize: '36px', fontSizePx: 36, fontWeight: 600, lineHeight: '40px', letterSpacing: '-0.02em', sourcePage: 'https://example.com/pricing', sourcePages: ['https://example.com/pricing'] },
      ],
      radii: [],
      components: [
        { id: 'bp-1', kind: 'hero', name: 'Hero Band', layout: 'CSS Grid (1fr 1fr)', anatomy: [], tokensUsed: [], responsiveNotes: '', sourcePage: 'https://example.com/', sourcePages: ['https://example.com/'] },
        { id: 'bp-2', kind: 'hero', name: 'Hero Band', layout: 'Flexbox (column)', anatomy: [], tokensUsed: [], responsiveNotes: '', sourcePage: 'https://example.com/pricing', sourcePages: ['https://example.com/pricing'] },
      ],
    });

    expect(drift.some((d) => d.tokenType === 'color' && d.tokenName === 'accent-divergence')).toBe(true);
    expect(drift.some((d) => d.tokenType === 'typography' && d.tokenName === 'h1' && d.severity === 'high')).toBe(true);
    expect(drift.some((d) => d.tokenType === 'component' && d.tokenName === 'hero')).toBe(true);
  });

  it('consolidates multi-page component variants and detects differences', () => {
    const library = consolidateComponentLibrary(
      [
        {
          id: 'bp-1',
          kind: 'header',
          name: 'Navigation Header',
          layout: 'Flexbox (row, gap 24px)',
          anatomy: ['Brand mark', 'nav links'],
          tokensUsed: ['padding(12px 24px)'],
          responsiveNotes: '',
          sourcePage: 'https://example.com/',
        },
      ],
      [
        {
          kind: 'header',
          tag: 'header',
          display: 'flex',
          flexDirection: 'row',
          childCount: 3,
          hasForm: false,
          hasHeading: false,
          hasButton: true,
          hasImage: false,
          paddingPx: '12px 24px',
          gapPx: '24px',
          sourcePage: 'https://example.com/',
        },
        {
          kind: 'header',
          tag: 'header',
          display: 'flex',
          flexDirection: 'column',
          childCount: 4,
          hasForm: false,
          hasHeading: false,
          hasButton: true,
          hasImage: false,
          paddingPx: '16px 20px',
          gapPx: '16px',
          sourcePage: 'https://example.com/pricing',
        },
      ]
    );

    expect(library).toHaveLength(1);
    expect(library[0].name).toBe('Navigation Header');
    expect(library[0].variants).toHaveLength(1);
    expect(library[0].variants[0].pageUrl).toBe('https://example.com/pricing');
    expect(library[0].variants[0].differences.some((d) => d.includes('Layout'))).toBe(true);
  });

  it('classifies page types and templates accurately from URL and metadata', () => {
    expect(classifyPageType('https://linear.app/')).toBe('homepage');
    expect(classifyPageType('https://linear.app/features')).toBe('features');
    expect(classifyPageType('https://linear.app/pricing')).toBe('pricing');
    expect(classifyPageType('https://linear.app/docs/api')).toBe('docs');
    expect(classifyPageType('https://linear.app/blog/update')).toBe('blog');
    expect(classifyPageType('https://linear.app/about')).toBe('about');
    expect(classifyPageType('https://linear.app/contact')).toBe('contact');
    expect(classifyPageType('https://linear.app/unknown-xyz')).toBe('unknown');
  });

  it('generates per-page spec markdown and whole-website zip bundle', async () => {
    const mockPageSpec: PageSpec = {
      url: 'https://linear.app/pricing',
      type: 'pricing',
      tokensCount: {
        colors: 10,
        typography: 5,
        spacing: 4,
        components: 2,
      },
      uniqueTokens: ['#0066cc', '40px / 600'],
      components: [
        {
          id: 'bp-p1',
          kind: 'pricing',
          name: 'Pricing Grid',
          layout: 'CSS Grid (3 cols)',
          anatomy: ['Card', 'Pricing Tier'],
          tokensUsed: ['padding-lg'],
          responsiveNotes: '',
          sourcePage: 'https://linear.app/pricing',
        },
      ],
    };

    const mockTokens: TokensPayload = {
      meta: {
        url: 'https://linear.app',
        finalUrl: 'https://linear.app/',
        title: 'Linear Design System',
        extractedAt: '2026-11-25T00:00:00.000Z',
        viewports: ['desktop', 'mobile'],
        pagesScanned: ['https://linear.app/', 'https://linear.app/pricing'],
        stylesheetsLoaded: 2,
      },
      colors: [
        {
          name: 'surface-primary',
          role: 'surface-primary',
          hex: '#08090a',
          hsl: 'hsl(210, 11%, 4%)',
          oklch: 'oklch(0.12 0.005 240)',
          usageCount: 20,
          contexts: ['background'],
          sourcePage: 'https://linear.app/',
          sourcePages: ['https://linear.app/', 'https://linear.app/pricing'],
          provenance: {
            introducedOn: 'https://linear.app/',
            inheritedBy: ['https://linear.app/pricing'],
          },
        },
      ],
      gradients: [],
      cssVariables: { '--bg': '#08090a' },
      fonts: {
        families: ['Inter'],
        fontFiles: [],
        scale: [
          { role: 'h1', fontFamily: 'Inter', fontSize: '48px', fontSizePx: 48, fontWeight: 600, lineHeight: '52px', letterSpacing: '-0.02em', breakpoint: 'desktop' },
        ],
        modularRatio: 4,
      },
      layout: {
        baseGridPx: 4,
        spacing: [{ name: 'space-2', px: 8, rem: '0.5rem', usageCount: 10 }],
        containerMaxWidths: ['1200px'],
        gridTemplates: [],
        breakpoints: ['(min-width: 768px)'],
        radii: [{ name: 'radius-sm', value: '6px', px: 6, usageCount: 5 }],
        shadows: [],
        backdropFilters: [],
        zIndexLayers: [],
      },
      motion: {
        easings: [],
        durations: [],
        keyframes: [],
        interactions: [],
        scroll: { stickyHeader: false, stickyHeaderHeightPx: 0, scrollRevealCount: 0, observedProperties: [], notes: [] },
      },
      components: [],
      images: [],
      pageSpecs: [mockPageSpec],
      responsiveMap: {
        viewports: ['desktop', 'mobile'],
        overrides: [
          {
            role: 'h1',
            property: 'font-size',
            desktop: '48px',
            mobile: '32px',
          },
        ],
      },
      synthesis: {
        designPhilosophy: 'Linear spec aesthetic.',
        keywords: ['dark', 'tactile'],
        colorUsageRules: [],
        typographyRules: [],
        motionGuidelines: [],
        aiDirective: 'Use spec.',
        source: 'deterministic-fallback',
      },
    };

    const pageMd = generatePageSpecMarkdown(mockTokens, mockPageSpec);
    expect(pageMd).toContain('# Page Spec: PRICING — Linear Design System');
    expect(pageMd).toContain('Template Type: `pricing`');
    expect(pageMd).toContain('1. Page Summary & Token Counts');
    expect(pageMd).toContain('Unique tokens to this page');
    expect(pageMd).toContain('Pricing Grid');

    const zip = await buildWebsiteBundleZip(mockTokens, [], '# Root Markdown');
    expect(zip.byteLength).toBeGreaterThan(100);
  });

  it('extracts variable font descriptors, @property, scroll-timeline, and deep motion specs into design.md', () => {
    const css = `
      @property --beam-angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
      @font-face { font-family: "Mona Sans"; font-weight: 200 900; font-style: normal; font-display: swap; src: url("/fonts/mona-vf.woff2") format("woff2"); }
      @media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms; } }
      @keyframes wordRise { from { transform: translateY(100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
      .reveal { animation-timeline: view(); }
    `;
    const parsed = parseCssText(css, 'https://example.com/');
    expect(parsed.hasPropertyRule).toBe(true);
    expect(parsed.hasScrollTimeline).toBe(true);
    expect(parsed.supportsReducedMotion).toBe(true);
    expect(parsed.fontDescriptors[0]).toMatchObject({
      family: 'Mona Sans',
      weight: '200 900',
      isVariable: true,
    });

    const tokens: TokensPayload = {
      meta: {
        url: 'https://example.com',
        finalUrl: 'https://example.com/',
        title: 'Motion Spec Site',
        extractedAt: new Date().toISOString(),
        viewports: ['desktop'],
        pagesScanned: ['https://example.com/'],
        stylesheetsLoaded: 1,
      },
      colors: [{ name: 'surface-primary', role: 'surface-primary', hex: '#ffffff', hsl: '0 0% 100%', oklch: 'oklch(1 0 0)', usageCount: 1, contexts: ['background'] }],
      gradients: [],
      cssVariables: { '--accent': '#d2ff00' },
      fonts: {
        families: ['Mona Sans'],
        fontFiles: ['https://example.com/fonts/mona-vf.woff2'],
        fontDescriptors: parsed.fontDescriptors,
        scale: [{ role: 'h1', fontFamily: 'Mona Sans', fontSize: '48px', fontSizePx: 48, fontWeight: 700, lineHeight: '1.1', letterSpacing: '-0.02em' }],
      },
      layout: {
        baseGridPx: 4,
        spacing: [{ name: 'space-1', px: 16, rem: '1rem', usageCount: 2 }],
        containerMaxWidths: ['1280px'],
        gridTemplates: [],
        breakpoints: [],
        radii: [{ name: 'radius-sm', value: '6px', px: 6, usageCount: 1 }],
        shadows: [],
        backdropFilters: ['blur(12px)'],
        zIndexLayers: [40],
      },
      motion: {
        easings: [{ name: 'ease-1', value: 'cubic-bezier(0.22, 1, 0.36, 1)', usageCount: 2 }],
        durations: [{ name: 'duration-1', ms: 220, value: '220ms', usageCount: 2 }],
        keyframes: parsed.keyframes,
        interactions: [],
        scroll: { stickyHeader: true, stickyHeaderHeightPx: 64, scrollRevealCount: 2, observedProperties: ['transform', 'opacity'], notes: [] },
        bars: [
          {
            region: 'top-bar',
            selector: 'header',
            position: 'sticky',
            heightPx: 64,
            scrollBehavior: 'glass-on-scroll',
            backdropFilter: 'blur(12px)',
            itemHoverTransitions: ['color 150ms ease-out'],
            notes: ['Top bar shifts surface/blur on scroll.'],
          },
          {
            region: 'bottom-bar',
            selector: 'footer',
            position: 'static',
            heightPx: 220,
            scrollBehavior: 'static',
            itemHoverTransitions: ['opacity 150ms ease'],
            notes: [],
          },
        ],
        textMotion: [
          {
            role: 'h1',
            sampleText: 'Kinetic Headline',
            effectType: 'kinetic-split',
            properties: ['transform', 'opacity', 'clip-path'],
            animationName: 'wordRise',
          },
        ],
        componentAnimations: [
          {
            componentKind: 'hero/section',
            animationName: 'wordRise',
            engine: 'css-animation',
            durationMs: 650,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            iterations: '1',
            animatedProperties: ['transform', 'opacity'],
            compositorSafe: true,
          },
        ],
        detectedLibraries: ['GSAP', 'CSS @property', 'CSS scroll-timeline'],
        motionAudit: {
          compositorOnlyCount: 1,
          layoutTriggeringCount: 0,
          prefersReducedMotionSupported: true,
          notes: [],
        },
      },
      components: [],
      images: [],
      synthesis: {
        designPhilosophy: 'Kinetic spec aesthetic.',
        keywords: ['kinetic', 'glass'],
        colorUsageRules: [],
        typographyRules: [],
        motionGuidelines: [],
        aiDirective: 'Use spec.',
        source: 'deterministic-fallback',
      },
    };

    const md = generateDesignSystemMarkdown(tokens);
    expect(md).toContain('# design.md — Full Website Design & Motion Specification');
    expect(md).toContain('Top Bar & Bottom Bar Navigation Transitions');
    expect(md).toContain('glass-on-scroll');
    expect(md).toContain('Font, Word & Heading Transitions');
    expect(md).toContain('kinetic-split');
    expect(md).toContain('Component-Bound Active Animations (WAAPI / CSS)');
    expect(md).toContain('@keyframes wordRise');
    expect(md).toContain('[VARIABLE FONT]');
  });

  it('computes WCAG contrast audit, CSS telemetry, linter findings, DTCG JSON, SKILL.md, and Figma v1.1 payload', () => {
    const colors = clusterColors([
      { raw: '#faf9f5', context: 'background', weight: 10, sourcePage: 'https://example.com/' },
      { raw: '#171614', context: 'text', weight: 10, sourcePage: 'https://example.com/' },
      { raw: '#e85527', context: 'accent', weight: 5, sourcePage: 'https://example.com/' },
      { raw: '#e75428', context: 'accent', weight: 2, sourcePage: 'https://example.com/' },
    ]);
    const wcag = buildWcagAudit(colors);
    expect(wcag.totalChecked).toBeGreaterThanOrEqual(2);
    expect(wcag.pairs[0]?.ratio).toBeGreaterThan(10);
    expect(wcag.pairs[0]?.aaNormal).toBe(true);

    const parsed = parseCssText('.a { color: #171614 !important; margin: 13px; } .b { padding: 8px; }');
    expect(parsed.ruleCount).toBe(2);
    expect(parsed.declarationCount).toBe(3);
    expect(parsed.importantCount).toBe(1);

    const findings = buildDesignFindings({
      colors,
      spacing: [{ name: 'space-1', px: 13, rem: '0.813rem', usageCount: 1 }],
      radii: [
        { name: 'r1', value: '2px', px: 2, usageCount: 1 },
        { name: 'r2', value: '4px', px: 4, usageCount: 1 },
        { name: 'r3', value: '8px', px: 8, usageCount: 1 },
        { name: 'r4', value: '12px', px: 12, usageCount: 1 },
        { name: 'r5', value: '99px', px: 99, usageCount: 1 },
      ],
      typeScale: [],
      baseGridPx: 4,
      wcagAudit: wcag,
    });
    expect(findings.some((f) => f.category === 'spacing-drift')).toBe(true);
    expect(findings.some((f) => f.category === 'radius-sprawl')).toBe(true);

    const tokens: TokensPayload = {
      meta: {
        url: 'https://example.com',
        finalUrl: 'https://example.com/',
        title: 'Studio Test',
        extractedAt: '2026-11-27T00:00:00.000Z',
        viewports: ['desktop'],
        pagesScanned: ['https://example.com/'],
        stylesheetsLoaded: 2,
      },
      colors,
      gradients: [],
      cssVariables: { '--bg': '#faf9f5' },
      fonts: { families: ['Instrument Serif'], fontFiles: [], scale: [] },
      layout: {
        baseGridPx: 4,
        spacing: [{ name: 'space-1', px: 8, rem: '0.5rem', usageCount: 3 }],
        containerMaxWidths: ['1280px'],
        gridTemplates: [],
        breakpoints: [],
        radii: [{ name: 'radius-sm', value: '4px', px: 4, usageCount: 2 }],
        shadows: [{ name: 'shadow-1', value: '0 2px 6px rgba(0,0,0,0.08)', usageCount: 2 }],
        backdropFilters: [],
        zIndexLayers: [10, 40],
      },
      motion: {
        easings: [{ name: 'ease-1', value: 'cubic-bezier(0.16, 1, 0.3, 1)', usageCount: 2 }],
        durations: [],
        keyframes: [],
        interactions: [],
        scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] },
      },
      components: [],
      wcagAudit: wcag,
      cssStats: {
        totalStylesheets: 2,
        totalRules: parsed.ruleCount,
        totalDeclarations: parsed.declarationCount,
        uniqueSelectors: parsed.selectorCount,
        importantCount: parsed.importantCount,
        customPropertiesCount: 1,
        uniqueColorCount: colors.length,
        uniqueFontSizeCount: 0,
        maxZIndex: 40,
      },
      findings,
      images: [],
      synthesis: {
        designPhilosophy: 'Warm drafting paper design system.',
        keywords: ['editorial', 'paper'],
        colorUsageRules: ['Use #faf9f5 canvas.'],
        typographyRules: ['Instrument Serif display.'],
        motionGuidelines: ['Crisp 200ms motion.'],
        aiDirective: 'Follow extracted tokens.',
        source: 'ai-free-llm',
      },
    };

    const exports = generateDeveloperExports(tokens);
    const dtcg = JSON.parse(exports.dtcgTokensJson) as { color: Record<string, { $type: string }>; motion: Record<string, { $type: string }> };
    expect(Object.values(dtcg.color)[0]?.$type).toBe('color');
    expect(dtcg.motion['ease-1']?.$type).toBe('cubicBezier');
    expect(exports.agentSkillMarkdown).toContain('name: studio-test-design-system');
    expect(exports.evidenceJson).toContain('"wcagAudit"');

    const figma = generateFigmaPayload(tokens, []);
    expect(figma.schemaVersion).toBe('1.1.0');
    expect(figma.variables.some((v) => v.type === 'FLOAT' && v.role === 'spacing')).toBe(true);
    expect(figma.effectStyles?.[0]?.name).toBe('shadow-1');

    const md = generateDesignSystemMarkdown(tokens);
    expect(md).toContain('WCAG 2.2 Contrast Audit');
    expect(md).toContain('CSS Telemetry & Automated Findings');

    const officialMd = generateOfficialDesignMd(tokens);
    expect(officialMd.startsWith('---\n')).toBe(true);
    expect(officialMd).toContain('colors:');
    expect(officialMd).toContain('## Overview');
    expect(officialMd).toContain('## Colors');
    expect(officialMd).toContain('## Typography');
    expect(officialMd).toContain('## Layout');
    expect(officialMd).toContain('## Elevation & Depth');
    expect(officialMd).toContain('## Shapes');
    expect(officialMd).toContain('## Components');
    expect(officialMd).toContain("## Do's and Don'ts");
    expect(exports.officialDesignMd).toBe(officialMd);
  });

  it('rejects non-standard ports and normalizes extraction URLs cleanly', () => {
    expect(() => validatePublicUrl('https://example.com:8443/app')).toThrow(/ports/i);
    expect(validatePublicUrl('https://example.com:443/app').toString()).toBe('https://example.com/app');
    expect(normalizeExtractionUrl('https://Example.COM/pricing/?utm_source=x&fbclid=1&b=2&a=1#hero')).toBe(
      'https://example.com/pricing?a=1&b=2'
    );
  });

  it('converts SVG markup to React JSX, generates component JSX snippets, and classifies UI style profiles', async () => {
    const jsxSvg = toReactSvg('<svg class="w-4 h-4" stroke-width="1.5" stroke-linecap="round" viewBox="0 0 24 24"><path d="M2 2"/></svg>');
    expect(jsxSvg).toContain('className="w-4 h-4"');
    expect(jsxSvg).toContain('strokeWidth="1.5"');
    expect(jsxSvg).toContain('strokeLinecap="round"');

    const editorialProfile = classifyUiStyleProfile({
      finalUrl: 'https://example.com/',
      title: 'Editorial',
      viewports: ['desktop'],
      pagesScanned: ['https://example.com/'],
      stylesheetsLoaded: 1,
      baseGridPx: 4,
      cssVariables: {},
      colors: [{ name: 'surface-primary', role: 'surface-primary', hex: '#faf9f5', hsl: 'hsl(48, 33%, 97%)', oklch: 'oklch(0.98 0.01 90)', usageCount: 20, contexts: ['background'] }],
      gradients: [],
      fontFamilies: ['Instrument Serif', 'Inter', 'JetBrains Mono'],
      fontFiles: [],
      typeScale: [],
      spacing: [],
      radii: [{ name: 'radius-sm', value: '4px', px: 4, usageCount: 5 }],
      shadows: [],
      zIndexLayers: [],
      breakpoints: [],
      backdropFilters: [],
      containerMaxWidths: [],
      motion: [],
      keyframes: [],
      scrollAnimations: [],
      detectedLibraries: [],
      icons: [],
      images: [],
      components: [],
      rawComponents: [],
      telemetry: { totalCssRules: 1, totalDeclarations: 1, uniqueSelectors: 1, importantCount: 0, customPropertiesCount: 0, uniqueColorCount: 1, uniqueFontSizeCount: 0, maxZIndex: 1 },
      findings: [],
      pageSpecs: [],
    });
    expect(editorialProfile.styleTag).toBe('Swiss Editorial');
    expect(editorialProfile.traits).toContain('Editorial Serif');

    // Keep manual pipeline test deterministic offline by forcing immediate heuristic fallback
    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('offline-test'))
    );
    try {
      const manual = await runManualHtmlPipeline(
        'https://example.com/manual',
        '<!doctype html><html><head><title>Manual Site</title></head><body><h1>Hello</h1><button>Go</button></body></html>',
        ':root { --accent: #c2410c; } h1 { font-size: 40px; } button { background: #c2410c; color: #fff; }'
      );
      expect(manual.tokens.meta.title).toBe('Manual Site');
      expect(manual.tokens.cssVariables['--accent']).toBe('#c2410c');
      expect(manual.markdown).toContain('Manual Site');

      const snippet = generateComponentJsxSnippet(
        {
          id: 'bp-hero',
          kind: 'hero',
          name: 'Hero Section',
          layout: 'flex flex-col',
          anatomy: ['Headline', 'Primary CTA'],
          tokensUsed: [],
          responsiveNotes: 'Stacks on mobile',
        },
        manual.tokens
      );
      expect(snippet).toContain('export function HeroSection');
      expect(snippet).toContain('return (');
    } finally {
      vi.stubGlobal('fetch', origFetch);
    }
  });
});
