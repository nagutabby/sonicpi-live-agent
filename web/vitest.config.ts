import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/setup.ts'],
    maxWorkers: 4,   // 多すぎると、再生の時間を測るテストが不安定になる
    testTimeout: 30_000,
    hookTimeout: 60_000
  }
});
