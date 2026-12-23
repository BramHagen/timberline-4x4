import { clamp, wrapAngle } from '../src/core/math'
import { SURFACES } from '../src/physics/surfaces'
import type { Controls, Vehicle } from '../src/physics/vehicle'
import { eachObstacle, Ways, type Point } from '../src/world/ways'
import { heightAt, type World } from '../src/world/worldgen'

/** How far the scout looks ahead, in metres. */
const SIGHT = 26

/**
 * Drives like a player who does not know the forest. It plans with what is on the map: hills, cliffs,
 * the river and where to cross it. Trees and rocks it only finds out about when it sees them from the car.
 * It never gets to know the hidden way.
 */
export class Scout {
  private readonly things = new Map<number, [number, number, number][]>()
  private readonly map: Ways
  private readonly hold: number
  private plan: Point[] = []
  private goal: unknown = null
  private still = 0
  private back = 0
  private turn = 1
  private wanted: Controls = { drive: 0, steer: 0, handbrake: false }
  private wait = 0

  constructor(private readonly world: World) {
    const none = new Float32Array(0)
    this.map = new Ways({ ...world, trees: none, rocks: none, logs: none, stumps: none }, world.cfg.maxGrade)
    this.hold = SURFACES[world.cfg.weather].forest.grip / SURFACES.dry.trail.grip
    const add = (x: number, z: number, r: number) => {
      const k = this.square(x, z)
      this.things.set(k, [...(this.things.get(k) ?? []), [x, z, r]])
    }
    eachObstacle(world, add)
    for (const c of world.controls) for (const s of [-1, 1]) add(c.x + (Math.cos(c.heading) * s * c.width) / 2, c.z - (Math.sin(c.heading) * s * c.width) / 2, 0.1)
  }

  private square = (x: number, z: number) => Math.floor(x / 6) * 4096 + Math.floor(z / 6)

  /** Room between the middle of the car and the nearest thing to hit. Deep water and cliffs count as well. */
  private room(x: number, z: number): number {
    const { river, bridge, heights } = this.world
    const across = Math.abs(x - bridge.x)
    const along = Math.abs(z - bridge.z)
    // The bridge is narrow, so line up in time.
    if (along < bridge.halfLength + 14 && across < 7) {
      const wide = 1.1 + Math.max(0, along - bridge.halfLength - 1) * 0.4
      if (across > wide) return 0
      if (along < bridge.halfLength + 1) return 2.5 - across
    }
    if (river.dist(x, z) < river.halfWidth(x) + 0.5 && river.shallow(x) < 0.6) return 0
    if (Math.hypot(heightAt(heights, x + 1.5, z) - heightAt(heights, x - 1.5, z), heightAt(heights, x, z + 1.5) - heightAt(heights, x, z - 1.5)) / 3 > 0.55) return 0
    let room = 4
    for (let a = -6; a <= 6; a += 6) for (let b = -6; b <= 6; b += 6) for (const [ox, oz, r] of this.things.get(this.square(x + a, z + b)) ?? []) room = Math.min(room, Math.hypot(ox - x, oz - z) - r)
    return room
  }

  /** The next point of the plan, about twenty metres on. */
  private aim(x: number, z: number, to: { x: number; z: number }): Point {
    const nearest = () => this.plan.reduce((best, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(this.plan[best][0] - x, this.plan[best][1] - z) ? i : best), 0)
    if (this.goal !== to || Math.hypot(this.plan[nearest()][0] - x, this.plan[nearest()][1] - z) > 25) {
      this.goal = to
      this.plan = this.map.find([x, z], [to.x, to.z]) ?? this.map.find([x, z], [to.x, to.z], { force: true })!
    }
    const bridge = Math.hypot(x - this.world.bridge.x, z - this.world.bridge.z) < 40
    const reach = bridge ? 8 : 20
    let i = nearest()
    while (i < this.plan.length - 1 && Math.hypot(this.plan[i][0] - x, this.plan[i][1] - z) < reach) i++
    return i === this.plan.length - 1 ? [to.x, to.z] : this.plan[i]
  }

  drive(car: Vehicle, to: { x: number; z: number }, dt: number): Controls {
    this.wait -= dt
    const v = car.speed
    if (this.back > 0) {
      this.back -= dt
      return { drive: -0.8, steer: this.turn, handbrake: false }
    }
    this.still = Math.abs(v) < 0.6 ? this.still + dt : 0
    if (this.still > 1.6) {
      this.still = 0
      this.back = 1.7
      this.turn = -Math.sign(this.wanted.steer || this.turn)
      // Two tries in the same place would end the same way.
      if (this.turn === 0) this.turn = 1
    }
    if (this.wait > 0) return this.wanted
    this.wait = 0.1

    const p = car.body.translation()
    const q = car.body.rotation()
    const heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y))
    const [ax, az] = this.aim(p.x, p.z, to)
    const away = Math.hypot(ax - p.x, az - p.z)
    const base = car.spec.frontAxle - car.spec.rearAxle
    const sharpest = Math.min(Math.tan(car.spec.steerAngle * 0.85) / base, (4 * this.hold) / Math.max(1, v * v))

    // Something behind you: brake first, then turn as sharply as the car can.
    const behind = Math.abs(wrapAngle(Math.atan2(ax - p.x, az - p.z) - heading)) > 0.9

    let best = { score: -Infinity, steer: 0, free: 0 }
    for (let k = -8; k <= 8; k++) {
      const bend = (k / 8) * sharpest
      let x = p.x
      let z = p.z
      let a = heading
      let free = 0
      let closest = away
      let tight = 2.4
      for (; free < Math.min(SIGHT, away + 2); free += 1) {
        // First the bend, then straight on.
        a += free < (behind ? 14 : 9) ? bend : 0
        x += Math.sin(a)
        z += Math.cos(a)
        const room = free > 1 ? this.room(x, z) : 4
        if (room < car.spec.body.halfWidth + 0.33) break
        tight = Math.min(tight, room)
        closest = Math.min(closest, Math.hypot(ax - x, az - z))
      }
      const turnLeft = Math.abs(wrapAngle(Math.atan2(ax - x, az - z) - a))
      const score = (away - closest) * 1.4 + free * 0.7 - (closest < 3 ? 0 : turnLeft * 7) - Math.abs(k) * 0.12 + tight * 2.5 - (free < 6 ? 14 : 0)
      if (score > best.score) best = { score, steer: bend, free }
    }
    const limit = car.spec.steerAngle * (1 - 0.8 * clamp((v - 3) / 27, 0, 1))
    // Nothing but trouble ahead: stop, and back up.
    const goal = best.free < 2 ? -3 : Math.min(behind ? 4 : 10, 1.6 + Math.sqrt(2 * 2.2 * this.hold * Math.max(0, best.free - 3)))
    this.wanted = { drive: clamp((goal - v) * 0.5, -1, 1), steer: clamp(Math.atan(best.steer * base) / limit, -1, 1), handbrake: false }
    return this.wanted
  }
}
