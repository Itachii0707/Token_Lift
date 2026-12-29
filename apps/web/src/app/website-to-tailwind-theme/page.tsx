import type { Metadata } from 'next';
import { SolutionPage, solutionMetadata } from '@/components/seo/solution-page';
import { SEO_PAGES } from '@/lib/seo-pages';

const content = SEO_PAGES.tailwindTheme;
export const metadata: Metadata = solutionMetadata(content);

export default function WebsiteToTailwindThemePage() {
  return <SolutionPage content={content} />;
}
