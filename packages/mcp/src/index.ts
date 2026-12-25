#!/usr/bin/env node
import readline from 'node:readline';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  computeDriftScore,
  generateDeveloperExports,
  generateOfficialDesignMd,
  runExtractionPipeline,
  type TokensPayload,
  type ViewportKind,
} from '@tokenlift/extractor';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'extract_site',
    description: 'Extract a website design system into measured tokens and return a job_id.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        pages: { type: 'integer', minimum: 1, maximum: 10, default: 4 },
        mobile: { type: 'boolean' },
        tablet: { type: 'boolean' },
        sitemap: { type: 'boolean' },
        slow: { type: 'boolean' },
        locale: { type: 'string' },
        cookie: { type: 'string', description: 'Optional session Cookie header for authenticated pages (sent only to the target origin, never stored).' },
      },
      required: ['url'],
    },
  },
  { name: 'get_job_status', description: 'Poll extraction job status.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_design_tokens', description: 'Get full extracted TokensPayload.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_color_palette', description: 'Get evidence-scored color tokens.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_typography', description: 'Get typography scale.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_wcag', description: 'Get WCAG 2.2 contrast audit.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_findings', description: 'Get design findings and visual audit gaps.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'export_dtcg', description: 'Export W3C DTCG 2025.10 token JSON.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'generate_design_md', description: 'Generate observed-only Google DESIGN.md.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_motion', description: 'Get motion easings, durations, scroll behavior, and component motion bindings.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_components', description: 'Get component blueprints, libraries, and interactive state matrices.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'get_css_health', description: 'Get CSS telemetry, coverage, unused CSS, and orphaned custom properties.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  { name: 'lint_design_md', description: 'Re-lint the generated DESIGN.md against measured tokens.', inputSchema: { type: 'object', properties: { job_id: { type: 'string' } }, required: ['job_id'] } },
  {
    name: 'compare_drift',
    description: 'Compare a job against a baseline job and return a 0-100 drift score with changes.',
    inputSchema: {
      type: 'object',
      properties: { job_id: { type: 'string' }, baseline_job_id: { type: 'string' } },
      required: ['job_id', 'baseline_job_id'],
    },
  },
];

export interface McpRequest {
  jsonrpc: '2.0';
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpResponse {
  jsonrpc: '2.0';
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export type TokensStore = Map<string, TokensPayload>;
export type PipelineRunner = typeof runExtractionPipeline;

export function createMcpHandler(
  store: TokensStore = new Map(),
  runPipeline: PipelineRunner = runExtractionPipeline
): (req: McpRequest) => Promise<McpResponse | null> {
  const textResult = (data: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
  const getTokens = (jobId: unknown): TokensPayload => {
    const tokens = typeof jobId === 'string' ? store.get(jobId) : undefined;
    if (!tokens) throw new Error(`Unknown job_id: ${String(jobId)}`);
    return tokens;
  };

  return async (req) => {
    if (!req.id) return null; // notifications
    try {
      let result: unknown;
      switch (req.method) {
        case 'initialize':
          result = {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'tokenlift-mcp', version: '0.1.0' },
          };
          break;
        case 'tools/list':
          result = { tools: MCP_TOOLS };
          break;
        case 'tools/call': {
          const name = String(req.params?.name ?? '');
          const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
          if (name === 'extract_site') {
            if (typeof args.url !== 'string' || !args.url) throw new Error('url is required');
            const viewports: ViewportKind[] = ['desktop'];
            if (args.mobile) viewports.push('mobile');
            if (args.tablet) viewports.push('tablet');
            const { tokens } = await runPipeline(args.url, viewports, undefined, Number(args.pages ?? 4), {
              browserOptions: {
                sitemap: Boolean(args.sitemap),
                slow: Boolean(args.slow),
                locale: typeof args.locale === 'string' ? args.locale : undefined,
                cookie: typeof args.cookie === 'string' ? args.cookie : undefined,
              },
            });
            const jobId = `tl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            store.set(jobId, tokens);
            result = textResult({ job_id: jobId, status: 'done', title: tokens.meta.title, captureTier: tokens.meta.captureTier });
            break;
          }
          if (name === 'compare_drift') {
            const current = getTokens(args.job_id);
            const baseline = getTokens(args.baseline_job_id);
            result = textResult(computeDriftScore(baseline, current));
            break;
          }
          const tokens = getTokens(args.job_id);
          switch (name) {
            case 'get_job_status':
              result = textResult({ status: 'done', title: tokens.meta.title, pagesScanned: tokens.meta.pagesScanned.length });
              break;
            case 'get_design_tokens':
              result = textResult(tokens);
              break;
            case 'get_color_palette':
              result = textResult(tokens.colors);
              break;
            case 'get_typography':
              result = textResult(tokens.fonts.scale);
              break;
            case 'get_wcag':
              result = textResult(tokens.wcagAudit);
              break;
            case 'get_findings':
              result = textResult({ findings: tokens.findings ?? [], visualAudit: tokens.visualAudit ?? null });
              break;
            case 'export_dtcg':
              result = textResult(JSON.parse(generateDeveloperExports(tokens).dtcgTokensJson));
              break;
            case 'generate_design_md':
              result = textResult({ design_md: generateOfficialDesignMd(tokens) });
              break;
            case 'get_motion':
              result = textResult(tokens.motion);
              break;
            case 'get_components':
              result = textResult({
                components: tokens.components,
                componentLibrary: tokens.componentLibrary ?? [],
                componentStateMatrix: tokens.componentStateMatrix ?? [],
              });
              break;
            case 'get_css_health':
              result = textResult({ cssStats: tokens.cssStats ?? null, findings: tokens.findings ?? [] });
              break;
            case 'lint_design_md':
              result = textResult(generateDeveloperExports(tokens).designMdLint);
              break;
            default:
              throw new Error(`Unknown tool: ${name}`);
          }
          break;
        }
        default:
          throw new Error(`Unsupported method: ${req.method}`);
      }
      return { jsonrpc: '2.0', id: req.id, result };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      };
    }
  };
}

export async function startStdioServer(): Promise<void> {
  const handle = createMcpHandler();
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let req: McpRequest;
    try {
      req = JSON.parse(line) as McpRequest;
    } catch {
      continue;
    }
    const res = await handle(req);
    if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  void startStdioServer();
}
