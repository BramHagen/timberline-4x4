import { Autopilot } from './game/autopilot'
import { VEHICLES } from './game/vehicles'
import { initPhysics, STEP } from './physics/physics'
import { loadAssets } from './render/assets'
import { CarView } from './render/carView'
import type { QualityName } from './render/quality'
import { Stage } from './render/stage'
import { ROUTES } from './world/routes'

const q = new URLSearchParams(location.search)
const stage = new Stage(document.querySelector('canvas')!, (q.get('q') as QualityName) ?? 'medium')
const t0 = performance.now()
await initPhysics()
stage.assets = await loadAssets(stage.renderer)
console.log('assets', Math.round(performance.now() - t0))
await stage.loadRoute(ROUTES[Number(q.get('r') ?? 0)], 'sans-serif', () => {})
const spec = VEHICLES[Number(q.get('v') ?? 0)]
stage.setVehicle(spec, await CarView.create(spec, spec.paints[Number(q.get('p') ?? 0)].color))
stage.carView!.lights = q.has('lights')
stage.car!.onImpact = (i) => stage.carView!.dent(i)
if (q.has('dirt')) stage.carView!.dirt = Number(q.get('dirt'))
if (q.has('show')) stage.rig.showroom = true
await stage.warmUp()
console.log('ready', Math.round(performance.now() - t0))
const pilot = new Autopilot(stage.world!, 0.8)
let last = performance.now()
let owed = 0
const step = (s: number) => {
  owed += s
  while (owed >= STEP) {
    owed -= STEP
    stage.car!.step(pilot.drive(stage.car!))
    stage.remember()
  }
}
Object.assign(window, { stage, pilot, skip: (s: number) => { for (let t = 0; t < s; t += 0.5) step(0.5) } })
const loop = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if ((window as unknown as { paused?: boolean }).paused) return
  step(dt)
  stage.frame(dt, owed / STEP)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
;(window as unknown as { ready: boolean }).ready = true
