import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/components/seo/og-image';
import { SEO_PAGES } from '@/lib/seo-pages';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = SEO_PAGES.wcagAudit.title;

export default function Image() {
  const page = SEO_PAGES.wcagAudit;
  return renderOgImage(page.title, page.eyebrow.toUpperCase());
}
