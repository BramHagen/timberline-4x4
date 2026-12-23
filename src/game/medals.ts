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
/** The medals from high to low. */
const RANKS = Object.keys(MEDALS) as Medal[]
/** This medal or a better one. */
const has = (medal: Medal, log: Logbook, v: VehicleSpec, r: RouteConfig) => {
  const mine = medalOf(log, v, r)
  return mine !== null && RANKS.indexOf(mine) <= RANKS.indexOf(medal)
}
export const hasGold = (log: Logbook, v: VehicleSpec, r: RouteConfig): boolean => has('gold', log, v, r)
const count = (list: RouteConfig[], test: (r: RouteConfig) => boolean) => list.filter(test).length

/** How many of the twelve routes have this medal or better with this car. The night routes are extra. */
export const medalsWith = (medal: Medal, log: Logbook, v: VehicleSpec): number => count(ROUTES, (r) => has(medal, log, v, r))
export const goldsWith = (log: Logbook, v: VehicleSpec): number => medalsWith('gold', log, v)
/** The medal this car is collecting: gold, and when it has all of those the next one up. */
export const collecting = (log: Logbook, v: VehicleSpec): 'gold' | 'platinum' | 'creator' =>
  medalsWith('gold', log, v) < ROUTES.length ? 'gold' : medalsWith('platinum', log, v) < ROUTES.length ? 'platinum' : 'creator'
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
  if (!p.prize) return true
  if (p.prize === 'clean') return log.clean.includes(v.id)
  if (p.prize === 'extreme') return extremesWith(log, v) === EXTREME.length
  return medalsWith(p.prize, log, v) === ROUTES.length
}

const EASY_TO_HARD: Paint['prize'][] = [undefined, 'clean', 'extreme', 'gold', 'platinum', 'creator']
/** The colours the menu shows, the hardest one last. Platinum shows up when some car has the gold paint, and diamond when some car has the platinum one. */
export const knownPaints = (log: Logbook, v: VehicleSpec): Paint[] =>
  v.paints
    .filter((p) => {
      const first = p.prize === 'platinum' ? 'gold' : p.prize === 'creator' ? 'platinum' : null
      return !first || VEHICLES.some((other) => medalsWith(first, log, other) === ROUTES.length)
    })
    .sort((a, b) => EASY_TO_HARD.indexOf(a.prize) - EASY_TO_HARD.indexOf(b.prize))

export type Prize = { is: 'car'; vehicle: VehicleSpec } | { is: 'paint'; vehicle: VehicleSpec; paint: Paint } | { is: 'night' }

/** What you own after a run and did not own before it. */
export const wonBetween = (before: Logbook, after: Logbook): Prize[] => [
  ...VEHICLES.filter((v) => ownsCar(after, v) && !ownsCar(before, v)).map((vehicle) => ({ is: 'car' as const, vehicle })),
  ...(dryGolds(after) === DRY.length && dryGolds(before) < DRY.length ? [{ is: 'night' as const }] : []),
  ...VEHICLES.flatMap((vehicle) => vehicle.paints.filter((p) => ownsPaint(after, vehicle, p) && !ownsPaint(before, vehicle, p)).map((paint) => ({ is: 'paint' as const, vehicle, paint }))),
]
