import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // API, workspace-scoped, and per-extraction internals must never be indexed.
        // Deliberately NOT disallowed: /login (noindex in its layout metadata —
        // blocking the crawl would hide that directive) and /s/ (public share
        // pages; non-public shares self-noindex via generateMetadata, while
        // preset examples are indexable long-tail pages).
        disallow: ['/api/', '/dashboard', '/extractions/', '/welcome', '/compare'],
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}
