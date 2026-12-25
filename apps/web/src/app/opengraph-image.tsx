import { ImageResponse } from 'next/og';

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default function OpenGraphImage() {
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
            alignItems: 'center',
            gap: '16px',
            fontFamily: 'monospace',
            fontSize: '20px',
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: '#b83c0c',
          }}
        >
          <span>TOKENLIFT SPEC ENGINE</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '920px' }}>
          <div style={{ fontSize: '74px', lineHeight: 1.02, letterSpacing: '-0.02em' }}>
            Reverse-engineer any live website into design.md
          </div>
          <div style={{ fontSize: '26px', lineHeight: 1.4, fontFamily: 'sans-serif', color: '#57534e' }}>
            OKLCH palettes · Typography scales · Scroll &amp; WAAPI telemetry · Tailwind v4 · Developer exports
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(27, 25, 23, 0.16)',
            paddingTop: '24px',
            fontFamily: 'monospace',
            fontSize: '20px',
            color: '#57534e',
          }}
        >
          <span>WCAG 2.2 AA · W3C DTCG · SSRF Guarded</span>
          <span style={{ color: '#b83c0c' }}>tokenlift.dev</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
