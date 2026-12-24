import { describe, expect, it } from 'vitest';
import { createMcpHandler, MCP_TOOLS, type PipelineRunner } from './index.js';
import type { TokensPayload } from '@tokenlift/extractor';

const tokens = {
  meta: {
    url: 'https://fixture.test',
    finalUrl: 'https://fixture.test/',
    title: 'Fixture',
    extractedAt: '2026-01-01',
    viewports: ['desktop'],
    pagesScanned: ['https://fixture.test/'],
    stylesheetsLoaded: 1,
    captureTier: 'rich',
    evidenceVersion: 2,
  },
  colors: [
    { name: 'accent-primary', role: 'accent-primary', hex: '#f25820', hsl: '', oklch: 'oklch(0.66 0.2 38)', usageCount: 4, contexts: ['accent'], confidence: 0.9, evidenceKind: 'computed' },
  ],
  gradients: [],
  cssVariables: {},
  fonts: { families: ['Georgia'], fontFiles: [], scale: [] },
  layout: { baseGridPx: 4, spacing: [], containerMaxWidths: [], gridTemplates: [], breakpoints: [], radii: [], shadows: [], backdropFilters: [], zIndexLayers: [] },
  motion: { easings: [], durations: [], keyframes: [], interactions: [], scroll: { stickyHeader: false, scrollRevealCount: 0, observedProperties: [], notes: [] } },
  components: [],
  images: [],
  wcagAudit: { scorePct: 100, passedCount: 1, totalChecked: 1, pairs: [], auditVersion: 2 },
  findings: [],
  visualAudit: { coveragePct: 100, gaps: [], notes: [] },
  synthesis: { designPhilosophy: 'Fixture.', keywords: [], colorUsageRules: [], typographyRules: [], motionGuidelines: [], aiDirective: '', source: 'deterministic-fallback' },
} as unknown as TokensPayload;

const mockPipeline = (async () => ({ tokens })) as unknown as PipelineRunner;

describe('MCP stdio handler', () => {
  it('handles initialize and tools/list', async () => {
    const handle = createMcpHandler(new Map(), mockPipeline);
    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init?.result).toMatchObject({ serverInfo: { name: 'tokenlift-mcp' } });
    const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect((list?.result as { tools: unknown[] }).tools).toHaveLength(MCP_TOOLS.length);
  });

  it('extracts a site then exposes job-based analysis tools', async () => {
    const handle = createMcpHandler(new Map(), mockPipeline);
    const extracted = await handle({
      jsonrpc: '2.0', id: 3, method: 'tools/call',
      params: { name: 'extract_site', arguments: { url: 'https://fixture.test' } },
    });
    const content = (extracted?.result as { content: Array<{ text: string }> }).content[0].text;
    const { job_id } = JSON.parse(content) as { job_id: string };
    expect(job_id).toMatch(/^tl_/);

    const call = async (name: string) => {
      const res = await handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name, arguments: { job_id } } });
      return JSON.parse((res?.result as { content: Array<{ text: string }> }).content[0].text);
    };
    expect((await call('get_color_palette'))[0].hex).toBe('#f25820');
    expect((await call('get_wcag')).scorePct).toBe(100);
    expect((await call('export_dtcg')).color['accent-primary'].$type).toBe('color');
    expect(await call('generate_design_md')).toMatchObject({ design_md: expect.stringContaining('---\n') });
  });

  it('exposes motion, component, CSS health, lint, and drift comparison tools', async () => {
    expect(MCP_TOOLS.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'get_motion',
        'get_components',
        'get_css_health',
        'lint_design_md',
        'compare_drift',
      ])
    );
    const handle = createMcpHandler(new Map(), mockPipeline);
    const extract = async (id: number) => {
      const res = await handle({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'extract_site', arguments: { url: 'https://fixture.test' } },
      });
      return JSON.parse((res?.result as { content: Array<{ text: string }> }).content[0].text) as {
        job_id: string;
      };
    };
    const { job_id } = await extract(10);
    const { job_id: baselineId } = await extract(11);
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await handle({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name, arguments: args } });
      return JSON.parse((res?.result as { content: Array<{ text: string }> }).content[0].text);
    };
    expect(await call('get_motion', { job_id })).toMatchObject({ interactions: [] });
    expect(await call('get_components', { job_id })).toEqual({
      components: [],
      componentLibrary: [],
      componentStateMatrix: [],
    });
    expect(await call('get_css_health', { job_id })).toEqual({ cssStats: null, findings: [] });
    expect(await call('lint_design_md', { job_id })).toMatchObject({ passed: true, score: 100 });
    expect(await call('compare_drift', { job_id, baseline_job_id: baselineId })).toMatchObject({
      score: 0,
      changes: [],
    });
  });

  it('returns a JSON-RPC error for unknown job ids and methods', async () => {
    const handle = createMcpHandler(new Map(), mockPipeline);
    const unknownJob = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_design_tokens', arguments: { job_id: 'missing' } } });
    expect(unknownJob?.error?.message).toContain('Unknown job_id');
    const unknownMethod = await handle({ jsonrpc: '2.0', id: 6, method: 'nope' });
    expect(unknownMethod?.error?.message).toContain('Unsupported method');
    expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  });
});
