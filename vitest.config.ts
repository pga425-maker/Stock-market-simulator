import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // 시장 전체를 몇 판씩 돌리는 시험이 있어서 느린 컴퓨터(GitHub)에서도 넉넉하게
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
