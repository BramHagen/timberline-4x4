// Measures how long a frame takes on the GPU, and what each part of the scene adds to that.
// usage: node tools/perf.mjs <url> [seconds to skip ahead]
import { chromium } from 'playwright-core'
const [url, skip = '14'] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '1920x1200').split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const page = await browser.newPage({ viewport: { width, height } })
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 800)))
try {
  await page.addInitScript(([route, vehicle]) => localStorage.setItem('timberline-4x4', JSON.stringify({ route, vehicle, quality: new URLSearchParams(location.search).get('q') ?? 'medium', taught: true })), [process.env.ROUTE ?? 'morning-loop', process.env.CAR ?? 'warden'])
  await page.goto(url)
  await page.waitForFunction(() => window.ready, null, { timeout: 50000 })
  if (!process.env.MENU) {
    await page.evaluate(() => document.querySelector('.go').click())
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 15000 })
    await page.evaluate(() => void autopilot(0.8))
  }
  await page.evaluate((n) => window.skip(n), Number(skip))
  console.log(JSON.stringify(await page.evaluate(async () => {
    const s = stage, gl = s.renderer.getContext(), px = new Uint8Array(4)
    app.loop = () => {}
    s.adapt = () => {}
    const run = (n) => {
      const t = performance.now()
      for (let i = 0; i < n; i++) s.frame(0.0001, 1)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      return (performance.now() - t) / n
    }
    const time = async () => {
      run(6)
      const all = []
      for (let i = 0; i < 5; i++) { all.push(run(10)); await new Promise((r) => setTimeout(r)) }
      return all.sort((a, b) => a - b)[2]
    }
    const cpu = () => { const t = performance.now(); for (let i = 0; i < 20; i++) s.update(0.0001, 1, false); return +((performance.now() - t) / 20).toFixed(2) }
    const out = { size: [s.renderer.domElement.width, s.renderer.domElement.height], all: +(await time()).toFixed(1), updateCpu: cpu() }
    const without = async (name, off, on) => { off(); const t = await time(); on(); out['-' + name] = +(out.all - t).toFixed(1) }
    const hide = (name, o) => without(name, () => (o.visible = false), () => (o.visible = true))
    await hide('forest', s.forest.group)
    await hide('undergrowth', s.undergrowth.group)
    await hide('grass', s.undergrowth.grass)
    await hide('terrain', s.terrain.group)
    await hide('car', s.carView.group)
    // A ghost six metres beside the car, where it takes up a lot of the picture.
    const g = s.carView.ghost, c = s.car.body, p = c.translation(), q0 = c.rotation()
    const run2 = { time: 1e9, pose: () => ({ x: p.x + 6, y: p.y, z: p.z + 6, q: [q0.x, q0.y, q0.z, q0.w], steer: 0 }) }
    // On and off in turns, because the difference is smaller than what the computer does on its own.
    const more = []
    for (let i = 0; i < 24; i++) {
      const pair = [null, run2].map((r) => { g.run = r; run(2); return run(6) })
      more.push(pair[1] - pair[0])
      await new Promise((r) => setTimeout(r))
    }
    g.run = null
    out.ghost = +more.sort((a, b) => a - b)[12].toFixed(2)
    await hide('far trees', s.forest.far.mesh)
    await without('shadows', () => { s.renderer.shadowMap.autoUpdate = false }, () => { s.renderer.shadowMap.autoUpdate = true })
    const q = s.quality
    await without("msaa", () => { s.post.setQuality({ ...q, msaa: 0 }) }, () => s.post.setQuality(q))
    out.again = +(await time()).toFixed(1)
    return out
  })))
} finally { await browser.close() }
