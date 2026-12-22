import { ROUTES } from './routes'
import { generateWorld } from './worldgen'

self.onmessage = (e: MessageEvent<string>) => {
  const world = generateWorld(ROUTES.find((r) => r.id === e.data)!)
  const { trail } = world
  const move = [world.heights, world.trailDist, world.trailSide, world.trees, world.rocks, world.logs, world.stumps, world.plants, trail.x, trail.y, trail.z, trail.tx, trail.tz]
  ;(self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(world, move.map((a) => a.buffer))
}
