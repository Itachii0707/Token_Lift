/**
 * Single source of truth for SEO/canonical URLs.
 *
 * Current production host: https://tokenlift-lac.vercel.app — set
 * NEXT_PUBLIC_APP_URL to it in Vercel (Production). When a custom domain
 * (e.g. tokenlift.dev) is connected later, change only that env var and
 * redeploy; no code change needed.
 *
 * Fallback order matters: VERCEL_PROJECT_PRODUCTION_URL is the stable
 * production alias, whereas VERCEL_URL is unique per deployment (every
 * preview would otherwise canonicalize to itself and split signals).
 */
const SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : 'http://localhost:3000');

export const SITE_ORIGIN = SITE_URL.replace(/\/$/, '');
export const SITE_NAME = 'Tokenlift';

/** Primary title — leads with the highest-intent query, stays under ~60 chars. */
export const SITE_TITLE = 'Extract Design Tokens From Any Website | Tokenlift';

/** Kept ≤155 chars so search engines rarely truncate it. */
export const SITE_DESCRIPTION =
  'Turn any website into design tokens, design.md, Tailwind v4 and shadcn/ui themes. Inspect colors, typography, spacing and motion, with a WCAG contrast audit.';

/**
 * Indexable example specs. These are the programmatic-SEO surface:
 * "{Site} design tokens / color palette / typography" long-tail queries.
 * The ext_demo_* aliases of the same presets canonicalize to these.
 */
export const PRESET_EXAMPLE_IDS = ['preset-linear', 'preset-stripe', 'preset-apple'] as const;

/** Homepage structured data (FAQPage lives in sections/faq.tsx). No ratings — none are claimed. */
export const homepageJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: `${SITE_ORIGIN}/`,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: 'en',
      publisher: { '@id': `${SITE_ORIGIN}/#org` },
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#org`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
      logo: `${SITE_ORIGIN}/icon.svg`,
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_ORIGIN}/#software`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
      description: SITE_DESCRIPTION,
      applicationCategory: 'DesignApplication',
      applicationSubCategory: 'Design token extractor',
      operatingSystem: 'Web',
      browserRequirements: 'Requires JavaScript',
      isAccessibleForFree: true,
      license: 'https://opensource.org/licenses/MIT',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: { '@id': `${SITE_ORIGIN}/#org` },
      featureList: [
        'OKLCH color palette extraction',
        'Typography scale & spacing extraction',
        'WCAG 2.2 AA/AAA contrast audit',
        'Motion & easing-curve audit',
        'Exports: design.md, W3C DTCG tokens, Tailwind v4, shadcn/ui, Style Dictionary',
        'Scheduled re-scans & design-drift detection in CI',
      ],
    },
  ],
};
