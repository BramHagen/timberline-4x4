import { describe, expect, it } from 'vitest'
import { carProgress, collecting, dryGolds, EXTREME, goalsFor, goldsInAll, goldsWith, knownCars, knownPaints, medalFor, medalsWith, nightProgress, ownsCar, ownsPaint, ownsRoute, paintProgress, prizePaints, wonBetween, type Bests, type Logbook } from '../src/game/medals'
import { VEHICLES, type Paint, type VehicleSpec } from '../src/game/vehicles'
import { NIGHTS, ROUTES, type RouteConfig } from '../src/world/routes'

const [warden, meridian, drover] = VEHICLES
const kestrel = VEHICLES.find((v) => v.id === 'kestrel')!
const original = VEHICLES.find((v) => v.id === 'original')!
const paint = (v: VehicleSpec, prize: Paint['prize']) => v.paints.find((p) => p.prize === prize)!
const log = (best: Bests = {}, clean: string[] = []): Logbook => ({ best, clean })
const times = (list: RouteConfig[], time: (r: RouteConfig) => number): Bests[string] => Object.fromEntries(list.map((r) => [r.id, { time: time(r), splits: [] }]))
/** Gold on the first routes of the list, a tenth too slow on the rest. */
const runs = (n: number): Bests[string] => times(ROUTES, (r) => r.medals[0] + (ROUTES.indexOf(r) < n ? 0 : 0.1))

describe('medals', () => {
  it('belong to the car that won them', () => {
    const mine = log({ warden: runs(3), meridian: runs(1) })
    expect([goldsWith(mine, warden), goldsWith(mine, meridian), goldsWith(mine, kestrel)]).toEqual([3, 1, 0])
    expect(goldsInAll(mine)).toBe(4)
    expect(medalFor(ROUTES[5], mine.best.warden[ROUTES[5].id].time)).toBe('silver')
  })
  it('go up to the time of the creator, as the clock showed it', () => {
    for (const r of ROUTES) {
      expect([r.creator! - 5, r.creator! + 0.099, r.creator! + 0.101].map((t) => medalFor(r, t))).toEqual(['creator', 'creator', 'platinum'])
      expect(r.platinum - r.creator!).toBeGreaterThan(3)
    }
    // Not driven yet.
    for (const r of NIGHTS) expect(medalFor(r, 60)).toBe('platinum')
    const best = log({ drover: times(ROUTES, (r) => r.creator! + 0.05) })
    expect([goldsWith(best, drover), ownsPaint(best, drover, paint(drover, 'gold')), ownsCar(best, kestrel), ownsCar(best, original)]).toEqual([12, true, true, true])
  })
  it('only tell you about the next one', () => {
    const r = ROUTES[0]
    const shown = (time?: number) => goalsFor(r, time === undefined ? null : { time, splits: [] }).map(([m]) => m)
    expect(shown()).toEqual(['gold', 'silver', 'bronze'])
    expect(shown(r.medals[0] + 1)).toEqual(['gold', 'silver', 'bronze'])
    expect(shown(r.medals[0])).toEqual(['platinum', 'gold', 'silver', 'bronze'])
    expect(shown(r.platinum)).toEqual(['creator', 'platinum', 'gold', 'silver', 'bronze'])
    expect(goalsFor(NIGHTS[0], { time: 60, splits: [] })[0][0]).toBe('platinum')
  })
  it('have a platinum one between gold and that, which counts as gold everywhere', () => {
    for (const r of [...ROUTES, ...NIGHTS]) {
      expect([r.platinum, r.platinum + 0.1, r.medals[0] + 0.1, r.medals[1] + 0.1, r.medals[2] + 0.1].map((t) => medalFor(r, t))).toEqual(['platinum', 'gold', 'silver', 'bronze', null])
      // Worth a try, but not a present for who has gold.
      expect(r.platinum / r.medals[0]).toBeGreaterThan(0.8)
      expect(r.platinum / r.medals[0]).toBeLessThan(0.98)
    }
    const best = log({ warden: times(ROUTES, (r) => r.platinum) })
    expect([goldsWith(best, warden), goldsInAll(best), ownsPaint(best, warden, paint(warden, 'gold'))]).toEqual([12, 12, true])
  })
})

