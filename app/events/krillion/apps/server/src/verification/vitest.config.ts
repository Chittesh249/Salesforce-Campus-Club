import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Vite's postcss config search walks up the directory tree and hits a
  // BOM-corrupted package.json at app/events/krillion (not ours to fix —
  // out of scope for M3). Giving it an inline (empty) postcss config
  // short-circuits that search instead of disabling CSS outright.
  css: { postcss: { plugins: [] } },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
  },
});
