import type { MetadataRoute } from 'next';
import { PRESET_EXAMPLE_IDS, SITE_ORIGIN } from '@/lib/site';
import { GUIDE_SLUGS } from '@/lib/guides';
import { SEO_PAGE_SLUGS } from '@/lib/seo-pages';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_ORIGIN}/` },
    ...SEO_PAGE_SLUGS.map((slug) => ({ url: `${SITE_ORIGIN}/${slug}` })),
    { url: `${SITE_ORIGIN}/examples` },
    { url: `${SITE_ORIGIN}/guides` },
    ...GUIDE_SLUGS.map((slug) => ({ url: `${SITE_ORIGIN}/${slug}` })),
    // Programmatic long-tail examples: "{Site} design tokens / palette / typography".
    ...PRESET_EXAMPLE_IDS.map((id) => ({
      url: `${SITE_ORIGIN}/s/${id}`,
    })),
    { url: `${SITE_ORIGIN}/privacy` },
    { url: `${SITE_ORIGIN}/terms` },
  ];
}
