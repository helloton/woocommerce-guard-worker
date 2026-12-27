import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The tests run inside workerd, the runtime that Cloudflare uses in production
export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  test: {
    include: ['test/**/*.test.js'],
    setupFiles: ['test/support/setup.js'],
    maxWorkers: '100%', // one runtime per CPU core, and each of them runs many files
    isolate: false,
    coverage: {
      provider: 'istanbul', // workerd does not report native coverage
      include: ['src/**'],
      reporter: ['text', 'html'],
      thresholds: { 100: true }, // the run fails below 100% statements, branches, functions or lines
    },
  },
});