describe('the Kestrel', () => {
  it('comes with the sixth gold medal, whatever cars you won them with', () => {
    expect(ownsCar(log(), warden)).toBe(true)
    expect(ownsCar(log({ warden: runs(5) }), kestrel)).toBe(false)
    expect(ownsCar(log({ warden: runs(6) }), kestrel)).toBe(true)
    expect(ownsCar(log({ warden: runs(2), meridian: runs(4) }), kestrel)).toBe(true)
  })
  it('also counts gold at night', () => expect(ownsCar(log({ warden: { ...runs(4), ...times(NIGHTS.slice(0, 2), (r) => r.medals[0]) } }), kestrel)).toBe(true))
})

describe('the original car', () => {
  const bronze = (list: RouteConfig[]) => times(list, (r) => r.medals[2])
  it('comes with a medal on every Extreme route, whatever cars you won them with', () => {
    expect(EXTREME).toHaveLength(3)
    expect(ownsCar(log({ warden: bronze(EXTREME.slice(0, 2)) }), original)).toBe(false)
    expect(ownsCar(log({ warden: bronze(EXTREME) }), original)).toBe(true)
    expect(ownsCar(log({ warden: bronze(EXTREME.slice(0, 2)), drover: bronze(EXTREME.slice(2)) }), original)).toBe(true)
    // Finishing is not enough here.
    expect(ownsCar(log({ warden: times(EXTREME, (r) => r.medals[2] + 1) }), original)).toBe(false)
  })
  it('is not in the menu before that', () => {
    expect(knownCars(log())).toEqual(VEHICLES.filter((v) => v !== original))
    expect(knownCars(log({ warden: bronze(EXTREME) }))).toEqual(VEHICLES)
  })
  it('and the Kestrel are the only cars you have to win', () => expect(VEHICLES.filter((v) => !ownsCar(log(), v))).toEqual([kestrel, original]))
})

describe('paint', () => {
  it('comes in the same special colours for every car, and only those have to be won', () => {
    // The choice is saved as a number, so these may not move.
    for (const v of VEHICLES) expect(v.paints.map((p) => p.prize)).toEqual([undefined, undefined, undefined, undefined, 'gold', 'clean', 'extreme', 'platinum', 'creator'])
  })
  it('stands in the menu from easy to hard, and only shows the next one', () => {
    const shown = (l: Logbook, v = drover) => knownPaints(l, v).map((p) => p.prize).filter(Boolean)
    const all = (time: (r: RouteConfig) => number) => log({ drover: times(ROUTES, time) })
    expect(shown(log())).toEqual(['clean', 'extreme', 'gold'])
    expect(shown(all((r) => r.medals[0]))).toEqual(['clean', 'extreme', 'gold', 'platinum'])
    expect(shown(all((r) => r.platinum))).toEqual(['clean', 'extreme', 'gold', 'platinum', 'creator'])
    // Another car may look at it as well, but has to win it.
    expect(shown(all((r) => r.creator!), warden)).toHaveLength(5)
    expect(knownPaints(log(), drover).slice(0, 4)).toEqual(drover.paints.slice(0, 4))
  })
  it('platinum and diamond: for that medal on every route with that car', () => {
    const best = (bad: (r: RouteConfig) => number, good: (r: RouteConfig) => number) => log({ drover: { ...times(ROUTES, good), ...times(ROUTES.slice(0, 1), bad) } })
    const owns = (l: Logbook) => (['gold', 'platinum', 'creator'] as const).map((p) => ownsPaint(l, drover, paint(drover, p)))
    expect(owns(best((r) => r.medals[0], (r) => r.creator!))).toEqual([true, false, false])
    expect(owns(best((r) => r.platinum, (r) => r.creator!))).toEqual([true, true, false])
    expect(owns(best((r) => r.creator!, (r) => r.creator!))).toEqual([true, true, true])
    expect(ownsPaint(best((r) => r.creator!, (r) => r.creator!), warden, paint(warden, 'creator'))).toBe(false)
    expect([log(), best((r) => r.medals[0], (r) => r.creator!), best((r) => r.platinum, (r) => r.creator!)].map((l) => [collecting(l, drover), medalsWith(collecting(l, drover), l, drover)])).toEqual([['gold', 0], ['platinum', 11], ['creator', 11]])
  })
  it('gold: for gold on every route with that car', () => {
    for (const v of VEHICLES) {
      expect(ownsPaint(log({ [v.id]: runs(ROUTES.length - 1) }), v, paint(v, 'gold'))).toBe(false)
      expect(ownsPaint(log({ [v.id]: runs(ROUTES.length) }), v, paint(v, 'gold'))).toBe(true)
    }
    expect(ownsPaint(log({ warden: runs(ROUTES.length) }), meridian, paint(meridian, 'gold'))).toBe(false)
  })
  it('matt black: for a Hard route without a scratch with that car', () => {
    expect(ownsPaint(log({}, ['drover']), drover, paint(drover, 'clean'))).toBe(true)
    expect(ownsPaint(log({ warden: runs(12) }, ['drover']), warden, paint(warden, 'clean'))).toBe(false)
  })
  it('camouflage: for finishing every Extreme route with that car, however slow', () => {
    const slow = (n: number) => times(EXTREME.slice(0, n), () => 3000)
    expect(ownsPaint(log({ drover: slow(2), warden: slow(3) }), drover, paint(drover, 'extreme'))).toBe(false)
    expect(ownsPaint(log({ drover: slow(3) }), drover, paint(drover, 'extreme'))).toBe(true)
  })
})

