// Pictures of special moments: dents, mud, ford, bridge, cameras and quality levels.
// usage: node tools/tour.mjs <base url> <out prefix> <name ...>
import { chromium } from 'playwright-core'
const [base, out, ...names] = process.argv.slice(2)
const SCENES = {
  dents: { route: 'ridge-run', vehicle: 'meridian', paint: 3, async run() {
    skip(4); const c = stage.car, b = c.spec.body
    const p = c.body.translation(), q = c.body.rotation()
    const at = (x, y, z) => { const t = new stage.rig.camera.position.constructor(x, y, z).applyQuaternion(q); return { x: p.x + t.x, y: p.y + t.y, z: p.z + t.z } }
    stage.carView.update(c, new stage.rig.camera.position.constructor(p.x, p.y, p.z), stage.carView.group.quaternion.copy(q), 0, { open: 1, sun: 1 })
    for (const [x, y, z, d] of [[0.7, 0.8, b.front, 30], [-0.6, 0.7, b.front, 16], [b.halfWidth, 0.9, 0.4, 22]]) stage.carView.dent({ ...at(x, y, z), damage: d, force: 9, ground: false })
    Object.assign(stage.rig, { showroom: true, side: 0.7, room: 1.5, shiftX: 0, shiftY: 0 }); app.pilot = { drive: () => ({ drive: 0, steer: 0, handbrake: true }), reset() {} }
  } },
  mud: { route: 'last-light', vehicle: 'warden', paint: 1, async run() { skip(5); stage.carView.dirt = 0.85; Object.assign(stage.rig, { showroom: true, side: 0.7, room: 1.5, shiftX: 0, shiftY: 0 }); app.pilot = { drive: () => ({ drive: 0, steer: 0, handbrake: true }), reset() {} } } },
  ford: { route: 'ridge-run', vehicle: 'drover', async run() { const f = stage.world.ford; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 9) skip(0.1) }, wait: 450 },
  bridge: { route: 'morning-loop', vehicle: 'meridian', async run() { const f = stage.world.bridge; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 22) skip(0.1) }, wait: 200 },
  lake: { route: 'last-light', vehicle: 'warden', async run() { const f = stage.world.bridge; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 14) skip(0.1) }, wait: 200 },
  snowford: { route: 'white-ridge', vehicle: 'warden', async run() { const f = stage.world.ford; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 9) skip(0.1) }, wait: 450 },
  snowbridge: { route: 'first-snow', vehicle: 'drover', async run() { const f = stage.world.bridge; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 20) skip(0.1) }, wait: 200 },
  rainford: { route: 'muddy-hollow', vehicle: 'meridian', async run() { const f = stage.world.ford; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 14) skip(0.1) }, wait: 300 },
  rainhood: { route: 'night-rain', vehicle: 'warden', view: 'hood', async run() { skip(24) } },
  wildford: { route: 'high-water', vehicle: 'warden', async run() { const f = stage.world.ford; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 9) skip(0.1) }, wait: 300 },
  wildbridge: { route: 'whiteout', vehicle: 'drover', async run() { const f = stage.world.bridge; while (Math.hypot(stage.car.body.translation().x - f.x, stage.car.body.translation().z - f.z) > 22) skip(0.1) }, wait: 200 },
  hood: { route: 'ridge-run', vehicle: 'warden', view: 'hood', async run() { skip(30) } },
  far: { route: 'last-light', vehicle: 'drover', view: 'far', async run() { skip(52) } },
  low: { route: 'morning-loop', vehicle: 'warden', quality: 'low', async run() { skip(24) } },
  high: { route: 'morning-loop', vehicle: 'warden', quality: 'high', async run() { skip(24) } },
}
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  for (const name of names) {
    const s = SCENES[name]
    const page = await browser.newPage({ viewport: { width: 1536, height: 864 } })
    page.on('pageerror', (e) => console.log(name, '[pageerror]', e.stack.slice(0, 600)))
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(name, m.text().slice(0, 400)))
    await page.addInitScript((v) => localStorage.setItem('timberline-4x4', JSON.stringify(v)), { taught: true, ...s, paint: { [s.vehicle]: s.paint ?? 0 } })
    await page.goto(`${base}?dev`)
    await page.waitForFunction(() => window.ready, null, { timeout: 30000 })
    await page.evaluate(() => document.querySelector('.go').click())
    await page.waitForFunction(() => app.race?.phase === 'driving', null, { timeout: 15000 })
    await page.evaluate(() => void autopilot(0.8))
    await page.evaluate(`(${s.run.toString().replace(/^async run/, 'async function run')})()`)
    await page.waitForTimeout(s.wait ?? 900)
    await page.screenshot({ path: `${out}-${name}.jpg`, type: 'jpeg', quality: 90 })
    await page.close()
  }
} catch (e) { console.log('STOPPED', e.message.slice(0, 500)) } finally { await browser.close() }
