import type { PageType } from './types.js';

const BOT_WALL_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /attention required!\s*\|\s*cloudflare/i, reason: 'Blocked by Cloudflare security challenge.' },
  { re: /cf-browser-verification|cf_chl_opt|challenge-platform/i, reason: 'Blocked by Cloudflare bot protection.' },
  { re: /just a moment\.\.\./i, reason: 'Blocked by anti-bot verification wall.' },
  { re: /access denied|you have been blocked/i, reason: 'Site returned an access denied page.' },
  { re: /pardon our interruption|verify you are human/i, reason: 'Blocked by a CAPTCHA or human verification check.' },
];

const PRIORITY_PAGE_PATTERNS: Array<{ re: RegExp; weight: number }> = [
  { re: /\/pricing\b/i, weight: 100 },
  { re: /\/features\b/i, weight: 90 },
  { re: /\/product\b/i, weight: 85 },
  { re: /\/solutions\b/i, weight: 75 },
  { re: /\/about\b/i, weight: 65 },
  { re: /\/customers\b/i, weight: 60 },
  { re: /\/blog\b/i, weight: 50 },
  { re: /\/docs\b/i, weight: 40 },
];

const SKIP_PAGE_RE =
  /\/(login|signin|sign-in|signup|sign-up|register|auth|oauth|logout|cart|checkout|privacy|terms|legal|cookies|policy|status|feed|wp-admin|api)\b|\.(pdf|zip|png|jpg|jpeg|webp|svg|xml|json)$/i;

/**
 * Detects whether a response looks like an anti-bot or CAPTCHA wall.
 */
export function detectBotWall(html: string, title: string, statusCode: number): string | null {
  if (statusCode === 403 || statusCode === 429) {
    for (const { re, reason } of BOT_WALL_PATTERNS) {
      if (re.test(html) || re.test(title)) return reason;
    }
    return `Site denied automated access (HTTP ${statusCode}).`;
  }

  for (const { re, reason } of BOT_WALL_PATTERNS) {
    if (re.test(title) || (html.length < 30_000 && re.test(html))) {
      return reason;
    }
  }
  return null;
}

/**
 * Heuristic to detect empty client-rendered SPA shells before JS hydration.
 */
export function detectJsShell(html: string): boolean {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return stripped.length < 180 && /<div id=["'](root|app|__next|__nuxt)["']/i.test(html);
}

/**
 * Selects up to `maxPages` high-value same-origin inner pages (pricing, features, product, etc.),
 * skipping auth, legal, and binary asset links.
 */
export function pickInnerPages(
  baseUrl: URL,
  links: Array<{ href: string; text?: string }>,
  maxPages = 4
): string[] {
  const scored = new Map<string, number>();

  for (const link of links) {
    if (!link.href || link.href.startsWith('#') || link.href.startsWith('mailto:') || link.href.startsWith('tel:')) {
      continue;
    }

    let target: URL;
    try {
      target = new URL(link.href, baseUrl);
    } catch {
      continue;
    }

    if (target.origin !== baseUrl.origin) continue;
    target.hash = '';
    const normalized = target.toString();

    if (normalized === baseUrl.toString() || normalized === `${baseUrl.origin}/`) continue;
    if (SKIP_PAGE_RE.test(target.pathname)) continue;
    if (target.pathname.split('/').filter(Boolean).length > 3) continue;

    let score = 10;
    for (const rule of PRIORITY_PAGE_PATTERNS) {
      if (rule.re.test(target.pathname)) {
        score = Math.max(score, rule.weight);
      }
    }
    if (link.text && /pricing|features|product|about|customers|blog/i.test(link.text)) {
      score += 20;
    }

    const prev = scored.get(normalized) ?? 0;
    if (score > prev) {
      scored.set(normalized, score);
    }
  }

  return Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxPages)
    .map(([url]) => url);
}

/**
 * Classifies a URL / page by path structure and content semantics into a standardized PageType.
 */
export function classifyPageType(url: string, title = '', html = ''): PageType {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();

    if (path === '/' || path === '') {
      return 'homepage';
    }
    if (/\/pricing\b/i.test(path) || /pricing|plans|billing/i.test(title)) {
      return 'pricing';
    }
    if (/\/features\b|\/features\//i.test(path) || /features/i.test(title)) {
      return 'features';
    }
    if (/\/product\b|\/product\//i.test(path) || /product/i.test(title)) {
      return 'product';
    }
    if (/\/about\b|\/team\b|\/company\b/i.test(path) || /about us|about/i.test(title)) {
      return 'about';
    }
    if (/\/blog\b|\/news\b|\/posts\b/i.test(path) || /blog/i.test(title)) {
      return 'blog';
    }
    if (/\/docs\b|\/documentation\b|\/api-docs\b/i.test(path) || /documentation|docs/i.test(title)) {
      return 'docs';
    }
    if (/\/contact\b|\/support\b/i.test(path) || /contact/i.test(title)) {
      return 'contact';
    }
    if (html && (/<form/i.test(html) || /<h1/i.test(html)) && /cta|get started|sign up|join/i.test(html)) {
      return 'landing';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
