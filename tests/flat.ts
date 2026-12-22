import { ROUTES } from '../src/world/routes'
import { N, River, type World } from '../src/world/worldgen'

/** An empty, flat world at 5 metres, or one shaped by `height`. */
export const flatWorld = (height: (x: number, z: number) => number = () => 5): World => {
  const heights = new Float32Array(N * N)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) heights[j * N + i] = height(i - 512, j - 512)
  const n = 900
  const line = (f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i))
  const far = { s: 0, x: 480, y: -60, z: 480, heading: 0, halfLength: 5 }
  const gate = (s: number) => ({ s, x: 0, y: height(0, s - 450), z: s - 450, heading: 0, width: 6 })
  const none = new Float32Array(0)
  return {
    cfg: ROUTES[0], heights, trailDist: new Float32Array(N * N), trailSide: new Float32Array(N * N),
    // A straight trail along +Z, with a control every 100 metres.
    trail: { n, width: 5, x: line(() => 0), y: line((i) => height(0, i - 450)), z: line((i) => i - 450), tx: line(() => 0), tz: line(() => 1) },
    river: new River(1, 9999), bridge: far, ford: far, start: gate(50), controls: [gate(150), gate(250), gate(350)],
    trees: none, rocks: none, logs: none, stumps: none, plants: none,
  }
}
