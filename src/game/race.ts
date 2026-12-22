import type { RouteConfig } from '../world/routes'
import type { Control, World } from '../world/worldgen'
import type { Controls, Vehicle } from '../physics/vehicle'

export const COUNTDOWN = 3
/** Seconds added when you ask to be put back on the trail. */
export const RESET_PENALTY = 5
/** How long you look at your wreck before you get a new start. */
export const WRECK_PAUSE = 2.8

export type Phase = 'countdown' | 'driving' | 'wrecked' | 'finished'
export type Medal = 'gold' | 'silver' | 'bronze'
export type Hint = 'flipped' | 'stuck' | null

export interface Result {
  time: number
  /** Time at each control, the finish included. */
  splits: number[]
  wrecks: number
  resets: number
  /** All damage taken on the way, in percent. */
  damage: number
  medal: Medal | null
}

export interface RaceEvents {
  /** 3, 2, 1 and then 0 for go. */
  count?(n: number): void
  control?(index: number, time: number): void
  missed?(index: number): void
  wrecked?(): void
  /** The car was put somewhere else: draw it there at once. */
  moved?(why: 'wreck' | 'reset' | 'water'): void
  finished?(r: Result): void
}

export const medalFor = (cfg: RouteConfig, time: number): Medal | null =>
  time <= cfg.medals[0] ? 'gold' : time <= cfg.medals[1] ? 'silver' : time <= cfg.medals[2] ? 'bronze' : null

/** Position of a point as seen from a gate: how far past it, and how far to the left. */
const fromGate = (c: Control, x: number, z: number) => {
  const s = Math.sin(c.heading)
  const k = Math.cos(c.heading)
  return { past: (x - c.x) * s + (z - c.z) * k, left: (x - c.x) * k - (z - c.z) * s }
}

const HOLD: Controls = { drive: 0, steer: 0, handbrake: true }

/** The rules: countdown, controls in order, the clock, wrecks and the finish. */
export class Race {
  phase: Phase = 'countdown'
  /** Seconds on the clock. */
  time = 0
  /** Index of the control you are heading for. The last one is the finish. */
  next = 0
  hint: Hint = null
  readonly splits: number[] = []
  wrecks = 0
  resets = 0
  private clock = 0
  private counted = COUNTDOWN + 1
  private past = NaN
  private warned = -1
  private flipped = 0
  private stuck = 0
  private sunk = 0
  private taken = 0
  private damageBefore = 0

  constructor(
    readonly world: World,
    readonly car: Vehicle,
    private readonly on: RaceEvents = {},
  ) {}

  get total() {
    return this.world.controls.length
  }

  /** The control you passed last, or the start. */
  private get last(): Control {
    return this.next === 0 ? this.world.start : this.world.controls[this.next - 1]
  }

  /** What the car gets to hear: nothing before the start and after the finish. */
  steerable(input: Controls): Controls {
    return this.phase === 'driving' ? input : this.phase === 'finished' ? { drive: this.car.speed > 1 ? -0.6 : 0, steer: input.steer, handbrake: this.car.speed < 1 } : HOLD
  }

  /** Call after every physics step. */
  step(dt: number, input: Controls) {
    this.clock += dt
    if (this.phase === 'countdown') {
      const left = Math.max(0, Math.ceil(COUNTDOWN - this.clock))
      if (left < this.counted) {
        this.counted = left
        this.on.count?.(left)
      }
      if (left === 0) this.enter('driving')
      return
    }
    if (this.phase === 'finished') return
    this.time += dt
    this.taken += Math.max(0, this.car.damage - this.damageBefore)
    this.damageBefore = this.car.damage

    if (this.phase === 'wrecked') {
      if (this.clock > WRECK_PAUSE) this.restart()
      return
    }
    if (this.car.damage >= 100) {
      this.wrecks++
      this.hint = null
      this.enter('wrecked')
      this.on.wrecked?.()
      return
    }
    this.watchGate()
    if (this.phase === 'driving') this.watchTrouble(dt, input)
  }

  private enter(p: Phase) {
    this.phase = p
    this.clock = 0
  }

