import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = fileURLToPath(new URL('src/', import.meta.url));

export default defineConfig({
  // The example imports the package by name, and is tested with the source.
  resolve: {
    alias: [
      {
        find: /^sirdar-force-graph$/,
        replacement: `${source}core/index.ts`,
      },
      {
        find: /^sirdar-force-graph\/(react|3d)$/,
        replacement: `${source}$1/index.ts`,
      },
      {
        find: /^sirdar-force-graph\/style\.css$/,
        replacement: `${source}style.css`,
      },
    ],
  },
  test: {
    // A test folder may still be empty.
    passWithNoTests: true,
    // With more, a test can exceed its time limit beside other files.
    maxWorkers: 2,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'jsdom',
          include: ['tests/integration/**/*.test.{ts,tsx}'],
          setupFiles: ['tests/helpers/setup.ts'],
          // Here the graph is drawn: alone a test takes seconds, and several
          // times as long on a loaded machine. A hang still fails.
          testTimeout: 60_000,
        },
      },
    ],
  },
});
