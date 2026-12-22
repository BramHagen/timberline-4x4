import { defineConfig } from 'vite'

// Relative base, so the build works on GitHub Pages and on any folder of your own website.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
})
