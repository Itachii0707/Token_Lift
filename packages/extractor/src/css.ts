import postcss from 'postcss';
import type { FontFaceDescriptor, GradientToken, KeyframeToken } from './types.js';

export interface ParsedCssBundle {
  cssVariables: Record<string, string>;
  breakpoints: string[];
  keyframes: KeyframeToken[];
  easings: Map<string, number>;
  durationsMs: Map<number, number>;
  gradients: Map<string, GradientToken>;
  fontFiles: string[];
  fontDescriptors: FontFaceDescriptor[];
  importUrls: string[];
  rawColors: string[];
  hasPropertyRule: boolean;
  hasScrollTimeline: boolean;
  supportsReducedMotion: boolean;
  ruleCount: number;
  declarationCount: number;
  importantCount: number;
  selectorCount: number;
}

const GRADIENT_RE = /(linear|radial|conic)-gradient\(([^;{}]+)\)/gi;
const BEZIER_RE = /cubic-bezier\([^)]+\)|ease-in-out|ease-out|ease-in|linear/gi;
const DURATION_RE = /(\d+(?:\.\d+)?)(ms|s)\b/gi;
const COLOR_HEX_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)|oklch\([^)]+\)/gi;
const FONT_URL_RE = /url\(['"]?([^'")]+?\.(?:woff2|woff|ttf|otf))(?:\?[^'")]+)?['"]?\)/gi;

/**
 * Parses raw CSS text using PostCSS to extract variables, breakpoints, keyframes,
 * motion curves, gradients, font URLs/@font-face descriptors, scroll-timelines, and @import references safely.
 */
export function parseCssText(cssText: string, baseUrl?: string): ParsedCssBundle {
  const result: ParsedCssBundle = {
    cssVariables: {},
    breakpoints: [],
    keyframes: [],
    easings: new Map(),
    durationsMs: new Map(),
    gradients: new Map(),
    fontFiles: [],
    fontDescriptors: [],
    importUrls: [],
    rawColors: [],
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
      result.cssVariables[prop] = val;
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
      prop === 'stroke'
    ) {
      const colors = val.match(COLOR_HEX_RE) ?? [];
      result.rawColors.push(...colors);
    }
  });

  result.breakpoints = Array.from(breakpointSet).slice(0, 12);
  result.fontFiles = Array.from(fontSet).slice(0, 24);
  result.importUrls = Array.from(importSet).slice(0, 12);
  return result;
}
