import JSZip from 'jszip';
import type { ComponentBlueprint, SvgIcon, TokensPayload } from '../types.js';
import { generateDesignSystemMarkdown, generateOfficialDesignMd, generatePageSpecMarkdown } from './markdown.js';

export interface DeveloperExportFormats {
  tailwindConfig: string;
  tailwindV4Theme: string;
  cssVariables: string;
  shadcnTheme: string;
  styleDictionaryJson: string;
  dtcgTokensJson: string;
  agentSkillMarkdown: string;
  officialDesignMd: string;
  evidenceJson: string;
}

export function generateDeveloperExports(tokens: TokensPayload): DeveloperExportFormats {
  const colorEntries = tokens.colors.map((c, idx) => ({
    key: c.role === 'palette' ? `palette-${idx + 1}` : c.role,
    hex: c.hex,
    oklch: c.oklch,
    hsl: c.hsl,
  }));

  const cssVariables = [
    ':root {',
    ...colorEntries.map((c) => `  --color-${c.key}: ${c.hex}; /* ${c.oklch} */`),
    ...tokens.layout.spacing.slice(0, 10).map((s) => `  --${s.name}: ${s.px}px;`),
    ...tokens.layout.radii.map((r) => `  --${r.name}: ${r.value};`),
    `  --font-display: ${tokens.fonts.families[0] ? `'${tokens.fonts.families[0]}', sans-serif` : 'system-ui, sans-serif'};`,
    `  --font-sans: ${tokens.fonts.families[1] || tokens.fonts.families[0] ? `'${tokens.fonts.families[1] || tokens.fonts.families[0]}', sans-serif` : 'system-ui, sans-serif'};`,
    '}',
  ].join('\n');

  const tailwindV4Theme = [
    '@theme {',
    ...colorEntries.map((c) => `  --color-${c.key}: ${c.oklch};`),
    ...tokens.layout.radii.map((r) => `  --${r.name}: ${r.value};`),
    `  --font-display: ${tokens.fonts.families[0] ? `"${tokens.fonts.families[0]}", sans-serif` : 'system-ui, sans-serif'};`,
    '}',
  ].join('\n');

  const tailwindConfig = `import type { Config } from 'tailwindcss';

const config: Config = {
  theme: {
    extend: {
      colors: {
${colorEntries.map((c) => `        '${c.key}': '${c.hex}',`).join('\n')}
      },
      borderRadius: {
${tokens.layout.radii.map((r) => `        '${r.name.replace(/^radius-/, '')}': '${r.value}',`).join('\n')}
      },
      fontFamily: {
        display: [${tokens.fonts.families[0] ? `'${tokens.fonts.families[0]}'` : `'system-ui'`}, 'sans-serif'],
        sans: [${tokens.fonts.families[1] || tokens.fonts.families[0] ? `'${tokens.fonts.families[1] || tokens.fonts.families[0]}'` : `'system-ui'`}, 'sans-serif'],
      },
    },
  },
};

export default config;`;

  const byRole = (role: string, fallback: string) =>
    tokens.colors.find((c) => c.role === role)?.oklch ?? fallback;

  const shadcnTheme = `:root {
  --background: ${byRole('surface-primary', 'oklch(0.98 0 0)')};
  --foreground: ${byRole('text-primary', 'oklch(0.15 0 0)')};
  --card: ${byRole('surface-secondary', 'oklch(1 0 0)')};
  --card-foreground: ${byRole('text-primary', 'oklch(0.15 0 0)')};
  --primary: ${byRole('accent-primary', 'oklch(0.55 0.2 260)')};
  --primary-foreground: ${byRole('surface-primary', 'oklch(0.99 0 0)')};
  --muted: ${byRole('surface-secondary', 'oklch(0.94 0 0)')};
  --muted-foreground: ${byRole('text-muted', 'oklch(0.45 0 0)')};
  --border: ${byRole('border-subtle', 'oklch(0.88 0 0)')};
  --radius: ${tokens.layout.radii[0]?.value ?? '0.25rem'};
}`;

  const styleDictionary = {
    color: Object.fromEntries(
      colorEntries.map((c) => [c.key, { value: c.hex, oklch: c.oklch, type: 'color' }])
    ),
    spacing: Object.fromEntries(
      tokens.layout.spacing.map((s) => [s.name, { value: `${s.px}px`, type: 'dimension' }])
    ),
    radius: Object.fromEntries(
      tokens.layout.radii.map((r) => [r.name, { value: r.value, type: 'dimension' }])
    ),
    typography: Object.fromEntries(
      tokens.fonts.scale.map((t) => [
        t.role,
        {
          fontFamily: { value: t.fontFamily },
          fontSize: { value: `${t.fontSizePx}px` },
          fontWeight: { value: t.fontWeight },
          lineHeight: { value: t.lineHeight },
        },
      ])
    ),
  };

  const dtcgTokens = {
    $schema: 'https://tr.designtokens.org/format/',
    color: Object.fromEntries(
      colorEntries.map((c) => [
        c.key,
        {
          $type: 'color',
          $value: c.hex,
          $description: c.oklch,
        },
      ])
    ),
    spacing: Object.fromEntries(
      tokens.layout.spacing.map((s) => [
        s.name,
        { $type: 'dimension', $value: `${s.px}px` },
      ])
    ),
    radius: Object.fromEntries(
      tokens.layout.radii.map((r) => [
        r.name,
        { $type: 'dimension', $value: r.value },
      ])
    ),
    typography: Object.fromEntries(
      tokens.fonts.scale.map((t) => [
        t.role,
        {
          $type: 'typography',
          $value: {
            fontFamily: t.fontFamily,
            fontSize: `${t.fontSizePx}px`,
            fontWeight: t.fontWeight,
            lineHeight: t.lineHeight,
          },
        },
      ])
    ),
    motion: Object.fromEntries(
      tokens.motion.easings.slice(0, 6).map((e) => [
        e.name,
        { $type: 'cubicBezier', $value: e.value },
      ])
    ),
  };

  const brandSlug =
    tokens.meta.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'extracted-brand';

  const agentSkillMarkdown = `---
name: ${brandSlug}-design-system
description: Design system skill extracted from ${tokens.meta.finalUrl} (${tokens.colors.length} color tokens, ${tokens.fonts.scale.length} typography roles, ${tokens.layout.baseGridPx}px grid).
---

# ${tokens.meta.title} — Agent Design Skill

Use this skill when building or styling UI components to match \`${tokens.meta.finalUrl}\`.

## Tokens Summary
- **Primary Canvas:** \`${tokens.colors.find((c) => c.role === 'surface-primary')?.hex ?? '#ffffff'}\`
- **Primary Ink:** \`${tokens.colors.find((c) => c.role === 'text-primary')?.hex ?? '#111111'}\`
- **Accent Signal:** \`${tokens.colors.find((c) => c.role === 'accent-primary')?.hex ?? '#2563eb'}\`
- **Fonts:** ${tokens.fonts.families.join(', ') || 'system-ui'}
- **Base Spacing Grid:** ${tokens.layout.baseGridPx}px

## Directives
- ${tokens.synthesis.aiDirective}
${tokens.synthesis.colorUsageRules.map((r) => `- ${r}`).join('\n')}
${tokens.synthesis.motionGuidelines.map((m) => `- ${m}`).join('\n')}
`;

  const evidencePayload = {
    meta: tokens.meta,
    wcagAudit: tokens.wcagAudit ?? null,
    cssStats: tokens.cssStats ?? null,
    findings: tokens.findings ?? [],
    darkModeColors: tokens.darkModeColors ?? [],
    motionAudit: tokens.motion.motionAudit ?? null,
    detectedLibraries: tokens.motion.detectedLibraries ?? [],
  };

  return {
    tailwindConfig,
    tailwindV4Theme,
    cssVariables,
    shadcnTheme,
    styleDictionaryJson: JSON.stringify(styleDictionary, null, 2),
    dtcgTokensJson: JSON.stringify(dtcgTokens, null, 2),
    agentSkillMarkdown,
    officialDesignMd: generateOfficialDesignMd(tokens),
    evidenceJson: JSON.stringify(evidencePayload, null, 2),
  };
}

