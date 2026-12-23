import { drawSheet, type Sheet } from '../ui/map'
import { generateWorld } from './generate'
import { bakeGround, sunOf, type GroundMaps } from './ground'
import { EVERY_ROUTE } from './routes'
import type { World } from './worldgen'

/** Sent one after the other, so nobody waits for more than they need. */
export type PlaceMessage = { world: World } | { sheet: Sheet | null } | { ground: GroundMaps }

const send = (m: PlaceMessage, move: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, move)

self.onmessage = (e: MessageEvent<string>) => {
  const cfg = EVERY_ROUTE.find((r) => r.id === e.data)!
  const world = generateWorld(cfg)
  // A copy, because the rest of the work here needs the world as well.
  send({ world })
  let sheet: Sheet | null = null
  try {
    sheet = drawSheet(world, 1500)
  } catch {
    // Older browsers cannot draw here. Then the page does it.
  }
  send({ sheet }, sheet ? [sheet.base as ImageBitmap] : [])
  const ground = bakeGround(world, sunOf(cfg))
  send({ ground }, [ground.height.buffer, ground.light.buffer, ground.trail.buffer])
}
