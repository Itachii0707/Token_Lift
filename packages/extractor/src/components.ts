import * as cheerio from 'cheerio';
import { exceedsHtmlDepthLimit } from './html-guard.js';
import { sanitizeSvgColorAttr, sanitizeSvgMarkup } from './svg-safe.js';
import type { ComponentBlueprint, ComponentLibrary, ComponentVariant, ImageMetric, SvgIcon } from './types.js';

const DANGEROUS_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'style',
  'animate',
  'animatetransform',
  'animatemotion',
  'set',
  'use',
  'handler',
  'listener',
  'base',
  'link',
  'meta',
]);

const DANGEROUS_URL_SCHEMES = /^(javascript|vbscript|data:text\/html):/i;

/**
 * Sanitizes inline SVGs by stripping scripts, inline event handlers, and unsafe tags/attributes.
 */
export function sanitizeSvg(rawSvg: string, index: number): SvgIcon | null {
  const $ = cheerio.load(rawSvg, { xmlMode: false });
  const svgEl = $('svg').first();
  if (!svgEl.length) return null;

  svgEl.find('*').each((_, node) => {
    const tag = ('tagName' in node ? node.tagName : '').toLowerCase();
    if (DANGEROUS_SVG_TAGS.has(tag)) {
      $(node).remove();
      return;
    }
    const attribs = 'attribs' in node ? node.attribs : {};
    for (const attr of Object.keys(attribs)) {
      const lowerAttr = attr.toLowerCase();
      const val = attribs[attr]?.trim() ?? '';
      // Strip event handlers (onload, onclick, onmouseover, etc.)
      if (lowerAttr.startsWith('on')) {
        $(node).removeAttr(attr);
        continue;
      }
      // Strip style attributes containing url(), expression(), or script schemes
      if (lowerAttr === 'style' && /(url\s*\(|expression\s*\(|javascript:|vbscript:)/i.test(val)) {
        $(node).removeAttr(attr);
        continue;
      }
      // Strip href / xlink:href / src on child elements so external SVG resource loads or javascript: URIs cannot execute
      if (lowerAttr === 'href' || lowerAttr.endsWith(':href') || lowerAttr === 'src' || DANGEROUS_URL_SCHEMES.test(val.replace(/\s+/g, ''))) {
        $(node).removeAttr(attr);
        continue;
      }
    }
  });

  for (const attr of Object.keys(svgEl.attr() ?? {})) {
    const lowerAttr = attr.toLowerCase();
    const val = (svgEl.attr(attr) ?? '').trim();
    if (lowerAttr.startsWith('on') || lowerAttr.startsWith('data-') || lowerAttr === 'style') {
      svgEl.removeAttr(attr);
    }
    if ((lowerAttr === 'href' || lowerAttr.endsWith(':href')) && DANGEROUS_URL_SCHEMES.test(val.replace(/\s+/g, ''))) {
      svgEl.removeAttr(attr);
    }
  }

  const rawViewBox = (svgEl.attr('viewBox') || svgEl.attr('viewbox') || '').trim();
  const viewBox = /^[\d.\s,-]{1,64}$/.test(rawViewBox) ? rawViewBox : '0 0 24 24';
  const width = Math.min(128, Math.max(1, parseFloat(svgEl.attr('width') || '24') || 24));
  const height = Math.min(128, Math.max(1, parseFloat(svgEl.attr('height') || '24') || 24));
  const safeFill = sanitizeSvgColorAttr(svgEl.attr('fill'), 'currentColor');
  const inner = svgEl.html()?.trim() ?? '';
  if (!inner || inner.length > 15_000) return null;

  const cleanSvg = sanitizeSvgMarkup(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" fill="${safeFill}">${inner}</svg>`
  );
  if (!cleanSvg) return null;
  const ariaLabel = svgEl.attr('aria-label')?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');

  return {
    id: `icon-${index + 1}`,
    name: ariaLabel || `icon-${index + 1}`,
    viewBox,
    width,
    height,
    svg: cleanSvg,
  };
}

export interface DomSectionSnapshot {
  kind: ComponentBlueprint['kind'];
  tag: string;
  display: string;
  gridTemplateColumns?: string;
  flexDirection?: string;
  childCount: number;
  hasForm: boolean;
  hasHeading: boolean;
  hasButton: boolean;
  hasImage: boolean;
  paddingPx: string;
  gapPx: string;
  backgroundHex?: string;
  borderRadius?: string;
  sourcePage?: string;
  headingText?: string;
  copyText?: string;
}

/**
 * Converts structural DOM snapshots into clean, copy-free component blueprints and consolidated library.
 */
export function buildComponentBlueprints(
  snapshots: DomSectionSnapshot[],
  html: string
): { blueprints: ComponentBlueprint[]; componentLibrary: ComponentLibrary[]; icons: SvgIcon[]; images: ImageMetric[] } {
  // Pathologically nested markup must not reach the parser.
  if (exceedsHtmlDepthLimit(html)) {
    return { blueprints: [], componentLibrary: [], icons: [], images: [] };
  }
  const $ = cheerio.load(html);

  const blueprints: ComponentBlueprint[] = [];
  const seenBlueprints = new Map<string, ComponentBlueprint>();

  for (const snap of snapshots) {
    const key = `${snap.kind}:${snap.display}:${snap.childCount > 2 ? 'multi' : 'single'}`;
    const existing = seenBlueprints.get(key);
    if (existing) {
      if (snap.sourcePage) {
        if (!existing.sourcePage) existing.sourcePage = snap.sourcePage;
        const pages = new Set(existing.sourcePages ?? (existing.sourcePage ? [existing.sourcePage] : []));
        pages.add(snap.sourcePage);
        existing.sourcePages = Array.from(pages);
      }
      continue;
    }
    if (blueprints.length >= 10) continue;

    const layout =
      snap.display.includes('grid')
        ? `CSS Grid (${snap.gridTemplateColumns || 'auto-fit columns'}, gap ${snap.gapPx})`
        : snap.display.includes('flex')
          ? `Flexbox (${snap.flexDirection || 'row'}, gap ${snap.gapPx})`
          : `Block container (padding ${snap.paddingPx})`;

    const anatomy: string[] = [];
    if (snap.hasHeading) anatomy.push('Display or section heading');
    if (snap.hasImage) anatomy.push('Media / visual container');
    if (snap.hasForm) anatomy.push('Input + submit action group');
    if (snap.hasButton) anatomy.push('Primary/secondary CTA buttons');
    if (snap.childCount > 1) anatomy.push(`${snap.childCount} structured child slots`);
    if (!anatomy.length) anatomy.push('Content container block');

    const tokensUsed = [
      snap.backgroundHex ? `bg(${snap.backgroundHex})` : null,
      snap.borderRadius && snap.borderRadius !== '0px' ? `radius(${snap.borderRadius})` : null,
      `padding(${snap.paddingPx})`,
      snap.gapPx !== '0px' ? `gap(${snap.gapPx})` : null,
    ].filter((v): v is string => Boolean(v));

    const nameMap: Record<ComponentBlueprint['kind'], string> = {
      header: 'Navigation Header',
      hero: 'Hero Band',
      'feature-grid': 'Feature / Bento Grid',
      card: 'Content / Product Card',
      pricing: 'Pricing Tier Matrix',
      form: 'Capture / Auth Form',
      footer: 'Site Footer',
      section: 'Content Section',
    };

    const bp: ComponentBlueprint = {
      id: `bp-${blueprints.length + 1}`,
      kind: snap.kind,
      name: nameMap[snap.kind],
      layout,
      anatomy,
      tokensUsed,
      responsiveNotes:
        snap.kind === 'feature-grid' || snap.kind === 'pricing'
          ? 'Multi-column on desktop; collapse to single-column stack below 768px.'
          : snap.kind === 'header'
            ? 'Horizontal bar on desktop; drawer/menu toggle on mobile.'
            : 'Fluid container width with proportional vertical padding across breakpoints.',
      ...(snap.sourcePage ? { sourcePage: snap.sourcePage, sourcePages: [snap.sourcePage] } : {}),
    };
    seenBlueprints.set(key, bp);
    blueprints.push(bp);
  }

  // Extract & deduplicate sanitized inline SVGs
  const icons: SvgIcon[] = [];
  const seenSvgBodies = new Set<string>();
  $('svg').each((_, el) => {
    if (icons.length >= 40) return false;
    const raw = $.html(el);
    const cleaned = sanitizeSvg(raw, icons.length);
    if (cleaned && !seenSvgBodies.has(cleaned.svg)) {
      seenSvgBodies.add(cleaned.svg);
      icons.push(cleaned);
    }
  });

  // Inventory image containers by aspect ratio (without copying copyrighted imagery)
  const ratioBuckets = new Map<string, { count: number; placements: Set<string>; alts: string[] }>();
  $('img').each((_, el) => {
    const w = parseFloat($(el).attr('width') || '0');
    const h = parseFloat($(el).attr('height') || '0');
    let ratio = 'fluid';
    if (w > 0 && h > 0) {
      const r = w / h;
      if (Math.abs(r - 1) < 0.15) ratio = '1:1 (square)';
      else if (Math.abs(r - 16 / 9) < 0.25) ratio = '16:9 (landscape)';
      else if (Math.abs(r - 4 / 3) < 0.2) ratio = '4:3 (standard)';
      else if (r < 0.85) ratio = '3:4 / 4:5 (portrait)';
      else ratio = `${w}:${h}`;
    }

    const parentTag = $(el).closest('header, section, article, footer, main').prop('tagName')?.toLowerCase() || 'section';
    const alt = $(el).attr('alt')?.trim();
    const bucket = ratioBuckets.get(ratio) ?? { count: 0, placements: new Set(), alts: [] };
    bucket.count += 1;
    bucket.placements.add(parentTag);
    if (alt && bucket.alts.length < 3) bucket.alts.push(alt.slice(0, 60));
    ratioBuckets.set(ratio, bucket);
  });

  const images: ImageMetric[] = Array.from(ratioBuckets.entries()).map(([aspectRatio, info]) => ({
    aspectRatio,
    count: info.count,
    placement: Array.from(info.placements).join(', '),
    altExamples: info.alts,
  }));

  const componentLibrary = consolidateComponentLibrary(blueprints, snapshots);

  return { blueprints, componentLibrary, icons, images };
}

/**
 * Clusters component blueprints and raw DOM section snapshots into a unified component library
 * with canonical elements, variation tracking, and difference detection.
 */
export function consolidateComponentLibrary(
  blueprints: ComponentBlueprint[],
  snapshots: DomSectionSnapshot[] = []
): ComponentLibrary[] {
  const libraryMap = new Map<
    ComponentBlueprint['kind'],
    {
      canonical: ComponentBlueprint;
      variants: ComponentVariant[];
      pages: Set<string>;
      usageCount: number;
    }
  >();

  const nameMap: Record<ComponentBlueprint['kind'], string> = {
    header: 'Navigation Header',
    hero: 'Hero Band',
    'feature-grid': 'Feature / Bento Grid',
    card: 'Content / Product Card',
    pricing: 'Pricing Tier Matrix',
    form: 'Capture / Auth Form',
    footer: 'Site Footer',
    section: 'Content Section',
  };

  // Group snapshots by kind to identify canonical vs variants
  for (const snap of snapshots) {
    const kind = snap.kind;
    const pageUrl = snap.sourcePage || 'root';
    const layout =
      snap.display.includes('grid')
        ? `CSS Grid (${snap.gridTemplateColumns || 'auto-fit columns'}, gap ${snap.gapPx})`
        : snap.display.includes('flex')
          ? `Flexbox (${snap.flexDirection || 'row'}, gap ${snap.gapPx})`
          : `Block container (padding ${snap.paddingPx})`;

    const tokensUsed = [
      snap.backgroundHex ? `bg(${snap.backgroundHex})` : null,
      snap.borderRadius && snap.borderRadius !== '0px' ? `radius(${snap.borderRadius})` : null,
      `padding(${snap.paddingPx})`,
      snap.gapPx !== '0px' ? `gap(${snap.gapPx})` : null,
    ].filter((v): v is string => Boolean(v));

    const existing = libraryMap.get(kind);
    if (!existing) {
      const bp = blueprints.find((b) => b.kind === kind) ?? {
        id: `bp-${kind}`,
        kind,
        name: nameMap[kind] || kind,
        layout,
        anatomy: ['Content container block'],
        tokensUsed,
        responsiveNotes: 'Fluid container width across breakpoints.',
        sourcePage: pageUrl,
        sourcePages: [pageUrl],
      };

      libraryMap.set(kind, {
        canonical: bp,
        variants: [],
        pages: new Set(bp.sourcePages?.length ? bp.sourcePages : [pageUrl]),
        usageCount: 1,
      });
    } else {
      existing.usageCount += 1;
      existing.pages.add(pageUrl);

      const diffs: string[] = [];
      if (layout !== existing.canonical.layout) {
        diffs.push(`Layout: ${layout} vs ${existing.canonical.layout}`);
      }
      if (snap.paddingPx && !existing.canonical.tokensUsed.some((t) => t.includes(`padding(${snap.paddingPx})`))) {
        diffs.push(`Padding: ${snap.paddingPx}`);
      }
      if (snap.backgroundHex && !existing.canonical.tokensUsed.some((t) => t.includes(snap.backgroundHex!))) {
        diffs.push(`Background: ${snap.backgroundHex}`);
      }
      if (
        snap.borderRadius &&
        snap.borderRadius !== '0px' &&
        !existing.canonical.tokensUsed.some((t) => t.includes(snap.borderRadius!))
      ) {
        diffs.push(`Radius: ${snap.borderRadius}`);
      }

      if (diffs.length > 0 || (pageUrl !== existing.canonical.sourcePage && existing.canonical.sourcePage)) {
        const variantId = `var-${kind}-${existing.variants.length + 1}`;
        const alreadyExists = existing.variants.some(
          (v) => v.pageUrl === pageUrl && v.layout === layout && JSON.stringify(v.differences) === JSON.stringify(diffs)
        );
        if (!alreadyExists) {
          existing.variants.push({
            id: variantId,
            pageUrl,
            kind,
            layout,
            tokensUsed,
            differences: diffs.length > 0 ? diffs : [`Observed on ${pageUrl}`],
          });
        }
      }
    }
  }

  // Ensure any blueprint that didn't have snapshots is also represented
  for (const bp of blueprints) {
    if (!libraryMap.has(bp.kind)) {
      const pages = bp.sourcePages?.length ? bp.sourcePages : bp.sourcePage ? [bp.sourcePage] : [];
      libraryMap.set(bp.kind, {
        canonical: bp,
        variants: [],
        pages: new Set(pages),
        usageCount: Math.max(1, pages.length),
      });
    }
  }

  return Array.from(libraryMap.entries()).map(([kind, entry], idx) => ({
    id: `lib-${idx + 1}-${kind}`,
    name: entry.canonical.name,
    kind,
    canonical: entry.canonical,
    variants: entry.variants,
    usageCount: entry.usageCount,
    pages: Array.from(entry.pages),
  }));
}
