import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from '@/components/command-palette';
import { CompareView } from '@/components/compare-view';
import { DashboardClient } from '@/components/dashboard-client';
import { ExtractionDetailClient } from '@/components/extraction-detail-client';
import { PrimaryNav } from '@/components/nav/primary-nav';
import { CTA } from '@/components/sections/cta';
import { Features } from '@/components/sections/features';
import { Hero } from '@/components/sections/hero';
import { Testimonials } from '@/components/sections/testimonials';
import { ResultView } from '@/components/result-view';
import { ShowcaseSwitcher } from '@/components/showcase-switcher';
import { StatusBadge } from '@/components/status-badge';
import { StyleGuide } from '@/components/style-guide';
import { WelcomeGreet } from '@/components/welcome-greet';
import { canAccessLocalExtraction } from '@/lib/workspace';
import {
  signSessionCookie,
  signWorkspaceRestoreToken,
  verifySessionCookie,
  verifyWorkspaceRestoreToken,
} from '@/lib/session-crypto';
import { SHOWCASE_ICONS, SHOWCASE_MARKDOWN, SHOWCASE_TOKENS } from '@/lib/showcase';

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockAuthGetUser = vi.fn(async () => ({ data: { user: null } }));

vi.mock('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getUser: mockAuthGetUser,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: vi.fn(async () => ({})),
    },
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
  usePathname: () => '/',
}));

afterEach(() => {
  cleanup();
  mockPush.mockReset();
  mockRefresh.mockReset();
  mockAuthGetUser.mockReset();
  mockAuthGetUser.mockResolvedValue({ data: { user: null } });
  vi.unstubAllGlobals();
  try {
    window.localStorage.removeItem('tokenlift:result-density');
    window.localStorage.removeItem('tokenlift:result-tab');
  } catch {
    // localStorage may be unavailable in some test environments
  }
  vi.restoreAllMocks();
});

