import postcss from 'postcss';
import type {
  FontFaceDescriptor,
  GradientToken,
  KeyframeToken,
  RadiusToken,
  ShadowToken,
  SpacingToken,
  TypographyToken,
} from './types.js';

export interface CssScope {
  key: string;
  kind: 'root' | 'dark' | 'media' | 'selector';
  media?: string;
  selector?: string;
}

export interface ParsedCssBundle {
  cssVariables: Record<string, string>;
  cssVariableScopes: Record<string, Record<string, string>>;
  breakpoints: string[];
  keyframes: KeyframeToken[];
  easings: Map<string, number>;
  durationsMs: Map<number, number>;
  gradients: Map<string, GradientToken>;
  fontFiles: string[];
  fontDescriptors: FontFaceDescriptor[];
  importUrls: string[];
  rawColors: string[];
  rawColorEntries: Array<{ raw: string; cssProperty?: string; scope: string }>;
  hasPropertyRule: boolean;
  hasScrollTimeline: boolean;
  supportsReducedMotion: boolean;
  ruleCount: number;
  declarationCount: number;
  importantCount: number;
  selectorCount: number;
}

export interface CssUsedRange {
  start: number;
  end: number;
}

const GRADIENT_RE = /(linear|radial|conic)-gradient\(([^;{}]+)\)/gi;
const BEZIER_RE = /cubic-bezier\([^)]+\)|ease-in-out|ease-out|ease-in|linear/gi;
const DURATION_RE = /(\d+(?:\.\d+)?)(ms|s)\b/gi;
const COLOR_HEX_RE =
  /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)|ok(?:lab|lch)\([^)]+\)|lab\([^)]+\)|lch\([^)]+\)|color\([^)]+\)|color-mix\([^;{}]+\)/gi;
