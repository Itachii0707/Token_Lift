import { describe, expect, it } from 'vitest';
import { computeDriftScore, checkOffTokens } from './drift.js';
import { lintDesignMd } from './design-md-lint.js';
import { generateOfficialDesignMd } from './exports/markdown.js';
import { generateDeveloperExports } from './exports/formats.js';
import { generateFigmaPayload } from './exports/figma.js';
import type { TokensPayload } from './types.js';

function makeTokens(overrides: Partial<TokensPayload> = {}): TokensPayload {
  return {
    meta: {
      url: 'https://fixture.test',
      finalUrl: 'https://fixture.test/',
      title: 'Fixture Studio',
      extractedAt: '2026-01-01T00:00:00.000Z',
      viewports: ['desktop'],
      pagesScanned: ['https://fixture.test/'],
      stylesheetsLoaded: 1,
      captureTier: 'manual',
      evidenceVersion: 2,
    },
    colors: [
      { name: 'surface-primary', role: 'surface-primary', hex: '#faf9f5', hsl: '', oklch: '', usageCount: 3, contexts: ['background'], confidence: 0.9, evidenceKind: 'computed' },
      { name: 'text-primary', role: 'text-primary', hex: '#171614', hsl: '', oklch: '', usageCount: 3, contexts: ['text'], confidence: 0.9, evidenceKind: 'computed' },
      { name: 'accent-primary', role: 'accent-primary', hex: '#e85527', hsl: '', oklch: '', usageCount: 2, contexts: ['accent'], confidence: 0.9, evidenceKind: 'computed' },
      { name: 'border-subtle', role: 'border-subtle', hex: '#d6d3cd', hsl: '', oklch: '', usageCount: 1, contexts: ['border'], confidence: 0.8, evidenceKind: 'computed' },
    ],
    gradients: [],
    cssVariables: {},
    fonts: {
      families: ['IBM Plex Sans'],
      fontFiles: [],
      scale: [
        { role: 'h1', fontFamily: 'IBM Plex Sans', fontSizePx: 48, fontWeight: 600, lineHeight: '52px', letterSpacing: '-0.02em', usageCount: 1 },
        { role: 'body', fontFamily: 'IBM Plex Sans', fontSizePx: 16, fontWeight: 400, lineHeight: '24px', letterSpacing: '0em', usageCount: 2 },
      ],
    },
    layout: {
      baseGridPx: 4,
      spacing: [{ name: 'space-1', px: 8, usageCount: 2 }],
      containerMaxWidths: [],
      gridTemplates: [],
      breakpoints: [],
      radii: [{ name: 'radius-1', value: '4px', usageCount: 1 }],
      shadows: [],
      backdropFilters: [],
      zIndexLayers: [],
    },
    motion: {
      easings: [],
      durations: [],
      keyframes: [],
      interactions: [],
      scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] },
    },
    components: [],
    images: [],
    synthesis: {
      designPhilosophy: 'Observed warm editorial surfaces.',
      keywords: ['warm'],
      colorUsageRules: [],
      typographyRules: [],
      motionGuidelines: [],
      aiDirective: 'Use measured tokens only.',
      source: 'deterministic-fallback',
    },
    ...overrides,
  };
}

