import { defineConfig } from 'vitest/config'

// Relative base, so the build works on GitHub Pages and on any folder of your own website.
export default defineConfig({
  base: './',
  // Some tests drive a whole route; a busy or slow computer needs more than the usual 5 seconds.
  // The leaderboard in /server has its own tests.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 40000, hookTimeout: 40000 },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
})
