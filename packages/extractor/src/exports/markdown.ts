import type { PageSpec, TokensPayload } from '../types.js';

/**
 * Generates an exhaustive, rebuild-ready `design.md` specification so an AI coding agent
 * can faithfully reconstruct layout, static tokens, top/bottom bars, fonts, and motion.
 */
export function generateDesignSystemMarkdown(tokens: TokensPayload): string {
  const colorVars = tokens.colors
    .map((c, idx) => {
      const slug = c.role === 'palette' ? `palette-${idx + 1}` : c.role;
      return `  --color-${slug}: ${c.hex}; /* ${c.oklch} */`;
    })
    .join('\n');

  const siteCssVarEntries = Object.entries(tokens.cssVariables).slice(0, 24);
  const siteCssVarsBlock =
    siteCssVarEntries.length > 0
      ? `\n  /* Extracted Site CSS Custom Properties */\n` +
        siteCssVarEntries.map(([k, v]) => `  ${k}: ${v};`).join('\n')
      : '';

  const spacingVars = tokens.layout.spacing
    .slice(0, 10)
    .map((s) => `  --${s.name}: ${s.px}px;`)
    .join('\n');

  const radiusVars = tokens.layout.radii
    .map((r) => `  --${r.name}: ${r.value};`)
    .join('\n');

  const tailwindColors = tokens.colors
    .map((c, idx) => {
      const slug = c.role === 'palette' ? `palette-${idx + 1}` : c.role;
      return `        '${slug}': 'var(--color-${slug})',`;
    })
    .join('\n');

  const colorTable = tokens.colors
    .map((c) => `| \`${c.name}\` | \`${c.role}\` | \`${c.hex}\` | \`${c.oklch}\` | ${c.contexts.join(', ') || 'general'} |`)
    .join('\n');

  const gradientSection =
    tokens.gradients.length > 0
      ? `\n**Gradients:**\n` +
        tokens.gradients.map((g) => `- \`${g.type}\`: \`${g.value}\` (used ${g.usageCount}x)`).join('\n') +
        '\n'
      : '';

  const typeTable = tokens.fonts.scale
    .map(
      (t) =>
        `| \`${t.role}\` | ${t.fontFamily.split(',')[0]} | ${t.fontSizePx}px${t.mobileFontSizePx ? ` (${t.mobileFontSizePx}px mobile)` : ''} | ${t.fontWeight} | ${t.lineHeight} | ${t.letterSpacing} |`
    )
    .join('\n');

  const fontDescriptorSection =
    tokens.fonts.fontDescriptors && tokens.fonts.fontDescriptors.length > 0
      ? `\n### \`@font-face\` Declarations & Variable Font Axes\n` +
        tokens.fonts.fontDescriptors
          .map(
            (fd) =>
              `- **${fd.family}**${fd.isVariable ? ' `[VARIABLE FONT]`' : ''}: weight \`${fd.weight || 'normal'}\`, style \`${fd.style || 'normal'}\`, display \`${fd.display || 'auto'}\`${fd.src ? ` — \`${fd.src}\`` : ''}`
          )
          .join('\n') +
        '\n'
      : '';

  const textMotionSection =
    tokens.motion.textMotion && tokens.motion.textMotion.length > 0
      ? `\n### Font, Word & Heading Transitions\n` +
        tokens.motion.textMotion
          .map(
            (tm) =>
              `- **\`<${tm.role}>\` (${tm.effectType}):** "${tm.sampleText}" — properties \`${tm.properties.join(', ')}\`${tm.animationName ? `, animation \`${tm.animationName}\`` : ''}${tm.transition ? `, transition \`${tm.transition}\`` : ''}`
          )
          .join('\n') +
        '\n'
      : '';

  const barsSection =
    tokens.motion.bars && tokens.motion.bars.length > 0
      ? `\n### Top Bar & Bottom Bar Navigation Transitions\n` +
        tokens.motion.bars
          .map(
            (b) =>
              `- **${b.region === 'top-bar' ? 'Top Bar' : 'Bottom Bar'} (\`<${b.selector}>\`)**: ` +
              `position \`${b.position}\`, height \`${b.heightPx}px\`, scroll behavior \`${b.scrollBehavior}\`` +
              (b.backdropFilter ? `, backdrop-filter \`${b.backdropFilter}\`` : '') +
              (b.transition ? `, transition \`${b.transition}\`` : '') +
              (b.initialBackground ? `, bg \`${b.initialBackground}\`${b.scrolledBackground && b.scrolledBackground !== b.initialBackground ? ` -> \`${b.scrolledBackground}\`` : ''}` : '') +
              (b.itemHoverTransitions.length > 0 ? `\n  - Item hover transitions: ${b.itemHoverTransitions.map((t) => `\`${t}\``).join(', ')}` : '') +
              (b.notes.length > 0 ? `\n  - Notes: ${b.notes.join(' ')}` : '')
          )
          .join('\n') +
        '\n'
      : '';

  const componentAnimationsSection =
    tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0
      ? `\n### Component-Bound Active Animations (WAAPI / CSS)\n` +
        `| Region / Component | Animation Name | Engine | Duration | Easing | Iterations | Properties | Compositor Safe |\n` +
        `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n` +
        tokens.motion.componentAnimations
          .map(
            (ca) =>
              `| \`${ca.componentKind}\` | \`${ca.animationName}\` | \`${ca.engine}\` | \`${ca.durationMs}ms\` | \`${ca.easing}\` | \`${ca.iterations}\` | ${ca.animatedProperties.map((p) => `\`${p}\``).join(', ') || '—'} | ${ca.compositorSafe ? 'Yes' : 'Layout/Paint'} |`
          )
          .join('\n') +
        '\n'
      : '';

  const keyframesSection =
    tokens.motion.keyframes.length > 0
      ? `\n### Extracted \`@keyframes\` Definitions\n\n\`\`\`css\n${tokens.motion.keyframes
          .slice(0, 8)
          .map((kf) => kf.cssText)
          .join('\n\n')}\n\`\`\`\n`
      : '';

  const computedAnimationsSection =
    tokens.motion.computedAnimations && tokens.motion.computedAnimations.length > 0
      ? `\n### Running CSS Animations (computed per element)\n` +
        tokens.motion.computedAnimations
          .slice(0, 12)
          .map(
            (a) =>
              '- `' +
              a.name +
              '` on `' +
              a.selectorHint +
              '` — `' +
              a.durationMs +
              'ms`, delay `' +
              a.delayMs +
              'ms`, timing `' +
              a.timingFunction +
              '`, iterations `' +
              a.iterations +
              '`' +
              (a.timeline ? `, timeline ${a.timeline}` : '') +
              (a.usageCount > 1 ? ` (x${a.usageCount})` : '')
          )
          .join('\n') +
        '\n'
      : '';

  const jsAnimationsSection =
    tokens.motion.jsAnimations && tokens.motion.jsAnimations.length > 0
      ? `\n### JS-Driven Animations (style mutations observed live)\n` +
        tokens.motion.jsAnimations
          .slice(0, 12)
          .map(
            (j) =>
              '- `' +
              j.selectorHint +
              '` ' +
              j.property +
              ': `' +
              j.from +
              '` -> `' +
              j.to +
              '` (' +
              j.changes +
              ' changes)'
          )
          .join('\n') +
        '\n'
      : '';

  const gsapSection =
    tokens.motion.gsapTweens && tokens.motion.gsapTweens.length > 0
      ? `\n### GSAP Tweens (live global timeline)\n` +
        tokens.motion.gsapTweens
          .map(
            (t) =>
              '- targets `' +
              t.targets.join(', ') +
              '` — `' +
              t.durationMs +
              'ms`, ease `' +
              (t.ease || '—') +
              '`' +
              (t.delayMs ? `, delay \`${t.delayMs}ms\`` : '') +
              (t.triggerStart ? `, ScrollTrigger start \`${t.triggerStart}\`` : '') +
              (Object.keys(t.props).length > 0
                ? `, props ${Object.entries(t.props).map(([k, v]) => `\`${k}: ${v}\``).join(', ')}`
                : '')
          )
          .join('\n') +
        '\n'
      : '';

  const sectionCopySection =
    tokens.sectionCopy && tokens.sectionCopy.length > 0
      ? `\n### Section Copy (verbatim captured text)\n` +
        tokens.sectionCopy
          .slice(0, 20)
          .map((s) => `- **${s.heading ?? s.kind}** — ${s.text.slice(0, 400)}`)
          .join('\n') +
        '\n'
      : '';

  const mediaSection = (() => {
    const videos = (tokens.mediaInventory ?? []).filter((m) => m.kind === 'video');
    const canvases = (tokens.mediaInventory ?? []).filter((m) => m.kind === 'canvas');
    const embeds = (tokens.mediaInventory ?? []).filter((m) => m.kind === 'embed');
    if (videos.length === 0 && canvases.length === 0 && embeds.length === 0) return '';
    const lines: string[] = ['\n### Video, Canvas & Embeds'];
    for (const v of videos.slice(0, 6)) {
      lines.push(
        `- **Video** \`${v.src}\`${v.poster ? ` (poster \`${v.poster}\`)` : ''}${v.duration != null ? `, ${v.duration}s` : ''}${v.autoplay ? ', autoplay' : ''}${v.loop ? ', loop' : ''}${v.muted ? ', muted' : ''}${v.playsInline ? ', playsInline' : ''}${v.sources && v.sources.length > 0 ? `, sources: ${v.sources.map((s) => `\`${s}\``).join(', ')}` : ''}`
      );
    }
    for (const c of canvases.slice(0, 6)) {
      lines.push(
        '- **Canvas** `' +
          (c.alt ?? 'canvas') +
          '` — ' +
          (c.width ?? '?') +
          'x' +
          (c.height ?? '?') +
          (c.glVersion ? `, ${c.glVersion}` : '') +
          (c.renderer ? `, ${c.renderer}` : '') +
          (c.uniforms && c.uniforms.length > 0 ? `, uniforms: ${c.uniforms.map((u) => '`' + u + '`').join(', ')}` : '')
      );
    }
    for (const e of embeds.slice(0, 6)) {
      lines.push(`- **Embed** \`${e.src}\`${e.width && e.height ? ` (${e.width}x${e.height})` : ''}`);
    }
    lines.push('- Canvas/WebGL rendering itself is not reproducible from CSS tokens; inventory and dimensions above are the measured evidence.');
    return lines.join('\n') + '\n';
  })();

  const scrollSamplesSection =
    tokens.motion.scroll.samples && tokens.motion.scroll.samples.length > 0
      ? `\n**Scroll-linked style changes (sampled while scrolling):**\n` +
        tokens.motion.scroll.samples
          .slice(0, 10)
          .map((s) => `- \`${s.selectorHint}\` at ${s.scrollY}px — opacity \`${s.opacity}\`, transform \`${s.transform}\``)
          .join('\n') +
        '\n'
      : '';

  const motionLibsLine =
    tokens.motion.detectedLibraries && tokens.motion.detectedLibraries.length > 0
      ? `**Detected Motion & Canvas Engines:** ${tokens.motion.detectedLibraries.map((l) => `\`${l}\``).join(', ')}\n`
      : '';

  const motionAuditLine = tokens.motion.motionAudit
    ? `**Motion Performance & Accessibility Audit:** ${tokens.motion.motionAudit.compositorOnlyCount} compositor-only, ${tokens.motion.motionAudit.layoutTriggeringCount} layout-triggering, \`prefers-reduced-motion\`: ${tokens.motion.motionAudit.prefersReducedMotionSupported ? 'Supported' : 'Add fallback wrap'}\n`
    : '';

  const interactionSection =
    tokens.motion.interactions.length > 0
      ? tokens.motion.interactions
          .map(
            (delta) =>
              `- **${delta.elementType} (\`:${delta.trigger}\`)**${delta.transition ? ` — transition \`${delta.transition}\`` : ''}:\n` +
              delta.changes.map((ch) => `  - \`${ch.property}\`: \`${ch.before}\` -> \`${ch.after}\``).join('\n')
          )
          .join('\n')
      : '- Clean state shifts (opacity / border-color / subtle background delta) with `150ms–200ms` transitions.';

  const componentsSection =
    tokens.componentLibrary && tokens.componentLibrary.length > 0
      ? tokens.componentLibrary
          .map((lib) => {
            const canonical = lib.canonical;
            let text =
              `### ${lib.name} (\`${lib.kind}\`)\n` +
              `- **Canonical Layout:** ${canonical.layout} (${canonical.sourcePage ?? 'root'})\n` +
              `- **Anatomy:** ${canonical.anatomy.join(' -> ')}\n` +
              `- **Tokens:** ${canonical.tokensUsed.join(', ') || 'inherits surface/text tokens'}\n` +
              `- **Pages (${lib.pages.length}):** ${lib.pages.join(', ') || 'root'}\n` +
              `- **Responsive:** ${canonical.responsiveNotes}`;

            if (lib.variants.length > 0) {
              text +=
                `\n- **Variants (${lib.variants.length}):**\n` +
                lib.variants
                  .map((v) => `  - **${v.pageUrl}:** ${v.differences.join('; ')} (Layout: \`${v.layout}\`)`)
                  .join('\n');
            }
            return text;
          })
          .join('\n\n')
      : tokens.components.length > 0
        ? tokens.components
            .map(
              (bp) =>
                `### ${bp.name} (\`${bp.kind}\`)\n` +
                `- **Layout:** ${bp.layout}\n` +
                `- **Anatomy:** ${bp.anatomy.join(' -> ')}\n` +
                `- **Tokens:** ${bp.tokensUsed.join(', ') || 'inherits surface/text tokens'}\n` +
                `- **Responsive:** ${bp.responsiveNotes}`
            )
            .join('\n\n')
        : '_No semantic landmarks detected beyond root container._';

  const visionSection = tokens.vision
    ? `\n## Visual Inspection (Screenshot Analysis)\n- **Layout Summary:** ${tokens.vision.layoutSummary}\n- **Visual Style:** ${tokens.vision.visualStyle}\n- **Imagery & Illustration:** ${tokens.vision.imageryAndIllustration}\n- **Rebuild Tips:**\n${tokens.vision.rebuildTips.map((t) => `  - ${t}`).join('\n')}\n`
    : '';

  const matchesPage = (item: { sourcePage?: string; sourcePages?: string[] }, pageUrl: string) =>
    item.sourcePages ? item.sourcePages.includes(pageUrl) : item.sourcePage === pageUrl;

  const hasAttribution =
    tokens.colors.some((c) => c.sourcePage || (c.sourcePages?.length ?? 0) > 0) ||
    tokens.fonts.scale.some((t) => t.sourcePage || (t.sourcePages?.length ?? 0) > 0) ||
    tokens.components.some((b) => b.sourcePage || (b.sourcePages?.length ?? 0) > 0);

  const perPageSection =
    hasAttribution && tokens.meta.pagesScanned.length > 0
      ? `\n## 10. Per-Page Token Attribution\n\n` +
        tokens.meta.pagesScanned
          .map((pageUrl) => {
            const pageColors = tokens.colors.filter((c) => matchesPage(c, pageUrl));
            const pageType = tokens.fonts.scale.filter((t) => matchesPage(t, pageUrl));
            const pageSpacing = tokens.layout.spacing.filter((s) => matchesPage(s, pageUrl));
            const pageComponents = tokens.components.filter((b) => matchesPage(b, pageUrl));
            return (
              `### ${pageUrl}\n` +
              `- **Colors (${pageColors.length}):** ${pageColors.map((c) => `\`${c.name}\` (\`${c.hex}\`)`).join(', ') || '_inherited_'}\n` +
              `- **Typography (${pageType.length}):** ${pageType.map((t) => `\`${t.role}\` (${t.fontSizePx}px)`).join(', ') || '_inherited_'}\n` +
              `- **Spacing (${pageSpacing.length}):** ${pageSpacing.map((s) => `\`${s.px}px\``).join(', ') || '_inherited_'}\n` +
              `- **Components (${pageComponents.length}):** ${pageComponents.map((b) => `\`${b.kind}\``).join(', ') || '_none_'}`
            );
          })
          .join('\n\n')
      : '';

  const wcagSection = tokens.wcagAudit
    ? `\n### WCAG 2.2 Contrast Audit (${tokens.wcagAudit.scorePct}% AA Score — ${tokens.wcagAudit.passedCount}/${tokens.wcagAudit.totalChecked} Pairs Passed)\n` +
      `| Pair | Foreground | Background | Ratio | AA | AAA |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n` +
      tokens.wcagAudit.pairs
        .map(
          (p) =>
            `| ${p.pairLabel} | \`${p.foregroundHex}\` | \`${p.backgroundHex}\` | \`${p.ratio}:1\` | ${p.aaNormal ? 'PASS' : 'FAIL'} | ${p.aaaNormal ? 'PASS' : 'FAIL'} |`
        )
        .join('\n') +
      '\n'
    : '';

  const darkModeSection =
    tokens.darkModeColors && tokens.darkModeColors.length > 0
      ? `\n### Dark Mode (\`prefers-color-scheme: dark\`) Surface Overrides\n` +
        tokens.darkModeColors
          .map((c) => `- **${c.role}:** \`${c.hex}\` (\`${c.oklch}\`)`)
          .join('\n') +
        '\n'
      : '';

  const cssTelemetrySection = tokens.cssStats
    ? `\n## 12. CSS Telemetry & Automated Findings\n` +
      `- **Stylesheets:** ${tokens.cssStats.totalStylesheets} · **Rules:** ${tokens.cssStats.totalRules} · **Declarations:** ${tokens.cssStats.totalDeclarations} · **Selectors:** ${tokens.cssStats.uniqueSelectors} · **\`!important\`:** ${tokens.cssStats.importantCount} · **CSS Vars:** ${tokens.cssStats.customPropertiesCount}\n` +
      (tokens.findings && tokens.findings.length > 0
        ? '\n' +
          tokens.findings
            .map((f) => `- **[${f.severity.toUpperCase()}] ${f.title}:** ${f.detail} _(${f.recommendation})_`)
            .join('\n') +
          '\n'
        : '- No critical token hygiene issues flagged.\n')
    : '';

  const driftList = tokens.synthesis.drift ?? [];
  const driftSection =
    driftList.length > 0
      ? `\n## 11. Cross-Page Design System Drift\n\n` +
        driftList
          .map(
            (d) =>
              `### [${d.severity.toUpperCase()}] ${d.tokenType} drift: \`${d.tokenName}\`\n` +
              `| Page | Value |\n| :--- | :--- |\n` +
              d.pages.map((p) => `| ${p.url} | \`${p.value}\` |`).join('\n') +
              `\n\n**Recommendation:** ${d.recommendation}`
          )
          .join('\n\n')
      : tokens.meta.pagesScanned.length > 1
        ? `\n## 11. Cross-Page Design System Drift\n\n- No cross-page design system drift detected across ${tokens.meta.pagesScanned.length} scanned pages.\n`
        : '';

  return `<!-- Generated by Tokenlift (MIT) — https://tokenlift-lac.vercel.app -->
# design.md — Full Website Design & Motion Specification: ${tokens.meta.title}

> Extracted from \`${tokens.meta.finalUrl}\` on ${tokens.meta.extractedAt}
> Pages scanned: ${tokens.meta.pagesScanned.length} (${tokens.meta.pagesScanned.join(', ')})
> Purpose: Drop this \`design.md\` file directly into an AI coding agent (such as Antigravity) to faithfully rebuild the static design, typography, top/bottom bar transitions, word/font animations, and component hierarchy.

## 1. Visual Aesthetic & Philosophy
${tokens.synthesis.designPhilosophy}

**Keywords:** ${tokens.synthesis.keywords.map((k) => `\`${k}\``).join(' · ')}
${visionSection}
## 2. CSS Custom Properties (\`:root\`)

