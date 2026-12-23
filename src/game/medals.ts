import { ROUTES, type RouteConfig } from '../world/routes'
import { VEHICLES, type Paint, type VehicleSpec } from './vehicles'

export type Medal = 'gold' | 'silver' | 'bronze'

export interface Best {
  time: number
  splits: number[]
}
/** The best run per vehicle, and then per route: every car has its own times and medals. */
export type Bests = Record<string, Record<string, Best>>

export const medalFor = (cfg: RouteConfig, time: number): Medal | null =>
  time <= cfg.medals[0] ? 'gold' : time <= cfg.medals[1] ? 'silver' : time <= cfg.medals[2] ? 'bronze' : null

/** Routes on which this car has gold. */
export const goldsWith = (best: Bests, v: VehicleSpec): number =>
  ROUTES.filter((r) => {
    const run = best[v.id]?.[r.id]
    return run !== undefined && medalFor(r, run.time) === 'gold'
  }).length

/** All gold medals together. The same route counts again in another car. */
export const goldsInAll = (best: Bests): number => VEHICLES.reduce((n, v) => n + goldsWith(best, v), 0)

// What you own follows from your times, so there is nothing else to store or to get out of step.
export const ownsCar = (best: Bests, v: VehicleSpec): boolean => goldsInAll(best) >= (v.golds ?? 0)
export const ownsPaint = (best: Bests, v: VehicleSpec, p: Paint): boolean => !p.prize || goldsWith(best, v) === ROUTES.length

export interface Prize {
  vehicle: VehicleSpec
  /** Without this the prize is the car itself. */
  paint?: Paint
}

/** What you own after a run and did not own before it. */
export const wonBetween = (before: Bests, after: Bests): Prize[] => [
  ...VEHICLES.filter((v) => ownsCar(after, v) && !ownsCar(before, v)).map((vehicle) => ({ vehicle })),
  ...VEHICLES.flatMap((vehicle) => vehicle.paints.filter((p) => ownsPaint(after, vehicle, p) && !ownsPaint(before, vehicle, p)).map((paint) => ({ vehicle, paint }))),
]
