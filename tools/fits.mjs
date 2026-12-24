// Checks that every route, the map and the Drive button fit on the screen, at many window sizes. Pictures of the first few.
// usage: node tools/fits.mjs <base url> [out prefix] [WxH ...]   (LOCKED=car, night, paint or diamond looks at one you still have to win; diamond shows every colour there is)
import { chromium } from 'playwright-core'
const [base, out, ...own] = process.argv.slice(2)
const sizes = own.length ? own : ['1536x730', '1280x585', '1920x945', '1366x625', '2560x1300', '1100x700', '1024x768', '1600x900', '390x664', '360x560', '360x640', '412x740', '320x480', '844x340', '667x331', '568x256', '820x1100', '3440x1440', '2560x1080', '3840x1080', '360x800']
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 1536, height: 730 }, hasTouch: true })
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
  // Some other car has everything, so the menu shows all colours.
  const all = process.env.LOCKED === 'diamond' && Object.fromEntries(['morning-loop', 'ridge-run', 'last-light', 'deep-woods', 'drizzle-loop', 'muddy-hollow', 'night-rain', 'high-water', 'first-snow', 'white-ridge', 'blizzard', 'whiteout'].map((id, i) => [id, { time: 100, splits: Array.from({ length: [10, 12, 14, 8][i % 4] + 1 }, (_, k) => 9 * (k + 1)) }]))
  await page.addInitScript(([route, all]) => localStorage.setItem('timberline-4x4', JSON.stringify({
    route, quality: 'low', taught: true,
    // Two routes with a medal and two without, because the rows differ.
    best: { ...(all && { drover: all }), warden: { 'first-snow': { time: 160, splits: Array(11).fill(16) }, whiteout: { time: 500, splits: Array(9).fill(60) } } },
  })), [process.env.ROUTE ?? 'whiteout', all])
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  const { LOCKED } = process.env
  if (LOCKED === 'night') {
    await page.locator('.trips .pick label', { hasText: 'Night' }).click()
    await page.waitForFunction(() => app.loaded.dayOf && !app.loading)
  } else if (LOCKED === 'paint' || LOCKED === 'diamond') await page.click(`.paints .${LOCKED === 'paint' ? 'matt' : LOCKED} input`)
  else if (LOCKED) {
    await page.click('[aria-label="Previous vehicle"]')
    await page.waitForFunction(() => stage.car.spec.id === 'kestrel')
  }
  for (const size of sizes) {
    const [width, height] = size.split('x').map(Number)
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    console.log(size, await page.evaluate(() => {
      const go = document.querySelector('.go').getBoundingClientRect()
      const floor = innerWidth < innerHeight ? go.top - 6 : innerHeight
      const bad = [...document.querySelectorAll('.route')].filter((r) => r.getBoundingClientRect().bottom > floor + 0.5).map((r) => `${r.querySelector('strong').textContent} is ${Math.round(r.getBoundingClientRect().bottom - floor)} px too low`)
      const wide = [...document.querySelectorAll('.route')].filter((r) => r.scrollWidth > r.clientWidth + 1 || r.querySelector('strong').getBoundingClientRect().height > 30 || r.querySelector('strong').getBoundingClientRect().right > r.querySelector('.facts').getBoundingClientRect().left).length
      // Nothing may stick out sideways, and the title may not run under the buttons.
      const out = ['.go', '.go > *', '.paints', '.paints label', '.who p', '.trips .pick label', '.garage', '.garage label', '.garage button', '.tools', '.sheet'].filter((q) => [...document.querySelectorAll(q)].some((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 0.5 || b.left < -0.5 }))
      for (const q of ['.menu', '.sheet']) { const e = document.querySelector(q); if (e.scrollWidth > e.clientWidth) out.push(`${q} scrolls ${e.scrollWidth - e.clientWidth} px sideways`) }
      const inside = (q, box) => { const b = document.querySelector(box).getBoundingClientRect(); if ([...document.querySelectorAll(q)].some((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > b.right + 0.5 || r.left < b.left - 0.5) })) out.push(`${q} sticks out of ${box}`) }
      inside('.paints label', '.garage > div')
      // Big enough for a thumb, and square.
      const dots = [...document.querySelectorAll('.paints label')].map((e) => e.getBoundingClientRect())
      if (dots.some((r) => r.width < 24 || Math.abs(r.width - r.height) > 0.6)) out.push(`colours of ${Math.round(dots[0].width)}x${Math.round(dots[0].height)}`)
      for (const l of document.querySelectorAll('.trips .pick label')) if (l.scrollWidth > l.clientWidth + 1) out.push(`${l.textContent} does not fit`)
      const go2 = document.querySelector('.go')
      if (go2.scrollHeight > go2.clientHeight + 1 || go2.scrollWidth > go2.clientWidth + 1) out.push('text does not fit in the button')
      const title = document.createRange(); title.selectNodeContents(document.querySelector('.sheet h1'))
      const a = title.getBoundingClientRect(), b = document.querySelector('.tools').getBoundingClientRect()
      if (a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom) out.push('title under the buttons')
      const s = document.querySelector('.sheet').getBoundingClientRect()
      if (innerWidth > innerHeight && b.left < s.right + 4) out.push(`buttons ${Math.round(s.right + 4 - b.left)} px over the routes`)
      if (new Set([...document.querySelectorAll('.chip')].map((e) => Math.round(e.getBoundingClientRect().height))).size > 1) out.push('a button on top has two lines')
      // The car has to keep its own shape, whatever the shape of the window, and stay in the free space.
      const { camera, free } = window.stage.rig
      const e = camera.projectionMatrix.elements
      const stretch = (e[0] * innerWidth) / (e[5] * innerHeight)
      if (Math.abs(stretch - 1) > 0.01) out.push(`car ${stretch.toFixed(2)} times too wide`)
      const g = document.querySelector('.garage').getBoundingClientRect(), m = document.querySelector('.map').getBoundingClientRect(), t = document.querySelector('.trips').getBoundingClientRect()
      return `${bad.length ? bad.join(', ') : 'every route fits'}${wide ? `, ${wide} rows too wide` : ''}${out.length ? `, WRONG: ${out.join(', ')}` : ''} | car in ${Math.round((free.right - free.left) * innerWidth)}x${Math.round((free.bottom - free.top) * innerHeight)} | map ${Math.round(m.width)}x${Math.round(m.height)}, ${dots.length} colours of ${Math.round(dots[0].width)}, card ${Math.round(g.top)}-${Math.round(g.bottom)}, list ${Math.round(t.top)}-${Math.round(t.bottom)}, Drive ${Math.round(go.top)}-${Math.round(go.bottom)}`
    }))
    if (out) await page.screenshot({ path: `${out}-${size}.jpg`, type: 'jpeg', quality: 86 })
  }
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
