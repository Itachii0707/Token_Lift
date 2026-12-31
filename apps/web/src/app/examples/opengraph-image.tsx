import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/components/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = 'Example Design System Specs';

export default function Image() {
  return renderOgImage('Example Design System Specs', 'TOKENLIFT EXAMPLES');
}
