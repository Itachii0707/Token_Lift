export interface GuideContent {
  /** Full route path, used for canonical URLs and the sitemap. */
  slug: string;
  title: string;
  description: string;
  eyebrow: string;
  /** One-line summary for the /guides index. */
  summary: string;
}

export const GUIDES: GuideContent[] = [
  {
    slug: 'guides/tailwind-v4-theme',
    title: 'Export and Apply a Tailwind v4 Theme from a Website',
    description:
      'Run the Tokenlift CLI to export a website’s observed colors and radii as a Tailwind v4 @theme, then apply theme.css in your own project.',
    eyebrow: 'Tailwind v4 theme guide',
    summary:
      'Extract a site with the CLI, then drop the generated @theme into your Tailwind v4 stylesheet.',
  },
  {
    slug: 'guides/design-drift-ci',
    title: 'Configure the Tokenlift Design Drift CI Gate',
    description:
      'Pin a design-token baseline, run the drift gate locally or with the bundled GitHub Action, and fail builds when drift exceeds your threshold.',
    eyebrow: 'Design drift CI guide',
    summary:
      'Create a baseline, wire the GitHub Action, and tune max-drift and off-token thresholds.',
  },
  {
    slug: 'guides/wcag-contrast-audit',
    title: 'WCAG Contrast Audit: Measured vs Estimated Pairs',
    description:
      'Learn how Tokenlift builds measured pairs from rendered DOM samples, when pairs are estimated role pairs, and how to read the audit summary.',
    eyebrow: 'WCAG audit guide',
    summary:
      'What measured and estimated pairs mean, the thresholds used, and how to act on failures.',
  },
];

export const GUIDE_SLUGS = GUIDES.map((guide) => guide.slug);
