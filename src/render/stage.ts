import * as THREE from 'three'
import type { VehicleSpec } from '../game/vehicles'
import { PhysicsWorld } from '../physics/physics'
import { Vehicle } from '../physics/vehicle'
import type { RouteConfig } from '../world/routes'
import { wrapAngle } from '../core/math'
import { F, STRIDE, type World } from '../world/worldgen'
import { sunOf } from '../world/ground'
import { groundFor, worldFor } from '../world/worlds'
import { loadGround, loadSky, type Assets } from './assets'
import { installAtmosphere, shared, Sky } from './atmosphere'
import { CameraRig } from './cameraRig'
import { CarView } from './carView'
import { Effects } from './effects'
import { Fall } from './fall'
import { Forest } from './forest'
import { groundTextures, type GroundData } from './groundData'
import { Post } from './post'
import { Props } from './props'
import { QUALITY, type Quality, type QualityName } from './quality'
import { Terrain } from './terrain'
import { Undergrowth } from './undergrowth'
import { Water } from './water'

const breathe = () => new Promise((r) => setTimeout(r))

/** Everything you see: the world, the car and the picture that comes out. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly rig = new CameraRig(() => this.world)
  readonly post: Post
  quality: Quality
  world: World | null = null
  phys: PhysicsWorld | null = null
  car: Vehicle | null = null
  carView: CarView | null = null
  props: Props | null = null
  effects: Effects | null = null
  time = 0
  /** Where the ghost is on its clock. */
  ghostTime = 0
  /** Extra resolution scale, lowered by itself when the frame rate drops. */
  autoScale = 1
  assets!: Assets
  private sky!: Sky
  private ground: GroundData | null = null
  private terrain: Terrain | null = null
  private forest: Forest | null = null
  private undergrowth: Undergrowth | null = null
  private water: Water | null = null
  private fall: Fall | null = null
  private readonly frustum = new THREE.Frustum()
  private readonly matrix = new THREE.Matrix4()
  private readonly pos = new THREE.Vector3()
  private readonly quat = new THREE.Quaternion()
  private readonly before = { p: new THREE.Vector3(), q: new THREE.Quaternion() }
  private readonly after = { p: new THREE.Vector3(), q: new THREE.Quaternion() }
  private frames = 0
  private spent = 0
  private ceiling = 2
  private spot: { s: number; side: number } | null = null
  private calm = 0
  private sharpening = false

  constructor(canvas: HTMLCanvasElement, quality: QualityName) {
    installAtmosphere()
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.info.autoReset = false
    // Asking every program for its error log makes the page wait for the graphics card, each time.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    this.quality = QUALITY[quality]
    this.post = new Post(this.renderer, this.quality)
    this.sky = new Sky(this.scene)
  }

  /** Builds a route from scratch. `tick` gets a value from 0 to 1. */
  async loadRoute(cfg: RouteConfig, font: string, tick: (p: number) => void) {
    const [picture, world, ground] = await Promise.all([loadSky(cfg.sky.id), worldFor(cfg), groundFor(cfg)])
    this.clearRoute()
    shared.uSnow.value = cfg.snow
    this.sky.apply(this.renderer, cfg.sky, picture, sunOf(cfg))
    this.post.exposure = cfg.sky.exposure
    this.post.sunny = !cfg.sky.overcast
    shared.uRain.value = cfg.weather === 'rain' ? 0.5 + cfg.fall * 0.5 : 0
    shared.uWind.value = cfg.wind
    this.world = world
    tick(0.35)
    await breathe()
    this.phys = new PhysicsWorld(world)
    this.ground = groundTextures(ground)
    shared.uGroundMap.value = this.ground.light
    tick(0.55)
    await breathe()
    this.buildScenery()
    this.props = new Props(world, this.assets, this.quality.shadowRadius, font)
    this.effects = new Effects(world)
    this.effects.setLight(this.sky.sun.color.clone().multiplyScalar(cfg.sky.night > 0 ? 0.25 : 0.85))
    this.scene.add(this.props.group, this.effects.group)
    tick(0.8)
    await breathe()
  }

  private buildScenery() {
    const { world, ground, assets, quality: q, scene } = this
    if (!world || !ground) return
    // Someone may have changed the picture quality while this route was loading.
    this.clearScenery()
    this.terrain = new Terrain(world, ground, assets, q.shadowRadius)
    this.forest = new Forest(this.renderer, world, assets, q)
    this.undergrowth = new Undergrowth(world, ground, assets, q)
    this.water = new Water(world, ground, q.shadowRadius)
    scene.add(this.terrain.group, this.forest.group, this.undergrowth.group, this.water.mesh)
    if (world.cfg.fall > 0) scene.add((this.fall = new Fall(world.cfg, ground, q)).group)
    const { sun } = this.sky
    sun.castShadow = true
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize)
    const c = sun.shadow.camera
    c.left = c.bottom = -q.shadowRadius
    c.right = c.top = q.shadowRadius
    c.near = 1
    c.far = 260
    c.updateProjectionMatrix()
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.06
    sun.shadow.radius = 2.2
    sun.shadow.map?.dispose()
    sun.shadow.map = null
  }

  private clearScenery() {
    for (const part of [this.terrain, this.forest, this.undergrowth, this.water, this.fall]) {
      if (!part) continue
      this.scene.remove('group' in part ? part.group : part.mesh)
      part.dispose()
    }
    this.terrain = this.forest = this.undergrowth = this.water = this.fall = null
  }

  private clearRoute() {
    this.clearScenery()
    if (this.props) this.scene.remove(this.props.group)
    if (this.effects) this.scene.remove(this.effects.group)
    if (this.carView) this.scene.remove(this.carView.group, this.carView.ghost.group)
    for (const t of [this.ground?.height, this.ground?.light, this.ground?.trail]) t?.dispose()
    this.phys?.free()
    this.spot = null
    this.ground = this.props = this.effects = this.carView = this.car = this.phys = this.world = null
  }

  setQuality(name: QualityName) {
    if (this.quality === QUALITY[name]) return
    this.quality = QUALITY[name]
    this.autoScale = 1
    this.ceiling = 2
    this.post.setQuality(this.quality)
    if (this.world) {
      this.clearScenery()
      this.buildScenery()
    }
  }

  /** Low quality starts with a smaller picture of the ground. Fetches the sharp one if you ask for more. */
  async sharpen() {
    if (!this.assets?.small || this.sharpening || this.quality === QUALITY.low) return
    this.sharpening = true
    try {
      const sharp = await loadGround(this.renderer, false)
      const { ground, groundNormal } = this.assets
      Object.assign(this.assets, sharp)
      this.terrain?.setGround(sharp)
      ground.dispose()
      groundNormal.dispose()
    } catch {
      // It keeps the smaller picture. The next change of quality tries again.
    }
    this.sharpening = false
  }

  /** Puts a vehicle on the start line, or swaps the one that is there. */
  setVehicle(spec: VehicleSpec, view: CarView) {
    if (!this.phys || !this.world) return
    if (this.car) for (const c of this.car.colliders) this.phys.world.removeCollider(c, false)
    if (this.car) this.phys.world.removeRigidBody(this.car.body)
    if (this.carView) this.scene.remove(this.carView.group, this.carView.ghost.group)
    this.car = new Vehicle(spec, this.phys)
    this.carView = view
    this.scene.add(view.group, view.ghost.group)
    shared.uCarSize.value.set(spec.body.halfWidth, (spec.body.front - spec.body.rear) / 2, 0, 0)
    this.showCar()
  }

  /** A sunny, open place on the trail to show the car, and the side to look at it from. */
  private findSpot() {
    const { trail, trees, controls, bridge, ford } = this.world!
    const sun = shared.uSunDir.value
    const azimuth = Math.atan2(sun.x, sun.z)
    let best = -Infinity
    let spot = { s: 0, side: 0.75 }
    for (let s = 0; s < trail.n; s += 6) {
      const x = trail.x[s]
      const z = trail.z[s]
      if ([...controls, bridge, ford].some((c) => Math.hypot(c.x - x, c.z - z) < 34)) continue
      const heading = Math.atan2(trail.tx[s], trail.tz[s])
      const rel = wrapAngle(azimuth - heading)
      const side = rel < 0 ? -0.75 : 0.75
      let score = -Math.abs(Math.abs(rel) - 1.1) * 1.2 - Math.abs(trail.y[(s + 4) % trail.n] - trail.y[s]) * 0.5
      for (const [a, r] of [[0, 0], [0, 2], [Math.PI, 2], [side, 3], [side * 2, 2.5]]) score += this.ground!.canopy(x + Math.sin(heading + a) * r, z + Math.cos(heading + a) * r).sun * 0.8
      if (score < best) continue
      // Nothing may stand between the camera and the car.
      const cx = x + Math.sin(heading + side) * 6
      const cz = z + Math.cos(heading + side) * 6
      for (let i = 0; i < trees.length; i += STRIDE) {
        const d = Math.hypot(trees[i + F.x] - cx, trees[i + F.z] - cz)
        if (d < 5.5) score -= (5.5 - d) * 0.5
      }
      if (score > best) {
        best = score
        spot = { s, side }
      }
    }
    return spot
  }

  /** Parks the car where it looks good, for the menu. */
  showCar() {
    const { trail } = this.world!
    this.spot ??= this.findSpot()
    const { s, side } = this.spot
    this.rig.side = side
    this.placeCar(trail.x[s], trail.y[s] + 0.1, trail.z[s], Math.atan2(trail.tx[s], trail.tz[s]))
  }

  placeCar(x: number, y: number, z: number, heading: number) {
    this.car!.place(x, y, z, heading)
    this.remember()
    this.remember()
    this.rig.snap(heading)
    this.effects?.lift()
  }

  /** Call after every physics step, so drawing can blend between the last two. */
  remember() {
    const t = this.car!.body.translation()
    const r = this.car!.body.rotation()
    this.before.p.copy(this.after.p)
    this.before.q.copy(this.after.q)
    this.after.p.set(t.x, t.y, t.z)
    this.after.q.set(r.x, r.y, r.z, r.w)
  }

  /** Compiles all shaders before the first real frame, so driving starts without hiccups. */
  async warmUp() {
    this.resize()
    this.update(0, 1, false)
    // Halfway the route, so flags that are lit and flags that are not both take part.
    const { controls } = this.world!
    this.props!.setNext(1, controls.length)
    const release = await this.post.prepare(this.scene, this.rig.camera)
    this.props?.setNext(-1, controls.length)
    this.draw()
    release()
  }

  private resize() {
    const { quality: q, renderer } = this
    const w = innerWidth
    const h = innerHeight
    const pr = Math.min(devicePixelRatio, q.maxPixelRatio) * q.scale * this.autoScale
    const pw = Math.max(320, Math.round((w * pr) / 8) * 8)
    const ph = Math.max(180, Math.round((h * pr) / 8) * 8)
    if (renderer.domElement.width !== pw || renderer.domElement.height !== ph) {
      renderer.setPixelRatio(1)
      renderer.setSize(pw, ph, false)
      this.post.resize(pw, ph)
    }
    this.post.resize(pw, ph)
    this.rig.camera.aspect = w / h
  }

  private update(dt: number, blend: number, lookBack: boolean) {
    const { car, carView, world } = this
    if (!car || !carView || !world) return
    this.time += dt
    shared.uTime.value = this.time
    this.pos.lerpVectors(this.before.p, this.after.p, blend)
    this.quat.slerpQuaternions(this.before.q, this.after.q, blend)
    const dir = v.set(0, 0, 1).applyQuaternion(this.quat)
    const flat = Math.hypot(dir.x, dir.z) || 1
    shared.uCar.value.set(this.pos.x, this.pos.z, dir.x / flat, dir.z / flat)
    // Lifted off the ground the shade under the car gets softer.
    shared.uCarSize.value.z = Math.min(0.6, car.airborne * 1.2)

    this.rig.update(car, this.pos, this.quat, dt, this.time, lookBack)
    const { camera } = this.rig
    camera.updateMatrixWorld()
    carView.update(car, this.pos, this.quat, dt, this.ground!.canopy(this.pos.x, this.pos.z))
    carView.ghost.update(this.ghostTime, car, this.pos, camera.position)
    this.props!.update(this.time)
    if (dt > 0) this.effects!.update(car, dt)
    this.fall?.update(camera.position, dt)

    // The shadow area sits in front of the camera and moves in whole shadow pixels, which stops flicker.
    const { sun } = this.sky
    const r = this.quality.shadowRadius
    camera.getWorldDirection(v)
    const l = Math.hypot(v.x, v.z) || 1
    const c = shared.uShadowCentre.value.set(camera.position.x + (v.x / l) * r * 0.62, this.pos.y, camera.position.z + (v.z / l) * r * 0.62)
    const texel = (r * 2) / this.quality.shadowSize
    const s = shared.uSunDir.value
    right.crossVectors(up.set(0, 1, 0), s).normalize()
    up.crossVectors(s, right)
    const a = Math.round(c.dot(right) / texel) * texel
    const b = Math.round(c.dot(up) / texel) * texel
    const d = c.dot(s)
    sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(s, d)
    sun.position.copy(sun.target.position).addScaledVector(s, 130)
    sun.target.updateMatrixWorld()

    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    this.terrain!.update(camera.position)
    this.forest!.update(camera, this.frustum, c, this.rig.showroom ? this.pos : null)
    this.undergrowth!.update(camera, this.frustum)
  }

  private draw() {
    this.renderer.info.reset()
    const speed = this.car ? Math.min(1, Math.max(0, Math.abs(this.car.speed) / 30)) : 0
    this.post.render(this.scene, this.rig.camera, shared.uSunDir.value, this.time, this.rig.showroom ? 0 : speed)
  }

  /** One picture. `blend` says how far we are between the last two physics steps. */
  frame(dt: number, blend: number, lookBack = false) {
    if (!this.car) return
    this.resize()
    this.update(dt, blend, lookBack)
    this.draw()
    this.adapt(dt)
  }

  /** Keeps the game smooth on slower computers by drawing fewer pixels. */
  private adapt(dt: number) {
    if (dt <= 0 || dt > 0.25) return
    this.frames++
    this.spent += dt
    if (this.spent < 1.5) return
    const fps = this.frames / this.spent
    if (fps < 51 && this.autoScale > 0.65) {
      this.ceiling = this.autoScale
      this.calm = 0
      this.autoScale = Math.max(0.65, this.autoScale - (fps < 32 ? 0.15 : 0.06))
    } else if (fps > 57 && this.autoScale < 1) {
      // Go back up slowly, and wait a good while before retrying a size that was too much earlier.
      this.calm++
      const next = Math.min(1, this.autoScale + 0.04)
      if (this.calm >= (next < this.ceiling - 0.01 ? 3 : 20)) {
        this.autoScale = next
        this.calm = 0
      }
    }
    this.frames = 0
    this.spent = 0
  }
}
const v = new THREE.Vector3()
const up = new THREE.Vector3()
const right = new THREE.Vector3()
