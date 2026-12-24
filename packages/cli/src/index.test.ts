import { describe, expect, it } from 'vitest';
import { buildPayloadSummary, parseCliArgs } from './index.js';
import type { TokensPayload } from '@tokenlift/extractor';

describe('CLI argument parsing & payload summary', () => {
  it('parses extraction flags and value options', () => {
    const args = parseCliArgs([
      'stripe.com', '--json-only', '--dtcg', '--design-md', '--wcag',
      '--crawl', '6', '--sitemap', '--mobile', '--browser', 'firefox',
      '--locale', 'ja-JP', '--output', 'out/stripe',
    ]);
    expect(args.url).toBe('stripe.com');
    expect(args.jsonOnly).toBe(true);
    expect(args.dtcg).toBe(true);
    expect(args.designMd).toBe(true);
    expect(args.wcag).toBe(true);
    expect(args.crawl).toBe(6);
    expect(args.sitemap).toBe(true);
    expect(args.mobile).toBe(true);
    expect(args.browser).toBe('firefox');
    expect(args.locale).toBe('ja-JP');
    expect(args.outputDir).toBe('out/stripe');
  });

  it('clamps crawl bounds and handles missing url', () => {
    expect(parseCliArgs(['--crawl', '99']).crawl).toBe(10);
    expect(parseCliArgs(['--crawl', '0']).crawl).toBe(1);
    expect(parseCliArgs([]).url).toBe('');
  });

  it('includes WCAG only when requested', () => {
    const tokens = {
      meta: { title: 'Fixture', finalUrl: 'https://fixture.test/' },
      colors: [{ role: 'accent-primary', hex: '#f25820', confidence: 0.9 }],
      fonts: { scale: [] },
      layout: { spacing: [], radii: [], shadows: [] },
      motion: { easings: [], durations: [], interactions: [] },
      wcagAudit: { scorePct: 100 },
      warnings: [],
    } as unknown as TokensPayload;
    const withWcag = buildPayloadSummary(tokens, { ...parseCliArgs([]), wcag: true });
    const withoutWcag = buildPayloadSummary(tokens, parseCliArgs([]));
    expect(withWcag.wcag).toBeDefined();
    expect(withoutWcag.wcag).toBeUndefined();
  });
});