describe('the night routes', () => {
  const dry = ROUTES.filter((r) => r.weather === 'dry')
  const gold = (list: RouteConfig[]) => times(list, (r) => r.medals[0])
  it('open with gold on every dry route, whatever cars you won it with', () => {
    expect(ROUTES.every((r) => ownsRoute(log(), r))).toBe(true)
    expect(NIGHTS.some((r) => ownsRoute(log({ warden: gold(dry.slice(0, 3)), drover: gold(dry.slice(0, 3)) }), r))).toBe(false)
    const both = log({ warden: gold(dry.slice(0, 3)), drover: gold(dry.slice(3)) })
    expect(dryGolds(both)).toBe(4)
    expect(NIGHTS.every((r) => ownsRoute(both, r))).toBe(true)
  })
})

describe('how far you are', () => {
  const far = (l: Logbook, v = drover) => prizePaints(v).map((p) => paintProgress(l, v, p))
  it('starts at nothing', () => {
    expect([carProgress(log(), kestrel), nightProgress(log()), carProgress(log(), original)]).toEqual([[0, 6], [0, 4], [0, 3]])
    expect(far(log())).toEqual([[0, 1], [0, 3], [0, 12], [0, 12], [0, 12]])
  })
  it('counts all cars together for a car or the night, and one car for its paint', () => {
    const l = log({ warden: runs(2), drover: { ...runs(3), ...times(EXTREME.slice(0, 2), (r) => r.medals[2]) } }, ['drover'])
    expect([carProgress(l, kestrel), nightProgress(l)]).toEqual([[5, 6], [3, 4]])
    expect(far(l)).toEqual([[1, 1], [3, 3], [3, 12], [0, 12], [0, 12]])
    expect(far(l, meridian)).toEqual([[0, 1], [0, 3], [0, 12], [0, 12], [0, 12]])
  })
  it('lists every colour you can win, from easy to hard, also the ones the menu keeps for later', () => {
    for (const v of VEHICLES) expect(prizePaints(v).map((p) => p.prize)).toEqual(['clean', 'extreme', 'gold', 'platinum', 'creator'])
  })
})

describe('what a run brings', () => {
  it('is told once', () => {
    const won = (a: Logbook, b: Logbook) => wonBetween(a, b).map((p) => (p.is === 'night' ? 'night' : p.is === 'car' ? p.vehicle.name : `${p.paint.name} ${p.vehicle.name}`))
    expect(won(log({ warden: runs(5) }), log({ warden: runs(6) }))).toEqual(['Kestrel'])
    expect(won(log({ warden: runs(6) }), log({ warden: runs(7) }))).toEqual([])
    expect(won(log({ warden: runs(11) }), log({ warden: runs(12) }))).toEqual(['Gold Warden'])
    expect(won(log({ warden: runs(3) }), log({ warden: runs(4) }))).toEqual(['night'])
    expect(won(log(), log({}, ['drover']))).toEqual(['Matt black Drover'])
    const two = times(EXTREME.slice(0, 2), (r) => r.medals[2])
    expect(won(log({ warden: two }), log({ warden: { ...two, ...times(EXTREME.slice(2), (r) => r.medals[2]) } }))).toEqual(['Original', 'Camouflage Warden'])
  })
})
