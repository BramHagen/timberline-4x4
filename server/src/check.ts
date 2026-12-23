import { METRE, RATE, SIZE, UNIT } from '../../src/game/ghost'
import { RESET_PENALTY } from '../../src/game/race'
import type { VehicleSpec } from '../../src/game/vehicles'
import { SURFACES } from '../../src/physics/surfaces'
import type { RouteConfig } from '../../src/world/routes'
import type { Terrain } from './course'

const GRAVITY = 9.81

/** What a recording says about the drive. */
export interface Facts {
  /** Controls passed in the right order, the finish included. */
  passed: number
  /** Seconds between passing the finish and the end of the recording. */
  late: number
  /** How far from the start it begins, in metres. */
  off: number
  /** Jumps to another place that did not cost what they should. */
  jumps: number
  /** Highest speed in m/s. */
  top: number
  /** Seconds in which it won more speed and height than the engine can give. */
  pushed: number
  /** Seconds spent turning or braking harder than tyres can. */
  glued: number
  /** Longest time far above the ground, and the deepest place below it. */
  flight: number
  deep: number
  /** Number of times it went right through a tree. */
  ghosted: number
}


/** Math.hypot does the same, but takes ten times as long. */
const length = (x: number, z: number) => Math.sqrt(x * x + z * z)

export const factsOf = (data: Int16Array, time: number, terrain: Terrain, spec: VehicleSpec, route: RouteConfig): Facts => {
  const n = data.length / SIZE
  const facts: Facts = { passed: 0, late: Infinity, off: 0, jumps: 0, top: 0, pushed: 0, glued: 0, flight: 0, deep: 0, ghosted: 0 }
  const x = new Float64Array(n + 1)
  const z = new Float64Array(n + 1)
  for (let i = 0, k = 0; i < n; i++, k += SIZE) {
    x[i] = data[k] / METRE
    z[i] = data[k + 2] / METRE
  }
  // The recording stops up to a tenth of a second before the finish.
  const rest = Math.min(1.5, (time - (n - 1) / RATE) * RATE + 0.3)
  x[n] = x[n - 1] + (x[n - 1] - x[n - 2]) * rest
  z[n] = z[n - 1] + (z[n - 1] - z[n - 2]) * rest
  facts.off = length(x[0] - terrain.gates[0][0], z[0] - terrain.gates[0][1])

  const jumps = follow(facts, x, z, time, terrain.gates, topOf(spec), route.wild === true)
  // After a jump there is nothing to compare with for a moment.
  for (let j = 0; j <= jumps.length; j++) {
    const from = j ? jumps[j - 1] : 0
    const to = j < jumps.length ? jumps[j] : n
    push(facts, data, x, z, from, to, spec, route)
    touch(facts, data, x, z, from, to, terrain)
  }
  return facts
}

/** Goes along the controls, and returns the first place after every jump. */
const follow = (facts: Facts, x: Float64Array, z: Float64Array, time: number, gates: Terrain['gates'], top: number, wild: boolean) => {
  const n = x.length - 1
  const jumps: number[] = []
  const far = ((top + 2) / RATE) ** 2
  let still = 0
  let next = 1
  // Only looks closely when a control is near.
  let gx = gates[1][0]
  let gz = gates[1][1]
  let reach = gates[1][3] / 2 + 9
  for (let i = 0; i < n; i++) {
    const dx = x[i + 1] - x[i]
    const dz = z[i + 1] - z[i]
    const step = dx * dx + dz * dz
    if (step > far && i < n - 1) {
      // A wreck starts again at the last control. Being put back costs five seconds, which the recording spends standing still.
      let back = next - 1
      while (back >= 0 && length(x[i + 1] - gates[back][0], z[i + 1] - gates[back][1]) > 4) back--
      // A wreck can slide past a control, and that does not count.
      if (back >= 0) next = back + 1
      else if (still < (RESET_PENALTY - 0.3) * RATE || step > (RESET_PENALTY * top) ** 2) facts.jumps++
      jumps.push(i + 1)
      still = 0
    } else {
      still = step < 0.0005 ? still + 1 : 0
      if (next >= gates.length || Math.abs(x[i] - gx) > reach || Math.abs(z[i] - gz) > reach) continue
      if (!passes(gates[next], x[i], z[i], x[i + 1], z[i + 1], wild)) continue
      if (++next === gates.length) facts.late = time - i / RATE
    }
    if (next < gates.length) {
      gx = gates[next][0]
      gz = gates[next][1]
      reach = gates[next][3] / 2 + 9
    }
  }
  facts.passed = next - 1
  return jumps
}

/** Every how many places the engine and the tyres are looked at, and every how many the trees. */
const PACE = 2

