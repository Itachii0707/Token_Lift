import type { MetadataRoute } from 'next';
import { PRESET_EXAMPLE_IDS, SITE_ORIGIN } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_ORIGIN}/`, lastModified: now, changeFrequency: 'monthly', priority: 1 },
    // Programmatic long-tail examples: "{Site} design tokens / palette / typography".
    ...PRESET_EXAMPLE_IDS.map((id) => ({
      url: `${SITE_ORIGIN}/s/${id}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
    { url: `${SITE_ORIGIN}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_ORIGIN}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
