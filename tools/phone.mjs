// Pictures of every screen at the sizes real phones give a web page (screen minus browser bars).
// usage: node tools/phone.mjs <base url> <out prefix> <WxH ...>
import { chromium } from 'playwright-core'
const [base, out, ...sizes] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const size of sizes) {
    const [width, height] = size.split('x').map(Number)
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => console.log(size, '[pageerror]', e.stack.slice(0, 500)))
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(size, m.text().slice(0, 300)))
    const shot = (name) => page.screenshot({ path: `${out}-${size}-${name}.jpg`, type: 'jpeg', quality: 88 })
    // A best run already exists, so the messages at the controls are the long version.
    await page.addInitScript((route) => localStorage.setItem('timberline-4x4', JSON.stringify({ route, quality: 'low', taught: true, best: { warden: { [route]: { time: 150, splits: Array.from({ length: 11 }, (_, i) => 13 * (i + 1)) } } } })), process.env.ROUTE ?? 'morning-loop')
    await page.goto(`${base}?dev`)
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
    await page.waitForTimeout(700)
    await shot('menu')
    await page.tap('.tools button')
    await page.waitForTimeout(300)
    await shot('help')
    await page.tap('dialog .button')
    await page.waitForTimeout(200)
    await page.tap('.go')
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 20000 })
    await page.evaluate(() => { autopilot(0.8); while (app.race.next < 1) skip(0.2) })
    await page.waitForTimeout(500)
    await shot('drive')
    await page.evaluate(() => { stage.car.damage = 72; app.pilot = { drive: () => ({ drive: 0, steer: 0, handbrake: true }), reset() {} }; skip(3)
      // Turn the car on its roof, so the button to get back appears.
      const b = stage.car.body, p = b.translation()
      b.setTranslation({ x: p.x, y: p.y + 2.2, z: p.z }, true); b.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true); skip(3.5); app.hud.lost = app.race.next; app.hud.say('You missed control 2', 'Turn around and drive between the flags.', 3.5, 'slow') })
    await page.waitForTimeout(400)
    await shot('stuck')
    // Nothing on the driving screen may touch anything else, or fall off the screen.
    for (const [w, h] of [[width, height], ...(width < height ? [[320, 454]] : [[568, 256]])]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(250)
      const bad = await page.evaluate(() => {
        const names = ['.goal .dial', '.goal b', '.clock b', '.clock span', '.speed', '.hurt', '.corner', '.mini', '.rescue', '.say:not(.off)', '.pads .left', '.pads .right', '.pads .gas', '.pads .stop']
        const box = names.map((n) => [n, document.querySelector(`.hud ${n}`)?.getBoundingClientRect()]).filter(([, r]) => r?.width)
        const out = box.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(([n]) => `${n} is off the screen`)
        box.forEach(([a, p], i) => box.slice(i + 1).forEach(([b, q]) => { if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} touches ${b}`) }))
        return out
      })
      if (w !== width) await page.screenshot({ path: `${out}-tiny-${w}x${h}.jpg`, type: 'jpeg', quality: 88 })
      console.log(`${w}x${h}`, bad.length ? bad.join(', ') : 'nothing overlaps')
    }
    await page.setViewportSize({ width, height })
    const time = await page.evaluate(() => app.race.time)
    await page.tap('.rescue')
    await page.waitForTimeout(400)
    console.log(size, 'after the button:', JSON.stringify(await page.evaluate((t) => ({ upright: +stage.car.upright.toFixed(2), added: +(app.race.time - t).toFixed(1), button: !app.hud.rescue.hidden, damage: Math.round(stage.car.damage) }), time)))
    await page.evaluate(() => { stage.car.damage = 100 })
    await page.waitForTimeout(900)
    await shot('wreck')
    await page.waitForFunction(() => app.race.phase === 'driving')
    await page.tap('[aria-label=Pause]')
    await page.waitForTimeout(500)
    await shot('pause')
    // The light switch works while paused. After that you get three seconds to find the pedals, and nothing may move.
    const lights = () => page.evaluate(() => stage.carView.lights)
    const was = await lights()
    const flip = (on) => page.locator('.paused label', { hasText: on ? /^On$/ : /^Off$/ }).first().tap()
    await flip(!was)
    const now = await lights()
    if (was) await flip(true)
    await page.evaluate(() => { app.pilot = null })
    const at = () => page.evaluate(() => { const p = stage.car.body.translation(); return { t: app.race.time, x: p.x, z: p.z, v: stage.car.speed, count: document.querySelector('.count').textContent, left: app.getReady } })
    const before = await at()
    await page.tap('dialog .main')
    const gas = await page.locator('.pads .gas').boundingBox()
    const touch = await context.newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2 }] })
    await page.waitForFunction(() => app.getReady < 1.6)
    const during = await at()
    await shot('ready')
    await page.waitForFunction(() => app.getReady === 0)
    await page.waitForTimeout(1200)
    const after = await at()
    // Quick double taps with the other thumb, on the steering and just beside it: the car steers, and the browser does nothing with them.
    await page.evaluate(() => { window.taps = []; addEventListener('touchstart', (e) => taps.push(e.defaultPrevented)) })
    const thumb = { x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 0 }
    const left = await page.locator('.pads .left').boundingBox()
    const steered = []
    for (const [x, y] of [[left.x + left.width / 2, left.y + left.height / 2], [left.x + left.width + 5, left.y + left.height / 2], [left.x + left.width / 2, left.y - 20]]) {
      for (let i = 0; i < 2; i++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb, { x, y, id: 1 }] })
        steered.push(await page.evaluate(() => app.input.touch.left && app.input.touch.gas))
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x, y, id: 1 }] })
      }
    }
    const taps = await page.evaluate(() => ({ kept: taps.length === 6 && taps.every(Boolean), zoom: visualViewport.scale, selected: String(getSelection()), text: [...document.querySelectorAll('#ui *')].filter((e) => !e.children.length && e.textContent && getComputedStyle(e).userSelect !== 'none').length, gas: app.input.touch.gas, left: app.input.touch.left }))
    const good = steered.join() === 'true,true,false,false,false,false' && taps.kept && taps.zoom === 1 && !taps.selected && !taps.text && taps.gas && !taps.left
    console.log(size, 'double taps:', good ? 'only steer' : `WRONG: ${steered} ${JSON.stringify(taps)}`)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    console.log(size, 'lights', was, '->', now, '| waiting:', during.count, 'clock', +(during.t - before.t).toFixed(2), 'moved', +Math.hypot(during.x - before.x, during.z - before.z).toFixed(3), '| after:', after.count, 'clock +' + (after.t - before.t).toFixed(1), 'speed', +(after.v * 3.6).toFixed(0), 'km/h')
    await page.evaluate(() => { autopilot(0.8); for (let i = 0; i < 700 && app.race.phase !== 'finished'; i++) skip(0.5) })
    await page.waitForTimeout(3000)
    await shot('result')
    await context.close()
  }
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