\`\`\`css
:root {
  /* Colors */
${colorVars}

  /* Typography */
  --font-display: ${tokens.fonts.families[0] ? `'${tokens.fonts.families[0]}', sans-serif` : 'system-ui, sans-serif'};
  --font-body: ${tokens.fonts.families[1] || tokens.fonts.families[0] ? `'${tokens.fonts.families[1] || tokens.fonts.families[0]}', sans-serif` : 'system-ui, sans-serif'};

  /* Spacing (Base Grid: ${tokens.layout.baseGridPx}px) */
${spacingVars}

  /* Radii */
${radiusVars || '  --radius-sm: 4px;'}${siteCssVarsBlock}
}
\`\`\`

## 3. Tailwind Theme Extension (\`tailwind.config.ts\`)

\`\`\`ts
export default {
  theme: {
    extend: {
      colors: {
${tailwindColors}
      },
      fontFamily: {
        display: ['var(--font-display)'],
        sans: ['var(--font-body)'],
      },
    },
  },
};
\`\`\`

## 4. Color System & Usage Rules

| Token | Role | HEX | OKLCH | Context |
| :--- | :--- | :--- | :--- | :--- |
${colorTable}
${gradientSection}${wcagSection}${darkModeSection}
${tokens.synthesis.colorUsageRules.map((r) => `- ${r}`).join('\n')}

## 5. Typography Scale, Font Files & Text Motion

**Detected Font Families:** ${tokens.fonts.families.join(', ') || 'system-ui'}
${tokens.fonts.modularRatio ? `**Modular Scale Ratio (H1 / Body):** ${tokens.fonts.modularRatio}x` : ''}
${tokens.fonts.fontFiles.length > 0 ? `**Font Assets:** ${tokens.fonts.fontFiles.slice(0, 6).map((f) => `\`${f}\``).join(', ')}` : ''}

| Role | Family | Size | Weight | Line Height | Letter Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- |
${typeTable}
${fontDescriptorSection}${textMotionSection}
${tokens.synthesis.typographyRules.map((r) => `- ${r}`).join('\n')}

## 6. Layout, Elevation & Breakpoints
- **Base Spacing Grid:** \`${tokens.layout.baseGridPx}px\`
- **Container Max Widths:** ${tokens.layout.containerMaxWidths.join(', ') || '1280px'}
- **Grid Templates:** ${tokens.layout.gridTemplates.slice(0, 4).join(' | ') || 'flex / responsive columns'}
- **Elevation Shadows:** ${tokens.layout.shadows.map((s) => `\`${s.value}\``).join(', ') || 'Flat / hairline borders'}
- **Backdrop Filters:** ${tokens.layout.backdropFilters.join(', ') || 'none'}
- **Z-Index Layers:** ${tokens.layout.zIndexLayers.join(', ') || 'auto'}
- **Breakpoints:** ${tokens.layout.breakpoints.slice(0, 6).join(', ') || 'Standard responsive breakpoints'}

