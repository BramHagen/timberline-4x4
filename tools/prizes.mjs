// Checks what you can win: the locked car, the car for six gold medals and the gold paint. Takes pictures of each.
// usage: SIZE=390x664 node tools/prizes.mjs <base url> <out prefix> <locked | car | paint> [vehicle id for the paint]
import { chromium } from 'playwright-core'
const [base, out, part, vehicle = 'warden'] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '390x664').split('x').map(Number)
const touch = Math.min(width, height) < 500
const ROUTES = [['morning-loop', 10], ['ridge-run', 12], ['last-light', 14], ['deep-woods', 8], ['drizzle-loop', 10], ['muddy-hollow', 12], ['night-rain', 14], ['high-water', 8], ['first-snow', 10], ['white-ridge', 12], ['blizzard', 14], ['whiteout', 8]]
/** Gold or better on some routes: 100 seconds is fast enough for all of them. */
const gold = (from, to) => Object.fromEntries(ROUTES.slice(from, to).map(([id, controls]) => [id, { time: 100, splits: Array.from({ length: controls + 1 }, (_, i) => 9 * (i + 1)) }]))
const saves = {
  locked: { vehicle: 'drover', best: { warden: gold(1, 4), drover: gold(1, 2) } },
  car: { vehicle: 'warden', best: { warden: gold(1, 4), drover: gold(1, 3) } },
  // Another car has the first route, or this gold would open the night routes as well.
  paint: { vehicle, best: { meridian: gold(0, 1), [vehicle]: gold(1, 12) } },
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const say = (what, good, more = '') => console.log(part, `${width}x${height}`, good ? 'ok   ' : 'WRONG', what, more)
try {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 300)))
  await page.addInitScript((s) => { if (!localStorage.length) localStorage.setItem('timberline-4x4', JSON.stringify(s)) }, { route: 'morning-loop', quality: 'low', taught: true, ...saves[part] })
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  const shot = async (name) => { await page.waitForTimeout(900); await page.screenshot({ path: `${out}-${part}-${width}x${height}-${name}.jpg`, type: 'jpeg', quality: 88 }) }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('timberline-4x4')))
  const shown = (id) => page.waitForFunction((i) => stage.car?.spec.id === i, id)
  /** Lets the autopilot drive the route, in a time that is good for gold. */
  const win = async () => {
    await page.click('.go')
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 25000 })
    await page.evaluate(() => { autopilot(0.8); for (let i = 0; i < 900 && app.race.phase !== 'finished'; i++) { app.race.time = Math.min(app.race.time, 120); skip(0.5) } })
    await page.waitForSelector('dialog.result')
  }
  if (part === 'locked') {
    await page.click('[aria-label="Next vehicle"]')
    await shown('kestrel')
    const text = await page.textContent('.go')
    say('the Kestrel is locked, with your medals so far', text.includes('4 of 6') && await page.isDisabled('.go'), text)
    say('it is not saved as your car', (await saved()).vehicle === 'drover')
    await shot('car')
    await page.click('[aria-label="Next vehicle"]')
    await shown('warden')
    const medals = await page.locator('.route .medal:is(.gold, .platinum)').count()
    say('the list shows the medals of this car', medals === 3 && (await page.textContent('.tally')).startsWith('3/12'), `${medals} gold`)
    await page.click('.paints .metal input')
    const look = () => page.evaluate(() => stage.carView.uniforms.uSurf.value[0].y)
    say('you can look at the gold paint', await look() === 1, await page.textContent('.who p'))
    await shot('paint')
    await page.click('.go')
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 25000 })
    say('but not drive with it', await look() === 0 && !(await saved()).paint.warden)
  } else {
    await win()
    const text = await page.textContent('dialog.result')
    if (part === 'car') say('the sixth gold medal brings the car', text.includes('New car: the Kestrel'), await page.textContent('dialog .note'))
    else say('the last gold medal brings the paint', text.includes('Gold paint for the '), await page.textContent('dialog .note'))
    await shot('result')
    await page.click('dialog .row .button:not(.main)')
    if (part === 'car') await shown('kestrel')
    await page.waitForTimeout(400)
    const s = await saved()
    say('it stands ready in the menu', !(await page.isDisabled('.go')) && (part === 'car' ? s.vehicle === 'kestrel' : s.paint[vehicle] === 4), await page.textContent('.go'))
    await shot('menu')
    await page.click('.go')
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 25000 })
    await page.evaluate(() => { autopilot(0.8); skip(14) })
    await shot('drive')
    const now = await page.evaluate(() => ({ car: stage.car.spec.id, metal: stage.carView.uniforms.uSurf.value[0].y }))
    say('and you drive it', part === 'car' ? now.car === 'kestrel' : now.metal === 1, JSON.stringify(now))
    await page.reload()
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
    say('it is still yours after a reload', (await page.evaluate(() => stage.car.spec.id)) === (part === 'car' ? 'kestrel' : vehicle) && (part === 'car' || await page.evaluate(() => stage.carView.uniforms.uSurf.value[0].y) === 1))
  }
} catch (e) { console.log(part, 'STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