/**
 * Generates a clean React + Tailwind JSX starter component from an extracted ComponentBlueprint and palette.
 */
export function generateComponentJsxSnippet(bp: ComponentBlueprint, tokens: TokensPayload): string {
  const bg = tokens.colors.find((c) => c.role === 'surface-primary')?.hex ?? '#ffffff';
  const cardBg = tokens.colors.find((c) => c.role === 'surface-secondary')?.hex ?? bg;
  const fg = tokens.colors.find((c) => c.role === 'text-primary')?.hex ?? '#111111';
  const muted = tokens.colors.find((c) => c.role === 'text-muted')?.hex ?? '#555555';
  const accent = tokens.colors.find((c) => c.role === 'accent-primary')?.hex ?? '#111111';
  const radius = tokens.layout.radii[0]?.value ?? '4px';
  const compName = bp.name.replace(/[^a-zA-Z0-9]+/g, '') || 'ExtractedSection';
  const isGrid = bp.layout.toLowerCase().includes('grid');
  const isFlex = bp.layout.toLowerCase().includes('flex');

  if (bp.kind === 'header') {
    return `export function ${compName}() {
  return (
    <header className="sticky top-0 z-40 border-b px-6 py-4" style={{ backgroundColor: '${bg}', color: '${fg}' }}>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
        <span className="font-semibold tracking-tight">${tokens.meta.title.split(' ')[0] || 'Brand'}</span>
        <nav className="hidden md:flex items-center gap-6 text-sm" style={{ color: '${muted}' }}>
          <a href="#features">Features</a>
          <a href="#pricing">Pricing</a>
          <a href="#docs">Docs</a>
        </nav>
        <button className="px-4 py-2 text-xs font-medium text-white" style={{ backgroundColor: '${accent}', borderRadius: '${radius}' }}>
          Get started
        </button>
      </div>
    </header>
  );
}`;
  }

  return `export function ${compName}() {
  return (
    <section className="px-6 py-12" style={{ backgroundColor: '${bg}', color: '${fg}' }}>
      <div className="${isGrid ? 'mx-auto grid max-w-6xl gap-6 md:grid-cols-3' : isFlex ? 'mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6' : 'mx-auto max-w-4xl space-y-4'}">
        {/* ${bp.anatomy.join(' -> ')} */}
        <div className="border p-6 space-y-3" style={{ backgroundColor: '${cardBg}', borderRadius: '${radius}' }}>
          <h2 className="text-2xl font-semibold tracking-tight">${bp.name}</h2>
          <p className="text-sm" style={{ color: '${muted}' }}>${bp.responsiveNotes}</p>
          <button className="px-4 py-2 text-xs font-medium text-white" style={{ backgroundColor: '${accent}', borderRadius: '${radius}' }}>
            Primary Action
          </button>
        </div>
      </div>
    </section>
  );
}`;
}

