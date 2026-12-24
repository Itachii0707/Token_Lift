import * as cheerio from 'cheerio';
import { exceedsHtmlDepthLimit } from './html-guard.js';
import type { ColorToken } from './types.js';

export interface BrandIdentity {
  logoUrl?: string;
  logoFormat?: 'svg' | 'png' | 'webp' | 'jpg';
  logoScore: number;
  logoReason?: string;
  faviconUrl?: string;
  appleTouchIconUrl?: string;
  ogImageUrl?: string;
  manifestUrl?: string;
  iconUrls: string[];
  darkModeLogoUrl?: string;
}

interface LogoCandidate {
  url: string;
  format: BrandIdentity['logoFormat'];
  score: number;
  reason: string;
  inlineSvg?: string;
}

function resolveUrl(raw: string, baseUrl: string): string | null {
  try {
    const parsed = new URL(raw, baseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && !parsed.protocol.startsWith('data:')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function formatFromUrl(url: string): BrandIdentity['logoFormat'] {
  if (/\.svg(\?|$)/i.test(url) || url.startsWith('data:image/svg+xml')) return 'svg';
  if (/\.webp(\?|$)/i.test(url)) return 'webp';
  if (/\.jpe?g(\?|$)/i.test(url)) return 'jpg';
  return 'png';
}

/**
 * Detects semantic logo and brand icon assets from rendered HTML using context,
 * resolution, and accent-color agreement. Never copies or rehosts asset bytes.
 */
export function extractBrandIdentity(
  html: string,
  baseUrl: string,
  colors: ColorToken[] = []
): BrandIdentity {
  if (!html) return { logoScore: 0, iconUrls: [] };
  if (exceedsHtmlDepthLimit(html)) return { logoScore: 0, iconUrls: [] };
  const $ = cheerio.load(html);
  const candidates: LogoCandidate[] = [];
  const accent = colors.find((c) => c.role === 'accent-primary')?.hex?.toLowerCase();
  const iconUrls = new Set<string>();

  const addCandidate = (
    rawUrl: string,
    score: number,
    reason: string,
    inlineSvg?: string,
    explicitFormat?: BrandIdentity['logoFormat']
  ) => {
    const url = resolveUrl(rawUrl, baseUrl);
    if (!url) return;
    let finalScore = score;
    const format = explicitFormat ?? formatFromUrl(url);
    if (format === 'svg') finalScore += 3;
    if (accent && inlineSvg && inlineSvg.toLowerCase().includes(accent.replace('#', ''))) {
      finalScore += 4;
    }
    candidates.push({ url, format, score: finalScore, reason, inlineSvg });
  };

  $('header svg, [role="banner"] svg, nav > a > svg').each((_, el) => {
    const svg = $.html(el);
    if (!svg || svg.length > 20_000) return;
    addCandidate(`${baseUrl}#inline-header-logo`, 10, 'Inline SVG inside site header', svg, 'svg');
  });

  $('img').each((_, el) => {
    const src = $(el).attr('src');
    const alt = ($(el).attr('alt') || '').toLowerCase();
    const cls = ($(el).attr('class') || '').toLowerCase();
    const w = parseFloat($(el).attr('width') || '0');
    const h = parseFloat($(el).attr('height') || '0');
    if (!src) return;
    if (/logo|brand|mark/.test(`${alt} ${cls} ${src}`)) {
      let score = $(el).closest('header, [role="banner"], nav').length ? 10 : 6;
      if (/logo/.test(alt)) score += 2;
      if (w >= 100 || h >= 40) score += 2;
      addCandidate(src, score, 'Logo image with brand context');
    }
  });

  const ogImage = $('meta[property="og:image"], meta[name="twitter:image"]').first().attr('content');
  if (ogImage) addCandidate(ogImage, 5, 'Open Graph / social brand image');

  const favicon =
    $('link[rel~="icon"]').last().attr('href') ||
    $('link[rel="shortcut icon"]').attr('href');
  const appleTouch = $('link[rel="apple-touch-icon"]').attr('href');
  const manifest = $('link[rel="manifest"]').attr('href');

  if (favicon) {
    const url = resolveUrl(favicon, baseUrl);
    if (url) candidates.push({ url, format: formatFromUrl(url), score: 3, reason: 'Favicon' });
  }
  if (appleTouch) {
    const url = resolveUrl(appleTouch, baseUrl);
    if (url) {
      iconUrls.add(url);
      candidates.push({ url, format: 'png', score: 4, reason: 'Apple touch icon (high resolution)' });
    }
  }
  $('link[rel~="icon"], link[rel="apple-touch-icon"]').each((_, el) => {
    const url = resolveUrl($(el).attr('href') || '', baseUrl);
    if (url) iconUrls.add(url);
  });

  candidates.sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));
  const best = candidates[0];

  return {
    ...(best ? { logoUrl: best.url.startsWith('data:') ? undefined : best.url, logoFormat: best.format, logoScore: best.score, logoReason: best.reason } : { logoScore: 0 }),
    ...(favicon ? { faviconUrl: resolveUrl(favicon, baseUrl) ?? undefined } : {}),
    ...(appleTouch ? { appleTouchIconUrl: resolveUrl(appleTouch, baseUrl) ?? undefined } : {}),
    ...(ogImage ? { ogImageUrl: resolveUrl(ogImage, baseUrl) ?? undefined } : {}),
    ...(manifest ? { manifestUrl: resolveUrl(manifest, baseUrl) ?? undefined } : {}),
    iconUrls: Array.from(iconUrls).slice(0, 12),
  };
}
