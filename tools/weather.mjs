// Drives several routes in one browser, chosen through the menu, and takes pictures along the way.
// usage: [SKIPS=8,40] [SIZE=1600x900] [Q=medium] [CAR=warden] node tools/weather.mjs <base url> <out prefix> <route ...>
import { chromium } from 'playwright-core'
const [base, out, ...routes] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '1600x900').split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 800)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 1500)))
  await page.addInitScript((v) => localStorage.setItem('timberline-4x4', JSON.stringify({ taught: true, ...v })), { route: routes[0], quality: process.env.Q ?? 'medium', vehicle: process.env.CAR ?? 'warden' })
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 50000 })
  const shot = (name) => page.screenshot({ path: `${out}-${name}.jpg`, type: 'jpeg', quality: 88 })
  for (const route of routes) {
    await page.evaluate((id) => {
      const radio = (value) => document.querySelector(`.sheet input[value="${value}"]`)
      for (const w of ['dry', 'rain', 'snow']) { if (radio(id)) break; radio(w).click() }
      if (!radio(id).checked) radio(id).click()
    }, route)
    await page.waitForFunction((id) => app.loaded?.id === id && !app.loading, route, { timeout: 40000 })
    await page.waitForTimeout(500)
    if (!process.env.NOMENU) await shot(`${route}-menu`)
    await page.evaluate(() => document.querySelector('.go').click())
    await page.waitForFunction(() => app.race, null, { timeout: 20000 })
    await page.evaluate(() => { skip(3.2); autopilot(0.8) })
    for (const s of (process.env.SKIPS ?? '8,40').split(',')) {
      await page.evaluate((n) => skip(n), Number(s))
      await page.waitForTimeout(700)
      await shot(`${route}-${s}`)
    }
    console.log(route, JSON.stringify(await page.evaluate(async () => {
      let n = 0; const t = performance.now()
      await new Promise((r) => { const f = () => (++n, performance.now() - t > 1500 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) })
      return { fps: Math.round(n / 1.5), scale: stage.autoScale, damage: stage.car.damage, kmh: Math.round(stage.car.speed * 3.6) }
    })))
    await page.evaluate(() => app.toMenu())
  }
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