export async function buildSvgBundleZip(icons: SvgIcon[]): Promise<Buffer> {
  const zip = new JSZip();
  icons.forEach((icon, idx) => {
    const safeName = icon.name.replace(/[^a-z0-9-_]/gi, '-') || `icon-${idx + 1}`;
    zip.file(`${safeName}.svg`, icon.svg);
  });
  zip.file(
    'manifest.json',
    JSON.stringify(
      icons.map((i) => ({ id: i.id, name: i.name, viewBox: i.viewBox })),
      null,
      2
    )
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

export async function buildFilesZip(
  files: Array<{ name: string; content: string }>
): Promise<Buffer> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.content);
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/**
 * Assembles a comprehensive whole-website design system bundle as a multi-file ZIP buffer.
 */
export async function buildWebsiteBundleZip(
  tokens: TokensPayload,
  icons: SvgIcon[] = [],
  markdown?: string
): Promise<Buffer> {
  const zip = new JSZip();
  const rootMarkdown = markdown ?? generateDesignSystemMarkdown(tokens);
  const exportsBundle = generateDeveloperExports(tokens);

  zip.file('design.md', rootMarkdown);
  zip.file('DESIGN.md', exportsBundle.officialDesignMd);
  zip.file('design-system.md', rootMarkdown);
  zip.file('theme.css', exportsBundle.tailwindV4Theme);
  zip.file('tailwind.config.ts', exportsBundle.tailwindConfig);
  zip.file('tokens.css', exportsBundle.cssVariables);
  zip.file('shadcn-theme.css', exportsBundle.shadcnTheme);
  zip.file('tokens.json', exportsBundle.styleDictionaryJson);
  zip.file('tokens.dtcg.json', exportsBundle.dtcgTokensJson);
  zip.file('SKILL.md', exportsBundle.agentSkillMarkdown);
  zip.file('evidence.json', exportsBundle.evidenceJson);

  if (tokens.wcagAudit) {
    zip.file('wcag-audit.json', JSON.stringify(tokens.wcagAudit, null, 2));
  }
  if (tokens.cssStats) {
    zip.file('css-stats.json', JSON.stringify(tokens.cssStats, null, 2));
  }
  if (tokens.findings && tokens.findings.length > 0) {
    zip.file('findings.json', JSON.stringify(tokens.findings, null, 2));
  }

  // Consolidated Component Library JSON
  if (tokens.componentLibrary && tokens.componentLibrary.length > 0) {
    zip.file('components.json', JSON.stringify(tokens.componentLibrary, null, 2));
  } else {
    zip.file('components.json', JSON.stringify(tokens.components, null, 2));
  }

  // Cross-Page Drift Report
  if (tokens.synthesis.drift && tokens.synthesis.drift.length > 0) {
    zip.file('drift-report.json', JSON.stringify(tokens.synthesis.drift, null, 2));
  }

  // Per-Page Specs
  if (tokens.pageSpecs && tokens.pageSpecs.length > 0) {
    const pagesFolder = zip.folder('pages');
    for (const spec of tokens.pageSpecs) {
      let sanitizedName: string = spec.type;
      try {
        const u = new URL(spec.url);
        const segment = u.pathname.replace(/^\/|\/$/g, '').replace(/[^a-z0-9_-]/gi, '_');
        sanitizedName = segment ? `${spec.type}-${segment}` : spec.type;
      } catch {
        // use spec.type
      }
      pagesFolder?.file(`${sanitizedName}.md`, generatePageSpecMarkdown(tokens, spec));
    }
  }

  // Responsive Breakpoint Overrides
  if (tokens.responsiveMap) {
    zip.file('responsive-overrides.json', JSON.stringify(tokens.responsiveMap, null, 2));
  }

  // SVGs folder if icons present
  if (icons.length > 0) {
    const iconsFolder = zip.folder('icons');
    for (const icon of icons) {
      const safeName = icon.name.replace(/[^a-z0-9-_]/gi, '-') || icon.id;
      iconsFolder?.file(`${safeName}.svg`, icon.svg);
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
