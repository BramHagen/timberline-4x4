// Takes screenshots in real Chrome on the real GPU.
// usage: node tools/shot.mjs <url> <out prefix> [seconds to skip ahead ...]
import { chromium } from 'playwright-core'
const [url, out, ...skips] = process.argv.slice(2)
const [w, h] = (process.env.SIZE ?? '1600x900').split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: w, height: h } })
page.on('console', (m) => ['error', 'warning', 'log'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 1500)))
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 1500)))
try {
  await page.goto(url)
  await page.waitForFunction(() => window.ready, null, { timeout: 50000 })
  for (const s of skips.length ? skips : ['1']) {
    await page.evaluate((n) => window.skip(n), Number(s))
    if (process.env.EVAL) await page.evaluate(process.env.EVAL)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${out}-${s}.jpg`, type: 'jpeg', quality: 88 })
  }
  console.log(JSON.stringify(await page.evaluate(async () => {
    const g = stage.renderer.getContext(), i = stage.renderer.info
    const d = g.getExtension('WEBGL_debug_renderer_info')
    let n = 0; const t = performance.now()
    await new Promise((r) => { const f = () => (++n, performance.now() - t > 3000 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) })
    return { gpu: d && g.getParameter(d.UNMASKED_RENDERER_WEBGL), fps: +(n / 3).toFixed(1), calls: i.render.calls, tris: i.render.triangles, size: [stage.renderer.domElement.width, stage.renderer.domElement.height], auto: stage.autoScale }
  })))
} finally { await browser.close() }
