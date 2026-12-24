// Checks the times of the leaderboard under the clock, and the choice of whose times yours are compared with at the controls. Takes pictures.
// Plays the leaderboard itself, so it needs no server. Its number one drives what the autopilot just drove.
// usage: SIZE=390x664 node tools/times.mjs <base url> <out prefix>
import { chromium } from 'playwright-core'
const [base, out] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '390x664').split('x').map(Number)
const touch = Math.min(width, height) < 500
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const say = (what, good, more = '') => console.log(`${width}x${height}`, good ? 'ok   ' : 'WRONG', what, more)
try {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
  const page = await context.newPage()
  page.setDefaultTimeout(25000)
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
  let rows = null
  let first = null
  await page.route('**/localhost:8787/**', (r) => {
    const what = new URL(r.request().url()).pathname.split('/')[1]
    const headers = { 'access-control-allow-origin': '*' }
    if (!rows) return r.abort()
    if (what === 'top') return r.fulfill({ json: { rows }, headers })
    return what === 'ghost' && first ? r.fulfill({ json: first, headers }) : r.fulfill({ status: 404, json: { error: 'nobody' }, headers })
  })
  await page.addInitScript(() => {
    if (localStorage.length) return
    localStorage.setItem('timberline-4x4', JSON.stringify({ route: 'morning-loop', vehicle: 'drover', quality: 'low', taught: true }))
    localStorage.setItem('timberline-4x4-player', JSON.stringify({ key: 'a'.repeat(32), id: 'me', name: 'Badger', sent: { 'drover:morning-loop': 1 } }))
  })
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: `${out}-${width}x${height}-${name}.jpg`, type: 'jpeg', quality: 88 }) }
  const go = async (button) => {
    await page.click(button)
    await page.waitForFunction(() => app.race?.phase === 'driving' && app.mode === 'race', null, { timeout: 30000 })
    await page.waitForTimeout(300)
  }
  const target = async () => { await page.waitForTimeout(80); return page.textContent('.clock span') }
  /** Drives on to the next control, and gives what is said there. */
  const control = async () => {
    await page.evaluate(() => { const n = app.race.next; for (let i = 0; i < 2000 && app.race.next === n; i++) skip(0.05) })
    return page.evaluate(() => ({ title: document.querySelector('.say b').textContent, more: document.querySelector('.say span')?.textContent ?? '', i: app.race.next - 1, at: app.race.splits.at(-1) }))
  }
  const setting = (who) => page.locator('dialog fieldset', { hasText: 'Compare your time' }).locator('label', { hasText: who }).click()
  const inside = () => page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll('.pick label')].every((l) => l.scrollWidth <= l.clientWidth + 1) })

  // Nobody answers.
  await go('.go')
  say('without a connection the medals stand there', (await target()).startsWith('Gold'), await target())
  await page.evaluate(() => { autopilot(0.9); while (app.race.phase !== 'finished' && app.race.time < 400) skip(4) })
  await page.waitForSelector('dialog.result')
  const mine = await page.evaluate(() => app.save.best.drover['morning-loop'])
  const text = await page.evaluate(() => localStorage.getItem('timberline-4x4-ghost:drover:morning-loop').split('|')[2])
  // The number one drove exactly this, so its times have to be the same. Your own best is made slower to see the difference.
  first = { id: 'fox', name: 'Fox', time: mine.time, ghost: text }
  rows = [{ id: 'fox', name: 'Fox', time: mine.time, paint: 0 }, { id: 'me', name: 'Badger', time: mine.time + 7, paint: 1 }, { id: 'owl', name: 'Owl', time: mine.time + 9, paint: 2 }]
  await page.evaluate(() => { const b = app.save.best.drover['morning-loop']; b.time += 7; b.splits = b.splits.map((t) => t + 7) })

  await go('dialog .row .button.main')
  const clock = (s) => `${Math.floor(s / 60)}:${(Math.floor((s % 60) * 10 + 1e-6) / 10).toFixed(1).padStart(4, '0')}`
  const named = (place) => (touch ? `#${place} ` : `Number ${place}${place === 2 ? ' (you)' : ''} until `) + clock(rows[place - 1].time)
  say('the clock shows the number one', (await target()) === named(1), await target())
  await page.evaluate(() => autopilot(0.86))
  const gap = (c, splits) => Math.abs(Number(c.title.replace('\u2212', '-').replace('\u00b1', '')) - (c.at - splits[c.i])) < 0.11
  let c = await control()
  say('a control compares with your best', gap(c, mine.splits.map((t) => t + 7)) && !c.more.includes('Fox'), `${c.title} ${c.more}`)
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog.paused')
  await setting('Number one')
  say('the pause screen fits', await inside())
  await page.locator('dialog fieldset', { hasText: 'Compare your time' }).scrollIntoViewIfNeeded()
  await shot('pause')
  await page.click('dialog .button.main')
  await page.waitForFunction(() => !app.dialog && app.getReady === 0)
  c = await control()
  say('and after you choose so with the number one', gap(c, mine.splits) && c.more.endsWith(touch ? ' vs Fox' : 'compared with Fox'), `${c.title} ${c.more}`)
  await shot('control')
  say('the ghost is still your own', await page.evaluate(() => app.save.ghost === 'mine' && app.save.compare === 'first' && stage.carView.ghost.run === app.ghost))
  const seen = []
  for (const r of [...rows]) { await page.evaluate((t) => (app.race.time = t), r.time + 0.05); seen.push(await target()) }
  say('too late for one, then it shows the next, and after the last one the medals', seen[0] === named(2) && seen[1] === named(3) && /^(Gold|Silver|Bronze)/.test(seen[2]), seen.join(' | '))

  // A full board, with the widest text there can be.
  rows = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, time: 100 + i, paint: 0 }))
  await page.evaluate(() => app.toMenu())
  await page.click('.chip[aria-label="Settings"]')
  say('the setting is kept, and the settings fit', await page.locator('dialog fieldset', { hasText: 'Compare your time' }).locator('label', { hasText: 'Number one' }).locator('input').isChecked() && await inside())
  await page.click('dialog .stack .button')
  await go('.go')
  await page.evaluate(() => (app.race.time = 198.5))
  const last = await target()
  const room = await page.evaluate(() => { const s = document.querySelector('.clock span'), r = document.createRange(); r.selectNodeContents(s); return [r.getBoundingClientRect().right, document.querySelector('.dash').getBoundingClientRect().left].map(Math.round) })
  say('the last place fits', last.includes('100') && (!touch || room[0] < room[1]), `${last}, ${room}`)
  await shot('hundred')
} catch (e) { console.log('STOPPED', e.message.slice(0, 600)) } finally { await browser.close() }
