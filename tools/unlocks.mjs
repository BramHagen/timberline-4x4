// Checks the ghost car, the night routes, platinum, the hidden car and the special paint, the way a player meets them. Takes pictures.
// usage: SIZE=390x664 node tools/unlocks.mjs <base url> <out prefix> <ghost | night | platinum | creator | original | matt | camo | list | list-all>
import { chromium } from 'playwright-core'
const [base, out, part] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '390x664').split('x').map(Number)
const touch = Math.min(width, height) < 500
const CONTROLS = { 'morning-loop': 10, 'ridge-run': 12, 'last-light': 14, 'deep-woods': 8, 'high-water': 8, whiteout: 8, 'drizzle-loop': 10, 'muddy-hollow': 12, 'night-rain': 14, 'first-snow': 10, 'white-ridge': 12, blizzard: 14 }
const runs = (list) => Object.fromEntries(Object.entries(list).map(([id, time]) => [id, { time, splits: Array.from({ length: CONTROLS[id] + 1 }, (_, i) => (time * (i + 1)) / (CONTROLS[id] + 1)) }]))
const saves = {
  ghost: {},
  night: { best: { warden: runs({ 'ridge-run': 170, 'last-light': 180 }), drover: runs({ 'deep-woods': 300 }) } },
  platinum: { best: { warden: runs({ 'morning-loop': 141 }) } },
  // Everything as good as the creator, except for one route.
  creator: { vehicle: 'drover', paint: { drover: 4 }, best: { drover: runs({ 'morning-loop': 120, 'ridge-run': 150.27, 'last-light': 182.13, 'deep-woods': 255.19, 'drizzle-loop': 124.21, 'muddy-hollow': 143.55, 'night-rain': 186.38, 'high-water': 220.11, 'first-snow': 158.59, 'white-ridge': 161.5, blizzard: 172.54, whiteout: 225.16 }) } },
  original: { route: 'whiteout', vehicle: 'drover', best: { warden: runs({ 'deep-woods': 650 }), drover: runs({ 'high-water': 600 }) } },
  matt: { route: 'last-light' },
  // Three gold medals, two dry ones among them, and a medal on one Extreme route. Two are good for platinum, and one of those for the creator medal.
  list: { vehicle: 'drover', best: { warden: runs({ 'ridge-run': 170 }), drover: runs({ 'last-light': 180, 'drizzle-loop': 130, 'deep-woods': 650 }) }, clean: ['drover'] },
  'list-all': { vehicle: 'original', best: { original: runs(Object.fromEntries(Object.keys(CONTROLS).map((id) => [id, 100]))) }, clean: ['original'] },
  camo: { route: 'whiteout', best: { warden: runs({ 'deep-woods': 1650, 'high-water': 1600 }) } },
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const say = (what, good, more = '') => console.log(part, `${width}x${height}`, good ? 'ok   ' : 'WRONG', what, more)
try {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
  const page = await context.newPage()
  page.setDefaultTimeout(25000)
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 400)))
  await page.addInitScript((s) => { if (!localStorage.length) localStorage.setItem('timberline-4x4', JSON.stringify(s)) }, { route: 'morning-loop', vehicle: 'warden', quality: process.env.QUALITY ?? 'low', taught: true, ...saves[part] })
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: `${out}-${part}-${width}x${height}-${name}.jpg`, type: 'jpeg', quality: 90 }) }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('timberline-4x4')))
  const go = async () => {
    await page.click('.go')
    await page.waitForFunction(() => app.race?.phase === 'driving' && !app.dialog, null, { timeout: 30000 })
  }
  /** The autopilot drives to the finish, with the clock never above `limit`. */
  const finish = async (pace, limit = 1e9) => {
    await page.evaluate(([pace, limit]) => { autopilot(pace); for (let i = 0; i < 1400 && app.race.phase !== 'finished'; i++) { app.race.time = Math.min(app.race.time, limit); skip(0.5) } }, [pace, limit])
    await page.waitForSelector('dialog.result')
    return page.textContent('dialog.result')
  }
  const ghost = () => page.evaluate(() => { const g = stage.carView.ghost, p = stage.car.body.translation(); return { run: !!g.run, seen: g.group.visible, show: +g.show.value.toFixed(2), away: +Math.hypot(g.group.position.x - p.x, g.group.position.z - p.z).toFixed(1) } })
  const toggle = async (value) => {
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog.paused')
    await page.locator('dialog.paused label', { hasText: new RegExp(`^${value}$`) }).last().click()
    await shot(`pause-${value}`)
    await page.click('dialog .button.main')
    await page.waitForFunction(() => !app.dialog && app.getReady === 0)
  }

  if (part.startsWith('list')) {
    const all = part === 'list-all'
    await page.click('.chip[aria-label="Unlocks"]')
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.unlocks li')].map((l) => `${l.querySelector('strong').textContent}: ${l.querySelector('b').textContent}`))
    const paints = (...far) => ['Matt black', 'Camouflage', 'Gold', 'Platinum', 'Diamond'].map((p, i) => `${p} paint: ${far[i]}`)
    const is = async (what, ...want) => { const got = await rows(); say(what, got.join() === want.join(), got.join(', ')) }
    const yes = 'Unlocked'
    if (all) await is('everything is unlocked, and the secret is out', `New car: the Kestrel: ${yes}`, `Night routes: ${yes}`, `Secret unlock: the Original: ${yes}`, ...paints(yes, yes, yes, yes, yes))
    else {
      const cars = ['New car: the Kestrel: 3 of 6', 'Night routes: 2 of 4', 'Secret unlock: 1 of 3']
      await is('it starts with the car in the picture', ...cars, ...paints(yes, '1 of 3', '2 of 12', '2 of 12', '1 of 12'))
      say('nothing gives the secret away', !(await page.evaluate(() => document.querySelector('dialog').innerHTML)).includes('Original'))
      await page.selectOption('.whose select', 'warden')
      await is('another car has its own paint', ...cars, ...paints('0 of 1', '0 of 3', '1 of 12', '0 of 12', '0 of 12'))
    }
    await shot('top')
    say('nothing sticks out sideways', await page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth }))
    await page.evaluate(() => document.querySelector('dialog').scrollTo(0, 9999))
    await shot('end')
    await page.click('dialog .button')
    await page.waitForSelector('dialog', { state: 'detached', timeout: 3000 })
    say('and back to the menu', await page.evaluate(() => app.dialog === null && app.mode === 'menu'), await page.textContent('.go'))
  } else if (part === 'ghost') {
    await go()
    say('no ghost on your first drive', !(await ghost()).run)
    await finish(0.85)
    const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('ghost')).map((k) => [k, localStorage.getItem(k).length]))
    say('the drive is kept', kept.length === 1, JSON.stringify(kept))
    await page.click('dialog .button.main')
    await page.waitForFunction(() => app.race?.phase === 'driving' && app.mode === 'race')
    const start = await ghost()
    say('it stands where you stand, so you do not see it yet', start.run && !start.seen, JSON.stringify(start))
    const programs = () => page.evaluate(() => stage.renderer.info.programs.length)
    const ready = await programs()
    // Slower than last time, so the ghost gets ahead.
    await page.evaluate(() => { autopilot(0.74); skip(16) })
    await page.waitForTimeout(300)
    const ahead = await ghost()
    say('it drives ahead of you', ahead.seen && ahead.away > 6 && ahead.away < 80, JSON.stringify(ahead))
    say('nothing had to be prepared for it while driving', (await programs()) === ready, `${ready} programs`)
    await shot('ahead')
    await toggle('Off')
    await page.waitForTimeout(200)
    say('off: it is gone, also from the map', !(await ghost()).run && !(await page.evaluate(() => stage.carView.ghost.place)) && (await saved()).ghost === 'off')
    await toggle('My best')
    await page.waitForTimeout(200)
    say('my best: it is back', (await ghost()).run && (await saved()).ghost === 'mine')
    const text = await finish(0.95)
    say('a faster drive becomes the new ghost', text.includes('faster than your best'), await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('ghost')).map((k) => localStorage.getItem(k).split('|')[0]).join()))
  } else if (part === 'night') {
    await page.locator('.trips .pick label', { hasText: 'Night' }).click()
    await page.waitForFunction(() => stage.world?.cfg.id === 'midnight-loop' && !document.getElementById('veil').classList.contains('on'))
    const text = await page.textContent('.go')
    say('you can look at the night routes but not drive them', await page.isDisabled('.go') && text.includes('3 of 4'), text)
    say('and that is not saved as your route', (await saved()).route === 'morning-loop')
    await shot('locked')
    await page.locator('.trips .pick label', { hasText: 'Dry' }).click()
    await page.waitForFunction(() => stage.world?.cfg.id === 'morning-loop' && !document.getElementById('veil').classList.contains('on'))
    await go()
    const result = await finish(0.8, 135)
    say('gold on the last dry route opens them', result.includes('The night routes are open'), await page.textContent('dialog .note'))
    await shot('result')
    await page.click('dialog .row .button:not(.main)')
    await page.waitForFunction(() => stage.world?.cfg.id === 'midnight-loop' && !document.getElementById('veil').classList.contains('on'))
    say('they are ready in the menu', !(await page.isDisabled('.go')) && (await saved()).route === 'midnight-loop')
    await shot('menu')
    for (const name of ['Midnight loop', 'Moonlit ridge', 'Lights out', 'Dark woods']) {
      await page.locator('.route', { hasText: name }).click()
      await page.waitForFunction((n) => app.loaded?.name === n && !app.loading, name)
      await go()
      await page.evaluate(() => { autopilot(0.8); skip(19) })
      await shot(name.replace(' ', '-').toLowerCase())
      await page.evaluate(() => app.toMenu())
    }
  } else if (part === 'creator') {
    const look = () => page.evaluate(() => ({ metal: stage.carView.uniforms.uSurf.value[0].y, locks: document.querySelectorAll('.paints svg').length, tally: document.querySelector('.tally').textContent, medals: [...document.querySelectorAll('.route .medal')].map((m) => m.className.split(' ')[1]).join() }))
    say('who has platinum sees the time of the creator', (await page.textContent('.about')).includes("The creator's time: 1:48.9"), JSON.stringify(await look()))
    say('the gold paint is still on the car', (await look()).metal === 1)
    const colours = () => page.evaluate(() => [...document.querySelectorAll('.paints label')].map((l) => l.title + (l.querySelector('svg') ? ' (locked)' : '')).slice(4).join(', '))
    say('gold, platinum and diamond stand on the right, in that order', (await colours()) === 'Matt black (locked), Camouflage, Gold, Platinum, Diamond (locked)', await colours())
    await shot('before')
    const cars = []
    for (let i = 0; i < 5; i++) { cars.push(await page.textContent('.who h2')); await page.click('[aria-label="Next vehicle"]') }
    say('five cars', new Set(cars).size === 5, cars.join())
    await page.waitForFunction(() => stage.car.spec.id === 'drover')
    say('the night routes are open', await page.locator('.trips .shut').count() === 0)
    await go()
    const line = await page.evaluate(() => { const s = document.querySelector('.clock span'), r = document.createRange(); r.selectNodeContents(s); return [s.textContent, Math.round(r.getBoundingClientRect().right), Math.round(document.querySelector('.dash').getBoundingClientRect().left)] })
    say('the clock counts down to it, and it fits', line[0].startsWith('Creator') && (!touch || line[1] < line[2]), line.join())
    await shot('drive')
    const text = await finish(0.9, 100)
    say('the table fits', await page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth }))
    say('you win it', text.includes('Creator') && await page.locator('dialog .medal.creator').count() === 1, await page.textContent('dialog .total'))
    say('and the diamond paint with it', text.includes('Diamond paint for the Drover'), await page.textContent('.prize'))
    await shot('result')
    await page.click('dialog .row .button:not(.main)')
    await page.waitForTimeout(400)
    say('it is in the list and counts as gold', (await look()).medals === 'creator,creator,creator,creator' && (await look()).tally.startsWith('12/12'), JSON.stringify(await look()))
    say('the diamond paint is on the car', (await saved()).paint.drover === 8 && await page.evaluate(() => stage.carView.uniforms.uSurf.value[0].z) === 2)
    await shot('menu')
    await page.click('.paints .platinum input')
    await shot('platinum')
    await page.reload()
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
    say('platinum is still there after a reload', await page.locator('.paints .platinum input').isChecked() && (await saved()).paint.drover === 7)
  } else if (part === 'platinum') {
    say('the menu tells who has gold', (await page.textContent('.about')).includes('Platinum: 2:08'))
    await go()
    say('and so does the clock', /Plat/.test(await page.textContent('.clock span')), await page.textContent('.clock span'))
    await shot('drive')
    const text = await finish(0.8, 120)
    say('you win it', text.includes('Platinum') && await page.locator('dialog .medal.platinum').count() === 1, await page.textContent('dialog .total'))
    await shot('result')
    await page.click('dialog .row .button:not(.main)')
    say('it still counts as gold', (await page.textContent('.tally')).startsWith('1/12') && await page.locator('.route .medal.platinum').count() === 1)
    await shot('menu')
  } else {
    const wants = { original: 'New car: the Original', matt: 'Matt black paint for the Warden', camo: 'Camouflage paint for the Warden' }[part]
    if (part === 'original') {
      await page.click('[aria-label="Next vehicle"]')
      await page.click('[aria-label="Next vehicle"]')
      await page.waitForFunction(() => stage.car.spec.id === 'warden')
      say('nobody tells you about it', true)
    } else {
      await page.click(`.paints .${part} input`)
      say('you can look at the colour', true, await page.textContent('.who p'))
      await shot('locked')
    }
    await go()
    const text = await finish(part === 'matt' ? 0.8 : 0.7, 700)
    say('you win it', text.includes(wants), `${await page.textContent('dialog .note')} | ${await page.textContent('.prize')}`)
    await shot('result')
    await page.click('dialog .row .button:not(.main)')
    if (part === 'original') await page.waitForFunction(() => stage.car.spec.id === 'original')
    say('it stands ready in the menu', !(await page.isDisabled('.go')), JSON.stringify({ ...(await saved()), best: undefined }))
    await shot('menu')
    await go()
    await page.evaluate(() => { autopilot(0.7); skip(12) })
    await shot('drive')
    await page.reload()
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
    say('it is still yours after a reload', part === 'original' ? await page.evaluate(() => stage.car.spec.id) === 'original' : await page.locator(`.paints .${part} input`).isChecked())
  }
} catch (e) { console.log(part, 'STOPPED', e.message.slice(0, 600)) } finally { await browser.close() }
