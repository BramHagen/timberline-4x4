import type { View } from '../render/cameraRig'
import type { QualityName } from '../render/quality'
import { ROUTES } from '../world/routes'
import { ownsCar, ownsPaint, type Best, type Bests } from './medals'
import { VEHICLES } from './vehicles'

export interface Save {
  route: string
  vehicle: string
  /** Chosen paint per vehicle. */
  paint: Record<string, number>
  best: Bests
  quality: QualityName
  /** 0 to 1. */
  volume: number
  view: View
  /** Whether the keys were explained already. */
  taught: boolean
}

const KEY = 'timberline-4x4'

const fresh = (small: boolean): Save => ({
  route: ROUTES[0].id, vehicle: VEHICLES[0].id, paint: {}, best: {}, quality: small ? 'low' : 'medium', volume: 0.7, view: 'chase', taught: false,
})

const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Reads what was saved, and ignores anything that does not make sense any more. */
export const parseSave = (text: string | null, small = false): Save => {
  const s = fresh(small)
  let raw: Partial<Record<keyof Save, unknown>>
  try {
    raw = JSON.parse(text ?? '{}')
  } catch {
    return s
  }
  if (typeof raw !== 'object' || raw === null) return s
  if (ROUTES.some((r) => r.id === raw.route)) s.route = raw.route as string
  if (['low', 'medium', 'high'].includes(raw.quality as string)) s.quality = raw.quality as QualityName
  if (['chase', 'far', 'hood'].includes(raw.view as string)) s.view = raw.view as View
  if (number(raw.volume)) s.volume = Math.min(1, Math.max(0, raw.volume))
  s.taught = raw.taught === true
  const all = (raw.best ?? {}) as Record<string, unknown>
  for (const r of ROUTES) {
    const read = (from: unknown): Best | null => {
      const b = (from as Record<string, Partial<Best>> | null | undefined)?.[r.id]
      return b && number(b.time) && b.time > 0 && Array.isArray(b.splits) && b.splits.length === r.controls + 1 && b.splits.every(number) ? { time: b.time, splits: b.splits } : null
    }
    for (const v of VEHICLES) {
      const run = read(all[v.id])
      if (run) (s.best[v.id] ??= {})[r.id] = run
    }
    // Before every car had its own medals there was one best run per route, with the name of the car in it.
    const old = read(all)
    const car = (all[r.id] as { vehicle?: unknown } | undefined)?.vehicle
    if (old && VEHICLES.some((v) => v.id === car)) (s.best[car as string] ??= {})[r.id] ??= old
  }
  // Only what you have won.
  if (VEHICLES.some((v) => v.id === raw.vehicle && ownsCar(s.best, v))) s.vehicle = raw.vehicle as string
  for (const v of VEHICLES) {
    const p = (raw.paint as Record<string, unknown> | undefined)?.[v.id]
    if (number(p) && v.paints[p] && ownsPaint(s.best, v, v.paints[p])) s.paint[v.id] = p
  }
  return s
}

export const loadSave = (small: boolean): Save => {
  try {
    return parseSave(localStorage.getItem(KEY), small)
  } catch {
    // Private windows can refuse storage. The game works, it just forgets.
    return fresh(small)
  }
}

export const storeSave = (s: Save) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* see loadSave */
  }
}
