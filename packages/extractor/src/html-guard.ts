/**
 * Cheap pre-parse depth guard for attacker-controlled HTML/XML.
 *
 * Cheerio's parser can be exhausted by pathologically nested documents
 * (thousands of open tags). Scanning tag tokens first lets callers bail out
 * before handing hostile markup to the parser. Legitimate pages nest well
 * under a few hundred levels; the default limit (512) is generous headroom.
 */

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

export const MAX_HTML_DEPTH = 512;

const TAG_TOKEN_RE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!doctype[^>]*>|<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gi;

/** Returns the maximum element nesting depth found in the markup (best-effort scan). */
export function maxHtmlDepth(html: string): number {
  let depth = 0;
  let max = 0;
  TAG_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_TOKEN_RE.exec(html)) !== null) {
    const token = match[0];
    if (token.startsWith('<!--') || token.startsWith('<![CDATA[') || token.startsWith('<?') || /^<!doctype/i.test(token)) {
      continue;
    }
    const tagName = match[1]?.toLowerCase();
    if (!tagName) continue;
    const isClosing = token.startsWith('</');
    const isSelfClosing = match[3] === '/' || VOID_ELEMENTS.has(tagName);
    if (isClosing) {
      depth = Math.max(0, depth - 1);
    } else if (!isSelfClosing) {
      depth += 1;
      if (depth > max) max = depth;
    }
  }
  return max;
}

export function exceedsHtmlDepthLimit(html: string, limit: number = MAX_HTML_DEPTH): boolean {
  return maxHtmlDepth(html) > limit;
}
