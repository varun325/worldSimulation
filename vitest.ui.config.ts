import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['tests/ui/**/*.spec.ts'], testTimeout: 90_000, hookTimeout: 120_000, fileParallelism: false, pool: 'forks' },
});
