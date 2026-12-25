#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  generateDeveloperExports,
  generateDesignSystemMarkdown,
  generateOfficialDesignMd,
  runExtractionPipeline,
  type BrowserExtractionOptions,
  type TokensPayload,
  type ViewportKind,
} from '@tokenlift/extractor';

export interface CliArgs {
  url: string;
  jsonOnly: boolean;
  saveOutput: boolean;
  dtcg: boolean;
  designMd: boolean;
  officialDesignMd: boolean;
  tailwind: boolean;
  shadcn: boolean;
  wcag: boolean;
  crawl: number;
  sitemap: boolean;
  slow: boolean;
  mobile: boolean;
  tablet: boolean;
  safeMode: boolean;
  browser?: 'chromium' | 'firefox';
  locale?: string;
  timezone?: string;
  cookie?: string;
  outputDir?: string;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  const positional: string[] = [];
  const valueFlags = new Set(['--crawl', '--browser', '--locale', '--timezone', '--cookie', '--output']);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      if (valueFlags.has(arg)) {
        values.set(arg, argv[++i] ?? '');
      } else {
        flags.add(arg);
      }
    } else {
      positional.push(arg);
    }
  }

  const crawl = Number.parseInt(values.get('--crawl') ?? '4', 10);
  const browser = values.get('--browser');
  return {
    url: positional[0] ?? '',
    jsonOnly: flags.has('--json-only'),
    saveOutput: flags.has('--save-output'),
    dtcg: flags.has('--dtcg'),
    designMd: flags.has('--design-md'),
    officialDesignMd: flags.has('--official-design-md'),
    tailwind: flags.has('--tailwind'),
    shadcn: flags.has('--shadcn'),
    wcag: flags.has('--wcag'),
    crawl: Number.isFinite(crawl) ? Math.min(10, Math.max(1, crawl)) : 4,
    sitemap: flags.has('--sitemap'),
    slow: flags.has('--slow'),
    mobile: flags.has('--mobile'),
    tablet: flags.has('--tablet'),
    safeMode: flags.has('--safe-mode'),
    ...(browser === 'chromium' || browser === 'firefox' ? { browser } : {}),
    locale: values.get('--locale'),
    timezone: values.get('--timezone'),
    cookie: values.get('--cookie'),
    outputDir: values.get('--output'),
  };
}

export function buildPayloadSummary(tokens: TokensPayload, args: CliArgs): Record<string, unknown> {
  return {
    title: tokens.meta.title,
    url: tokens.meta.finalUrl,
    captureTier: tokens.meta.captureTier,
    pagesScanned: tokens.meta.pagesScanned,
    colors: tokens.colors,
    typography: tokens.fonts.scale,
    spacing: tokens.layout.spacing,
    radii: tokens.layout.radii,
    shadows: tokens.layout.shadows,
    motion: {
      easings: tokens.motion.easings,
      durations: tokens.motion.durations,
      interactions: tokens.motion.interactions,
    },
    brand: tokens.brand,
    visualAudit: tokens.visualAudit,
    themeMatrix: tokens.themeMatrix,
    domStructure: tokens.domStructure,
    componentStateMatrix: tokens.componentStateMatrix,
    renderedFamilies: tokens.fonts.renderedFamilies,
    authoredVariables: tokens.meta.authoredVariables,
    cssHealth: tokens.cssStats
      ? {
          cssCoveragePct: tokens.cssStats.cssCoveragePct,
          unusedCssPct: tokens.cssStats.unusedCssPct,
          orphanedCustomProperties: tokens.cssStats.orphanedCustomProperties,
          declaredAnimationCount: tokens.cssStats.declaredAnimationCount,
          shadowRootsScanned: tokens.cssStats.shadowRootsScanned,
        }
      : null,
    ...(args.wcag ? { wcag: tokens.wcagAudit } : {}),
    warnings: tokens.meta.warnings ?? [],
  };
}

export async function runCli(argv: string[]): Promise<number> {
  const args = parseCliArgs(argv);
  if (!args.url) {
    process.stderr.write('Usage: tokenlift <url> [options]\n');
    return 1;
  }

  const viewports: ViewportKind[] = ['desktop'];
  if (args.mobile) viewports.push('mobile');
  if (args.tablet) viewports.push('tablet');
  const browserOptions: BrowserExtractionOptions = {
    sitemap: args.sitemap,
    slow: args.slow,
    browser: args.browser,
    locale: args.locale,
    timezone: args.timezone,
    cookie: args.cookie,
    acceptLanguage: args.locale ? `${args.locale},en;q=0.8` : undefined,
  };

  const result = await runExtractionPipeline(
    args.url,
    viewports,
    undefined,
    args.crawl,
    { forceSafeMode: args.safeMode, browserOptions }
  );
  const { tokens } = result;
  const exports = generateDeveloperExports(tokens);
  const outDir = args.outputDir ?? `output/${new URL(tokens.meta.finalUrl).hostname}`;

  if (args.saveOutput || args.dtcg || args.designMd || args.officialDesignMd || args.tailwind || args.shadcn) {
    await fs.mkdir(outDir, { recursive: true });
    const stamp = tokens.meta.extractedAt.replace(/[:.]/g, '-');
    const writes: Array<[string, string]> = [];
    if (args.saveOutput) writes.push([`${stamp}.json`, JSON.stringify(buildPayloadSummary(tokens, args), null, 2)]);
    if (args.dtcg) writes.push([`${stamp}.tokens.json`, exports.dtcgTokensJson]);
    if (args.designMd) writes.push(['design.md', generateDesignSystemMarkdown(tokens)]);
    if (args.officialDesignMd) writes.push(['DESIGN.md', exports.officialDesignMd]);
    if (args.tailwind) writes.push(['theme.css', `@import "tailwindcss";\n${exports.tailwindV4Theme}`]);
    if (args.shadcn) writes.push(['shadcn.css', exports.shadcnTheme]);
    for (const [file, content] of writes) {
      await fs.writeFile(path.join(outDir, file), content, 'utf8');
    }
  }

  if (args.jsonOnly) {
    process.stdout.write(`${JSON.stringify(buildPayloadSummary(tokens, args), null, 2)}\n`);
  } else {
    const lines = [
      `Tokenlift — ${tokens.meta.title} (${tokens.meta.finalUrl})`,
      `Capture: ${tokens.meta.captureTier ?? 'rich'} · Pages: ${tokens.meta.pagesScanned.length} · Colors: ${tokens.colors.length} · Type: ${tokens.fonts.scale.length} · Spacing: ${tokens.layout.spacing.length}`,
      `WCAG: ${tokens.wcagAudit?.measuredScorePct != null ? `${tokens.wcagAudit.measuredScorePct}% measured` : `${tokens.wcagAudit?.scorePct ?? 0}% estimated`} (${tokens.wcagAudit?.measuredPairsCount ?? 0} measured pairs)`,
      ...(tokens.meta.warnings ?? []).map((w) => `Warning: ${w}`),
      ...(tokens.brand?.logoUrl ? [`Logo: ${tokens.brand.logoUrl} (score ${tokens.brand.logoScore})`] : []),
      ...(tokens.visualAudit?.gaps.length ? [`Visual gaps: ${tokens.visualAudit.gaps.map((g) => g.category).join(', ')}`] : []),
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
  }
  return 0;
}

const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      process.stderr.write(`Tokenlift failed: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    });
}
