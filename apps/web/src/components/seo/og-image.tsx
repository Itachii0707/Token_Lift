import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = 'image/png';

/**
 * Shared social-card renderer for landing/guide segments. Visual language
 * mirrors the root opengraph-image (warm paper, ink, single terracotta accent).
 */
export function renderOgImage(title: string, eyebrow = 'TOKENLIFT') {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          backgroundColor: '#f8f5ef',
          color: '#1b1917',
          fontFamily: 'serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'monospace',
            fontSize: '20px',
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: '#b83c0c',
          }}
        >
          <span>{eyebrow}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: '980px' }}>
          <div
            style={{
              fontSize: title.length > 48 ? '56px' : '68px',
              lineHeight: 1.08,
              letterSpacing: '-0.02em',
            }}
          >
            {title}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: 'monospace',
            fontSize: '20px',
            color: '#57534e',
            borderTop: '1px solid rgba(27, 25, 23, 0.16)',
            paddingTop: '24px',
          }}
        >
          <span>Tokenlift — Design &amp; Motion Spec Engine</span>
          <span style={{ color: '#b83c0c' }}>tokenlift-lac.vercel.app</span>
        </div>
      </div>
    ),
    { ...OG_SIZE }
  );
}
