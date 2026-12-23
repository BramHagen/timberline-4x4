import type { World } from '../../src/world/worldgen'

/**
 * What the server knows of a route. Building the whole world takes seconds, and a free server gets ten milliseconds.
 * The numbers are kept the way they are used, so nothing has to be unpacked.
 */
export interface Course {
  /** Place, direction of travel and width of each control, the start first and the finish last. */
  gates: [x: number, z: number, heading: number, width: number][]
  /** The number of trees before each square of the map, row by row. */
  from: Uint16Array
  /** Height of the ground, in steps of `RISE`. */
  ground: Uint8Array
  /** Per tree the place in its square and the thickness of the trunk. */
  trees: Uint8Array
}

/** Length of the map, and of the squares it is divided in, in metres. */
const EDGE = 1024
const SQUARE = 8
const ROW = EDGE / SQUARE
const FINE = SQUARE / 256
/** Steps for the thickness of a trunk, in metres. */
const THICK = 0.01
/** Steps for the height, in metres. Together they reach from the river bed to the highest hill. */
const RISE = 0.4
const DEEPEST = -12

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
type Decoder = { fromBase64?(text: string): Uint8Array<ArrayBuffer> }
/** Newer servers can do this by themselves, and much faster. */
export const toBytes = (text: string): Uint8Array<ArrayBuffer> => {
  const { fromBase64 } = Uint8Array as Decoder
  if (fromBase64) return fromBase64.call(Uint8Array, text)
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** `stride` numbers per tree, with x, z and the radius at these places. */
export const pack = (w: World, stride: number, at: { x: number; z: number; radius: number }, heightAt: (x: number, z: number) => number): Course => {
  const squares: number[][] = Array.from({ length: ROW * ROW }, () => [])
  for (let i = 0; i < w.trees.length; i += stride) {
    const x = clamp(w.trees[i + at.x] + EDGE / 2, 0, EDGE - 0.01)
    const z = clamp(w.trees[i + at.z] + EDGE / 2, 0, EDGE - 0.01)
    const sx = Math.floor(x / SQUARE)
    const sz = Math.floor(z / SQUARE)
    squares[sz * ROW + sx].push(Math.floor((x - sx * SQUARE) / FINE), Math.floor((z - sz * SQUARE) / FINE), clamp(Math.round(w.trees[i + at.radius] / THICK), 1, 255))
  }
  const ground = new Uint8Array((ROW + 1) ** 2)
  for (let j = 0; j <= ROW; j++) for (let i = 0; i <= ROW; i++) ground[j * (ROW + 1) + i] = clamp(Math.round((heightAt(i * SQUARE - EDGE / 2, j * SQUARE - EDGE / 2) - DEEPEST) / RISE), 0, 255)
  const round = (v: number) => Math.round(v * 1000) / 1000
  const from = new Uint16Array(ROW * ROW + 1)
  squares.forEach((s, i) => (from[i + 1] = from[i] + s.length / 3))
  return { gates: [w.start, ...w.controls].map((c) => [round(c.x), round(c.z), round(c.heading), round(c.width)]), from, ground, trees: Uint8Array.from(squares.flat()) }
}

/** All routes behind each other in one file, and where each of them begins. */
export type Index = Record<string, { gates: Course['gates']; at: number; trees: number }>
const FROM = (ROW * ROW + 1) * 2
const GROUND = (ROW + 1) ** 2

export const join = (courses: Record<string, Course>): { index: Index; data: Uint8Array } => {
  const index: Index = {}
  let at = 0
  for (const [id, c] of Object.entries(courses)) {
    index[id] = { gates: c.gates, at, trees: c.trees.length }
    // Numbers of two bytes have to begin at an even place.
    at = Math.ceil((at + FROM + GROUND + c.trees.length) / 2) * 2
  }
  const data = new Uint8Array(at)
  for (const [id, c] of Object.entries(courses)) {
    data.set(new Uint8Array(c.from.buffer), index[id].at)
    data.set(c.ground, index[id].at + FROM)
    data.set(c.trees, index[id].at + FROM + GROUND)
  }
  return { index, data }
}

export const courseIn = (index: Index, data: ArrayBuffer, id: string): Course => {
  const { gates, at, trees } = index[id]
  return { gates, from: new Uint16Array(data, at, FROM / 2), ground: new Uint8Array(data, at + FROM, GROUND), trees: new Uint8Array(data, at + FROM + GROUND, trees) }
}

/** A route the server can look things up in. */
export class Terrain {
  readonly gates: Course['gates']

  constructor(private readonly course: Course) {
    this.gates = course.gates
  }

  /** Roughly, because it only knows a height every eight metres. */
  height(x: number, z: number): number {
    const gx = clamp((x + EDGE / 2) / SQUARE, 0, ROW - 0.001)
    const gz = clamp((z + EDGE / 2) / SQUARE, 0, ROW - 0.001)
    const i = Math.floor(gx)
    const j = Math.floor(gz)
    const u = gx - i
    const v = gz - j
    const g = this.course.ground
    const k = j * (ROW + 1) + i
    return ((g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + ROW + 1] * (1 - u) + g[k + ROW + 2] * u) * v) * RISE + DEEPEST
  }

  /**
   * Whether the straight line from a to b stays this far from the bark of every tree, in metres.
   * Called for every step of a drive, and a free server gets ten milliseconds for everything. So it is written to be fast.
   */
  clear(ax: number, az: number, bx: number, bz: number, room: number): boolean {
    const x0 = ax + EDGE / 2
    const z0 = az + EDGE / 2
    const dx = bx - ax
    const dz = bz - az
    const l2 = dx * dx + dz * dz || 1e-9
    // The thickest trunk is a good metre.
    const reach = room + 1.3
    const far = reach + Math.sqrt(l2)
    const sx0 = Math.max(0, Math.floor(((dx < 0 ? x0 + dx : x0) - reach) / SQUARE))
    const sx1 = Math.min(ROW - 1, Math.floor(((dx < 0 ? x0 : x0 + dx) + reach) / SQUARE))
    const sz0 = Math.max(0, Math.floor(((dz < 0 ? z0 + dz : z0) - reach) / SQUARE))
    const sz1 = Math.min(ROW - 1, Math.floor(((dz < 0 ? z0 : z0 + dz) + reach) / SQUARE))
    const { from, trees } = this.course
    for (let sz = sz0; sz <= sz1; sz++)
      for (let sx = sx0; sx <= sx1; sx++) {
        const s = sz * ROW + sx
        const end = from[s + 1] * 3
        // The middle of the first step of this square, seen from a.
        const left = sx * SQUARE + FINE / 2 - x0
        const near = sz * SQUARE + FINE / 2 - z0
        for (let k = from[s] * 3; k < end; k += 3) {
          const px = left + trees[k] * FINE
          const pz = near + trees[k + 1] * FINE
          // Most trees are nowhere near.
          if (px > far || px < -far || pz > far || pz < -far) continue
          const along = px * dx + pz * dz
          const t = along <= 0 ? 0 : along >= l2 ? 1 : along / l2
          const ex = px - t * dx
          const ez = pz - t * dz
          const r = trees[k + 2] * THICK + room
          if (ex * ex + ez * ez < r * r) return false
        }
      }
    return true
  }
}
