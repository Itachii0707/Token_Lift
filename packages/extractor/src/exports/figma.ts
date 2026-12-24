import type {
  FigmaComponentSet,
  FigmaFrameNode,
  FigmaPayload,
  FigmaStyleVariable,
  FigmaVariableCollection,
  SvgIcon,
  TokensPayload,
} from '../types.js';

/**
 * Serializes extracted design tokens, component blueprints, and icons into a
 * Figma Plugin API-compliant JSON payload.
 */
export function generateFigmaPayload(tokens: TokensPayload, icons: SvgIcon[] = []): FigmaPayload {
  const surfaceHex = tokens.colors.find((c) => c.role === 'surface-primary')?.hex ?? '#ffffff';
  const cardHex = tokens.colors.find((c) => c.role === 'surface-secondary')?.hex ?? surfaceHex;
  const textHex = tokens.colors.find((c) => c.role === 'text-primary')?.hex ?? '#111111';
  const accentHex = tokens.colors.find((c) => c.role === 'accent-primary')?.hex ?? '#2563eb';
  const borderHex = tokens.colors.find((c) => c.role === 'border-subtle')?.hex ?? '#e5e7eb';

  const defaultRadius = tokens.layout.radii[0]?.px ?? 4;

  const frames: FigmaFrameNode[] = [];

  const libraryItems =
    tokens.componentLibrary && tokens.componentLibrary.length > 0
      ? tokens.componentLibrary
      : tokens.components.map((bp) => ({
          id: `lib-${bp.id}`,
          name: bp.name,
          kind: bp.kind,
          canonical: bp,
          variants: [],
          usageCount: 1,
          pages: bp.sourcePages ?? (bp.sourcePage ? [bp.sourcePage] : []),
        }));

  for (const lib of libraryItems) {
    const bp = lib.canonical;
    const isHorizontal = bp.layout.toLowerCase().includes('row') || bp.kind === 'header';
    frames.push({
      type: 'FRAME',
      name: lib.variants.length > 0 ? `${bp.name} (Canonical)` : bp.name,
      layoutMode: isHorizontal ? 'HORIZONTAL' : 'VERTICAL',
      itemSpacing: tokens.layout.baseGridPx * 2,
      paddingTop: tokens.layout.baseGridPx * 4,
      paddingRight: tokens.layout.baseGridPx * 4,
      paddingBottom: tokens.layout.baseGridPx * 4,
      paddingLeft: tokens.layout.baseGridPx * 4,
      cornerRadius: bp.kind === 'card' || bp.kind === 'pricing' ? defaultRadius : 0,
      fills: [{ type: 'SOLID', hex: bp.kind === 'card' || bp.kind === 'pricing' ? cardHex : surfaceHex }],
      strokes: [{ type: 'SOLID', hex: borderHex }],
      children: [
        {
          type: 'TEXT',
          name: `${bp.name} Title`,
          text: bp.name,
          fontSize: bp.kind === 'hero' ? 40 : 20,
          fontWeight: 600,
          fillHex: textHex,
        },
        {
          type: 'TEXT',
          name: `${bp.name} Anatomy`,
          text: `${bp.anatomy.join(' • ')}${lib.pages.length > 1 ? ` (${lib.pages.length} pages)` : ''}`,
          fontSize: 14,
          fontWeight: 400,
          fillHex: textHex,
        },
        ...(bp.anatomy.some((a) => a.toLowerCase().includes('cta') || a.toLowerCase().includes('button'))
          ? [
              {
                type: 'RECTANGLE' as const,
                name: 'Primary CTA',
                width: 148,
                height: 40,
                fillHex: accentHex,
              },
            ]
          : []),
      ],
    });

    for (const v of lib.variants) {
      const isVariantHorizontal = v.layout.toLowerCase().includes('row') || v.kind === 'header';
      frames.push({
        type: 'FRAME',
        name: `${bp.name} (Variant: ${v.pageUrl})`,
        layoutMode: isVariantHorizontal ? 'HORIZONTAL' : 'VERTICAL',
        itemSpacing: tokens.layout.baseGridPx * 2,
        paddingTop: tokens.layout.baseGridPx * 4,
        paddingRight: tokens.layout.baseGridPx * 4,
        paddingBottom: tokens.layout.baseGridPx * 4,
        paddingLeft: tokens.layout.baseGridPx * 4,
        cornerRadius: v.kind === 'card' || v.kind === 'pricing' ? defaultRadius : 0,
        fills: [{ type: 'SOLID', hex: v.kind === 'card' || v.kind === 'pricing' ? cardHex : surfaceHex }],
        strokes: [{ type: 'SOLID', hex: borderHex }],
        children: [
          {
            type: 'TEXT',
            name: `${bp.name} Variant`,
            text: `${bp.name} (${v.pageUrl})`,
            fontSize: 18,
            fontWeight: 600,
            fillHex: textHex,
          },
          {
            type: 'TEXT',
            name: `${bp.name} Differences`,
            text: v.differences.join(' • '),
            fontSize: 13,
            fontWeight: 400,
            fillHex: textHex,
          },
        ],
      });
    }
  }

  const variables = [
    ...tokens.colors.map((c) => ({
      name: c.name,
      type: 'COLOR' as const,
      hex: c.hex,
      role: c.role,
    })),
    ...tokens.layout.spacing.slice(0, 8).map((s) => ({
      name: s.name,
      type: 'FLOAT' as const,
      valuePx: s.px,
      role: 'spacing',
    })),
    ...tokens.layout.radii.slice(0, 4).map((r) => ({
      name: r.name,
      type: 'FLOAT' as const,
      valuePx: r.px,
      role: 'radius',
    })),
  ];

  const effectStyles = tokens.layout.shadows.slice(0, 6).map((sh) => ({
    name: sh.name,
    cssShadow: sh.value,
  }));

  // v2 payload additions are purely additive: legacy v1.1 consumers keep reading `variables`.
  const lightVariables: FigmaStyleVariable[] = variables;
  const darkColorVariables: FigmaStyleVariable[] = (tokens.darkModeColors ?? []).map((c) => ({
    name: `dark/${c.name}`,
    type: 'COLOR' as const,
    hex: c.hex,
    role: c.role,
  }));
  const variableCollections: FigmaVariableCollection[] = [
    { name: `${tokens.meta.title || 'Tokenlift'} / Light`, mode: 'light', variables: lightVariables },
  ];
  if (darkColorVariables.length > 0) {
    variableCollections.push({
      name: `${tokens.meta.title || 'Tokenlift'} / Dark`,
      mode: 'dark',
      variables: darkColorVariables,
    });
  }

  const componentSets: FigmaComponentSet[] = [];
  const seenSets = new Set<string>();
  for (const entry of (tokens.componentStateMatrix ?? []).slice(0, 24)) {
    const states = Object.keys(entry.states ?? {});
    if (states.length === 0) continue;
    const setName = `${entry.elementType} · ${entry.selectorHint}`.slice(0, 96);
    if (seenSets.has(setName)) continue;
    seenSets.add(setName);
    componentSets.push({ name: setName, kind: entry.elementType, states });
  }

  return {
    schemaVersion: '1.2.0',
    sourceUrl: tokens.meta.finalUrl,
    title: tokens.meta.title,
    generatedAt: tokens.meta.extractedAt,
    description: tokens.synthesis?.designPhilosophy,
    variables,
    variableCollections,
    componentSets,
    capabilities: {
      darkMode: darkColorVariables.length > 0,
      componentStates: componentSets.length > 0,
      iconCount: Math.min(icons.length, 24),
      frameCount: frames.length,
    },
    textStyles: tokens.fonts.scale.map((t) => ({
      name: t.role,
      fontFamily: t.fontFamily.split(',')[0].replace(/^["']|["']$/g, '').trim() || 'Inter',
      fontSize: t.fontSizePx,
      fontWeight: t.fontWeight,
      lineHeightPx: parseFloat(t.lineHeight) || Math.round(t.fontSizePx * 1.4),
      letterSpacing: parseFloat(t.letterSpacing) || 0,
    })),
    effectStyles,
    frames,
    icons: icons.slice(0, 24).map((i) => ({ name: i.name, svg: i.svg })),
  };
}
