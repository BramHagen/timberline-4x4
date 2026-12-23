import type Rapier from '@dimforge/rapier3d-compat'
import { F, HALF, LOG_LENGTH, LOG_RADIUS, N, SIZE, STRIDE, type World } from '../world/worldgen'

/** The physics engine. It is a big file, so it comes in by itself while the menu is already there. */
export let RAPIER: typeof Rapier

export const STEP = 1 / 120
export const GRAVITY = 9.81

/** Size of one area in metres. */
const AREA = 20
const areaKey = (ax: number, az: number) => (az + 512) * 1024 + ax + 512

let ready: Promise<void> | null = null
export const initPhysics = () =>
  (ready ??= import('@dimforge/rapier3d-compat').then(async (m) => {
    await m.default.init()
    RAPIER = m.default
  }))

/** The solid world: ground, tree trunks, rocks, logs, stumps, the bridge and the gate posts. */
export class PhysicsWorld {
  readonly world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 })
  private ground: Rapier.Collider
  private wood = new Set<number>()
  private areas = new Map<number, (() => Rapier.ColliderDesc)[]>()
  private loaded = new Map<number, Rapier.Collider[]>()
  private centre = NaN

  constructor(readonly data: World) {
    const { world } = this
    world.timestep = STEP

    // Rapier wants the heights column by column.
    const columns = new Float32Array(N * N)
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) columns[ix * N + iz] = data.heights[iz * N + ix]
    this.ground = world.createCollider(
      RAPIER.ColliderDesc.heightfield(SIZE, SIZE, columns, { x: SIZE, y: 1, z: SIZE }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES).setFriction(0.6),
    )

    // Rapier gets slower with every solid object, even far away ones. So trees and
    // rocks only exist in the areas around the car. See `follow`.
    const plan = (list: Float32Array, fn: (o: Float32Array) => Rapier.ColliderDesc) => {
      for (let i = 0; i < list.length; i += STRIDE) {
        const o = list.subarray(i, i + STRIDE)
        const key = areaKey(Math.floor(o[F.x] / AREA), Math.floor(o[F.z] / AREA))
        let area = this.areas.get(key)
        if (!area) this.areas.set(key, (area = []))
        area.push(() => fn(o).setFriction(0.35).setRestitution(0.12))
      }
    }
    plan(data.trees, (o) => RAPIER.ColliderDesc.cylinder(3, o[F.radius]).setTranslation(o[F.x], o[F.y] + 2.6, o[F.z]))
    plan(data.rocks, (o) => RAPIER.ColliderDesc.ball(o[F.radius] * 0.9).setTranslation(o[F.x], o[F.y] + o[F.scale] * 0.1, o[F.z]))
    plan(data.stumps, (o) => RAPIER.ColliderDesc.cylinder(0.3 * o[F.scale], o[F.radius] * o[F.scale]).setTranslation(o[F.x], o[F.y] + 0.2 * o[F.scale], o[F.z]))
    plan(data.logs, (o) => {
      const k = o[F.kind]
      const r = LOG_RADIUS[k] * o[F.scale]
      // A capsule stands upright, so lay it down along X first and then turn it.
      const half = Math.SQRT1_2
      const c = Math.cos(o[F.rot] / 2)
      const s = Math.sin(o[F.rot] / 2)
      return RAPIER.ColliderDesc.capsule((LOG_LENGTH[k] * o[F.scale]) / 2 - r, r)
        .setTranslation(o[F.x], o[F.y] + r * 0.7, o[F.z])
        .setRotation({ x: s * half, y: s * half, z: c * half, w: c * half })
    })

    this.addBridge()
    for (const g of [data.start, ...data.controls]) {
      for (const side of [-1, 1]) {
        const x = g.x + Math.cos(g.heading) * side * (g.width / 2)
        const z = g.z - Math.sin(g.heading) * side * (g.width / 2)
        world.createCollider(RAPIER.ColliderDesc.cylinder(1.3, 0.08).setTranslation(x, g.y + 1.2, z).setFriction(0.3))
      }
    }

    // Invisible fence just inside the edge of the world.
    const e = HALF - 8
    for (const [x, z, hx, hz] of [[e, 0, 1, HALF], [-e, 0, 1, HALF], [0, e, HALF, 1], [0, -e, HALF, 1]])
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 200, hz).setTranslation(x, 0, z).setFriction(0))
    world.step()
  }

  /** Makes the objects around this point solid and drops the ones far behind. */
  follow(x: number, z: number) {
    const cx = Math.floor(x / AREA)
    const cz = Math.floor(z / AREA)
    const centre = areaKey(cx, cz)
    if (centre === this.centre) return
    this.centre = centre
    const wanted = new Set<number>()
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) wanted.add(areaKey(cx + dx, cz + dz))
    for (const [key, colliders] of this.loaded) {
      if (wanted.has(key)) continue
      for (const c of colliders) this.world.removeCollider(c, false)
      this.loaded.delete(key)
    }
    for (const key of wanted) {
      if (!this.loaded.has(key)) this.loaded.set(key, (this.areas.get(key) ?? []).map((make) => this.world.createCollider(make())))
    }
  }

  private addBridge() {
    const { bridge, cfg } = this.data
    const half = cfg.trailWidth / 2
    const q = { x: 0, y: Math.sin(bridge.heading / 2), z: 0, w: Math.cos(bridge.heading / 2) }
    const at = (side: number, y: number) => ({
      x: bridge.x + Math.cos(bridge.heading) * side,
      y: bridge.y + y,
      z: bridge.z - Math.sin(bridge.heading) * side,
    })
    const box = (hx: number, hy: number, hz: number, side: number, y: number) => {
      const p = at(side, y)
      return this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(q).setFriction(0.6))
    }
    this.wood.add(box(half + 0.25, 0.15, bridge.halfLength + 0.6, 0, -0.15).handle)
    for (const side of [-1, 1]) box(0.09, 0.5, bridge.halfLength, side * (half + 0.12), 0.5)
  }

  isGround = (c: Rapier.Collider) => c.handle === this.ground.handle || this.wood.has(c.handle)
  isWood = (c: Rapier.Collider) => this.wood.has(c.handle)

  free() {
    this.world.free()
  }
}
