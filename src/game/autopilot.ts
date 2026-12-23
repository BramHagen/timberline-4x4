import { clamp, wrapAngle } from '../core/math'
import { SURFACES } from '../physics/surfaces'
import type { Controls, Vehicle } from '../physics/vehicle'
import { headingOf, type World } from '../world/worldgen'

/** Follows the trail, or the hidden way through a forest without one. Used by the tests and for the demo drive behind the menu. */
export class Autopilot {
  s = 0
  /** Grip compared with a dry trail. */
  private readonly hold: number
  constructor(
    private readonly world: World,
    /** 1 is brisk, lower is careful. */
    private readonly pace = 0.8,
  ) {
    this.hold = SURFACES[world.cfg.weather][world.cfg.wild ? 'forest' : 'trail'].grip / SURFACES.dry.trail.grip
  }

  reset(s: number) {
    this.s = s
  }

  drive(car: Vehicle): Controls {
    const { trail } = this.world
    const { n } = trail
    const p = car.body.translation()
    // Nearest trail point, searched forward from the last one.
    let best = Infinity
    let at = this.s
    for (let k = -6; k < 25; k++) {
      const i = (this.s + k + n) % n
      const d = Math.hypot(trail.x[i] - p.x, trail.z[i] - p.z)
      if (d < best) {
        best = d
        at = i
      }
    }
    this.s = at
    const v = Math.max(0, car.speed)
    const look = Math.round(4 + v * 0.55)
    const t = (at + look) % n
    const q = car.body.rotation()
    const heading = headingOf(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y))
    const error = wrapAngle(headingOf(trail.x[t] - p.x, trail.z[t] - p.z) - heading)
    const base = car.spec.frontAxle - car.spec.rearAxle
    const angle = Math.atan((2 * base * Math.sin(error)) / look)
    const limit = car.spec.steerAngle * (1 - 0.8 * clamp((v - 3) / 27, 0, 1))

    // Slow down in time for the bends ahead.
    let goal = 24 * this.pace
    for (let k = 2; k < 60; k += 3) {
      const a = (at + k) % n
      const b = (at + k + 6) % n
      const turn = Math.acos(Math.min(1, trail.tx[a] * trail.tx[b] + trail.tz[a] * trail.tz[b])) / 6
      const corner = Math.sqrt((4.6 * this.pace * this.hold) / Math.max(turn, 1e-4))
      goal = Math.min(goal, Math.sqrt(corner * corner + 2 * 2.6 * this.hold * k))
    }
    return { drive: clamp((goal - v) * 0.6, -1, 1), steer: clamp(angle / limit, -1, 1), handbrake: false }
  }
}
