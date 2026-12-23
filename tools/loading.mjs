// Measures where the loading time goes, in an empty browser (first visit) and once more (second visit).
// usage: [Q=medium] [ROUTE=..] [SIZE=1536x730] [MBIT=20] [VISITS=2] [PROFILE=1] node tools/loading.mjs <base url>
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const [base] = process.argv.slice(2)
const { Q = 'medium', ROUTE = 'morning-loop', SIZE = '1536x730', MBIT, VISITS = '2', PROFILE } = process.env
const [width, height] = SIZE.split('x').map(Number)
const profile = mkdtempSync(join(tmpdir(), 'timberline-'))
try {
  for (let visit = 1; visit <= Number(VISITS); visit++) {
    const ctx = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width, height }, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
    try {
      const page = await ctx.newPage()
      page.on('pageerror', (e) => console.log('[pageerror]', e.stack.slice(0, 500)))
      await page.addInitScript((v) => {
        localStorage.setItem('timberline-4x4', JSON.stringify({ taught: true, ...v }))
        performance.setResourceTimingBufferSize(1000)
        const marks = (window.marks = [])
        const mark = (name) => marks.push([name, performance.now()])
        // Times every step by wrapping the methods of the running game.
        const wrap = (o, name) => {
          const old = o[name]
          if (!old) return
          o[name] = function (...a) {
            const t = performance.now()
            const done = () => marks.push([`  ${name} took ${Math.round(performance.now() - t)} ms`, performance.now()])
            const r = old.apply(this, a)
            if (r?.then) r.then(done, done)
            else done()
            return r
          }
        }
        let app
        Object.defineProperty(window, 'app', { configurable: true, get: () => app, set: (v) => {
          app = v
          mark('code is running')
          for (const n of ['putCar', 'toMenu', 'prepareMaps']) wrap(app, n)
          for (const n of ['loadRoute', 'buildScenery', 'warmUp', 'findSpot', 'update', 'draw']) {
            const only = n === 'update' || n === 'draw'
            if (only) { const old = app.stage[n]; let first = true; app.stage[n] = function (...a) { if (!first) return old.apply(this, a); first = false; const t = performance.now(); const r = old.apply(this, a); marks.push([`  first ${n} took ${Math.round(performance.now() - t)} ms`, performance.now()]); return r } }
            else wrap(app.stage, n)
          }
          const c = app.stage.renderer.compileAsync; app.stage.renderer.compileAsync = function (...a) { const t = performance.now(); const r = c.apply(this, a); marks.push([`  compile (blocking part) ${Math.round(performance.now() - t)} ms`, performance.now()]); return r.finally(() => marks.push([`  compile (all) ${Math.round(performance.now() - t)} ms, ${app.stage.renderer.info.programs.length} programs`, performance.now()])) }
          let assets; Object.defineProperty(app.stage, 'assets', { get: () => assets, set: (x) => { assets = x; mark('pictures and models are in') } })
        } })
        // What you see, checked before every picture. Works for older versions too, where the menu came last.
        const seen = (name, test) => { const look = () => (test() ? mark(name) : requestAnimationFrame(look)); requestAnimationFrame(look) }
        const q = (s) => document.querySelector(s)
        seen('MENU VISIBLE', () => q('.menu:not([hidden])') && !q('#boot:not(.gone)'))
        seen('MAP VISIBLE', () => q('.menu:not([hidden])') && !q('#boot:not(.gone)') && q('.scale i') && q('.map canvas').style.opacity !== '0.35')
        seen('CAR VISIBLE', () => window.app?.stage?.car && q('.menu:not([hidden])') && !q('#boot:not(.gone)') && !q('#veil.on'))
        // The longest time the page did not react.
        let last = performance.now(); window.frozen = 0
        const beat = () => { const t = performance.now(); window.frozen = Math.max(window.frozen, t - last); last = t; if (!marks.some(([n]) => n === 'CAR VISIBLE')) setTimeout(beat, 5) }
        beat()
      }, { route: ROUTE, quality: Q })
      const cdp = await ctx.newCDPSession(page)
      if (MBIT) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: (MBIT * 1e6) / 8, uploadThroughput: 1e6 }) }
      if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start') }
      await page.goto(`${base}?dev`, { waitUntil: 'commit' })
      await page.waitForFunction(() => marks.some(([n]) => n === 'CAR VISIBLE'), null, { timeout: 55000 })
      if (PROFILE) {
        const { profile: p } = await cdp.send('Profiler.stop')
        const self = new Map(); const by = new Map(p.nodes.map((n) => [n.id, n]))
        p.samples.forEach((id, i) => { const { callFrame: f } = by.get(id); const k = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().slice(0, 24)}:${f.lineNumber}:${f.columnNumber}`; self.set(k, (self.get(k) ?? 0) + p.timeDeltas[i] / 1000) })
        console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `${Math.round(v).toString().padStart(7)} ms  ${k}`).join('\n'))
      }
      const r = await page.evaluate(() => ({ marks, frozen, files: performance.getEntriesByType('resource').map((e) => ({ name: e.name.split('/').slice(-2).join('/'), start: Math.round(e.startTime), end: Math.round(e.responseEnd), kb: Math.round(e.transferSize / 1024) })) }))
      console.log(`--- visit ${visit}, ${Q}, ${SIZE}${MBIT ? `, ${MBIT} Mbit/s` : ''}`)
      for (const [name, t] of r.marks) console.log(`${(t / 1000).toFixed(2).padStart(7)} s  ${name}`)
      const menu = r.marks.find(([n]) => n === 'CAR VISIBLE')[1]
      const files = r.files.filter((f) => f.start < menu)
      console.log(`${files.length} files, ${(files.reduce((s, f) => s + f.kb, 0) / 1024).toFixed(1)} MB; last one in at ${(Math.max(...files.map((f) => f.end)) / 1000).toFixed(2)} s`)
      console.log(`longest freeze: ${Math.round(r.frozen)} ms`)
      if (visit === 1) console.log(files.sort((a, b) => b.kb - a.kb).slice(0, 14).map((f) => `${f.kb} KB ${f.name} ${f.start}-${f.end}`).join('\n'))
    } finally { await ctx.close() }
  }
} finally { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
