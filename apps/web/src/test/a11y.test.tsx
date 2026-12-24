import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hero } from '@/components/sections/hero';
import { ResultView } from '@/components/result-view';
import { SHOWCASE_FIGMA, SHOWCASE_ICONS, SHOWCASE_MARKDOWN, SHOWCASE_TOKENS } from '@/lib/showcase';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function accessibleName(el: Element): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? '')
      .join(' ')
      .trim();
    if (text) return text;
  }
  const text = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  if (text) return text;
  const title = el.getAttribute('title')?.trim();
  if (title) return title;
  const img = el.querySelector('img[alt]');
  return img?.getAttribute('alt')?.trim() ?? '';
}

describe('accessibility regression gate', () => {
  it('gives every landing-page button and link an accessible name', () => {
    const { container } = render(<Hero isAuthenticated={false} openAccess />);
    const interactive = Array.from(container.querySelectorAll('button, a'));
    expect(interactive.length).toBeGreaterThan(0);
    for (const el of interactive) {
      expect(accessibleName(el), `${el.tagName} has no accessible name`).not.toBe('');
    }
  });

  it('exposes tab semantics and keyboard navigation on the result workspace', () => {
    render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
        icons={SHOWCASE_ICONS}
      />
    );
    const tablist = screen.getByRole('tablist', { name: 'Extraction views' });
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.length).toBeGreaterThanOrEqual(6);

    const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    expect(selected).toBeTruthy();
    expect(selected?.getAttribute('aria-controls')).toBeTruthy();
    expect(selected?.getAttribute('id')).toBeTruthy();
    expect(document.getElementById(selected!.getAttribute('aria-controls')!)).toBeTruthy();

    for (const tab of tabs) {
      expect(accessibleName(tab)).not.toBe('');
      const tabindex = tab.getAttribute('tabindex');
      expect(tabindex, `tab "${accessibleName(tab)}" missing tabindex`).not.toBeNull();
      expect(tabindex).toMatch(/^(0|-1)$/);
    }

    fireEvent.keyDown(selected!, { key: 'End' });
    const activeAfterEnd = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    expect(activeAfterEnd).not.toBe(selected);
    expect(activeAfterEnd?.getAttribute('aria-controls')).toBeTruthy();
  });

  it('passes axe-core with no critical or serious violations (contrast excluded in jsdom)', async () => {
    const { container } = render(
      <ResultView
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
        icons={SHOWCASE_ICONS}
      />
    );
    const results = await axe.run(container, {
      resultTypes: ['violations'],
      rules: { 'color-contrast': { enabled: false } },
    });
    const serious = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(
      serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} node(s))`),
      'axe serious/critical violations found'
    ).toEqual([]);
  });

  it('does not render unlabeled icon-only buttons in the result workspace', () => {
    const { container } = render(
      <ResultView
        extractionId="ext_demo_linear"
        tokens={SHOWCASE_TOKENS}
        markdown={SHOWCASE_MARKDOWN}
        figma={SHOWCASE_FIGMA}
        icons={SHOWCASE_ICONS}
        onRescan={vi.fn()}
      />
    );
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(accessibleName(button), `button "${button.outerHTML.slice(0, 80)}" has no accessible name`).not.toBe('');
    }
  });
});
