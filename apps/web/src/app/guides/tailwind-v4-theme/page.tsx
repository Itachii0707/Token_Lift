import type { Metadata } from 'next';
import { CodeBlock, GuideLayout, guideMetadata } from '@/components/seo/guide-page';
import { GUIDES } from '@/lib/guides';

const guide = GUIDES[0];
export const metadata: Metadata = guideMetadata(guide);

export default function TailwindThemeGuidePage() {
  return (
    <GuideLayout
      guide={guide}
      related={[
        { label: 'Website to Tailwind v4 theme', href: '/website-to-tailwind-theme' },
        { label: 'Guide: design drift CI gate', href: '/guides/design-drift-ci' },
        { label: 'Linear example spec', href: '/s/preset-linear' },
      ]}
    >
      <p>
        Tokenlift can export the colors and radii it observed on a live page as a Tailwind CSS v4{' '}
        <code>@theme</code> block. This guide runs the CLI, shows exactly which files it writes, and
        how to apply them in a Tailwind v4 project. Everything below matches the flags in{' '}
        <code>packages/cli/src/index.ts</code>.
      </p>

      <h2>Prerequisites</h2>
      <p>
        Node.js 22 or newer (the repository&apos;s <code>engines</code> requirement, needed for the
        built-in SQLite and the extractor build). From a clone of this repository, install and build
        the extractor and CLI:
      </p>
      <CodeBlock
        label="Install dependencies and build the extractor and CLI"
        code={`npm install
npm run build --workspace=@tokenlift/extractor
npm run build --workspace=@tokenlift/cli`}
      />

      <h2>1. Extract the theme</h2>
      <p>
        Run the CLI against any public URL. Each flag writes one file into{' '}
        <code>output/&lt;hostname&gt;/</code> by default (override with <code>--output &lt;dir&gt;</code>):
      </p>
      <CodeBlock
        label="Run the Tokenlift CLI to export a Tailwind theme"
        code={`node packages/cli/dist/index.js https://example.com --tailwind --shadcn --dtcg --design-md --save-output`}
      />
      <ul>
        <li><code>theme.css</code> — a tailwindcss <code>@import</code> line followed by the generated <code>@theme</code> block.</li>
        <li><code>shadcn.css</code> — observed-only shadcn/ui CSS variables (see step 3).</li>
        <li><code>&lt;timestamp&gt;.tokens.json</code> — W3C DTCG tokens for Style Dictionary or other tools.</li>
        <li><code>design.md</code> — the human/agent readable spec for implementation context.</li>
        <li><code>&lt;timestamp&gt;.json</code> — a summary of the observed tokens (<code>--save-output</code>).</li>
      </ul>
      <p>
        The <code>@theme</code> block contains one <code>--color-*</code> variable per extracted color
        role (values in OKLCH), one <code>--radius-*</code> variable per observed radius, and{' '}
        <code>--font-display</code> from the first font family. Spacing and the sans stack are not part
        of the generated <code>@theme</code> — add those by hand if your project needs them. You can
        preview the same output shape on the{' '}
        <a href="/website-to-tailwind-theme" className="text-accent underline-offset-4 hover:underline">Tailwind theme page</a>,
        where the example block is generated live by the exporter from the curated preset palette.
      </p>

      <h2>2. Apply the theme in a Tailwind v4 project</h2>
      <p>If your stylesheet is only the Tailwind import, you can use <code>theme.css</code> as your entry file directly. If your entry file already has the import, keep a single import and paste the generated <code>@theme</code> block beneath it:</p>
      <CodeBlock
        label="Apply the generated theme in your Tailwind v4 stylesheet"
        code={`@import "tailwindcss";

@theme {
  /* Paste the generated --color-*, --radius-* and --font-display
     tokens from theme.css here. */
}`}
      />
      <p>
        Tailwind v4 turns each <code>--color-*</code> token into utilities with the same suffix — for
        example <code>--color-surface-primary</code> gives you <code>bg-surface-primary</code> and{' '}
        <code>text-surface-primary</code>. Before committing the file, delete one-off values that belong
        to a single component (a rendered page often contains exceptions) and rename anything whose
        observed role name doesn&apos;t fit your system.
      </p>

      <h2>3. Optional: shadcn/ui variables</h2>
      <p>
        The CLI&apos;s <code>--shadcn</code> output (<code>shadcn.css</code>) maps observed color roles
        onto shadcn/ui variables such as <code>--background</code>, <code>--foreground</code>,{' '}
        <code>--card</code> and <code>--primary</code>. It is deliberately observed-only: roles the
        extraction didn&apos;t observe are listed in an “Omitted slots” comment instead of being filled
        with invented defaults, so shadcn&apos;s own defaults stay in charge of those slots. Paste the{' '}
        <code>:root</code> block into your globals stylesheet above your component overrides.
      </p>

      <h2>4. Verify</h2>
      <ol>
        <li>Run your project&apos;s normal build (for example <code>npm run build</code> in your app) and confirm the new <code>bg-*</code>/<code>text-*</code> utilities compile.</li>
        <li>Open one page that uses the new tokens and compare it against the extraction&apos;s <code>design.md</code> — the spec records which page each value was observed on.</li>
        <li>If you want a regression check later, pin the extraction as a drift baseline and pair this theme with the <a href="/guides/design-drift-ci" className="text-accent underline-offset-4 hover:underline">design drift CI gate guide</a>.</li>
      </ol>

      <h2>Caveats worth knowing</h2>
      <ul>
        <li>Values come from rendered, computed styles on the pages scanned — responsive one-offs and hover states can enter the token list. Review before sharing tokens across a product.</li>
        <li>Unobserved slots are omitted, never invented; missing roles in the output mean the extraction didn&apos;t observe them on those pages.</li>
        <li>The theme is a starting baseline. Your team decides which values become shared tokens and which stay component-specific.</li>
      </ul>
    </GuideLayout>
  );
}
