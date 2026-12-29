import type { Metadata } from 'next';
import { CodeBlock, GuideLayout, guideMetadata } from '@/components/seo/guide-page';
import { GUIDES } from '@/lib/guides';

const guide = GUIDES[1];
export const metadata: Metadata = guideMetadata(guide);

const WORKFLOW_YAML = `name: Design drift

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./
        with:
          url: https://example.com
          baseline: .tokenlift/baseline.json
          max-drift: '10'
          html: drift-report.html
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: tokenlift-drift-report
          path: drift-report.html`;

const EXTERNAL_YAML = `- uses: actions/checkout@v4
  with:
    path: site
- uses: actions/checkout@v4
  with:
    repository: Itachii0707/Token_Lift
    path: tokenlift
- name: Build Tokenlift extractor
  run: |
    cd tokenlift
    npm ci
    npm run build --workspace=@tokenlift/extractor
- name: Run drift gate
  run: >-
    node tokenlift/scripts/ci-drift-gate.mjs
    --url https://example.com
    --baseline ./site/.tokenlift/baseline.json
    --max-drift 10
    --html drift-report.html`;

export default function DesignDriftCiGuidePage() {
  return (
    <GuideLayout
      guide={guide}
      related={[
        { label: 'Design drift detection overview', href: '/design-drift-detection' },
        { label: 'Guide: Tailwind v4 theme', href: '/guides/tailwind-v4-theme' },
        { label: 'Guide: WCAG contrast audit', href: '/guides/wcag-contrast-audit' },
      ]}
    >
      <p>
        The drift gate extracts a live URL, compares the result against a pinned baseline JSON file,
        prints a weighted 0–100 drift score, and exits with code 1 when the score exceeds your
        threshold. This guide covers the local commands, the bundled GitHub Action, and how to update
        the baseline when a change is intentional.
      </p>

      <h2>How the score works</h2>
      <p>
        <code>computeDriftScore</code> in <code>packages/extractor/src/drift.ts</code> compares colors
        (weight 3), typography (2), the WCAG audit score (2), spacing (1.5), radii (1) and shadows (1)
        between the baseline and a fresh extraction. Added, removed and changed tokens all count as
        drift; 0 means identical tokens and 100 means completely divergent. The gate script (
        <code>scripts/ci-drift-gate.mjs</code>) captures the desktop viewport and crawls up to 4 pages
        by default (<code>--crawl</code>), so keep the URL, viewport and crawl depth consistent between
        baseline and check.
      </p>

      <h2>1. Create the baseline</h2>
      <p>
        Build the extractor once (Node.js 22+), then run the gate with <code>--approve</code>. It writes
        the full extraction as JSON to the baseline path — review that file like any other reviewed
        artifact and commit it. This repository pins its own at <code>.tokenlift/baseline.json</code>.
      </p>
      <CodeBlock
        label="Create a pinned drift baseline"
        code={`npm run build --workspace=@tokenlift/extractor
node scripts/ci-drift-gate.mjs --url https://example.com --baseline .tokenlift/baseline.json --approve`}
      />

      <h2>2. Run the check</h2>
      <p>Without <code>--approve</code>, the same command compares and fails on drift:</p>
      <CodeBlock
        label="Run the drift gate locally"
        code={`node scripts/ci-drift-gate.mjs --url https://example.com --baseline .tokenlift/baseline.json --max-drift 10 --html drift-report.html`}
      />
      <ul>
        <li><code>--max-drift</code> — maximum allowed score (default <code>0</code>, in the action too).</li>
        <li><code>--html</code> — writes a standalone HTML report of every change.</li>
        <li><code>--tokens ./tokens.dtcg.json --max-off-token 0</code> — additionally fail when rendered colors match no official DTCG token (nearest match and CIEDE2000 ΔE are reported).</li>
        <li><code>--json-only</code> — machine-readable summary and change list on stdout for other tooling.</li>
      </ul>
      <p>
        Exit code is 1 when the score exceeds <code>--max-drift</code> or off-token values exceed{' '}
        <code>--max-off-token</code> — that exit code is what turns the check into a CI gate. The{' '}
        <a href="/design-drift-detection" className="text-accent underline-offset-4 hover:underline">drift detection overview</a>{' '}
        shows a worked example of the scorer&apos;s output.
      </p>

      <h2>3. GitHub Action (Tokenlift at the repo root)</h2>
      <p>
        The bundled composite action (<code>action.yml</code>) runs <code>npm ci</code>, builds the
        extractor workspace, then invokes the gate script with your inputs. Because of that, the{' '}
        <code>uses: ./</code> form expects Tokenlift checked out at your repository root — exactly how
        this repository&apos;s own <code>.github/workflows/drift.yml</code> uses it:
      </p>
      <CodeBlock label="GitHub Actions workflow using the bundled drift action" code={WORKFLOW_YAML} />
      <ul>
        <li><code>url</code> (required) — production or preview URL to extract.</li>
        <li><code>baseline</code> — default <code>.tokenlift/baseline.json</code>.</li>
        <li><code>max-drift</code> — default <code>0</code>.</li>
        <li><code>tokens</code> + <code>max-off-token</code> (default <code>0</code>) — optional off-token check against a DTCG file.</li>
        <li><code>approve</code> — default <code>false</code>; set <code>true</code> only in a deliberate baseline-update workflow.</li>
        <li><code>html</code> — default <code>drift-report.html</code>; upload it as an artifact with <code>actions/upload-artifact</code> so reviewers can see the change list.</li>
      </ul>

      <h2>4. GitHub Action from another repository</h2>
      <p>
        If Tokenlift isn&apos;t at your repo root, check it out beside your site, build the extractor
        there, and call the gate script directly (the script resolves the extractor build relative to
        its own location, so this works from any working directory):
      </p>
      <CodeBlock label="GitHub Actions workflow with a separate Tokenlift checkout" code={EXTERNAL_YAML} />

      <h2>Updating the baseline</h2>
      <ol>
        <li>Run the gate locally with <code>--approve</code> against the same URL and settings as CI.</li>
        <li>Read the HTML report (<code>--html drift-report.html</code>) and the JSON diff; confirm every change is intentional.</li>
        <li>Commit the updated <code>.tokenlift/baseline.json</code> in the same pull request as the design change.</li>
      </ol>
      <p>
        A drift score is a review signal, not a verdict that a change is wrong. Treat baseline updates
        like reviewing a snapshot test: small, explained diffs are healthy; a giant unexplained diff
        usually means the capture settings changed, not the design.
      </p>
    </GuideLayout>
  );
}
