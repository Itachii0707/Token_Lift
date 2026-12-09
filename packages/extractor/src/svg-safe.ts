const STRIP_BLOCKS_RE =
  /<(script|foreignobject|iframe|object|embed|applet|style|animate|animatetransform|animatemotion|set|use|handler|listener|base|link|meta)\b[\s\S]*?<\/\1>/gi;
const STRIP_SELF_CLOSING_RE =
  /<(script|foreignobject|iframe|object|embed|applet|style|animate|animatetransform|animatemotion|set|use|handler|listener|base|link|meta)\b[^>]*\/?>/gi;
const STRIP_EVENT_ATTRS_RE = /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const STRIP_DANGEROUS_HREF_RE =
  /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const STRIP_STYLE_DANGEROUS_RE =
  /\s+style\s*=\s*(?:"[^"]*(?:url\s*\(|expression\s*\(|javascript:|vbscript:)[^"]*"|'[^']*(?:url\s*\(|expression\s*\(|javascript:|vbscript:)[^']*')/gi;

/**
 * Sanitizes an SVG color/fill attribute so it cannot break out of attribute quotes.
 */
export function sanitizeSvgColorAttr(raw: string | undefined | null, fallback = 'currentColor'): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  if (/^(currentColor|none|transparent|inherit|[a-z]{3,24})$/i.test(trimmed)) return trimmed;
  if (/^(rgb|rgba|hsl|hsla|oklch)\([0-9.,%\s/-]{3,48}\)$/i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Sanitizes inline SVG markup in both Node and Browser contexts before DOM insertion.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = (rawSvg ?? '').trim();
  if (!trimmed || !/^<svg[\s>]/i.test(trimmed)) return '';

  let clean = trimmed
    .replace(STRIP_BLOCKS_RE, '')
    .replace(STRIP_SELF_CLOSING_RE, '')
    .replace(STRIP_EVENT_ATTRS_RE, '')
    .replace(STRIP_DANGEROUS_HREF_RE, '')
    .replace(STRIP_STYLE_DANGEROUS_RE, '');

  if (/<script|javascript:|vbscript:|data:text\/html|on[a-z]+\s*=/i.test(clean)) {
    return '';
  }

  return clean;
}

/**
 * Converts sanitized SVG markup into React-ready JSX (camelCase SVG props + className).
 */
export function toReactSvg(rawSvg: string): string {
  const safe = sanitizeSvgMarkup(rawSvg);
  if (!safe) return '';
  return safe
    .replace(/\sclass=/g, ' className=')
    .replace(/\sstroke-width=/g, ' strokeWidth=')
    .replace(/\sstroke-linecap=/g, ' strokeLinecap=')
    .replace(/\sstroke-linejoin=/g, ' strokeLinejoin=')
    .replace(/\sstroke-dasharray=/g, ' strokeDasharray=')
    .replace(/\sstroke-dashoffset=/g, ' strokeDashoffset=')
    .replace(/\sstroke-opacity=/g, ' strokeOpacity=')
    .replace(/\sfill-rule=/g, ' fillRule=')
    .replace(/\sclip-rule=/g, ' clipRule=')
    .replace(/\sclip-path=/g, ' clipPath=')
    .replace(/\sfill-opacity=/g, ' fillOpacity=')
    .replace(/\sstop-color=/g, ' stopColor=')
    .replace(/\sstop-opacity=/g, ' stopOpacity=');
}
