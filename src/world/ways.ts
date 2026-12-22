import { BRIDGE_DECK, F, HALF, heightAt, LOG_LENGTH, LOG_RADIUS, SIZE, STRIDE, type River } from './worldgen'

/** Edge of one square of the grid in metres. */
const G = 2
const M = SIZE / G
/** How far around an obstacle its distance is recorded. */
const REACH = 5
/** Room the middle of a car needs beside a tree. */
const ROOM = 1.55

export interface Ground {
  heights: Float32Array
  river: River
  bridge: { x: number; z: number; halfLength: number }
  trees: Float32Array
  rocks: Float32Array
  logs: Float32Array
  stumps: Float32Array
}

export type Point = [x: number, z: number]

/** Calls back for every round thing you can hit. A log counts as a row of them. */
export const eachObstacle = (g: Pick<Ground, 'trees' | 'rocks' | 'logs' | 'stumps'>, fn: (x: number, z: number, r: number) => void) => {
  for (const list of [g.trees, g.rocks]) for (let i = 0; i < list.length; i += STRIDE) fn(list[i + F.x], list[i + F.z], list[i + F.radius])
  for (let i = 0; i < g.stumps.length; i += STRIDE) fn(g.stumps[i + F.x], g.stumps[i + F.z], g.stumps[i + F.radius] * g.stumps[i + F.scale])
  for (let i = 0; i < g.logs.length; i += STRIDE) for (const [x, z, r] of alongLog(g.logs, i)) fn(x, z, r)
}

export const alongLog = (logs: Float32Array, i: number): [number, number, number][] => {
  const kind = logs[i + F.kind]
  const half = (LOG_LENGTH[kind] * logs[i + F.scale]) / 2
  const r = LOG_RADIUS[kind] * logs[i + F.scale]
  return [-1, -0.6, -0.2, 0.2, 0.6, 1].map((t) => [logs[i + F.x] + Math.cos(logs[i + F.rot]) * half * t, logs[i + F.z] - Math.sin(logs[i + F.rot]) * half * t, r])
}

/** Finds ways for a car through a forest without trails. */
export class Ways {
  /** Free space around each square, up to REACH metres. */
  readonly room = new Float32Array(M * M).fill(REACH)
  private readonly height = new Float32Array(M * M)
  private readonly slope = new Float32Array(M * M)
  /** 0 = dry, 1 = shallow, 2 = too deep. */
  private readonly water = new Uint8Array(M * M)

