import { describe, expect, it } from 'vitest';
import { keyframesCssText } from './playwright-runner';

describe('keyframesCssText (WAAPI frame synthesis)', () => {
  it('formats offsets, kebab-case properties, and per-frame easing', () => {
    const css = keyframesCssText('marquee', [
      { offset: 0, transform: 'translateX(0%)', easing: 'linear' },
      { offset: 1, transform: 'translateX(-50%)', backgroundColor: 'red' },
    ]);
    expect(css).toContain('@keyframes marquee {');
    expect(css).toContain('0% { transform: translateX(0%) }');
    expect(css).toContain('100% { transform: translateX(-50%); background-color: red }');
  });

  it('ignores WAAPI metadata keys', () => {
    const css = keyframesCssText('pulse', [
      { offset: 0.5, opacity: '0.5', composite: 'replace', computedOffset: 0.5 },
    ]);
    expect(css).toContain('50% { opacity: 0.5 }');
    expect(css).not.toContain('computedOffset');
    expect(css).not.toContain('composite');
  });

  it('includes a non-linear frame easing as animation-timing-function', () => {
    const css = keyframesCssText('ease-in', [{ offset: 0, opacity: '0', easing: 'cubic-bezier(0.65, 0.05, 0, 1)' }]);
    expect(css).toContain('animation-timing-function: cubic-bezier(0.65, 0.05, 0, 1)');
  });

  it('defaults missing offsets to 0%', () => {
    const css = keyframesCssText('fade', [{ opacity: '0' }]);
    expect(css).toContain('0% { opacity: 0 }');
  });
});
