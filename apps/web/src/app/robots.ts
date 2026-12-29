import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // API, workspace-scoped, and per-extraction internals must never be indexed.
        // Deliberately NOT disallowed: /login and /s/. Crawlers must be able to
        // see the noindex directive on user-created shares; curated preset
        // examples remain indexable long-tail pages.
        disallow: ['/api/', '/dashboard', '/extractions/', '/welcome', '/compare'],
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}
