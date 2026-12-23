import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Cloudflare hands out a file of numbers as it is. This does the same for the tests.
  plugins: [{ name: 'bin', enforce: 'pre', load: (id) => (id.endsWith('.bin') ? `export default Uint8Array.from(atob('${readFileSync(id).toString('base64')}'), (c) => c.charCodeAt(0)).buffer` : null) }],
  test: { include: ['test/**/*.test.ts'], testTimeout: 40000, hookTimeout: 60000 },
})
