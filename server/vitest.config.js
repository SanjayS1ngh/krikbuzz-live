import { defineConfig } from 'vitest/config';
import { TEST_WORKERS } from './tests/testDb.js';

export default defineConfig({
  test: {
    globalSetup: ['tests/globalSetup.js'],
    setupFiles: ['tests/setupEnv.js'],
    // One database per worker, so test files can safely run in parallel.
    maxWorkers: TEST_WORKERS,
    testTimeout: 15000,
  },
});
