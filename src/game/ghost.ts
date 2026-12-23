import type { Race } from './race'

/** Places written down per second. */
export const RATE = 10
/** Numbers per place: x, y, z, the four of the rotation, and the front wheels. */
export const SIZE = 8
/** Steps of two centimetres reach to the edge of the map in sixteen bits. */
export const METRE = 50
export const UNIT = 32767
/** Enough for the slowest drive with a medal. A car that stands still for an hour does not have to fill the memory. */
export const LONGEST = 1200 * RATE
/** Browsers keep about five million characters per site. The medals have to fit as well, so the ghosts stop long before that. */
const ROOM = 3_600_000
const PREFIX = 'timberline-4x4-ghost'

export interface Pose {
  x: number
  y: number
  z: number
  /** Rotation as a quaternion. */
  q: [number, number, number, number]
  steer: number
}

/** One drive, to be watched again. */
export class Ghost {
  constructor(
    /** The time on the clock at the finish. */
    readonly time: number,
    readonly data: Int16Array,
    /** Number of the paint it was driven with, if that was written down. */
    readonly paint?: number,
  ) {}

  get length() {
    return this.data.length / SIZE
  }

  private at(i: number): Pose {
    const d = this.data.subarray(i * SIZE, (i + 1) * SIZE)
    return { x: d[0] / METRE, y: d[1] / METRE, z: d[2] / METRE, q: [d[3] / UNIT, d[4] / UNIT, d[5] / UNIT, d[6] / UNIT], steer: d[7] / UNIT }
  }

  /** Where the car was when the clock showed `time`. */
  pose(time: number): Pose {
    const t = Math.min(this.length - 1, Math.max(0, time * RATE))
    const i = Math.floor(t)
    const a = this.at(i)
    if (i === t) return a
    const b = this.at(i + 1)
    // Someone who was put back on the trail did not drive there.
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 6) return a
    const k = t - i
    const mix = (from: number, to: number) => from + (to - from) * k
    // A rotation can be written in two ways. Take the one that is nearby.
    const same = a.q.reduce((n, v, j) => n + v * b.q[j], 0) < 0 ? -1 : 1
    const q = a.q.map((v, j) => mix(v, b.q[j] * same)) as Pose['q']
    const l = Math.hypot(...q) || 1
    return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), q: q.map((v) => v / l) as Pose['q'], steer: mix(a.steer, b.steer) }
  }

  toText(): string {
    const bytes = new Uint8Array(this.data.buffer, this.data.byteOffset, this.data.byteLength)
    let text = ''
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(text)
  }

  static fromText(time: number, text: string, paint?: number): Ghost | null {
    try {
      const raw = atob(text)
      if (!(time > 0) || !raw.length || raw.length % (SIZE * 2)) return null
      return new Ghost(time, new Int16Array(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer), paint)
    } catch {
      return null
    }
  }
}

/** Writes down where the car is during a race. Call `step` after every physics step. */
export class Recorder {
  private readonly data: number[] = []

  constructor(private readonly race: Race) {}

  step() {
    const { race, data } = this
    if (race.phase === 'countdown') return
    const due = Math.min(LONGEST, Math.floor(race.time * RATE) + 1)
    let n = data.length / SIZE
    // Being put back costs five seconds at once. The ghost spends them where it got stuck.
    for (; n > 0 && n < due - 1; n++) data.push(...data.slice(-SIZE))
    if (n < due) data.push(...this.place())
  }

  private place(): number[] {
    const { x, y, z } = this.race.car.body.translation()
    const q = this.race.car.body.rotation()
    return [x * METRE, y * METRE, z * METRE, q.x * UNIT, q.y * UNIT, q.z * UNIT, q.w * UNIT, this.race.car.steer * UNIT].map((v) => Math.max(-UNIT, Math.min(UNIT, Math.round(v))))
  }

  /** The whole drive, or nothing if it took too long to keep. */
  finish(time: number, paint?: number): Ghost | null {
    return this.data.length / SIZE < LONGEST ? new Ghost(time, Int16Array.from(this.data), paint) : null
  }
}

const keyOf = (car: string, route: string) => `${PREFIX}:${car}:${route}`

export const loadGhost = (car: string, route: string): Ghost | null => {
  try {
    const [time, , text, paint] = (localStorage.getItem(keyOf(car, route)) ?? '').split('|')
    return text ? Ghost.fromText(Number(time), text, paint ? Number(paint) : undefined) : null
  } catch {
    // See loadSave.
    return null
  }
}

/** The time of the ghost for every car and route that has one. */
export const ghostTimes = (): { car: string; route: string; time: number }[] => {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(`${PREFIX}:`))
      .map((k) => ({ car: k.split(':')[1], route: k.split(':')[2], time: parseFloat(localStorage.getItem(k)!) }))
      .filter((g) => g.time > 0)
  } catch {
    // See loadSave.
    return []
  }
}

/** Keeps the ghost. When there are too many, the ones that were made longest ago go first. */
export const storeGhost = (car: string, route: string, ghost: Ghost) => {
  const key = keyOf(car, route)
  const text = `${ghost.time}|${Date.now()}|${ghost.toText()}${ghost.paint === undefined ? '' : `|${ghost.paint}`}`
  try {
    const others = Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX) && k !== key)
      .map((k) => ({ k, size: localStorage.getItem(k)!.length, made: Number(localStorage.getItem(k)!.split('|', 2)[1]) }))
      .sort((a, b) => b.made - a.made)
    let used = text.length
    for (const { k, size } of others) if ((used += size) > ROOM) localStorage.removeItem(k)
    // An old one may not stay behind when the new one does not fit.
    localStorage.removeItem(key)
    localStorage.setItem(key, text)
  } catch {
    /* see loadSave */
  }
}
