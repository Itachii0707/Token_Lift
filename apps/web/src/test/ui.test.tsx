import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompareView } from '@/components/compare-view';
import { DashboardClient } from '@/components/dashboard-client';
import { ResultView } from '@/components/result-view';
import { ShowcaseSwitcher } from '@/components/showcase-switcher';
import { StatusBadge } from '@/components/status-badge';
import { WelcomeGreet } from '@/components/welcome-greet';
import { SHOWCASE_FIGMA, SHOWCASE_ICONS, SHOWCASE_MARKDOWN, SHOWCASE_TOKENS } from '@/lib/showcase';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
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
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('switches tabs in ResultView across Overview, Telemetry & Audit, Style guide, Exports, Markdown, and Figma', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
        icons={SHOWCASE_ICONS}
      />
    );

    expect(screen.getByText('Design Philosophy')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Telemetry & Audit' }));
    expect(screen.getByText('WCAG 2.2 Contrast Audit')).toBeTruthy();
    expect(screen.getByText('CSS Telemetry')).toBeTruthy();
    expect(screen.getByText('Quality Findings & Linter')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Style guide' }));
    expect(screen.getByText('Live Specimen')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }));
    expect(screen.getByText('Tailwind v4 (@theme)')).toBeTruthy();
    expect(screen.getByText('W3C DTCG (.json)')).toBeTruthy();
    expect(screen.getByText('Agent SKILL.md')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'design.md' }));
    expect(screen.getByText(/design\.md \(AI Website Rebuild Spec\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Figma' }));
    expect(screen.getByText('Tokenlift Figma Plugin')).toBeTruthy();
    expect(screen.getByText('Free Starter Plan Ready · No Login')).toBeTruthy();
    expect(screen.getByText('Download Figma Plugin (.zip)')).toBeTruthy();
  });

  it('filters colors and components by source page in ResultView', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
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

    // Verify Phase 4: Responsive Breakpoint Mapping
    expect(screen.getByText('Responsive Breakpoint Mapping')).toBeTruthy();
    expect(screen.getByText('Desktop (1440px) vs Mobile (390px)')).toBeTruthy();
    expect(screen.getByText('Scale Delta')).toBeTruthy();
    expect(screen.getAllByText('Responsive').length).toBeGreaterThan(0);

    // Verify Phase 5: Page Hierarchy & Template Specs
    expect(screen.getByText('Page Hierarchy & Template Specs')).toBeTruthy();
    expect(screen.getByText('3 template spec(s)')).toBeTruthy();
    expect(screen.getAllByText('homepage').length).toBeGreaterThan(0);
    expect(screen.getAllByText('pricing').length).toBeGreaterThan(0);

    // Verify Phase 6: Token Inheritance & Provenance
    expect(screen.getAllByText(/Intro: \//).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\+1 inh\./).length).toBeGreaterThan(0);

    // Verify Phase 7 & 8: Whole Website Bundle button and Snapshots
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

  it('opens AlertDialog before deleting an extraction on DashboardClient', () => {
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
        ]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete extraction https://linear.app' }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText('Delete extraction?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('renders CompareView when two systems are provided', () => {
    render(
      <CompareView
        items={[
          { id: '1', title: 'System A', url: 'https://a.example.com', tokens: SHOWCASE_TOKENS },
          { id: '2', title: 'System B', url: 'https://b.example.com', tokens: SHOWCASE_TOKENS },
        ]}
      />
    );
    expect(screen.getByText('Left System (A)')).toBeTruthy();
    expect(screen.getByText('Right System (B)')).toBeTruthy();
  });

  it('renders Extracted SVG Icons gallery and surface toggles in ResultView', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
        icons={SHOWCASE_ICONS}
      />
    );
    expect(screen.getByText(/Extracted SVG Icons/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'checker' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'light' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'dark' })).toBeTruthy();
  });
});