## 7. Motion Architecture, Bar Transitions & Interactive State Deltas

**Easings:** ${tokens.motion.easings.map((e) => `\`${e.value}\``).join(', ') || '`cubic-bezier(0.2, 0.8, 0.2, 1)`'}
**Durations:** ${tokens.motion.durations.map((d) => `\`${d.value}\``).join(', ') || '`180ms`'}
${motionLibsLine}${motionAuditLine}${barsSection}${componentAnimationsSection}${gsapSection}
### Interactive State Deltas (\`:hover\`, \`:focus\`, \`:active\`)
${interactionSection}
${keyframesSection}${computedAnimationsSection}${jsAnimationsSection}${scrollSamplesSection}${mediaSection}
${tokens.motion.scroll.notes.length > 0 ? `**Scroll Behavior:**\n${tokens.motion.scroll.notes.map((n) => `- ${n}`).join('\n')}` : ''}

${tokens.synthesis.motionGuidelines.map((g) => `- ${g}`).join('\n')}

## 8. Component Blueprints & Page Section Architecture

${componentsSection}${sectionCopySection}

## 9. AI 1-to-1 Rebuild Directive (For Antigravity / Coding Agents)

> **CRITICAL INSTRUCTION FOR DOWNSTREAM AI CODING AGENTS:**
> ${tokens.synthesis.aiDirective}
> Strictly bind every surface, text, border, accent, font family/size, radius, top/bottom bar scroll behavior, word/font animation, and hover/focus delta to the tokens and blueprints defined in this \`design.md\`. Wrap animations in \`@media (prefers-reduced-motion: reduce)\` and prefer compositor-only properties (\`transform\`, \`opacity\`). Do not invent generic Tailwind colors or unrequested visual patterns.
${perPageSection}
${driftSection}${cssTelemetrySection}
`;
}

