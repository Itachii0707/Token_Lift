import fs from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildComponentBlueprints,
  captureInteractionDeltas,
  clusterColors,
  evaluateDomTokens,
  generateDesignSystemMarkdown,
  generateFigmaPayload,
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
    const figma = generateFigmaPayload(tokens, icons);
    expect(figma.frames.length).toBeGreaterThan(0);

    await page.close();
  });
});
