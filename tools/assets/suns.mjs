// Finds the sun in every sky picture, for the list in src/world/ground.ts. Run it again after changing a sky.
// usage: node tools/assets/suns.mjs <base url>
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
const names = readdirSync(new URL('../../public/sky/', import.meta.url)).map((f) => f.replace('.jpg', ''))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.goto(new URL('icon.svg', process.argv[2]).href)
  console.log(await page.evaluate(async (names) => {
    const w = 512, h = 128, out = []
    for (const id of names) {
      const image = await createImageBitmap(await (await fetch(`./sky/${id}.jpg`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' })
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })
      // Loaded upside down like the game does, and turned back to read it.
      g.translate(0, h)
      g.scale(1, -1)
      g.drawImage(image, 0, 0, w, h)
      const p = g.getImageData(0, 0, w, h).data
      const light = Array.from({ length: w * h }, (_, i) => p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2])
      const best = light.reduce((a, b) => Math.max(a, b))
      let first = -1, x = 0, y = 0, n = 0
      light.forEach((v, i) => {
        if (v < best - 3) return
        if (first < 0) first = i % w
        // Only the brightest spot itself, not another one further along.
        if (Math.abs((i % w) - first) > w / 8) return
        x += i % w; y += Math.floor(i / w); n++
      })
      const az = ((x / n + 0.5) / w) * Math.PI * 2
      // The picture runs from straight up to 6 degrees below the horizon.
      const el = ((90 - ((y / n + 0.5) / h) * 96) * Math.PI) / 180
      out.push(`${id}: [${Math.atan2(Math.sin(az), Math.cos(az)).toFixed(4)}, ${el.toFixed(4)}]`)
    }
    return out.join('\n')
  }, names))
} finally { await browser.close() }
