import { describe, expect, it } from 'vitest';
import { shouldSuggestSafeMode } from '@/lib/heavy-site-hint';

const NOW = Date.parse('2026-12-30T12:00:00.000Z');
const recent = (url: string, error = 'Extraction timed out before the website finished rendering.') => ({
  url,
  error,
  created_at: '2026-12-30T11:00:00.000Z',
});

describe('shouldSuggestSafeMode', () => {
  it('suggests after two recent timeouts for the same normalized URL', () => {
    const failures = [recent('https://example.com/'), recent('https://example.com')];
    expect(shouldSuggestSafeMode(failures, 'https://example.com/', NOW)).toBe(true);
  });

  it('does not suggest after a single timeout', () => {
    expect(shouldSuggestSafeMode([recent('https://example.com/')], 'https://example.com/', NOW)).toBe(false);
  });

  it('ignores non-timeout failures and other sites', () => {
    const failures = [
      recent('https://example.com/', 'Blocked target'),
      recent('https://other.example/', 'Extraction timed out'),
      recent('https://other.example/', 'Extraction timed out'),
    ];
    expect(shouldSuggestSafeMode(failures, 'https://example.com/', NOW)).toBe(false);
  });

  it('ignores timeouts outside the window', () => {
    const old = { url: 'https://example.com/', error: 'timed out', created_at: '2026-12-01T11:00:00.000Z' };
    expect(shouldSuggestSafeMode([old, recent('https://example.com/')], 'https://example.com/', NOW)).toBe(false);
  });
});
