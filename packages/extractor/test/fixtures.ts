/**
 * Deterministic HTML/CSS fixtures for extraction accuracy invariants.
 * Every expected value is derivable from the fixture itself — no live sites required.
 */
export const CSS_VARS_FIXTURE = {
  url: 'https://fixture.tokenlift.test/',
  html: `<!doctype html><html lang="en"><head><title>Tokenlift Fixture Studio</title>
    <style>
      :root {
        --paper: #f9f6f1;
        --ink: #130e0b;
        --brand: #f25820;
        --line: rgba(19, 14, 11, 0.14);
        --space-2: 8px;
        --space-4: 16px;
        --space-8: 32px;
      }
      body { margin: 0; background: var(--paper); color: var(--ink); font-family: Georgia, serif; font-size: 16px; line-height: 1.5; }
      .brand-mark svg { fill: var(--brand); }
      header { position: sticky; top: 0; background: #ffffff; border-bottom: 1px solid var(--line); padding: 16px 24px; }
      h1 { font-size: 48px; font-weight: 700; line-height: 1.05; letter-spacing: -0.02em; }
      h2 { font-size: 28px; font-weight: 600; line-height: 1.2; }
      p { font-size: 16px; }
      .cta { background: var(--brand); color: #ffffff; padding: 12px 24px; border-radius: 4px; transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1); }
      .cta:hover { background: #c2410c; }
      .cta:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
      .card { padding: 24px; gap: 16px; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,0.08); }
      @media (min-width: 768px) { :root { --space-16: 64px; } h1 { font-size: 64px; } }
      @media (prefers-color-scheme: dark) {
        :root { --paper: #13111c; --ink: #f7f7f8; }
      }
    </style></head><body>
      <header><div class="brand-mark"><svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg></div></header>
      <main><section><h1>Measured design tokens</h1><h2>Section heading</h2>
        <p>Body copy on the paper surface.</p>
        <button class="cta">Start extraction</button>
        <div class="card"><p>Card content</p></div>
      </section></main>
    </body></html>`,
  css: '',
};

/** Large unused framework stylesheet + a small set of actually applied rules. */
export const UTILITY_BLOAT_FIXTURE = {
  url: 'https://fixture.tokenlift.test/bloat',
  html: `<!doctype html><html><head><title>Bloat Fixture</title>
    <style>${Array.from({ length: 60 }, (_, i) => `.unused-${i} { color: #${(0x100000 + i * 0x030305).toString(16).padStart(6, '0')}; background: #${(0xe00000 + i * 0x010101).toString(16).padStart(6, '0')}; padding: ${i + 3}px; }`).join('\n')}
    :root { --brand: #0f766e; --paper: #ffffff; }
    body { background: var(--paper); color: #0f172a; font-size: 16px; }
    h1 { font-size: 40px; color: #0f766e; }
    .btn { background: #0f766e; color: #ffffff; padding: 8px 16px; }
    </style></head><body><h1>Used only</h1><button class="btn">Go</button></body></html>`,
  css: '',
};

export const ALPHA_OVERLAP_FIXTURE = {
  url: 'https://fixture.tokenlift.test/alpha',
  html: `<!doctype html><html><head><title>Alpha Fixture</title>
    <style>
      body { background: #f9f6f1; color: #130e0b; }
      .overlay { background: rgba(19, 14, 11, 0.14); opacity: 0.9; padding: 24px; }
      .card { background: rgba(255, 255, 255, 0.72); padding: 16px; }
      .ink { color: rgba(19, 14, 11, 0.87); }
    </style></head><body>
      <div class="overlay"><div class="card"><p class="ink">Composite contrast text</p></div></div>
    </body></html>`,
  css: '',
};

export const GRADIENT_DARK_FIXTURE = {
  url: 'https://fixture.tokenlift.test/gradient',
  html: `<!doctype html><html><head><title>Gradient Fixture</title>
    <style>
      body { background: #0b0f19; color: #f8fafc; }
      .hero { background-image: linear-gradient(135deg, #0b0f19, #1e293b); padding: 48px; }
      .muted { color: #64748b; }
      .accent { background: #2563eb; color: #ffffff; }
    </style></head><body>
      <section class="hero"><h1>Gradient heading</h1><p class="muted">Low contrast copy</p><button class="accent">Act</button></section>
    </body></html>`,
  css: '',
};

export const MULTI_PAGE_DRIFT_FIXTURE = {
  home: {
    url: 'https://fixture.tokenlift.test/',
    html: `<!doctype html><html><head><title>Drift Home</title><style>
      :root { --brand: #2563eb; --paper: #ffffff; }
      body { background: var(--paper); color: #0f172a; }
      h1 { font-size: 48px; }
      .cta { background: var(--brand); color: #ffffff; padding: 12px 24px; }
    </style></head><body><h1>Home</h1><a class="cta" href="/pricing">Pricing</a></body></html>`,
  },
  pricing: {
    url: 'https://fixture.tokenlift.test/pricing',
    html: `<!doctype html><html><head><title>Drift Pricing</title><style>
      :root { --brand: #f25820; --paper: #ffffff; }
      body { background: var(--paper); color: #0f172a; }
      h1 { font-size: 36px; }
      .cta { background: var(--brand); color: #ffffff; padding: 12px 24px; }
    </style></head><body><h1>Pricing</h1><button class="cta">Buy</button></body></html>`,
  },
};

export const MODERN_CSS_FIXTURE = {
  url: 'https://fixture.tokenlift.test/modern',
  html: `<!doctype html><html><head><title>Modern CSS</title>
    <style>
      @property --angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
      @layer base, components;
      @layer base {
        :root { --surface: oklch(0.98 0.008 85); --signal: oklch(0.62 0.2 35); }
        body { background: var(--surface); color: color-mix(in oklch, #130e0b 90%, transparent); }
      }
      @layer components {
        .pill { background: var(--signal); color: lab(99% 0 0); border-radius: 9999px; }
      }
    </style></head><body><div class="pill">Signal</div></body></html>`,
  css: '',
};
