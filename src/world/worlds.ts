import { drawSheet, type Sheet } from '../ui/map'
import { generateWorld } from './generate'
import { bakeGround, sunOf, type GroundMaps } from './ground'
import type { PlaceMessage } from './place.worker'
import type { RouteConfig } from './routes'
import { revive, type World } from './worldgen'

/** A small cache that forgets what was not used for the longest time. Twelve worlds would fill the memory of a phone. */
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

interface Place {
  world: Promise<World>
  sheet: Promise<Sheet>
  ground: Promise<GroundMaps>
}

/** A promise that is settled from the outside. */
const later = <T>() => {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)))
  return { promise, resolve, reject }
}

/** Everything about a route that can be worked out on a separate thread, so the picture never freezes. */
const build = (cfg: RouteConfig): Place => {
  const world = later<World>()
  const sheet = later<Sheet | null>()
  const ground = later<GroundMaps>()
  const worker = new Worker(new URL('./place.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<PlaceMessage>) => {
    if ('world' in data) world.resolve(revive(data.world))
    else if ('sheet' in data) sheet.resolve(data.sheet)
    else {
      ground.resolve(data.ground)
      worker.terminate()
    }
  }
  worker.onerror = (e) => {
    worker.terminate()
    for (const p of [world, sheet, ground]) p.reject(new Error(e.message))
  }
  worker.postMessage(cfg.id)
  // Without a second thread it still works, only slower.
  const w = world.promise.catch(() => generateWorld(cfg))
  return {
    world: w,
    sheet: sheet.promise.catch(() => null).then(async (s) => s ?? drawSheet(await w, 1500)),
    ground: ground.promise.catch(async () => bakeGround(await w, sunOf(cfg))),
  }
}

const cache = new Recent<Place>(4)
const placeOf = (cfg: RouteConfig) => cache.get(cfg.id, () => build(cfg))

/** The world of a route. The last few are kept. */
export const worldFor = (cfg: RouteConfig) => placeOf(cfg).world
/** The printed map of a route, without the course. */
export const sheetFor = (cfg: RouteConfig) => placeOf(cfg).sheet
/** Light, slopes and distances for every square metre of a route. */
export const groundFor = (cfg: RouteConfig) => placeOf(cfg).ground