const FONT_URL_RE = /url\(['"]?([^'")]+?\.(?:woff2|woff|ttf|otf))(?:\?[^'")]+)?['"]?\)/gi;

function resolveScope(decl: postcss.Declaration): CssScope {
  const chain: Array<{ type: string; value: string }> = [];
  let parent: postcss.Container | postcss.Document | undefined = decl.parent;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule') {
      const at = parent as postcss.AtRule;
      chain.unshift({ type: 'atrule', value: `@${at.name} ${at.params}`.trim() });
    } else if (parent.type === 'rule') {
      chain.unshift({ type: 'rule', value: (parent as postcss.Rule).selector });
    }
    parent = parent.parent;
  }

  const atRules = chain.filter((c) => c.type === 'atrule').map((c) => c.value);
  const selectors = chain.filter((c) => c.type === 'rule').map((c) => c.value);
  const rootSelector = selectors.join(',');
  const isDark =
    atRules.some((a) => /prefers-color-scheme\s*:\s*dark/i.test(a)) ||
    selectors.some((s) => /\.dark\b|\[data-theme=["']?dark/i.test(s));
  if (isDark) {
    return { key: 'dark', kind: 'dark', selector: rootSelector || undefined, media: atRules.join(' and ') || undefined };
  }
  const media = atRules.find((a) => /@media/i.test(a));
  if (media) return { key: `media:${media}`, kind: 'media', media, selector: rootSelector || undefined };
  if (!rootSelector || /^(:root|html|\[data-theme["']?light)/i.test(rootSelector) || atRules.every((a) => /@layer/i.test(a))) {
    return { key: 'root', kind: 'root', selector: rootSelector || undefined };
  }
  return { key: `selector:${rootSelector}`, kind: 'selector', selector: rootSelector };
}

/**
 * Reconstructs only the rules touched by Playwright CSS coverage byte ranges.
 * Unused framework declarations never inflate the token histogram.
 */
export function sliceCssByCoverage(cssText: string, ranges: CssUsedRange[]): string {
  if (!ranges.length || !cssText.trim()) return '';
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const overlaps = (start: number, end: number) =>
    sorted.some((r) => r.start < end && r.end > start);
  try {
    const root = postcss.parse(cssText);
    const kept: string[] = [];
    root.walk((node) => {
      const start = node.source?.start?.offset;
      const end = node.source?.end?.offset;
      if (start === undefined || end === undefined) return;
      if (overlaps(start, end + 1)) kept.push(node.toString());
    });
    return kept.join('\n');
  } catch {
    return cssText;
  }
}

/**
 * Parses raw CSS text using PostCSS to extract variables, breakpoints, keyframes,
 * motion curves, gradients, font URLs/@font-face descriptors, scroll-timelines, and @import references safely.
 */
export function parseCssText(cssText: string, baseUrl?: string): ParsedCssBundle {
  const result: ParsedCssBundle = {
    cssVariables: {},
    cssVariableScopes: {},
    breakpoints: [],
    keyframes: [],
    easings: new Map(),
    durationsMs: new Map(),
    gradients: new Map(),
    fontFiles: [],
    fontDescriptors: [],
    importUrls: [],
    rawColors: [],
    rawColorEntries: [],
    hasPropertyRule: false,
    hasScrollTimeline: false,
    supportsReducedMotion: false,
    ruleCount: 0,
    declarationCount: 0,
    importantCount: 0,
    selectorCount: 0,
  };

  if (!cssText.trim()) return result;

  const breakpointSet = new Set<string>();
  const keyframeNames = new Set<string>();
  const fontSet = new Set<string>();
  const importSet = new Set<string>();
  const seenFontDescriptors = new Set<string>();

  let root: postcss.Root;
  try {
    root = postcss.parse(cssText);
  } catch {
    // Fallback regex pass if stylesheet has non-standard syntax
    const hexMatches = cssText.match(COLOR_HEX_RE) ?? [];
    result.rawColors.push(...hexMatches.slice(0, 200));
    return result;
  }

  root.walkAtRules((atRule) => {
    const name = atRule.name.toLowerCase();
    if (name === 'import') {
      const m = atRule.params.match(/(?:url\()?['"]?([^'")\s]+)['"]?\)?/i);
      if (m?.[1]) {
        try {
          const resolved = baseUrl ? new URL(m[1], baseUrl).toString() : m[1];
          importSet.add(resolved);
        } catch {
          // Ignore malformed @import
        }
      }
    } else if (name === 'media') {
      if (/(min-width|max-width)\s*:/i.test(atRule.params)) {
        breakpointSet.add(atRule.params.trim());
      }
      if (/prefers-reduced-motion/i.test(atRule.params)) {
        result.supportsReducedMotion = true;
      }
    } else if (name === 'property') {
      result.hasPropertyRule = true;
    } else if (name === 'keyframes' || name === '-webkit-keyframes') {
      const kfName = atRule.params.trim();
      if (kfName && !keyframeNames.has(kfName)) {
        keyframeNames.add(kfName);
        result.keyframes.push({
          name: kfName,
          cssText: `@keyframes ${kfName} ${atRule.toString().slice(atRule.toString().indexOf('{'))}`.slice(0, 1200),
        });
      }
    } else if (name === 'font-face') {
      const text = atRule.toString();
      let family = '';
      let weight: string | undefined;
      let style: string | undefined;
      let display: string | undefined;
      let firstSrc: string | undefined;

      atRule.walkDecls((decl) => {
        const dp = decl.prop.toLowerCase();
        const dv = decl.value.trim().replace(/^['"]|['"]$/g, '');
        if (dp === 'font-family') family = dv;
        else if (dp === 'font-weight') weight = dv;
        else if (dp === 'font-style') style = dv;
        else if (dp === 'font-display') display = dv;
      });

      let m: RegExpExecArray | null;
      FONT_URL_RE.lastIndex = 0;
      while ((m = FONT_URL_RE.exec(text)) !== null) {
        try {
          const resolved = baseUrl ? new URL(m[1], baseUrl).toString() : m[1];
          fontSet.add(resolved);
          if (!firstSrc) firstSrc = resolved;
        } catch {
          // Ignore invalid font url
        }
      }

      if (family) {
        const isVariable = Boolean(
          (weight && /\d+\s+\d+/.test(weight)) ||
            (firstSrc && /variable|vf\b/i.test(firstSrc)) ||
            /variable/i.test(family)
        );
        const key = `${family}:${weight ?? ''}:${style ?? ''}`;
        if (!seenFontDescriptors.has(key) && result.fontDescriptors.length < 24) {
          seenFontDescriptors.add(key);
          result.fontDescriptors.push({
            family,
            weight,
            style,
            display,
            src: firstSrc,
            isVariable,
          });
        }
      }
    }
  });

  const selectors = new Set<string>();
  root.walkRules((rule) => {
    result.ruleCount += 1;
    if (rule.selector) {
      for (const s of rule.selector.split(',')) {
        const trimmed = s.trim();
        if (trimmed) selectors.add(trimmed);
      }
    }
  });
  result.selectorCount = selectors.size;

  root.walkDecls((decl) => {
    result.declarationCount += 1;
    if (decl.important) {
      result.importantCount += 1;
    }
    const prop = decl.prop.toLowerCase();
    const val = decl.value.trim();

    if (prop.startsWith('--') && val && val.length < 180) {
      const scope = resolveScope(decl);
      (result.cssVariableScopes[scope.key] ??= {})[prop] = val;
      // Flat alias intentionally contains root-scope declarations only,
      // so dark/mobile variables never overwrite the light theme.
      if (scope.kind === 'root') {
        result.cssVariables[prop] = val;
      }
    }

    if (prop === 'animation-timeline' || (prop === 'animation' && /(scroll|view)\(/i.test(val))) {
      result.hasScrollTimeline = true;
    }

    if (prop === 'transition' || prop === 'transition-timing-function' || prop === 'animation-timing-function') {
      const curves = val.match(BEZIER_RE) ?? [];
      for (const curve of curves) {
        result.easings.set(curve, (result.easings.get(curve) ?? 0) + 1);
      }
    }

    if (prop === 'transition' || prop === 'transition-duration' || prop === 'animation-duration') {
      let dm: RegExpExecArray | null;
      DURATION_RE.lastIndex = 0;
      while ((dm = DURATION_RE.exec(val)) !== null) {
        const num = parseFloat(dm[1]);
        const ms = dm[2].toLowerCase() === 's' ? Math.round(num * 1000) : Math.round(num);
        if (ms > 0 && ms <= 10000) {
          result.durationsMs.set(ms, (result.durationsMs.get(ms) ?? 0) + 1);
        }
      }
    }

    if (prop === 'background' || prop === 'background-image') {
      let gm: RegExpExecArray | null;
      GRADIENT_RE.lastIndex = 0;
      while ((gm = GRADIENT_RE.exec(val)) !== null) {
        const type = gm[1].toLowerCase() as 'linear' | 'radial' | 'conic';
        const full = gm[0];
        const stops = full.match(COLOR_HEX_RE) ?? [];
        const existing = result.gradients.get(full);
        if (existing) {
          existing.usageCount += 1;
        } else {
          result.gradients.set(full, {
            value: full,
            type,
            stops,
            usageCount: 1,
          });
        }
      }
    }

    if (
      prop === 'color' ||
      prop === 'background-color' ||
      prop === 'border-color' ||
      prop === 'fill' ||
      prop === 'stroke' ||
      prop.startsWith('--')
    ) {
      const colors = val.match(COLOR_HEX_RE) ?? [];
      if (colors.length > 0 && colors.length <= 8) {
        const scope = resolveScope(decl).key;
        for (const raw of colors) {
          result.rawColors.push(raw);
          result.rawColorEntries.push({
            raw,
            cssProperty: prop.startsWith('--') ? prop : undefined,
            scope,
          });
        }
      }
    }
  });

  result.breakpoints = Array.from(breakpointSet).slice(0, 12);
  result.fontFiles = Array.from(fontSet).slice(0, 24);
  result.importUrls = Array.from(importSet).slice(0, 12);
  return result;
}

export interface StaticDesignRules {
  typeScale: TypographyToken[];
  spacing: SpacingToken[];
  containerMaxWidths: string[];
  radii: RadiusToken[];
  shadows: ShadowToken[];
}

/**
 * Derives observed type, spacing, radius, shadow, and container rules from raw CSS
 * for the static/manual capture path. Returns only values actually declared in CSS —
 * never invented defaults.
 */
export function parseStaticDesignRules(
  cssTexts: Array<{ css: string; base: string }>,
  fontFamily: string,
  sourcePage: string
): StaticDesignRules {
  const typeMap = new Map<string, TypographyToken>();
  const spacingFreq = new Map<number, number>();
  const radiiFreq = new Map<string, { px: number; count: number }>();
  const shadowFreq = new Map<string, number>();
  const containers = new Set<string>();

  const roleForSelector = (selector: string): TypographyToken['role'] | null => {
    const s = selector.trim().toLowerCase();
    if (/^h1\b|headline|display/.test(s)) return 'h1';
    if (/^h2\b/.test(s)) return 'h2';
    if (/^h3\b/.test(s)) return 'h3';
    if (/^h4\b/.test(s)) return 'h4';
    if (/^body\b|^html\b/.test(s)) return 'body';
    if (/^button\b|\.btn\b|\bcta\b/.test(s)) return 'button';
    if (/^code\b|^pre\b/.test(s)) return 'code';
    if (/^small\b|\.caption\b/.test(s)) return 'caption';
    return null;
  };

  for (const { css, base } of cssTexts) {
    let root: postcss.Root;
    try {
      root = postcss.parse(css);
    } catch {
      continue;
    }
    root.walkRules((rule) => {
      const roles = rule.selector
        .split(',')
        .map((s) => roleForSelector(s))
        .filter((r): r is TypographyToken['role'] => r !== null);
      rule.walkDecls((decl) => {
        const prop = decl.prop.toLowerCase();
        const val = decl.value.trim();
        if (prop === 'font-size' && roles.length > 0) {
          const px = val.endsWith('rem') || val.endsWith('em')
            ? Math.round(parseFloat(val) * 16 * 10) / 10
            : parseFloat(val);
          if (Number.isFinite(px) && px > 0 && px <= 240) {
            for (const role of roles) {
              const key = `${role}:${px}`;
              if (!typeMap.has(key)) {
                const entry: TypographyToken = {
                  role,
                  fontFamily,
                  fontSize: `${px}px`,
                  fontSizePx: px,
                  fontWeight: 400,
                  lineHeight: 'normal',
                  letterSpacing: '0',
                  sourcePage,
                  sourcePages: [sourcePage],
                  evidenceKind: 'inferred',
                };
                typeMap.set(key, entry);
              }
              const existing = typeMap.get(key)!;
              rule.walkDecls((d) => {
                if (d.prop.toLowerCase() === 'font-weight') {
                  const w = parseInt(d.value, 10);
                  if (Number.isFinite(w)) existing.fontWeight = w;
                }
                if (d.prop.toLowerCase() === 'line-height') existing.lineHeight = d.value.trim();
                if (d.prop.toLowerCase() === 'letter-spacing') existing.letterSpacing = d.value.trim();
              });
            }
          }
        }
        if (/^--(space|spacing)(-|\d)/i.test(prop)) {
          const px = val.endsWith('rem') ? Math.round(parseFloat(val) * 16) : parseFloat(val);
          if (Number.isFinite(px) && px > 0 && px <= 240) {
            spacingFreq.set(Math.round(px), (spacingFreq.get(Math.round(px)) ?? 0) + 3);
          }
        }
        if (prop === 'padding' || prop.startsWith('padding-') || prop === 'gap' || prop === 'margin' || prop.startsWith('margin-')) {
          for (const token of val.split(/\s+/)) {
            const px = token.endsWith('rem') ? Math.round(parseFloat(token) * 16) : parseFloat(token);
            if (Number.isFinite(px) && px > 0 && px <= 240 && /px|rem|^\d/.test(token)) {
              spacingFreq.set(Math.round(px), (spacingFreq.get(Math.round(px)) ?? 0) + 1);
            }
          }
        }
        if (prop === 'border-radius' || prop.startsWith('border-') && prop.endsWith('radius')) {
          const px = parseFloat(val);
          if (Number.isFinite(px) && px >= 0 && px <= 9999) {
            radiiFreq.set(val, { px, count: (radiiFreq.get(val)?.count ?? 0) + 1 });
          }
        }
        if (prop === 'box-shadow' && val && val !== 'none') {
          shadowFreq.set(val, (shadowFreq.get(val) ?? 0) + 1);
        }
        if (prop === 'max-width') {
          const px = parseFloat(val);
          if (val.endsWith('px') && Number.isFinite(px) && px >= 640 && px <= 1800) {
            containers.add(`${Math.round(px)}px`);
          }
        }
      });
    });
    void base;
  }

  return {
    typeScale: Array.from(typeMap.values()).slice(0, 12),
    spacing: Array.from(spacingFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16)
      .sort((a, b) => a[0] - b[0])
      .map(([px, count], i) => ({
        name: `space-${i + 1}`,
        px,
        rem: `${Math.round((px / 16) * 1000) / 1000}rem`,
        usageCount: count,
        sourcePage,
        sourcePages: [sourcePage],
      })),
    containerMaxWidths: Array.from(containers).slice(0, 5),
    radii: Array.from(radiiFreq.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 6)
      .map(([value, info], i) => ({
        name: i === 0 ? 'radius-sm' : `radius-${i + 1}`,
        value,
        px: info.px,
        usageCount: info.count,
        sourcePage,
        sourcePages: [sourcePage],
      })),
    shadows: Array.from(shadowFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, count], i) => ({
        name: `shadow-${i + 1}`,
        value,
        usageCount: count,
        sourcePage,
        sourcePages: [sourcePage],
      })),
  };
}