  private watchGate() {
    const p = this.car.body.translation()
    const gate = this.world.controls[this.next]
    const { past, left } = fromGate(gate, p.x, p.z)
    const before = this.past
    this.past = past
    // Passing from either side counts, as in orienteering.
    if (Number.isNaN(before) || before * past > 0 || Math.abs(past) > 3) return
    if (Math.abs(left) > gate.width / 2 + 0.3) {
      if (Math.abs(left) < 16 && past > before && this.warned !== this.next) {
        this.warned = this.next
        this.on.missed?.(this.next)
      }
      return
    }
    const index = this.next
    this.splits.push(this.time)
    this.next++
    this.past = NaN
    if (this.next < this.total) {
      this.on.control?.(index, this.time)
      return
    }
    this.next = this.total - 1
    this.hint = null
    this.enter('finished')
    this.on.finished?.({ time: this.time, splits: [...this.splits], wrecks: this.wrecks, resets: this.resets, damage: this.taken, medal: medalFor(this.world.cfg, this.time) })
  }

  /** Notices when you need help. */
  private watchTrouble(dt: number, input: Controls) {
    const { car } = this
    const slow = Math.abs(car.speed) < 0.8
    this.flipped = car.upright < 0.45 && Math.abs(car.speed) < 3 ? this.flipped + dt : 0
    this.stuck = slow && Math.abs(input.drive) > 0.4 ? this.stuck + dt : Math.max(0, this.stuck - dt * 3)
    this.hint = this.flipped > 1 ? 'flipped' : this.stuck > 2.5 ? 'stuck' : null
    const p = car.body.translation()
    this.sunk = p.y < -1.3 || Math.max(Math.abs(p.x), Math.abs(p.z)) > 500 ? this.sunk + dt : 0
    if (this.sunk > 1.2) this.backToTrail('water')
  }

  /** Starts the 3, 2, 1 again, after a pause in the middle of it. */
  recount() {
    if (this.phase !== 'countdown') return
    this.clock = 0
    this.counted = COUNTDOWN + 1
  }

  /** Puts the car back on the trail near where it is now, for five seconds. */
  reset() {
    if (this.phase === 'driving') this.backToTrail('reset')
  }

  private backToTrail(why: 'reset' | 'water') {
    const { trail, controls } = this.world
    const p = this.car.body.translation()
    const from = this.last.s
    const length = (controls[this.next].s - from + trail.n) % trail.n || trail.n
    // Only looks between the last control and the next one, so this is never a shortcut.
    let best = Infinity
    let at = 0
    for (let k = 0; k < Math.max(1, length - 8); k++) {
      const i = (from + k) % trail.n
      const d = (trail.x[i] - p.x) ** 2 + (trail.z[i] - p.z) ** 2
      if (d < best) {
        best = d
        at = k
      }
    }
    this.time += RESET_PENALTY
    this.resets++
    this.putAt((from + Math.max(0, at - 3)) % trail.n)
    this.on.moved?.(why)
  }

  private restart() {
    this.car.damage = this.damageBefore = 0
    this.putAt(this.last.s)
    this.enter('driving')
    this.on.moved?.('wreck')
  }

  private putAt(s: number) {
    const t = this.world.trail
    this.car.place(t.x[s], t.y[s] + 0.12, t.z[s], Math.atan2(t.tx[s], t.tz[s]))
    this.past = NaN
    this.flipped = this.stuck = this.sunk = 0
    this.hint = null
  }
}

/** 83.27 becomes 1:23.2. Cut off, not rounded, like a stopwatch. */
export const clockText = (seconds: number, digits = 1): string => {
  const f = 10 ** digits
  const t = Math.floor(Math.max(0, seconds) * f + 1e-6)
  const s = Math.floor(t / f)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${digits ? `.${String(t % f).padStart(digits, '0')}` : ''}`
}

/** Difference with an earlier run, such as +1.4 or −0.8. */
export const gapText = (seconds: number): string => {
  const t = Math.round(seconds * 10) / 10
  return `${t > 0 ? '+' : t < 0 ? '\u2212' : '\u00b1'}${Math.abs(t).toFixed(1)}`
}
