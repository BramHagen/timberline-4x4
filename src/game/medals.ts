import { EVERY_ROUTE, ROUTES, type RouteConfig } from '../world/routes'
import { VEHICLES, type Paint, type VehicleSpec } from './vehicles'

export type Medal = 'creator' | 'platinum' | 'gold' | 'silver' | 'bronze'
export const MEDALS: Record<Medal, string> = { creator: 'Creator', platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

export interface Best {
  time: number
  splits: number[]
}
/** The best run per vehicle, and then per route: every car has its own times and medals. */
export type Bests = Record<string, Record<string, Best>>

/** What you did so far. Everything you can win follows from this, so there is no list of prizes that can get out of step. */
export interface Logbook {
  best: Bests
  /** Cars that finished a Hard route without a scratch. Times do not tell you that. */
  clean: string[]
}

/** The creator wrote down what the clock showed, in tenths. So the same time on the clock is good enough. */
const asFast = (time: number, shown: number | undefined) => shown !== undefined && Math.floor(time * 10 + 1e-6) <= Math.round(shown * 10)

export const medalFor = (cfg: RouteConfig, time: number): Medal | null =>
  asFast(time, cfg.creator) ? 'creator' : time <= cfg.platinum ? 'platinum' : time <= cfg.medals[0] ? 'gold' : time <= cfg.medals[1] ? 'silver' : time <= cfg.medals[2] ? 'bronze' : null

/** The times to beat, the fastest first. Platinum only shows up when you have gold, and the time of the creator when you have platinum. */
export const goalsFor = (cfg: RouteConfig, best: Best | null | undefined): [Medal, number][] => {
  const [gold, silver, bronze] = cfg.medals
  const goals: [Medal, number][] = [['gold', gold], ['silver', silver], ['bronze', bronze]]
  if (best && best.time <= gold) goals.unshift(['platinum', cfg.platinum])
  if (best && best.time <= cfg.platinum && cfg.creator) goals.unshift(['creator', cfg.creator])
  return goals
}

const medalOf = ({ best }: Logbook, v: VehicleSpec, r: RouteConfig) => {
  const run = best[v.id]?.[r.id]
  return run ? medalFor(r, run.time) : null
}
/** Gold or better. */
export const hasGold = (log: Logbook, v: VehicleSpec, r: RouteConfig): boolean => ['gold', 'platinum', 'creator'].includes(medalOf(log, v, r)!)
const count = (list: RouteConfig[], test: (r: RouteConfig) => boolean) => list.filter(test).length

/** How many of the twelve routes have gold with this car. The night routes are extra. */
export const goldsWith = (log: Logbook, v: VehicleSpec): number => count(ROUTES, (r) => hasGold(log, v, r))
/** All gold medals together, by day and by night. The same route counts again in another car. */
export const goldsInAll = (log: Logbook): number => VEHICLES.reduce((n, v) => n + count(EVERY_ROUTE, (r) => hasGold(log, v, r)), 0)

export const EXTREME = ROUTES.filter((r) => r.difficulty === 'Extreme')
/** Extreme routes this car has finished, however long it took. */
export const extremesWith = ({ best }: Logbook, v: VehicleSpec): number => count(EXTREME, (r) => best[v.id]?.[r.id] !== undefined)

export const DRY = ROUTES.filter((r) => r.weather === 'dry')
/** Dry routes with gold, in whatever car. */
export const dryGolds = (log: Logbook): number => count(DRY, (r) => VEHICLES.some((v) => hasGold(log, v, r)))
export const ownsRoute = (log: Logbook, r: RouteConfig): boolean => !r.dayOf || dryGolds(log) === DRY.length

export const ownsCar = (log: Logbook, v: VehicleSpec): boolean =>
  v.secret ? EXTREME.every((r) => VEHICLES.some((other) => medalOf(log, other, r) !== null)) : goldsInAll(log) >= (v.golds ?? 0)
/** The cars the menu shows. It keeps quiet about a secret one until you have it. */
export const knownCars = (log: Logbook): VehicleSpec[] => VEHICLES.filter((v) => !v.secret || ownsCar(log, v))

export const ownsPaint = (log: Logbook, v: VehicleSpec, p: Paint): boolean => {
  if (p.prize === 'gold') return goldsWith(log, v) === ROUTES.length
  if (p.prize === 'extreme') return extremesWith(log, v) === EXTREME.length
  return p.prize !== 'clean' || log.clean.includes(v.id)
}

export type Prize = { is: 'car'; vehicle: VehicleSpec } | { is: 'paint'; vehicle: VehicleSpec; paint: Paint } | { is: 'night' }

/** What you own after a run and did not own before it. */
export const wonBetween = (before: Logbook, after: Logbook): Prize[] => [
  ...VEHICLES.filter((v) => ownsCar(after, v) && !ownsCar(before, v)).map((vehicle) => ({ is: 'car' as const, vehicle })),
  ...(dryGolds(after) === DRY.length && dryGolds(before) < DRY.length ? [{ is: 'night' as const }] : []),
  ...VEHICLES.flatMap((vehicle) => vehicle.paints.filter((p) => ownsPaint(after, vehicle, p) && !ownsPaint(before, vehicle, p)).map((paint) => ({ is: 'paint' as const, vehicle, paint }))),
]