  constructor(
    ground: Ground,
    /** Steepest climb a car manages here. */
    private readonly maxGrade: number,
  ) {
    const { heights, river, bridge } = ground
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) {
        const k = j * M + i
        const x = i * G - HALF + G / 2
        const z = j * G - HALF + G / 2
        this.height[k] = heightAt(heights, x, z)
        this.slope[k] = Math.hypot(heightAt(heights, x + 1.5, z) - heightAt(heights, x - 1.5, z), heightAt(heights, x, z + 1.5) - heightAt(heights, x, z - 1.5)) / 3
        if (river.dist(x, z) < river.halfWidth(x) + 1) this.water[k] = river.shallow(x) > 0.75 ? 1 : 2
        if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30) this.room[k] = 0
        // The bridge: straight on in the middle, and no way in from the side.
        const across = Math.abs(x - bridge.x)
        const along = Math.abs(z - bridge.z)
        if (along < bridge.halfLength + 14 && across < 4) {
          if (across > 1) this.room[k] = 0
          else {
            this.water[k] = 0
            if (along < bridge.halfLength) this.height[k] = BRIDGE_DECK
            this.slope[k] = 0
          }
        }
      }
    eachObstacle(ground, (x, z, r) => {
      const far = r + REACH
      for (let j = Math.max(0, Math.floor((z + HALF - far) / G)); j <= Math.min(M - 1, (z + HALF + far) / G); j++)
        for (let i = Math.max(0, Math.floor((x + HALF - far) / G)); i <= Math.min(M - 1, (x + HALF + far) / G); i++) {
          const d = Math.hypot(i * G - HALF + G / 2 - x, j * G - HALF + G / 2 - z) - r
          if (d < this.room[j * M + i]) this.room[j * M + i] = Math.max(0, d)
        }
    })
  }

  private index = (x: number, z: number) => Math.min(M - 1, Math.max(0, Math.floor((z + HALF) / G))) * M + Math.min(M - 1, Math.max(0, Math.floor((x + HALF) / G)))

  /** Whether a car can stand here, seen from the driver's seat: no tree, no cliff and no deep water. */
  free(x: number, z: number): boolean {
    const k = this.index(x, z)
    return this.room[k] >= ROOM - 0.25 && this.water[k] < 2 && this.slope[k] < this.maxGrade * 1.7
  }

  /**
   * The easiest way from one point to another, or null when there is none.
   * `force` goes through anything if it really has to, `avoid` closes a circle, and
   * `behind` are points you just came from or will leave through: turning straight back there is hard for a car.
   */
  find(from: Point, to: Point, { force = false, avoid, behind = [] }: { force?: boolean; avoid?: { x: number; z: number; r: number }; behind?: Point[] } = {}): Point[] | null {
    const { room, height, slope, water, maxGrade } = this
    const start = this.index(...from)
    const goal = this.index(...to)
    const cost = new Float64Array(M * M).fill(Infinity)
    const done = new Uint8Array(M * M)
    const came = new Int32Array(M * M).fill(-1)
    const heap = new Heap()
    const gi = goal % M
    const gj = Math.floor(goal / M)
    const left = (k: number) => Math.hypot((k % M) - gi, Math.floor(k / M) - gj) * G
    cost[start] = 0
    heap.push(start, left(start))
    while (heap.size) {
      const k = heap.pop()
      if (k === goal) break
      if (done[k]) continue
      done[k] = 1
      const i = k % M
      const j = Math.floor(k / M)
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= M || j + dj >= M) continue
          const n = (j + dj) * M + i + di
          const step = di && dj ? G * Math.SQRT2 : G
          const grade = Math.abs(height[n] - height[k]) / step
          let bad = 0
          if (room[n] < ROOM && n !== goal) bad += 14
          if (water[n] === 2) bad += 90
          if (grade > maxGrade) bad += 30
          if (slope[n] > maxGrade * 1.5) bad += 20
          if (avoid && Math.hypot((i + di) * G - HALF + G / 2 - avoid.x, (j + dj) * G - HALF + G / 2 - avoid.z) < avoid.r) bad += 1e6
          if (bad && !force) continue
          const x = (i + di) * G - HALF + G / 2
          const z = (j + dj) * G - HALF + G / 2
          const back = behind.some((b) => Math.hypot(x - b[0], z - b[1]) < 13) ? 9 : 0
          const f = 1 + bad + back + Math.max(0, 3.2 - room[n]) * 0.9 + Math.max(0, grade - maxGrade * 0.4) * 9 + Math.max(0, slope[n] - maxGrade * 0.8) * 7 + (water[n] === 1 ? 1.5 : 0)
          const c = cost[k] + step * f
          if (c >= cost[n]) continue
          cost[n] = c
          came[n] = k
          heap.push(n, c + left(n))
        }
    }
    if (cost[goal] === Infinity) return null
    const way: Point[] = []
    for (let k = goal; k !== -1; k = came[k]) way.push([(k % M) * G - HALF + G / 2, Math.floor(k / M) * G - HALF + G / 2])
    return way.reverse()
  }
}

export const lengthOf = (way: Point[]) => way.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - way[i - 1][0], p[1] - way[i - 1][1]) : 0), 0)

/** Hands out the item with the lowest score first. */
class Heap {
  private readonly items: number[] = []
  private readonly scores: number[] = []
  get size() {
    return this.items.length
  }
  push(item: number, score: number) {
    const { items, scores } = this
    let i = items.length
    while (i > 0) {
      const p = (i - 1) >> 1
      if (scores[p] <= score) break
      items[i] = items[p]
      scores[i] = scores[p]
      i = p
    }
    items[i] = item
    scores[i] = score
  }
  pop(): number {
    const { items, scores } = this
    const top = items[0]
    const item = items.pop()!
    const score = scores.pop()!
    const n = items.length
    if (!n) return top
    let i = 0
    for (;;) {
      let c = i * 2 + 1
      if (c >= n) break
      if (c + 1 < n && scores[c + 1] < scores[c]) c++
      if (scores[c] >= score) break
      items[i] = items[c]
      scores[i] = scores[c]
      i = c
    }
    items[i] = item
    scores[i] = score
    return top
  }
}
