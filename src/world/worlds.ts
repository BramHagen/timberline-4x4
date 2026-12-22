import type { RouteConfig } from './routes'
import { generateWorld } from './generate'
import { revive, type World } from './worldgen'

/** A small cache that forgets what was not used for the longest time. Nine worlds would fill the memory of a phone. */
export class Recent<T> {
  private readonly items = new Map<string, T>()
  constructor(private readonly max: number) {}

  get(key: string, make: () => T): T {
    const found = this.items.get(key) ?? make()
    this.items.delete(key)
    this.items.set(key, found)
    if (this.items.size > this.max) this.items.delete(this.items.keys().next().value!)
    return found
  }
}

const cache = new Recent<Promise<World>>(4)

/** The world of a route, made on a separate thread so the picture never freezes. The last few are kept. */
export const worldFor = (cfg: RouteConfig): Promise<World> =>
  cache.get(cfg.id, () =>
    new Promise<World>((done, fail) => {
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
    }).catch(() => generateWorld(cfg)),
  )
