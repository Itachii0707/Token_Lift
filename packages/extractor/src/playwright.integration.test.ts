import fs from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sliceCssByCoverage } from './css.js';
import {
  captureComponentStateMatrix,
  installJsAnimationRecorder,
  readJsAnimationEvidence,
  tlMutationRecorderInit,
} from './playwright-runner.js';
import {
  buildComponentBlueprints,
  buildWcagAudit,
  captureInteractionDeltas,
  clusterColors,
  evaluateDomTokens,
  generateDesignSystemMarkdown,
  observeBarTransitions,
  parseCssText,
  progressiveScrollAndObserve,
  stripNoiseElements,
  type TokensPayload,
} from './index.js';

const SYSTEM_CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const HAS_BROWSER = fs.existsSync(chromium.executablePath()) || fs.existsSync(SYSTEM_CHROME_PATH);

describe.skipIf(!HAS_BROWSER)('Playwright DOM, CSS & interaction integration', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = fs.existsSync(chromium.executablePath())
      ? await chromium.launch({ headless: true })
      : await chromium.launch({ headless: true, channel: 'chrome' });
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('extracts computed tokens, hover/focus/active deltas, sticky nav, and strips cookie banners', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    const fixtureHtml = `<!DOCTYPE html>
    <html lang="en">
      <head>
        <title>Fixture Spec Site</title>
        <style>
          :root { --paper: #f9f6f1; --ink: #130e0b; --signal: #f25820; }
          body { margin: 0; background: var(--paper); color: var(--ink); font-family: Georgia, serif; }
          header { position: sticky; top: 0; height: 64px; display: flex; gap: 24px; align-items: center; padding: 0 24px; background: #ffffff; }
          section.hero { padding: 64px 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
          h1 { font-size: 56px; line-height: 1.05; margin: 0; }
          p { font-size: 16px; line-height: 1.5; }
          .cta {
            background-color: rgb(242, 88, 32);
            color: rgb(255, 255, 255);
            padding: 12px 24px;
            border: 1px solid transparent;
            border-radius: 4px;
            transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), transform 150ms ease-out;
          }
          .cta:hover { background-color: rgb(19, 14, 11); transform: translateY(-2px); }
          .cta:focus { border-color: rgb(19, 14, 11); }
          .cta:active { opacity: 0.8; }
          @keyframes slideIn { from { opacity: 0; } to { opacity: 1; } }
        </style>
      </head>
      <body>
        <div id="onetrust-banner-sdk">Cookie consent banner</div>
        <header>
          <a href="#features">Features</a>
        </header>
        <main>
          <section class="hero">
            <div>
              <h1>Editorial Spec</h1>
              <p>Deterministic design extraction fixture.</p>
              <button class="cta" type="button">Inspect Now</button>
            </div>
            <svg viewBox="0 0 24 24" width="24" height="24" onclick="alert(1)">
              <script>window.pwned = true;</script>
              <path d="M5 12h14" />
            </svg>
          </section>
          <section style="height: 1400px; padding: 32px;"></section>
        </main>
      </body>
    </html>`;

    await page.setContent(fixtureHtml, { waitUntil: 'load' });
    await stripNoiseElements(page);

    const cookieExists = await page.locator('#onetrust-banner-sdk').count();
    expect(cookieExists).toBe(0);

    const scroll = await progressiveScrollAndObserve(page);
    expect(scroll.stickyHeader).toBe(true);
    expect(scroll.stickyHeaderHeightPx).toBe(64);

    const domEval = await evaluateDomTokens(page);
    expect(domEval.title).toBe('Fixture Spec Site');
    expect(domEval.typography.length).toBeGreaterThan(0);

    const deltas = await captureInteractionDeltas(page, domEval.interactiveTargets);
    expect(deltas.some((d) => d.trigger === 'hover')).toBe(true);
    expect(deltas.some((d) => d.trigger === 'focus')).toBe(true);
    expect(deltas.some((d) => d.trigger === 'active')).toBe(true);

    const cssParsed = parseCssText(domEval.inlineStyles.join('\n'));
    expect(cssParsed.cssVariables['--signal']).toBe('#f25820');
    expect(cssParsed.keyframes[0]?.name).toBe('slideIn');

    const colors = clusterColors(domEval.colorSamples);
    expect(colors.some((c) => c.hex === '#f9f6f1')).toBe(true);
    expect(colors.some((c) => c.hex === '#f25820')).toBe(true);

    const { blueprints, icons } = buildComponentBlueprints(domEval.sections, await page.content());
    expect(blueprints.some((b) => b.kind === 'header')).toBe(true);
    expect(blueprints.some((b) => b.kind === 'hero')).toBe(true);
    expect(icons).toHaveLength(1);
    expect(icons[0].svg).not.toContain('script');

    const tokens: TokensPayload = {
      meta: {
        url: 'https://fixture.example.com',
        finalUrl: 'https://fixture.example.com/',
        title: domEval.title,
        extractedAt: new Date().toISOString(),
        viewports: ['desktop'],
        pagesScanned: ['https://fixture.example.com/'],
        stylesheetsLoaded: 1,
      },
      colors,
      gradients: [],
      cssVariables: cssParsed.cssVariables,
      fonts: {
        families: ['Georgia'],
        fontFiles: [],
        scale: domEval.typography.map((t) => ({
          ...t,
          fontSize: `${t.fontSizePx}px`,
        })),
      },
      layout: {
        baseGridPx: 4,
        spacing: [{ name: 'space-1', px: 24, rem: '1.5rem', usageCount: 3 }],
        containerMaxWidths: [],
        gridTemplates: domEval.gridTemplates,
        breakpoints: [],
        radii: [{ name: 'radius-sm', value: '4px', px: 4, usageCount: 1 }],
        shadows: [],
        backdropFilters: [],
        zIndexLayers: [],
      },
      motion: {
        easings: [{ name: 'ease-1', value: 'cubic-bezier(0.22, 1, 0.36, 1)', usageCount: 1 }],
        durations: [{ name: 'duration-1', ms: 150, value: '150ms', usageCount: 1 }],
        keyframes: cssParsed.keyframes,
        interactions: deltas,
        scroll,
      },
      components: blueprints,
      images: [],
      synthesis: {
        designPhilosophy: 'Editorial fixture spec.',
        keywords: ['editorial', '4px-grid'],
        colorUsageRules: ['Use #f9f6f1 for surface and #f25820 for CTA.'],
        typographyRules: ['Georgia serif display.'],
        motionGuidelines: ['150ms hover transitions.'],
        aiDirective: 'Use #f9f6f1, #130e0b, #f25820.',
        source: 'deterministic-fallback',
      },
    };

    const md = generateDesignSystemMarkdown(tokens);
    expect(md).toContain('button (`:hover`)');

    await page.close();
  });

  it('captures real DOM contrast samples, multi-family typography, and detailed bar selectors', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const html = `<!doctype html><html><head><title>Accuracy Fixture</title><style>
      :root { --paper: #f9f6f1; --ink: #130e0b; --brand: #f25820; }
      body { margin: 0; background: var(--paper); color: var(--ink); font-family: Georgia, serif; font-size: 16px; }
      header.site-nav { position: sticky; top: 0; height: 64px; background: #ffffff; border-bottom: 1px solid rgba(19,14,11,0.14); }
      h1.serif { font-size: 48px; font-family: Georgia, serif; }
      h1.sans { font-size: 48px; font-family: Arial, sans-serif; }
      .cta { background: var(--brand); color: #ffffff; padding: 12px 24px; border-radius: 4px; transition: background-color 400ms ease-out; }
      .cta:hover { background: #c2410c; }
      .cta:focus-visible { outline: 2px solid var(--ink); }
      section.spacer { height: 1600px; }
    </style></head><body>
      <header class="site-nav"><a href="#main">Home</a></header>
      <main id="main"><section><h1 class="serif">Serif heading</h1><h1 class="sans">Sans heading</h1>
      <p>Paragraph on paper.</p><button class="cta">Act</button></section>
      <section class="spacer"></section></main></body></html>`;
    await page.setContent(html, { waitUntil: 'load' });

    const dom = await evaluateDomTokens(page);
    expect(dom.contrastSamples.length).toBeGreaterThan(0);
    expect(dom.contrastSamples.every((s) => s.count > 0 && s.foregroundHex.startsWith('#'))).toBe(true);
    const audit = buildWcagAudit(clusterColors(dom.colorSamples), dom.contrastSamples);
    expect(audit.measuredPairsCount).toBeGreaterThan(0);
    expect(audit.estimatedPairsCount).toBe(0);
    expect(audit.pairs.every((p) => p.backgroundHex !== '#000000')).toBe(true);

    // Same role + size + weight, different families => two distinct typography tokens.
    const h1s = dom.typography.filter((t) => t.role === 'h1' && t.fontSizePx === 48);
    expect(new Set(h1s.map((t) => t.fontFamily)).size).toBe(2);

    const deltas = await captureInteractionDeltas(page, dom.interactiveTargets);
    expect(deltas.some((d) => d.trigger === 'hover' && d.changes.some((c) => c.property === 'backgroundColor'))).toBe(true);

    const bars = await observeBarTransitions(page);
    expect(bars[0]?.selector).toContain('.site-nav');

    await page.close();
  });

  it('resolves light-dark() backgrounds without inventing black contrast pairs', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      html { color-scheme: light dark; background: light-dark(#eeeeee, #222222); }
      body { color: #111111; font-size: 16px; }
    </style></head><body><p>Hello contrast</p></body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    const audit = buildWcagAudit(clusterColors(dom.colorSamples), dom.contrastSamples);
    expect(audit.pairs.length).toBeGreaterThan(0);
    expect(audit.pairs[0]?.backgroundHex).toBe('#eeeeee');
    expect(audit.pairs[0]?.ratio).toBeGreaterThan(10);
    await page.close();
  });

  it('uses real Playwright CSS coverage to separate applied from unused rules', async () => {
    const css = `:root { --brand: #f25820; --paper: #f9f6f1; }
      body { background: var(--paper); color: #130e0b; font-size: 16px; }
      .used { color: var(--brand); padding: 16px; }
      .unused-a { color: #111111; }
      .unused-b { color: #222222; }
      .unused-c { color: #333333; }`;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('https://fixture.coverage.test/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/app.css')) {
        await route.fulfill({ status: 200, contentType: 'text/css', body: css });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><head><link rel="stylesheet" href="/app.css"></head><body><p class="used">Applied</p></body></html>',
        });
      }
    });
    await page.coverage.startCSSCoverage();
    await page.goto('https://fixture.coverage.test/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const coverage = await page.coverage.stopCSSCoverage();
    const sheet = coverage.find((c) => c.url.endsWith('/app.css'));
    expect(sheet).toBeDefined();
    const usedCss = sliceCssByCoverage(sheet!.text, sheet!.ranges.map((r) => ({ start: r.start, end: r.end })));
    expect(usedCss).toContain('.used');
    expect(usedCss).not.toContain('.unused-a');
    await page.close();
  });

  it('samples gradient stops for contrast and traverses open shadow roots', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      body { background: #ffffff; color: #111111; }
      .hero { background-image: linear-gradient(90deg, #ffffff, #111111); padding: 32px; }
      .hero p { color: #777777; font-size: 16px; }
    </style></head><body>
      <section class="hero"><p>Gradient text</p></section>
      <my-widget></my-widget>
      <script>
        const host = document.querySelector('my-widget');
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML = '<style>button { background: #f25820; color: #ffffff; padding: 8px 16px; }</style><button>Shadow CTA</button>';
      </script>
    </body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    expect(dom.shadowRootsScanned).toBeGreaterThan(0);
    expect(dom.colorSamples.some((s) => s.raw.toLowerCase().includes('242, 88, 32') || s.raw.toLowerCase() === '#f25820')).toBe(true);
    const audit = buildWcagAudit(clusterColors(dom.colorSamples), dom.contrastSamples);
    // At least two distinct background stops from the gradient should appear as measured pairs.
    expect(new Set(audit.pairs.map((p) => p.backgroundHex)).size).toBeGreaterThan(1);
    await page.close();
  });

  it('captures a full default/hover/active/focus state matrix with state contrast', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      body { background: #ffffff; }
      button { background: #f25820; color: #ffffff; padding: 12px 24px; transition: background-color 100ms ease-out; }
      button:hover { background: #c2410c; }
      button:active { opacity: 0.8; }
      button:focus-visible { outline: 2px solid #130e0b; }
    </style></head><body><button>Act</button></body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    const { matrix, contrastSamples } = await captureComponentStateMatrix(page, dom.interactiveTargets);
    expect(matrix.length).toBeGreaterThan(0);
    expect(Object.keys(matrix[0].states)).toEqual(['default', 'hover', 'active', 'focus']);
    expect(matrix[0].states.hover.backgroundColor).not.toBe(matrix[0].states.default.backgroundColor);
    expect(contrastSamples.some((s) => s.state === 'hover')).toBe(true);
    await page.close();
  });

  it('samples ::before/::after pseudo-element colours as computed tokens', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      body { background: #ffffff; color: #111111; }
      .cta::before { content: ""; display: inline-block; width: 10px; height: 10px; background-color: rgb(34, 197, 94); }
      .note::after { content: "!"; color: rgb(18, 52, 86); }
    </style></head><body><button class="cta">Go</button><p class="note">Read</p></body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    const raws = dom.colorSamples.map((s) => s.raw.replace(/\s+/g, '')).join(' ');
    expect(raws).toContain('34,197,94');
    expect(raws).toContain('18,52,86');
    expect(dom.colorSamples.some((s) => /::before|::after/.test(s.selectorHint))).toBe(true);
    await page.close();
  });

  it('samples the <html> element background (canvas colour) even when body is transparent', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      html { background-color: rgb(238, 238, 238); }
      body { background-color: transparent; color: #111111; }
    </style></head><body><p>Canvas background page</p></body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    expect(dom.colorSamples.some((s) => /238,\s*238,\s*238/.test(s.raw))).toBe(true);
    await page.close();
  });

  it('reports text and section coverage from a rendered page', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(`<!doctype html><html><head><style>
      body { font-family: Georgia, serif; }
      section { min-height: 220px; padding: 32px; }
      .tiny { min-height: 10px; }
    </style></head><body>
      <header><h1>Coverage Title Words Here</h1></header>
      <section><h2>First Section Heading</h2><p>${'word '.repeat(60)}</p></section>
      <section><h2>Second Section Heading</h2><p>${'term '.repeat(40)}</p></section>
      <section class="tiny"><p>tiny</p></section>
    </body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    expect(dom.textCoverage.visibleWords).toBeGreaterThan(80);
    expect(dom.textCoverage.capturedWords).toBeGreaterThan(0);
    expect(dom.sectionCoverage.captured).toBeGreaterThanOrEqual(1);
    expect(dom.sectionCoverage.detected).toBeGreaterThanOrEqual(dom.sectionCoverage.captured);
    await page.close();
  });

  it('traverses same-origin iframes and samples form states + media inventory', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent(`<!doctype html><html><head><style>
      body { background: #ffffff; color: #111111; font-family: Georgia, serif; }
      input { border: 2px solid rgb(17, 17, 17); border-radius: 6px; padding: 8px; }
      iframe { width: 400px; height: 200px; }
    </style></head><body>
      <h1>Phase Five Fixture</h1>
      <iframe title="inner" srcdoc="<style>div{background:rgb(255,0,255)}p{color:rgb(10,20,30)}</style><div><p>Inner frame words here</p></div>"></iframe>
      <form>
        <label>Email <input type="email" placeholder="you@example.com" required></label>
        <select required><option>One</option></select>
        <textarea placeholder="Notes"></textarea>
        <button type="submit" disabled>Send</button>
      </form>
      <img src="/hero.jpg" srcset="/hero-small.jpg 480w, /hero-large.jpg 1024w" loading="lazy" alt="Hero image">
      <video poster="/poster.jpg" src="/clip.mp4" muted loop></video>
    </body></html>`, { waitUntil: 'load' });
    await page.waitForTimeout(150);
    const dom = await evaluateDomTokens(page);

    // Iframe traversal: inner-frame magenta background is sampled, frame counted.
    expect(dom.framesScanned).toBeGreaterThanOrEqual(1);
    expect(dom.colorSamples.some((s) => /255,\s*0,\s*255/.test(s.raw))).toBe(true);

    // Form states sampled without reading values.
    const email = dom.formElements.find((f) => f.inputType === 'email');
    expect(email).toBeTruthy();
    expect(email!.placeholder).toBe('you@example.com');
    expect(email!.required).toBe(true);
    expect(dom.formElements.some((f) => f.elementType === 'select')).toBe(true);
    expect(dom.formElements.some((f) => f.elementType === 'textarea')).toBe(true);
    expect(dom.formElements.some((f) => f.elementType === 'button' && f.disabled)).toBe(true);

    // Media inventory: srcset candidates, lazy loading, video poster.
    const img = dom.mediaInventory.find((m) => m.kind === 'image');
    expect(img).toBeTruthy();
    expect(img!.srcsetCandidates).toHaveLength(2);
    expect(img!.loading).toBe('lazy');
    expect(img!.alt).toBe('Hero image');
    const video = dom.mediaInventory.find((m) => m.kind === 'video');
    expect(video).toBeTruthy();
    expect(video!.poster).toContain('/poster.jpg');
    expect(video!.muted).toBe(true);
    await page.close();
  });

  it('captures per-element computed animations (name, duration, timing, iterations)', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(`<!doctype html><html><head><style>
      @keyframes spin { to { transform: rotate(360deg); } }
      .spinner { width: 24px; height: 24px; animation: spin 1.2s linear infinite; }
      .pulse { animation: pulse 300ms ease-in-out 2; }
      @keyframes pulse { 50% { opacity: 0.5; } }
    </style></head><body><div class="spinner"></div><div class="pulse">Pulsing</div></body></html>`, { waitUntil: 'load' });
    const dom = await evaluateDomTokens(page);
    const spin = dom.computedAnimations.find((a) => a.name === 'spin');
    expect(spin).toBeTruthy();
    expect(spin!.durationMs).toBe(1200);
    expect(spin!.iterations).toBe('infinite');
    expect(spin!.timingFunction).toContain('linear');
    const pulse = dom.computedAnimations.find((a) => a.name === 'pulse');
    expect(pulse).toBeTruthy();
    expect(pulse!.durationMs).toBe(300);
    expect(pulse!.iterations).toBe('2');
    await page.close();
  });

  it('captures declared bindings, WAAPI keyframes, GSAP tweens, section copy, and descendant hover deltas', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await installJsAnimationRecorder(page);
    await page.setContent(
      `<!doctype html><html><head><style>
        body { background: #ffffff; color: #111111; font-family: Georgia, serif; }
        .cta { transition: background-color 150ms ease; background-color: rgb(242, 88, 32); color: #ffffff; padding: 12px 24px; }
        .cta:hover { background-color: rgb(19, 14, 11); }
        .cta:hover .label { color: rgb(255, 0, 0); }
        @keyframes marquee { to { transform: translateX(-50%); } }
        .marquee { animation: marquee 3s linear infinite; width: 200px; height: 20px; }
        @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .st { animation: grow 1s linear both; animation-timeline: scroll(root block); width: 100px; height: 10px; }
      </style></head><body>
        <section class="hero"><h2>Hero Heading</h2><p>Hero body copy for fidelity.</p>
          <button class="cta"><span class="label">Get started</span></button>
        </section>
        <div class="marquee"></div>
        <div class="st"></div>
        <div id="jsanim" style="width:50px;height:50px;background:red"></div>
        <canvas id="gl" width="64" height="64"></canvas>
        <script>
          try {
            const cnv = document.getElementById('gl');
            const gl = cnv.getContext('webgl');
            if (gl) {
              const vs = gl.createShader(gl.VERTEX_SHADER);
              gl.shaderSource(vs, 'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}');
              gl.compileShader(vs);
              const fs2 = gl.createShader(gl.FRAGMENT_SHADER);
              gl.shaderSource(fs2, 'precision mediump float; uniform float uTime; void main(){gl_FragColor=vec4(uTime,0.,0.,1.);}');
              gl.compileShader(fs2);
              const prog = gl.createProgram();
              gl.attachShader(prog, vs); gl.attachShader(prog, fs2); gl.linkProgram(prog); gl.useProgram(prog);
              const loc = gl.getUniformLocation(prog, 'uTime');
              if (loc) gl.uniform1f(loc, 0.5);
            }
          } catch {}
          const ja = document.getElementById('jsanim');
          let flip = false;
          setInterval(() => { flip = !flip; ja.style.transform = flip ? 'translateX(40px)' : 'translateX(0px)'; ja.style.opacity = flip ? '0.6' : '1'; }, 60);
        </script>
        <main><div class="reveal" style="height:200px;opacity:0">Reveal me</div><div style="height:2500px"></div></main>
        <script>
          window.lenis = { scrollTo: (y) => { window.scrollTo(0, y); window.dispatchEvent(new Event('scroll')); } };
          window.addEventListener('scroll', () => {
            if (window.scrollY > 100) document.querySelector('.reveal').style.opacity = '1';
          });
        </script>
        <script>
          window.__tweenTarget = document.querySelector('.cta');
          window.gsap = { globalTimeline: { getChildren: () => [Object.assign(
            { targets: () => [window.__tweenTarget], vars: { x: 120, opacity: 0.4, ease: 'power2.out', duration: 0.6, delay: 0.1, scrollTrigger: { start: 'top 80%', end: 'bottom top' } } },
            { duration: () => 0.6 }
          )] } };
        </script>
      </body></html>`,
      { waitUntil: 'load' }
    );
    await page.waitForTimeout(150);
    // setContent may not trigger addInitScript; install directly too (idempotent).
    await page.evaluate(tlMutationRecorderInit);
    const dom = await evaluateDomTokens(page);

    const hero = dom.sections.find((s) => s.copyText?.includes('Hero body copy'));
    expect(hero).toBeTruthy();
    expect(hero!.headingText).toContain('Hero Heading');

    expect(dom.componentAnimations.some((a) => a.engine === 'css-transition')).toBe(true);
    expect(dom.waapiKeyframes.some((k) => k.name === 'marquee')).toBe(true);

    expect(dom.gsapTweens.length).toBeGreaterThanOrEqual(1);
    expect(dom.gsapTweens[0].durationMs).toBe(600);
    expect(dom.gsapTweens[0].ease).toBe('power2.out');
    expect(dom.gsapTweens[0].props.x).toBe('120');
    expect(dom.gsapTweens[0].triggerStart).toContain('top 80%');

    const deltas = await captureInteractionDeltas(page, dom.interactiveTargets);
    expect(deltas.some((d) => d.changes.some((c) => c.property === 'backgroundColor'))).toBe(true);
    expect(deltas.some((d) => d.changes.some((c) => c.property.includes('span')))).toBe(true);

    // Lenis-driven scrolling still records scroll-linked style samples.
    const scroll = await progressiveScrollAndObserve(page);
    expect(scroll.samples?.length).toBeGreaterThan(0);
    expect(scroll.samples?.[0].selectorHint).toContain('reveal');

    // JS-driven interval animation is observed via the mutation recorder.
    await page.waitForTimeout(400);
    const jsAnims = await readJsAnimationEvidence(page);
    expect(jsAnims.some((j) => j.selectorHint.includes('jsanim') && j.property === 'transform')).toBe(true);

    // WebGL canvas inventory includes program uniforms.
    const canvasEntry = dom.mediaInventory.find((m) => m.kind === 'canvas');
    expect(canvasEntry).toBeTruthy();
    expect(canvasEntry!.uniforms ?? []).toContain('uTime');

    // CSS scroll-timeline animation is classified as such.
    const scrollDriven =
      dom.componentAnimations.some((a) => a.engine === 'scroll-timeline') ||
      dom.computedAnimations.some((a) => /scroll|view/i.test(a.timeline ?? ''));
    expect(scrollDriven).toBe(true);
    await page.close();
  });
});
