import type { View } from '../render/cameraRig'
import type { QualityName } from '../render/quality'
import { ROUTES } from '../world/routes'
import { VEHICLES } from './vehicles'

export interface Best {
  time: number
  splits: number[]
  vehicle: string
}

export interface Save {
  route: string
  vehicle: string
  /** Chosen paint per vehicle. */
  paint: Record<string, number>
  best: Record<string, Best>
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
  if (VEHICLES.some((v) => v.id === raw.vehicle)) s.vehicle = raw.vehicle as string
  if (['low', 'medium', 'high'].includes(raw.quality as string)) s.quality = raw.quality as QualityName
  if (['chase', 'far', 'hood'].includes(raw.view as string)) s.view = raw.view as View
  if (number(raw.volume)) s.volume = Math.min(1, Math.max(0, raw.volume))
  s.taught = raw.taught === true
  for (const v of VEHICLES) {
    const p = (raw.paint as Record<string, unknown> | undefined)?.[v.id]
    if (number(p) && v.paints[p]) s.paint[v.id] = p
  }
  for (const r of ROUTES) {
    const b = (raw.best as Record<string, Partial<Best>> | undefined)?.[r.id]
    if (b && number(b.time) && b.time > 0 && Array.isArray(b.splits) && b.splits.length === r.controls + 1 && b.splits.every(number))
      s.best[r.id] = { time: b.time, splits: b.splits, vehicle: String(b.vehicle) }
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
