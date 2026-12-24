import * as cheerio from 'cheerio';
import { assertSafePublicDestination, fetchPublicPinned } from './url.js';
import { exceedsHtmlDepthLimit } from './html-guard.js';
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
  maxPages = 4,
  disallowRules: string[] = []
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
    if (!isAllowedByRobots(target.pathname, disallowRules)) continue;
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

/** Extracts Disallow rules for `User-agent: *` from a robots.txt document. */
export function parseRobotsDisallow(robotsTxt: string): string[] {
  const rules: string[] = [];
  let inWildcardGroup = false;
  let inSpecificGroup = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (value === '*') {
        inWildcardGroup = true;
        inSpecificGroup = false;
      } else {
        inSpecificGroup = true;
      }
    } else if (key === 'disallow' && inWildcardGroup && !inSpecificGroup && value) {
      rules.push(value);
    }
  }
  return rules;
}

/** Longest-prefix robots.txt Disallow match (simple glob `*` support). */
export function isAllowedByRobots(pathname: string, disallowRules: string[]): boolean {
  if (!disallowRules.length) return true;
  let longest = -1;
  for (const rule of disallowRules) {
    const pattern = rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    try {
      if (new RegExp(`^${pattern}`).test(pathname) && rule.length > longest) longest = rule.length;
    } catch {
      // ignore malformed rule
    }
  }
  return longest < 0;
}

export type SitemapFetchFn = (url: string) => Promise<string>;

const defaultSitemapFetch: SitemapFetchFn = async (url) => {
  // Manual redirects re-validated per hop + streaming size cap. Sitemap: URLs in
  // robots.txt are attacker-controlled, so a 302 to an internal host must be re-checked.
  const MAX_SITEMAP_BYTES = 2_000_000;
  let currentUrl = url;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetchPublicPinned(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Blocked ambiguous redirect from ${currentUrl}`);
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > MAX_SITEMAP_BYTES) {
      throw new Error('Sitemap response exceeds the size safety cap.');
    }
    if (!res.body) return '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_SITEMAP_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error('Sitemap response exceeds the size safety cap.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  }
  throw new Error('Too many redirects while fetching sitemap.');
};

function scoreDiscoveredUrl(pathname: string, linkText = ''): number {
  let score = 10;
  for (const rule of PRIORITY_PAGE_PATTERNS) {
    if (rule.re.test(pathname)) score = Math.max(score, rule.weight);
  }
  if (linkText && /pricing|features|product|about|customers|blog/i.test(linkText)) score += 20;
  return score;
}

/**
 * Discovers high-value same-origin pages from robots.txt + sitemap.xml / sitemapindex.
 * Every fetch is SSRF-guarded; failures are best-effort and never abort extraction.
 */
export async function discoverPagesFromSitemap(
  baseUrl: URL,
  maxPages = 4,
  fetchText: SitemapFetchFn = defaultSitemapFetch
): Promise<string[]> {
  if (maxPages <= 0) return [];
  const sitemapUrls = new Set<string>();
  let disallowRules: string[] = [];
  try {
    const robots = await fetchText(`${baseUrl.origin}/robots.txt`);
    disallowRules = parseRobotsDisallow(robots);
    for (const line of robots.split(/\r?\n/)) {
      const m = line.match(/^\s*Sitemap:\s*(\S+)/i);
      if (m?.[1]) sitemapUrls.add(m[1].trim());
    }
  } catch {
    // robots.txt is optional
  }
  sitemapUrls.add(`${baseUrl.origin}/sitemap.xml`);
  sitemapUrls.add(`${baseUrl.origin}/sitemap_index.xml`);

  const candidates = new Map<string, number>();
  const visitedSitemaps = new Set<string>();
  const queue = Array.from(sitemapUrls);

  while (queue.length > 0 && visitedSitemaps.size < 6) {
    const sitemapUrl = queue.shift()!;
    if (visitedSitemaps.has(sitemapUrl)) continue;
    visitedSitemaps.add(sitemapUrl);
    let xml: string;
    try {
      xml = await fetchText(sitemapUrl);
    } catch {
      continue;
    }
    // Pathologically nested XML must not reach the parser (stack/CPU exhaustion).
    if (exceedsHtmlDepthLimit(xml)) continue;
    const $ = cheerio.load(xml, { xmlMode: true });
    const locs = $('loc')
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);

    // sitemapindex references
    if (/<sitemapindex\b/i.test(xml) || /<sitemap\b/i.test(xml)) {
      for (const loc of locs.slice(0, 4)) {
        try {
          const resolved = new URL(loc, sitemapUrl);
          if (resolved.origin === baseUrl.origin && !visitedSitemaps.has(resolved.toString())) {
            queue.push(resolved.toString());
          }
        } catch {
          // ignore malformed loc
        }
      }
      continue;
    }

    for (const loc of locs) {
      let target: URL;
      try {
        target = new URL(loc, sitemapUrl);
      } catch {
        continue;
      }
      if (target.origin !== baseUrl.origin) continue;
      target.hash = '';
      const normalized = target.toString();
      if (normalized === baseUrl.toString() || normalized === `${baseUrl.origin}/`) continue;
      if (SKIP_PAGE_RE.test(target.pathname)) continue;
      if (!isAllowedByRobots(target.pathname, disallowRules)) continue;
      if (target.pathname.split('/').filter(Boolean).length > 3) continue;
      const score = scoreDiscoveredUrl(target.pathname);
      if (score > (candidates.get(normalized) ?? 0)) candidates.set(normalized, score);
    }
    if (candidates.size >= maxPages * 4) break;
  }

  return Array.from(candidates.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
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