export const generateDesignMd = generateDesignSystemMarkdown;

function yamlScalar(value: string): string {
  return JSON.stringify(value);
}

function toUnitlessLineHeight(lineHeight: string, fontSizePx: number): number {
  const trimmed = lineHeight.trim();
  if (trimmed.endsWith('px') && fontSizePx > 0) {
    const px = parseFloat(trimmed);
    if (Number.isFinite(px)) return Math.round((px / fontSizePx) * 100) / 100;
  }
  const numeric = parseFloat(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric > 4 && fontSizePx > 0) return Math.round((numeric / fontSizePx) * 100) / 100;
    return Math.round(numeric * 100) / 100;
  }
  return 1.5;
}

/**
 * Serializes captured per-page section structure as compact YAML for AI rebuild agents.
 */
export function generateDomStructureYaml(tokens: TokensPayload): string {
  const structure = tokens.domStructure;
  if (!structure || !Array.isArray(structure.pages)) return '';
  const lines = ['version: "1"', 'pages:'];
  for (const raw of structure.pages as Array<Record<string, unknown>>) {
    lines.push(`  - url: ${yamlScalar(String(raw.url ?? ''))}`);
    if (raw.type) lines.push(`    type: ${yamlScalar(String(raw.type))}`);
    const sections = Array.isArray(raw.sections) ? (raw.sections as Array<Record<string, unknown>>) : [];
    if (sections.length === 0) {
      lines.push('    sections: []');
      continue;
    }
    lines.push('    sections:');
    for (const section of sections) {
      lines.push(`      - name: ${yamlScalar(String(section.name ?? section.kind ?? 'section'))}`);
      lines.push(`        kind: ${yamlScalar(String(section.kind ?? 'section'))}`);
      lines.push(`        layout: ${yamlScalar(String(section.layout ?? 'block'))}`);
      if (Array.isArray(section.anatomy) && section.anatomy.length > 0) {
        lines.push(`        anatomy: [${section.anatomy.map((a) => yamlScalar(String(a))).join(', ')}]`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Generates an official Google Stitch `DESIGN.md` specification:
 * code-serialized YAML front matter (zero LLM-invented tokens) + the 8 canonical sections in order.
 */
export function generateOfficialDesignMd(tokens: TokensPayload): string {
  const byRole = (role: string) => tokens.colors.find((c) => c.role === role);
  const surface = byRole('surface-primary')?.hex ?? tokens.colors[0]?.hex;
  const surfaceAlt = byRole('surface-secondary')?.hex;
  const onSurface = byRole('text-primary')?.hex;
  const muted = byRole('text-muted')?.hex;
  const primary = byRole('accent-primary')?.hex;
  const secondary = byRole('accent-secondary')?.hex;
  const border = byRole('border-subtle')?.hex;

  const colorEntries: Array<[string, string]> = [
    ...(primary ? ([['primary', primary]] as Array<[string, string]>) : []),
    ...(secondary ? ([['secondary', secondary]] as Array<[string, string]>) : []),
    ...(surface ? ([['surface', surface]] as Array<[string, string]>) : []),
    ...(surfaceAlt ? ([['surface-secondary', surfaceAlt]] as Array<[string, string]>) : []),
    ...(onSurface ? ([['on-surface', onSurface]] as Array<[string, string]>) : []),
    ...(muted ? ([['neutral', muted]] as Array<[string, string]>) : []),
    ...(border ? ([['outline', border]] as Array<[string, string]>) : []),
  ];
  const seenKeys = new Set(colorEntries.map(([k]) => k));
  tokens.colors.slice(0, 8).forEach((c, idx) => {
    const key = c.role === 'palette' ? `palette-${idx + 1}` : c.role.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      colorEntries.push([key, c.hex]);
    }
  });

  const roleMap: Record<string, string> = {
    h1: 'headline-display',
    h2: 'headline-lg',
    h3: 'headline-md',
    h4: 'title-md',
    body: 'body-md',
    small: 'body-sm',
    button: 'label-lg',
    nav: 'label-md',
  };
  const usedTypeKeys = new Set<string>();
  const typographyLines: string[] = [];
  for (const t of tokens.fonts.scale.slice(0, 8)) {
    const key = roleMap[t.role] ?? t.role.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    if (usedTypeKeys.has(key)) continue;
    usedTypeKeys.add(key);
    const lineHeight = toUnitlessLineHeight(t.lineHeight, t.fontSizePx);
    const letterSpacing = t.letterSpacing === 'normal' || !t.letterSpacing ? '0em' : t.letterSpacing;
    typographyLines.push(
      `  ${key}:`,
      `    fontFamily: ${yamlScalar(t.fontFamily)}`,
      `    fontSize: ${yamlScalar(`${t.fontSizePx}px`)}`,
      `    fontWeight: ${t.fontWeight}`,
      `    lineHeight: ${lineHeight}`,
      `    letterSpacing: ${yamlScalar(letterSpacing)}`
    );
  }

  const radiusKeys = ['sm', 'md', 'lg', 'xl'];
  const roundedLines = tokens.layout.radii.slice(0, 4).map((r, i) => `  ${radiusKeys[i] ?? `r${i + 1}`}: ${yamlScalar(r.value)}`);
  const spacingLines = tokens.layout.spacing.slice(0, 6).map((s) => `  ${s.name}: ${yamlScalar(`${s.px}px`)}`);

  const buttonRadius = tokens.layout.radii[0]?.value ? `"{rounded.${radiusKeys[0]}}"` : null;
  const cardRadius = tokens.layout.radii[1]?.value ? `"{rounded.${radiusKeys[1]}}"` : buttonRadius;
  const darkLines =
    tokens.darkModeColors && tokens.darkModeColors.length > 0
      ? [
          'dark:',
          '  colors:',
          ...tokens.darkModeColors.slice(0, 6).map((c) => `    ${c.role}: ${yamlScalar(c.hex)}`),
        ]
      : [];

  const yamlLines = [
    '---',
    'version: "1.0"',
    '# Observed-only DESIGN.md. Unobserved slots are omitted rather than invented.',
    `name: ${yamlScalar(tokens.meta.title || tokens.meta.finalUrl)}`,
    `description: ${yamlScalar(tokens.synthesis.designPhilosophy)}`,
    'colors:',
    ...colorEntries.map(([k, v]) => `  ${k}: ${yamlScalar(v)}`),
    ...(typographyLines.length > 0 ? ['typography:', ...typographyLines] : []),
    ...(roundedLines.length > 0 ? ['rounded:', ...roundedLines] : []),
    ...(spacingLines.length > 0 ? ['spacing:', ...spacingLines] : []),
    ...(primary && surface
      ? [
          'components:',
          '  button-primary:',
          '    backgroundColor: "{colors.primary}"',
          '    textColor: "{colors.surface}"',
          ...(usedTypeKeys.has('label-lg') ? ['    typography: "{typography.label-lg}"'] : []),
          ...(buttonRadius ? [`    rounded: ${buttonRadius}`] : []),
          ...(surface
            ? [
                '  card:',
                `    backgroundColor: ${surfaceAlt ? '"{colors.surface-secondary}"' : '"{colors.surface}"'}`,
                ...(onSurface ? ['    textColor: "{colors.on-surface}"'] : []),
                ...(cardRadius ? [`    rounded: ${cardRadius}`] : []),
              ]
            : []),
        ]
      : []),
    ...darkLines,
    '---',
  ];

  const colorBullets = colorEntries.map(([k, v]) => `- **\`${k}\`**: \`${v}\``).join('\n');
  const typeBullets = tokens.fonts.scale
    .slice(0, 8)
    .map(
      (t) =>
        `- **\`${roleMap[t.role] ?? t.role}\`**: ${t.fontFamily.split(',')[0].trim()} · ${t.fontSizePx}px / ${toUnitlessLineHeight(t.lineHeight, t.fontSizePx)} · weight ${t.fontWeight}`
    )
    .join('\n');
  const elevationSummary =
    tokens.layout.shadows.length > 0
      ? tokens.layout.shadows.map((s) => `- \`${s.name}\`: \`${s.value}\``).join('\n')
      : '- No box-shadow tokens observed.';
  const shapesSummary =
    tokens.layout.radii.map((r) => `- \`${r.name}\`: \`${r.value}\``).join('\n') ||
    '- No border-radius tokens observed.';
  const componentsSummary =
    tokens.components.length > 0
      ? tokens.components
          .slice(0, 6)
          .map((c) => `- **${c.name}** (\`${c.kind}\`): ${c.layout} — tokens: ${c.tokensUsed.join(', ') || 'surface/text'}`)
          .join('\n')
      : '- Primary buttons and cards inherit `{colors.primary}`, `{colors.surface}`, and `{rounded.sm}`.';
  const dosAndDonts = [
    ...tokens.synthesis.colorUsageRules.map((r) => `- **Do:** ${r}`),
    ...tokens.synthesis.typographyRules.map((r) => `- **Do:** ${r}`),
    `- **Don't:** Invent hex colors outside the measured palette or mix unaligned spacing outside the ${tokens.layout.baseGridPx}px grid.`,
  ].join('\n');

  return `${yamlLines.join('\n')}

## Overview
${tokens.synthesis.designPhilosophy}

> Extracted from \`${tokens.meta.finalUrl}\` (${tokens.meta.pagesScanned.length} page(s) scanned). Intended as a technical style reference, not official brand guidelines.

## Colors
${colorBullets}

${tokens.synthesis.colorUsageRules.map((r) => `- ${r}`).join('\n')}

## Typography
**Detected Families:** ${tokens.fonts.families.join(', ') || 'system-ui'}

${typeBullets}

## Layout
- **Base Grid:** \`${tokens.layout.baseGridPx}px\`
- **Container Max Widths:** ${tokens.layout.containerMaxWidths.join(', ') || '1280px'}
- **Breakpoints:** ${tokens.layout.breakpoints.slice(0, 6).join(', ') || 'Standard responsive breakpoints'}

## Elevation & Depth
${elevationSummary}

## Shapes
${shapesSummary}

## Components
${componentsSummary}

## Do's and Don'ts
${dosAndDonts}
`;
}

/**
 * Generates an isolated Markdown specification for a specific page within the website.
 */
export function generatePageSpecMarkdown(tokens: TokensPayload, spec: PageSpec): string {
  const matches = (item: { sourcePage?: string; sourcePages?: string[] }) =>
    item.sourcePages ? item.sourcePages.includes(spec.url) : item.sourcePage === spec.url;

  const pageColors = tokens.colors.filter(matches);
  const pageType = tokens.fonts.scale.filter(matches);

  const colorTable = pageColors
    .map((c) => `| \`${c.name}\` | \`${c.role}\` | \`${c.hex}\` | \`${c.oklch}\` |`)
    .join('\n');

  const typeTable = pageType
    .map(
      (t) =>
        `| \`${t.role}\` | ${t.fontFamily.split(',')[0]} | ${t.fontSizePx}px | ${t.fontWeight} |`
    )
    .join('\n');

  const comps = spec.components
    .map(
      (b) =>
        `### ${b.name} (\`${b.kind}\`)\n- **Layout:** ${b.layout}\n- **Anatomy:** ${b.anatomy.join(' -> ')}`
    )
    .join('\n\n');

  return `# Page Spec: ${spec.type.toUpperCase()} — ${tokens.meta.title}

> URL: \`${spec.url}\`
> Template Type: \`${spec.type}\`
> Parent Design System: \`${tokens.meta.url}\`

## 1. Page Summary & Token Counts
- **Colors observed:** ${spec.tokensCount.colors}
- **Typography scale:** ${spec.tokensCount.typography}
- **Spacing tokens:** ${spec.tokensCount.spacing}
- **Components:** ${spec.tokensCount.components}
${spec.uniqueTokens.length > 0 ? `- **Unique tokens to this page:** ${spec.uniqueTokens.join(', ')}` : '- **Unique tokens:** None (fully inherits site tokens)'}

## 2. Active Colors on this Page
| Token | Role | HEX | OKLCH |
| :--- | :--- | :--- | :--- |
${colorTable || '| None | None | None | None |'}

## 3. Typography Scale on this Page
| Role | Family | Size | Weight |
| :--- | :--- | :--- | :--- |
${typeTable || '| None | None | None | None |'}

## 4. Components on this Page
${comps || '_Inherits global page layout._'}
`;
}