describe('Tokenlift UI components', () => {
  it('renders StatusBadge variants', () => {
    render(
      <div>
        <StatusBadge status="queued" />
        <StatusBadge status="running" />
        <StatusBadge status="done" />
        <StatusBadge status="failed" />
      </div>
    );
    expect(screen.getByText('Queued')).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('switches hero workbench specimens and renders Features, Testimonials stats, and CTA on Landing sections', () => {
    render(
      <>
        <Hero isAuthenticated={false} openAccess />
        <Features />
        <Testimonials />
        <CTA />
      </>
    );

    expect(screen.getByLabelText('Website URL to extract')).toBeTruthy();
    expect(screen.getByText('· linear.app')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Stripe' }));
    expect(screen.getByText('· stripe.com')).toBeTruthy();

    expect(screen.getByText('Design System Tokens')).toBeTruthy();
    expect(screen.queryByText('NaN')).toBeNull();
    expect(screen.getByRole('link', { name: /Extract a website/i }).getAttribute('href')).toBe('/dashboard');
  });

  it('switches tabs in ResultView across Overview, Telemetry & Audit, Style guide, Exports, and Markdown', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );

    expect(screen.getByText('Design Philosophy')).toBeTruthy();

    const overviewTab = screen.getByRole('tab', { name: 'Overview' });
    fireEvent.keyDown(overviewTab, { key: 'ArrowRight' });
    expect(screen.getByText('WCAG 2.2 Contrast Audit')).toBeTruthy();
    expect(screen.getByText('CSS Telemetry')).toBeTruthy();
    expect(screen.getByText('Quality Findings & Linter')).toBeTruthy();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Telemetry & Audit' }), { key: 'End' });
    expect(screen.getByText(/design\.md \(AI Website Rebuild Spec\)/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'design.md' }), { key: 'Home' });
    expect(screen.getByText('Design Philosophy')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Style guide' }));
    expect(screen.getByText('Live Specimen')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }));
    expect(screen.getByText('Tailwind v4 (@theme)')).toBeTruthy();
    expect(screen.getByText('W3C DTCG (.json)')).toBeTruthy();
    expect(screen.getByText('Agent SKILL.md')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'design.md' }));
    expect(screen.getByText(/design\.md \(AI Website Rebuild Spec\)/)).toBeTruthy();

  });

  it('filters colors and components by source page in ResultView', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );

    expect(screen.getByText('Filter by page')).toBeTruthy();
    expect(screen.getByText('Hero Band')).toBeTruthy();
    expect(screen.getByText('Feature / Bento Grid')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '/features' }));
    expect(screen.queryByText('Hero Band')).toBeNull();
    expect(screen.getByText('Feature / Bento Grid')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /All pages/ }));
    expect(screen.getByText('Hero Band')).toBeTruthy();
    expect(screen.getByText('Consolidated Component Library')).toBeTruthy();
    expect(screen.getByText(/Cross-Page Variants/)).toBeTruthy();
    expect(screen.getByText('Cross-Page Design Drift')).toBeTruthy();
    expect(screen.getByText('accent-divergence')).toBeTruthy();

    expect(screen.getByText('Responsive Breakpoint Mapping')).toBeTruthy();
    expect(screen.getByText('Desktop (1440px) vs Mobile (390px)')).toBeTruthy();
    expect(screen.getByText('Scale Delta')).toBeTruthy();
    expect(screen.getAllByText('Responsive').length).toBeGreaterThan(0);

    expect(screen.getByText('Page Hierarchy & Template Specs')).toBeTruthy();
    expect(screen.getByText('3 template spec(s)')).toBeTruthy();
    expect(screen.getAllByText('homepage').length).toBeGreaterThan(0);
    expect(screen.getAllByText('pricing').length).toBeGreaterThan(0);

    expect(screen.getAllByText(/Intro: \//).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\+1 inh\./).length).toBeGreaterThan(0);

    expect(screen.getByText('Website Bundle (.zip)')).toBeTruthy();
    expect(screen.getByText('Design System Version Snapshots')).toBeTruthy();
    expect(screen.getByText('Create snapshot (v1.x)')).toBeTruthy();
  });

  it('switches curated showcase presets between Linear, Stripe, and Apple', () => {
    render(<ShowcaseSwitcher />);
    expect(screen.getByText(/Obsidian workspace/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stripe' }));
    expect(screen.getByText(/Daylight fintech/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apple' }));
    expect(screen.getByText(/Minimal showcase/)).toBeTruthy();
  });

  it('renders WelcomeGreet with personalized name and calibration swatches', () => {
    render(<WelcomeGreet displayName="Aarav" provider="github" />);
    expect(screen.getByText('Welcome back, Aarav.')).toBeTruthy();
    expect(screen.getByText('Signed in via github')).toBeTruthy();
    expect(screen.getByText('Open Dashboard')).toBeTruthy();
  });

  it('opens AlertDialog before deleting and supports search/status filtering on DashboardClient', () => {
    render(
      <DashboardClient
        initialHistory={[
          {
            id: 'ext-1',
            url: 'https://linear.app',
            title: 'Linear',
            status: 'done',
            step: 'Completed',
            viewports: ['desktop'],
            created_at: '2026-11-25T10:00:00.000Z',
          },
          {
            id: 'ext-2',
            url: 'https://broken.example',
            title: 'Broken Site',
            status: 'failed',
            step: 'Timed out',
            viewports: ['desktop'],
            created_at: '2026-11-26T10:00:00.000Z',
          },
        ]}
      />
    );

    expect(screen.getByText('Linear')).toBeTruthy();
    expect(screen.getByText('Broken Site')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'failed' }));
    expect(screen.queryByText('Linear')).toBeNull();
    expect(screen.getByText('Broken Site')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'all' }));
    fireEvent.change(screen.getByLabelText('Filter extractions'), { target: { value: 'linear' } });
    expect(screen.getByText('Linear')).toBeTruthy();
    expect(screen.queryByText('Broken Site')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete extraction https://linear.app' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText('Delete extraction?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('renders CompareView with quantitative diff and supports Swap A/B', () => {
    render(
      <CompareView
        items={[
          { id: '1', title: 'System Alpha', url: 'https://a.example.com', tokens: SHOWCASE_TOKENS },
          { id: '2', title: 'System Beta', url: 'https://b.example.com', tokens: SHOWCASE_TOKENS },
        ]}
      />
    );
    expect(screen.getByText('Left System (A)')).toBeTruthy();
    expect(screen.getByText('Right System (B)')).toBeTruthy();
    expect(screen.getByText('Quantitative Spec Diff')).toBeTruthy();
    expect(screen.getByText('Token drift score')).toBeTruthy();
    expect(screen.getByText(/ΔE \(CIEDE2000\)/)).toBeTruthy();
    expect(screen.getByText(/0\/100/)).toBeTruthy();

    const leftSelect = screen.getByLabelText('Left System (A)') as HTMLSelectElement;
    expect(leftSelect.value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: /Swap left and right/i }));
    expect(leftSelect.value).toBe('2');
  });

  it('renders Extracted SVG Icons gallery, filter, and surface toggles in ResultView', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    expect(screen.getByText(/Extracted SVG Icons/)).toBeTruthy();
    expect(screen.getByLabelText('Filter extracted SVG icons')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'checker' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'light' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'dark' })).toBeTruthy();
  });

  it('opens and filters CommandPalette on Cmd+K / Ctrl+K', async () => {
    render(<CommandPalette />);
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search commands'), { target: { value: 'stripe' } });
    expect(screen.getByText('Inspect Stripe Showcase Spec')).toBeTruthy();
    expect(screen.queryByText('Compare Design Systems')).toBeNull();

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Command palette' }), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();
    });
  });

  it('launches extractions directly from Hero without /auth redirect in openAccess mode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'ext_live_open_123', status: 'running' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <>
        <Hero isAuthenticated={false} openAccess />
        <CTA />
      </>
    );

    const workspaceCta = screen.getByRole('link', { name: /Open workspace/i });
    expect(workspaceCta.getAttribute('href')).toBe('/dashboard');

    const urlInput = screen.getByLabelText('Website URL to extract');
    fireEvent.change(urlInput, { target: { value: 'https://vercel.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Extract spec/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/extractions',
        expect.objectContaining({ method: 'POST' })
      );
      expect(mockPush).toHaveBeenCalledWith('/extractions/ext_live_open_123');
    });
  });

  it('transitions ExtractionDetailClient to ResultView when SSE emits done before fetch completes', async () => {
    const listeners: Array<(ev: MessageEvent) => void> = [];
    class MockEventSource {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        setTimeout(() => {
          if (this.onmessage) listeners.push(this.onmessage);
        }, 0);
      }
      close() {}
    }
    vi.stubGlobal('EventSource', MockEventSource);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/versions')) {
        return new Response(JSON.stringify({ versions: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          extraction: {
            id: 'ext_live_sse_test',
            url: 'https://linear.app',
            viewports: ['desktop'],
            status: 'done',
            step: 'Completed',
            error: null,
            title: SHOWCASE_TOKENS.meta.title,
            signed_screenshot_url: null,
            tokens: SHOWCASE_TOKENS,
            markdown: SHOWCASE_MARKDOWN,
            icons: SHOWCASE_ICONS,
            is_public: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    render(
      <ExtractionDetailClient
        initial={{
          id: 'ext_live_sse_test',
          url: 'https://linear.app',
          viewports: ['desktop'],
          status: 'running',
          step: 'Extracting computed tokens & interactions',
          error: null,
          title: null,
          signed_screenshot_url: null,
          tokens: null,
          markdown: null,
          icons: null,
          is_public: true,
        }}
      />
    );

    await waitFor(() => {
      expect(listeners.length).toBeGreaterThan(0);
    });

    listeners[0](
      new MessageEvent('message', {
        data: JSON.stringify({
          extractionId: 'ext_live_sse_test',
          status: 'done',
          step: 'Completed',
          progress: 100,
        }),
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Design Philosophy')).toBeTruthy();
    });
  });

  it('renders clean PrimaryNav without extra OSS Mode, Spec, or Jump buttons', () => {
    render(<PrimaryNav openAccess isAuthenticated={false} />);

    expect(screen.getByText('Tokenlift')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Overview' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Compare' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Toggle color theme' })).toBeTruthy();

    expect(screen.queryByText(/OSS Mode/i)).toBeNull();
    expect(screen.queryByText(/^Spec$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Open command palette/i })).toBeNull();
  });

  it('Overview nav link points at the landing examples section, not the logged-in welcome page', () => {
    render(<PrimaryNav openAccess isAuthenticated={false} />);
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('href')).toBe('/#examples');
  });

  it('header detects an existing Supabase session even when landing passes isAuthenticated=false', async () => {
    mockAuthGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'user-1',
          email: 'alice@example.com',
          user_metadata: {},
        },
      },
    } as never);
    render(<PrimaryNav openAccess={false} isAuthenticated={false} />);
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(screen.getByText('alice')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('logo reloads the page when already on the landing route', () => {
    const reloadSpy = vi.fn();
    vi.stubGlobal('location', {
      reload: reloadSpy,
      assign: vi.fn(),
      pathname: '/',
      origin: 'http://localhost:3000',
      href: 'http://localhost:3000/',
      search: '',
    });
    render(<PrimaryNav openAccess isAuthenticated={false} />);
    fireEvent.click(screen.getByRole('link', { name: /Tokenlift home/i }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces BOLA ownership & public share flags in canAccessLocalExtraction and HMAC cookie verification', () => {
    const privateRecord = { user_id: 'ws_owner_1', is_public: false };
    const sharedRecord = { user_id: 'ws_owner_1', is_public: true };

    expect(canAccessLocalExtraction(privateRecord, 'ws_owner_1', 'read')).toBe(true);
    expect(canAccessLocalExtraction(privateRecord, 'ws_owner_1', 'write')).toBe(true);
    expect(canAccessLocalExtraction(privateRecord, 'ws_attacker_2', 'read')).toBe(false);
    expect(canAccessLocalExtraction(privateRecord, 'ws_attacker_2', 'write')).toBe(false);
    expect(canAccessLocalExtraction(privateRecord, null, 'read')).toBe(false);

    expect(canAccessLocalExtraction(sharedRecord, 'ws_attacker_2', 'read')).toBe(true);
    expect(canAccessLocalExtraction(sharedRecord, 'ws_attacker_2', 'write')).toBe(false);

    const token = signSessionCookie({
      id: 'demo_123',
      email: 'alice@example.com',
      name: 'Alice',
      provider: 'github',
    });
    expect(verifySessionCookie(token)?.id).toBe('demo_123');
    const tampered = token.slice(0, -4) + 'AAAA';
    expect(verifySessionCookie(tampered)).toBeNull();

    const validWsId = 'ws_0123456789abcdef0123456789abcdef';
    const wsToken = signWorkspaceRestoreToken(validWsId);
    expect(verifyWorkspaceRestoreToken(wsToken)).toBe(validWsId);
    expect(verifyWorkspaceRestoreToken(wsToken.slice(0, -3) + 'ZZZ')).toBeNull();
    expect(verifyWorkspaceRestoreToken(signWorkspaceRestoreToken('ws_too_short'))).toBeNull();
  });

  it('renders StyleGuide Token Playground controls with reset and copy CSS', () => {
    render(<StyleGuide tokens={SHOWCASE_TOKENS} />);
    const radiusSlider = screen.getByLabelText('Custom corner radius') as HTMLInputElement;
    fireEvent.change(radiusSlider, { target: { value: '12' } });
    expect(screen.getByText('12px')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy Custom CSS' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('renders Blueprint Viewport Scanner telemetry and Safe Mode / Manual HTML recovery on failure', () => {
    render(
      <ExtractionDetailClient
        key="scanner"
        initial={{
          id: 'ext_live_scanner_1',
          url: 'https://linear.app',
          viewports: ['desktop'],
          status: 'running',
          step: 'Scrolling & capturing scroll animations',
          error: null,
          title: null,
          signed_screenshot_url: null,
          live_preview: {
            colorsCount: 14,
            fonts: ['Inter', 'JetBrains Mono'],
            iconsCount: 12,
            cssRules: 240,
            stageTag: 'rich',
          },
          tokens: null,
          markdown: null,
          icons: null,
          is_public: false,
        }}
      />
    );

    expect(screen.getByText('14 colors')).toBeTruthy();
    expect(screen.getByText('240 CSS rules')).toBeTruthy();
    expect(screen.getByText('SCAN')).toBeTruthy();

    cleanup();
    render(
      <ExtractionDetailClient
        key="failed"
        initial={{
          id: 'ext_live_failed_1',
          url: 'https://landonorris.com',
          viewports: ['desktop'],
          status: 'failed',
          step: 'Failed',
          error: 'Target timed out',
          title: null,
          signed_screenshot_url: null,
          tokens: null,
          markdown: null,
          icons: null,
          is_public: false,
        }}
      />
    );

    expect(screen.getByRole('button', { name: 'Retry in Safe Mode' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Paste Page HTML / CSS' }));
    expect(screen.getByLabelText('Rendered HTML')).toBeTruthy();
  });

  it('renders Dashboard batch mode, crawl depth, safe mode, and workspace sync', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'ext_batch_1', ids: ['ext_batch_1', 'ext_batch_2'] }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<DashboardClient initialHistory={[]} />);
    fireEvent.click(screen.getByRole('button', { name: '5pg' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Safe Mode/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Batch (1-4)' }));

    fireEvent.change(screen.getByLabelText(/Batch Queue/i), {
      target: { value: 'https://linear.app\nhttps://stripe.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Run batch extraction/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/extractions',
        expect.objectContaining({ method: 'POST' })
      );
      expect(mockPush).toHaveBeenCalledWith('/extractions/ext_batch_1');
    });

    expect(screen.getByRole('button', { name: 'Sync workspace' })).toBeTruthy();
  });

  it('renders JSX blueprint snippet, SVG JSX mode, Re-scan button, and raw spec URLs in ResultView', async () => {
    const onRescan = vi.fn();
    render(
      <ResultView
        extractionId="ext_demo_linear"
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
        isPublic
        onRescan={onRescan}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Re-scan & Diff' }));
    expect(onRescan).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'jsx' }));
    const jsxButtons = screen.getAllByRole('button', { name: 'React JSX' });
    fireEvent.click(jsxButtons[0]);
    expect(screen.getAllByText(/export function/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }));
    expect(screen.getByRole('button', { name: 'tokens.dtcg.json' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'skill.md' })).toBeTruthy();
  });

  it('surfaces DESIGN.md grounding lint results', () => {
    const lintedTokens = {
      ...SHOWCASE_TOKENS,
      designMdLint: {
        score: 95,
        passed: true,
        checkedTokens: 9,
        issues: [
          {
            level: 'warning' as const,
            rule: 'observed-type-size',
            message: 'YAML fontSize 13px is not present in measured typography scale.',
          },
        ],
      },
    };
    render(
      <ResultView
        tokens={lintedTokens}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Telemetry & Audit' }));
    expect(screen.getByText('DESIGN.md Grounding Lint')).toBeTruthy();
    expect(screen.getByText('Grounded')).toBeTruthy();
    expect(screen.getAllByText(/95\/100/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/not present in measured typography scale/)).toBeTruthy();

  });

  it('Fidelity-2: confidence strip shows palette match, measured pairs, and lint score', () => {
    const confidentTokens = {
      ...SHOWCASE_TOKENS,
      visualAudit: {
        coveragePct: 80,
        gaps: [],
        notes: [],
        screenshotMatchPct: 87.5,
        screenshotSamples: 4000,
        textCoveragePct: 42.5,
        layoutCoveragePct: 80,
      },
      designMdLint: { score: 95, passed: true, checkedTokens: 9, issues: [] },
    };
    render(
      <ResultView
        tokens={confidentTokens}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    expect(screen.getByText(/Palette match 87\.5%/)).toBeTruthy();
    expect(screen.getByText(/Text 42\.5%/)).toBeTruthy();
    expect(screen.getByText(/Layout 80%/)).toBeTruthy();
    expect(screen.getByText(/measured · .* estimated pairs/)).toBeTruthy();
    expect(screen.getByText(/DESIGN\.md lint 95\/100 · grounded/)).toBeTruthy();
  });

  it('Fidelity-2: screenshot lightbox opens from Overview and closes on Escape', async () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
        screenshotUrl="/api/extractions/ext_test/screenshot"
      />
    );
    const trigger = screen.getByRole('button', { name: /View desktop screenshot fullscreen/i });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: /Desktop screenshot of/i })).toBeTruthy();
    const closeButton = screen.getByRole('button', { name: 'Close screenshot preview' });
    expect(closeButton).toBeTruthy();
    // Phase 4 (Radix): focus lands inside the dialog on open…
    expect(document.activeElement).toBe(closeButton);
    // Focus trap: Tab while open cycles within the dialog (only close button is focusable).
    fireEvent.keyDown(closeButton, { key: 'Tab' });
    expect(document.activeElement).toBe(closeButton);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Desktop screenshot of/i })).toBeNull();
    // Note: Radix restores focus to the trigger on close in real browsers;
    // jsdom does not run that focus path, so we assert the trap while open instead.
  });

  it('Fidelity-2: tablet screenshot toggle appears when a tablet capture exists', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
        screenshotUrl="/api/extractions/ext_test/screenshot"
        tabletScreenshotUrl="/api/extractions/ext_test/screenshot?kind=tablet"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tablet' }));
    expect(screen.getByAltText(/Tablet screenshot of/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tablet' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('Phase 3: token search and context filter narrow colours with counts', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    const accent = SHOWCASE_TOKENS.colors.find((c) => c.role === 'accent-primary');
    const surface = SHOWCASE_TOKENS.colors.find((c) => c.role === 'surface-primary');
    expect(accent).toBeTruthy();
    expect(surface).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Search tokens/i), { target: { value: 'accent' } });
    expect(screen.getAllByText(accent!.hex).length).toBeGreaterThan(0);
    expect(screen.queryByText('surface-primary')).toBeNull();
    expect(screen.getByText(/Showing \d+ of \d+ colours/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Search tokens/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^background$/i }));
    expect(screen.getAllByText(surface!.hex).length).toBeGreaterThan(0);
    expect(screen.queryByText('accent-primary')).toBeNull();
  });

  it('Phase 3: per-token copy actions copy CSS var, Tailwind and rem formats', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    const accent = SHOWCASE_TOKENS.colors.find((c) => c.role === 'accent-primary')!;
    fireEvent.click(screen.getByRole('button', { name: 'Copy CSS variable for accent-primary' }));
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`--color-accent-primary: ${accent.hex};`);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Copy Tailwind arbitrary value for accent-primary' }));
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`bg-[${accent.hex}]`);
    });

    const h1 = SHOWCASE_TOKENS.fonts.scale.find((t) => t.role === 'h1')!;
    const rem = Number((h1.fontSizePx / 16).toFixed(4)).toString();
    fireEvent.click(screen.getByRole('button', { name: `Copy font size ${rem}rem for h1` }));
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(`${rem}rem`);
    });
  });

  it('Phase 6: dashboard exposes an authenticated-cookie field with safety guidance', () => {
    render(<DashboardClient initialHistory={[]} />);
    expect(screen.getByText(/Authenticated page\? Paste a session cookie/i)).toBeTruthy();
    expect(screen.getByLabelText(/Session cookie header/i)).toBeTruthy();
    expect(screen.getByText(/never stored or logged/i)).toBeTruthy();
  });

  it('Phase 7: print button invokes window.print and density/default-tab preferences survive remount', () => {
    const printMock = vi.fn();
    vi.stubGlobal('print', printMock);
    // jsdom in this repo has no localStorage implementation — stub an in-memory one.
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, String(v));
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    });

    const first = render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Print \/ PDF/i }));
    expect(printMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));
    expect(screen.getByRole('button', { name: 'Compact' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }));
    expect(screen.getByRole('button', { name: 'W3C DTCG (.json)' })).toBeTruthy();
    first.unmount();

    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        icons={SHOWCASE_ICONS}
      />
    );
    expect(screen.getByRole('button', { name: 'Compact' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Exports' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: 'W3C DTCG (.json)' })).toBeTruthy();
  });

  it('Fidelity-2: CompareView shows side-by-side screenshots with palette-match badges', () => {
    const withMatch = (pct: number) => ({
      ...SHOWCASE_TOKENS,
      visualAudit: { coveragePct: 100, gaps: [], notes: [], screenshotMatchPct: pct },
    });
    render(
      <CompareView
        items={[
          {
            id: 'a',
            title: 'Alpha Site',
            url: 'https://alpha.example',
            tokens: withMatch(92.4),
            screenshotUrl: '/api/extractions/a/screenshot',
          },
          {
            id: 'b',
            title: 'Beta Site',
            url: 'https://beta.example',
            tokens: withMatch(61.2),
            screenshotUrl: null,
          },
        ]}
      />
    );
    expect(screen.getByAltText(/Desktop screenshot of Alpha Site/)).toBeTruthy();
    expect(screen.getByText(/Palette match 92\.4%/)).toBeTruthy();
    expect(screen.getByText(/Palette match 61\.2%/)).toBeTruthy();
    expect(screen.getByText(/No screenshot captured for this extraction/)).toBeTruthy();
  });
});
