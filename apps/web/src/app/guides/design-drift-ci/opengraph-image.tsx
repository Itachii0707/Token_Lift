import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/components/seo/og-image';
import { GUIDES } from '@/lib/guides';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = GUIDES[1].title;

export default function Image() {
  const guide = GUIDES[1];
  return renderOgImage(guide.title, guide.eyebrow.toUpperCase());
}