/** What the engine and the tyres did. Speeds are over some places, because one is too short for steps of two centimetres. */
const push = (facts: Facts, data: Int16Array, x: Float64Array, z: Float64Array, from: number, to: number, spec: VehicleSpec, route: RouteConfig) => {
  // The air and the ground always take their part of what the engine gives.
  const strong = ((spec.power * 1000) / spec.mass) * 0.9 + 6
  // The best ground there is on this route, with a little for banks, bumps and the rounding of the recording. Measured on 140 honest drives.
  const { trail, wood, forest } = SURFACES[route.weather]
  const hold = (((Math.max(trail.grip, wood.grip, forest.grip) * spec.grip * GRAVITY + 0.8) / 2) * (2 / RATE)) ** 2
  let fastest = 0
  let pushed = 0
  let glued = 0
  for (let i = from + 15; i < to - 1; i += PACE) {
    const vx = (x[i] - x[i - 5]) * 2
    const vz = (z[i] - z[i - 5]) * 2
    const ux = (x[i - 10] - x[i - 15]) * 2
    const uz = (z[i - 10] - z[i - 15]) * 2
    const v = vx * vx + vz * vz
    if (v > fastest) fastest = v
    // Speed and height together, per kilogram: rolling down a hill is no cheating.
    if ((v - ux * ux - uz * uz) / 2 + (GRAVITY / METRE) * (data[(i - 2) * SIZE + 1] - data[(i - 12) * SIZE + 1]) > strong) pushed++
    // How much the speed and direction changed in half a second. A tree does that even faster, but in one blow. Tyres need time, so they have to do it twice in a row.
    let cx = x[i] - x[i - 2] - x[i - 5] + x[i - 7]
    let cz = z[i] - z[i - 2] - z[i - 5] + z[i - 7]
    if (cx * cx + cz * cz < hold) continue
    cx = x[i - 6] - x[i - 8] - x[i - 11] + x[i - 13]
    cz = z[i - 6] - z[i - 8] - z[i - 11] + z[i - 13]
    if (cx * cx + cz * cz > hold) glued++
  }
  facts.top = Math.max(facts.top, Math.sqrt(fastest))
  facts.pushed += (pushed * PACE) / RATE
  facts.glued += (glued * PACE) / RATE
}

/** What was in the way: the ground, and trees. */
const touch = (facts: Facts, data: Int16Array, x: Float64Array, z: Float64Array, from: number, to: number, terrain: Terrain) => {
  let air = 0
  for (let i = from; i < to; i += 5) {
    const over = data[i * SIZE + 1] / METRE - terrain.height(x[i], z[i])
    air = over > 5 ? air + 5 / RATE : 0
    if (air > facts.flight) facts.flight = air
    if (over < facts.deep) facts.deep = over
  }
  let ax = 0
  let az = 0
  let before = false
  for (let i = from; i < to; i += PACE) {
    const k = i * SIZE
    const qx = data[k + 3] / UNIT
    const qy = data[k + 4] / UNIT
    const qz = data[k + 5] / UNIT
    const qw = data[k + 6] / UNIT
    // Only when it stands on its wheels. The middle of the body is above the place that was written down.
    const upright = qx * qx + qz * qz < 0.2
    const bx = x[i] + (qx * qy - qw * qz) * 1.8
    const bz = z[i] + (qy * qz + qw * qx) * 1.8
    if (upright && before && !terrain.clear(ax, az, bx, bz, 0.3)) facts.ghosted++
    before = upright
    ax = bx
    az = bz
  }
}

/** Downhill a car can roll a little faster than its engine turns. */
const topOf = (spec: VehicleSpec) => (spec.gears[spec.gears.length - 1] / 3.6) * 1.1

/** The same rules as in the game, with some room for what happened between two places of the recording. */
const passes = ([gx, gz, heading, width]: Terrain['gates'][number], ax: number, az: number, bx: number, bz: number, wild: boolean) => {
  const reach = width / 2 + 0.6
  if (wild) {
    const dx = bx - ax
    const dz = bz - az
    const t = Math.min(1, Math.max(0, ((gx - ax) * dx + (gz - az) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(ax + dx * t - gx, az + dz * t - gz) < reach
  }
  const s = Math.sin(heading)
  const k = Math.cos(heading)
  const a = (ax - gx) * s + (az - gz) * k
  const b = (bx - gx) * s + (bz - gz) * k
  if (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > 0.3) return false
  const t = a === b ? 0 : Math.min(1, Math.max(0, a / (a - b)))
  return Math.abs((ax + (bx - ax) * t - gx) * k - (az + (bz - az) * t - gz) * s) < reach
}

/** Why this cannot be a real drive, or nothing if it can. */
export const check = (data: Int16Array, time: number, terrain: Terrain, spec: VehicleSpec, route: RouteConfig): string | null => {
  const n = data.length / SIZE
  if (!Number.isInteger(n) || n < 100) return 'too short'
  // The game counts in steps of 1/120 second.
  if (!(time > route.platinum * 0.5) || Math.abs(time * 120 - Math.round(time * 120)) > 0.01) return 'impossible time'
  if (Math.abs(n - 1 - time * RATE) > 1.5) return 'time does not match the recording'
  const f = factsOf(data, time, terrain, spec, route)
  if (f.off > 3) return `starts ${f.off.toFixed(1)} m from the start`
  if (f.jumps) return `${f.jumps} jumps`
  if (f.passed < terrain.gates.length - 1) return `only ${f.passed} controls`
  if (f.late > 0.5) return `finished ${f.late.toFixed(1)} s earlier`
  if (f.top > topOf(spec)) return `speed ${f.top.toFixed(1)}`
  // Someone who bounces off a tree is pushed and turned for a moment as well, and in a long drive that happens more often.
  if (f.pushed > 1) return `more power than the engine has for ${f.pushed.toFixed(1)} s`
  if (f.glued > 1.2 + time * 0.012) return `held on too well for ${f.glued.toFixed(1)} s`
  if (f.flight > 3 || f.deep < -5) return `off the ground: ${f.flight.toFixed(1)} s, ${f.deep.toFixed(1)} m`
  if (f.ghosted > 1) return `through ${f.ghosted} trees`
  return null
}
