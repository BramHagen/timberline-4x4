// Records what the game really plays, every sound on its own track, so you can measure it.
// usage: node tools/listen.mjs <base url> <out prefix> [route] [vehicle]   (writes <out>.f32 and <out>.json)
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const [base, out, route = 'morning-loop', vehicle = 'warden'] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
  await page.addInitScript((v) => localStorage.setItem('timberline-4x4', JSON.stringify(v)), { route, vehicle, quality: 'low', taught: true, volume: 1 })
  await page.goto(`${base}?dev`)
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  await page.click('.go')
  await page.waitForFunction(() => app.sound.ctx?.state === 'running' && app.race, null, { timeout: 20000 })
  const names = await page.evaluate(async () => {
    const s = app.sound
    const code = `registerProcessor('tape', class extends AudioWorkletProcessor { constructor() { super(); this.n = 0; this.b = [] }
      process(inputs) { const c = inputs.map((i) => i[0] ? i[0].slice() : new Float32Array(128)); this.b.push(c); if (this.b.length === 64) { this.port.postMessage(this.b); this.b = [] } return true } })`
    await s.ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    const tracks = { mix: s.master, engine: s.engine.mix, ...Object.fromEntries(Object.entries(s.loops).map(([k, l]) => [k, l.gain])) }
    const names = Object.keys(tracks)
    const tape = new AudioWorkletNode(s.ctx, 'tape', { numberOfInputs: names.length, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' })
    names.forEach((n, i) => tracks[n].connect(tape, 0, i))
    tape.connect(s.ctx.destination)
    window.tape = names.map(() => [])
    tape.port.onmessage = (e) => { for (const block of e.data) block.forEach((c, i) => window.tape[i].push(c)) }
    window.log = []
    window.mark = (what) => window.log.push({ at: window.tape[0].length * 128 / s.ctx.sampleRate, what })
    setInterval(() => window.log.push({ at: window.tape[0].length * 128 / s.ctx.sampleRate, kmh: Math.round(stage.car.speed * 3.6), revs: +stage.car.revs.toFixed(2), rough: +(app.sound.rough ?? 0).toFixed(2), rpm: Math.round(stage.car.revs * stage.car.spec.redline), gear: stage.car.gear, throttle: +stage.car.throttle.toFixed(2) }), 500)
    return names
  })
  await page.waitForFunction(() => app.race.phase === 'driving', null, { timeout: 15000 })
  await page.evaluate(() => { mark('drive'); autopilot(0.8) })
  await page.waitForTimeout(14000)
  // Hits of three strengths, played apart from each other while the car stands still.
  await page.evaluate(() => { app.pilot = { drive: () => ({ drive: 0, steer: 0, handbrake: true }), reset() {} } })
  await page.waitForTimeout(2500)
  for (const [force, ground] of [[2.5, false], [6, false], [12, false], [6, true]]) {
    await page.evaluate(([f, g]) => { mark(`hit ${f}${g ? ' ground' : ''}`); app.sound.crash(f, g) }, [force, ground])
    await page.waitForTimeout(1500)
  }
  for (const what of ['control', 'count', 'warn', 'honk']) {
    await page.evaluate((w) => { mark(w); app.sound[w](1) }, what)
    await page.waitForTimeout(1100)
  }
  const { rate, log, data } = await page.evaluate(() => {
    const n = Math.min(...tape.map((t) => t.length)), all = new Float32Array(n * 128 * tape.length)
    tape.forEach((t, i) => { for (let k = 0; k < n; k++) all.set(t[k], (i * n + k) * 128) })
    const bytes = new Uint8Array(all.buffer); let s = ''
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return { rate: app.sound.ctx.sampleRate, log, data: btoa(s) }
  })
  writeFileSync(`${out}.f32`, Buffer.from(data, 'base64'))
  writeFileSync(`${out}.json`, JSON.stringify({ rate, names, log }))
  console.log('recorded', names.join(' '))
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