const HEX_TOKEN_RE = /(#[0-9a-fA-F]{3,8})/;

describe('DESIGN.md grounding linter', () => {
  it('passes the generated observed-only DESIGN.md', () => {
    const tokens = makeTokens();
    const md = generateOfficialDesignMd(tokens);
    const result = generateDeveloperExports(tokens).designMdLint;
    expect(result.passed).toBe(true);
    expect(result.score).toBe(100);
    expect(result.checkedTokens).toBeGreaterThan(0);
    expect(result.issues).toHaveLength(0);
    expect(lintDesignMd(md, tokens).passed).toBe(true);
  });

  it('flags a fabricated color in front matter as an error', () => {
    const tokens = makeTokens();
    const md = generateOfficialDesignMd(tokens);
    const front = md.split('---')[1];
    const match = front.match(HEX_TOKEN_RE);
    expect(match).not.toBeNull();
    const tampered = md.replace(`---${front}---`, `---${front.replace(match![1], '#123456')}---`);
    const result = lintDesignMd(tampered, tokens);
    expect(result.passed).toBe(false);
    expect(result.issues.some((i) => i.level === 'error' && i.rule === 'observed-color')).toBe(true);
    expect(result.score).toBeLessThan(100);
  });

  it('warns on unobserved font sizes and fails on missing front matter', () => {
    const tokens = makeTokens();
    const md = `---\ncolors:\n  surface: "#faf9f5"\ntypography:\n  body:\n    fontSize: 99px\n---\n# Body\n`;
    const result = lintDesignMd(md, tokens);
    expect(result.passed).toBe(true);
    expect(result.issues.some((i) => i.rule === 'observed-type-size' && i.level === 'warning')).toBe(true);
    expect(result.score).toBe(95);

    const missing = lintDesignMd('# No front matter', tokens);
    expect(missing.passed).toBe(false);
    expect(missing.score).toBe(0);
    expect(missing.issues[0]?.rule).toBe('front-matter');
  });
});

describe('token drift + CIEDE2000 off-token checks', () => {
  it('reports zero drift for identical systems and positive drift for a palette change', () => {
    const baseline = makeTokens();
    expect(computeDriftScore(baseline, baseline).score).toBe(0);
    expect(computeDriftScore(baseline, baseline).changes).toHaveLength(0);

    const changed = makeTokens({
      colors: baseline.colors.map((c) =>
        c.role === 'accent-primary' ? { ...c, hex: '#2563eb' } : c
      ),
    });
    const report = computeDriftScore(baseline, changed);
    expect(report.score).toBeGreaterThan(0);
    expect(report.changes.some((c) => c.category === 'color' && c.kind === 'changed')).toBe(true);
  });

  it('reports nearest official token with CIEDE2000 delta E for off-token rendered colors', () => {
    const tokens = makeTokens();
    const official = {
      color: {
        brand: { $type: 'color', $value: '#e85527' },
      },
    };
    const off = checkOffTokens(tokens, official);
    expect(off.length).toBe(tokens.colors.length - 1);
    const accentMiss = off.find((o) => o.hex.toLowerCase() === '#171614');
    expect(accentMiss?.nearestHex).toBe('#e85527');
    expect(accentMiss?.deltaE).toBeGreaterThan(0);
  });
});

describe('Figma payload v1.2 additions', () => {
  it('publishes light + dark variable collections and component state sets', () => {
    const tokens = makeTokens({
      darkModeColors: [
        { name: 'surface-primary', role: 'surface-primary', hex: '#171614', hsl: '', oklch: '', usageCount: 1, contexts: ['background'], confidence: 0.9, evidenceKind: 'computed' },
      ],
      componentStateMatrix: [
        {
          elementType: 'button',
          selectorHint: 'button.cta',
          states: {
            default: { color: '#171614' },
            hover: { color: '#e85527' },
            active: { color: '#171614' },
            focus: { color: '#e85527' },
          },
        },
      ],
      synthesis: { ...makeTokens().synthesis },
    });
    const figma = generateFigmaPayload(tokens, []);
    expect(figma.schemaVersion).toBe('1.2.0');
    expect(figma.variables.length).toBeGreaterThan(0);
    expect(figma.variableCollections).toHaveLength(2);
    expect(figma.variableCollections?.map((c) => c.mode)).toEqual(['light', 'dark']);
    expect(figma.variableCollections?.[1]?.variables[0]?.hex).toBe('#171614');
    expect(figma.componentSets).toHaveLength(1);
    expect(figma.componentSets?.[0]?.states).toEqual(['default', 'hover', 'active', 'focus']);
    expect(figma.capabilities?.darkMode).toBe(true);
    expect(figma.capabilities?.componentStates).toBe(true);
  });

  it('keeps a single light collection when no dark overrides are observed', () => {
    const figma = generateFigmaPayload(makeTokens(), []);
    expect(figma.variableCollections).toHaveLength(1);
    expect(figma.componentSets).toHaveLength(0);
    expect(figma.capabilities?.darkMode).toBe(false);
  });
});
