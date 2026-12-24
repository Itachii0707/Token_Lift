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
      // Ratchet-up floors set just below measured 2026-12-24 all-files levels
      // (statements 37.2 / branches 36.0 / functions 40.1 / lines 37.9).
      thresholds: {
        statements: 35,
        branches: 33,
        functions: 37,
        lines: 35,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
