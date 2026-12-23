import { defineConfig } from 'vitest/config';

/** Whole years take a few seconds each, and longer while the Mac is busy with something else. */
export default defineConfig({ test: { testTimeout: 30_000 } });
