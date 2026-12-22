import type { RouteConfig } from './routes'
import { generateWorld, revive, type World } from './worldgen'

const cache = new Map<string, Promise<World>>()

/** The world of a route, made on a separate thread so the picture never freezes. Kept for the next time. */
export const worldFor = (cfg: RouteConfig): Promise<World> => {
  let found = cache.get(cfg.id)
  if (!found) {
    found = new Promise<World>((done, fail) => {
      const worker = new Worker(new URL('./worldgen.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e: MessageEvent<World>) => {
        worker.terminate()
        done(revive(e.data))
      }
      worker.onerror = (e) => {
        worker.terminate()
        fail(new Error(e.message))
      }
      worker.postMessage(cfg.id)
    }).catch(() => generateWorld(cfg))
    cache.set(cfg.id, found)
  }
  return found
}
