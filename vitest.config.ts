import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // 4 物理核上限制并发 worker 数，避免默认高并发在 Windows 上互相抢占导致超时
    maxWorkers: 4,
    testTimeout: 30000,
  },
});
