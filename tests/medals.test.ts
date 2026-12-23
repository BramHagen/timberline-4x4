import { describe, expect, it } from 'vitest'
import { goldsInAll, goldsWith, medalFor, ownsCar, ownsPaint, wonBetween, type Bests } from '../src/game/medals'
import { VEHICLES, type VehicleSpec } from '../src/game/vehicles'
import { ROUTES } from '../src/world/routes'

const [warden, meridian] = VEHICLES
const kestrel = VEHICLES.find((v) => v.id === 'kestrel')!
const gold = (v: VehicleSpec) => v.paints.find((p) => p.name === 'Gold')!
/** Gold on the first routes of the list, a tenth too slow on the rest. */
const runs = (n: number): Bests[string] => Object.fromEntries(ROUTES.map((r, i) => [r.id, { time: r.medals[0] + (i < n ? 0 : 0.1), splits: [] }]))

describe('medals', () => {
  it('belong to the car that won them', () => {
    const best = { warden: runs(3), meridian: runs(1) }
    expect([goldsWith(best, warden), goldsWith(best, meridian), goldsWith(best, kestrel)]).toEqual([3, 1, 0])
    expect(goldsInAll(best)).toBe(4)
    expect(medalFor(ROUTES[5], best.warden[ROUTES[5].id].time)).toBe('silver')
  })
})

describe('the Kestrel', () => {
  it('comes with the sixth gold medal, whatever cars you won them with', () => {
    expect(ownsCar({}, warden)).toBe(true)
    expect(ownsCar({ warden: runs(5) }, kestrel)).toBe(false)
    expect(ownsCar({ warden: runs(6) }, kestrel)).toBe(true)
    expect(ownsCar({ warden: runs(2), meridian: runs(4) }, kestrel)).toBe(true)
  })
  it('is the only car you have to win', () => expect(VEHICLES.filter((v) => !ownsCar({}, v))).toEqual([kestrel]))
})

describe('gold paint', () => {
  it('is there for every car, for gold on every route with that car', () => {
    for (const v of VEHICLES) {
      expect(ownsPaint({ [v.id]: runs(ROUTES.length - 1) }, v, gold(v))).toBe(false)
      expect(ownsPaint({ [v.id]: runs(ROUTES.length) }, v, gold(v))).toBe(true)
    }
    expect(ownsPaint({ warden: runs(ROUTES.length) }, meridian, gold(meridian))).toBe(false)
    expect(warden.paints.filter((p) => !ownsPaint({}, warden, p))).toEqual([gold(warden)])
  })
})

describe('what a run brings', () => {
  it('is told once', () => {
    expect(wonBetween({ warden: runs(5) }, { warden: runs(6) })).toEqual([{ vehicle: kestrel }])
    expect(wonBetween({ warden: runs(6) }, { warden: runs(7) })).toEqual([])
    expect(wonBetween({ warden: runs(11) }, { warden: runs(12) })).toEqual([{ vehicle: warden, paint: gold(warden) }])
  })
})
