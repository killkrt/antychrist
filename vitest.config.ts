import { defineConfig } from 'vitest/config';

/** Whole years take several seconds each, and much longer while the other tests keep the Mac busy. */
export default defineConfig({ test: { testTimeout: 90_000 } });
