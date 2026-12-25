import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Playwright browser tests live in e2e/ and run via playwright.config.ts, not Vitest.
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', 'src/app/**/loading.tsx', 'src/app/global-error.tsx'],
      reporter: ['text'],
      // Ratchet-up floors set just below measured 2026-12-25 all-files levels
      // (statements 37.7 / branches 37.9 / functions 40.6 / lines 38.4).
      // Target 45/40/45/45 (Phase 9) once more surface tests land — raise in steps.
      thresholds: {
        statements: 36,
        branches: 36,
        functions: 39,
        lines: 37,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
