import { describe, expect, it } from 'vitest'
import { parseSave, type Save } from '../src/game/save'
import { EVERY_ROUTE, groupOf, NIGHTS, ROUTES, WEATHERS } from '../src/world/routes'

const splits = Array.from({ length: ROUTES[0].controls + 1 }, (_, i) => i + 1)

describe('the list of routes', () => {
  it('has an easy, a medium, a hard and an extreme one for every kind of weather', () => {
    for (const [weather] of WEATHERS) expect(ROUTES.filter((r) => r.weather === weather).map((r) => r.difficulty)).toEqual(['Easy', 'Medium', 'Hard', 'Extreme'])
    expect(new Set(ROUTES.map((r) => r.id)).size).toBe(12)
    // Only the extreme ones have no trail.
    for (const r of ROUTES) expect(r.wild === true).toBe(r.difficulty === 'Extreme')
  })
  it('has every dry route once more by night, on the same trail', () => {
    const dry = ROUTES.filter((r) => r.weather === 'dry')
    expect(NIGHTS.map((r) => r.dayOf)).toEqual(dry.map((r) => r.id))
    expect(new Set(EVERY_ROUTE.flatMap((r) => [r.id, r.name])).size).toBe(32)
    NIGHTS.forEach((night, i) => {
      // The same times as well: who gets here knows the trail.
      const { id, name, blurb, sky, diamond, dayOf, ...same } = night
      expect(diamond).toBeUndefined()
      expect(dry[i]).toMatchObject(same)
      expect(groupOf(night)).toBe('night')
      expect(sky.night).toBe(1)
      expect([id, name, blurb, dayOf]).not.toContain(undefined)
    })
  })
})

describe('saved data', () => {
  it('compares with your own best, unless you chose the number one', () => {
    expect([undefined, 'mine', 'first', 'nobody', 3].map((compare) => parseSave(JSON.stringify({ compare })).compare)).toEqual(['mine', 'mine', 'first', 'mine', 'mine'])
  })
  it('starts with sensible choices', () => {
    expect(parseSave(null)).toMatchObject({ route: 'morning-loop', vehicle: 'warden', quality: 'medium', best: {}, clean: [], ghost: 'mine', taught: false })
    expect(parseSave(null, true).quality).toBe('low')
  })
  it('comes back the way it was stored', () => {
    const s = parseSave(null)
    Object.assign(s, { route: 'last-light', vehicle: 'drover', quality: 'high', volume: 0.2, view: 'hood', ghost: 'first', taught: true, paint: { drover: 2 }, clean: ['drover'], best: { warden: { 'morning-loop': { time: 140, splits } }, drover: { 'morning-loop': { time: 150, splits } } } })
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
  it('survives nonsense', () => {
    for (const t of ['', '{', 'null', '5', '[]', '"x"']) expect(parseSave(t)).toEqual(parseSave(null))
    const odd = { route: 'moon', vehicle: 7, quality: 'ultra', volume: 9, view: 'x', paint: { warden: 99 }, clean: ['moon', 3], ghost: 'x', best: { warden: { 'morning-loop': { time: 100, splits: [1, 2] }, 'ridge-run': null }, meridian: null, moon: 3 } }
    expect(parseSave(JSON.stringify(odd))).toEqual({ ...parseSave(null), volume: 1 })
  })
  it('knows the ghost car from when it was only on or off', () => {
    expect([true, false, 'off', 'first', 'moon'].map((ghost) => parseSave(JSON.stringify({ ghost })).ghost)).toEqual(['mine', 'off', 'off', 'first', 'mine'])
  })
  it('moves times from before every car had its own medals to the car that drove them', () => {
    const old = { route: 'ridge-run', vehicle: 'meridian', best: { 'morning-loop': { time: 140, splits, vehicle: 'drover' }, 'drizzle-loop': { time: 200, splits, vehicle: 'warden' }, 'first-snow': { time: 160, splits, vehicle: 'moon' } } }
    const s = parseSave(JSON.stringify(old))
    expect(s.best).toEqual({ drover: { 'morning-loop': { time: 140, splits } }, warden: { 'drizzle-loop': { time: 200, splits } } })
    // And reading it once more changes nothing.
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
  it('does not hand out a car or colour you have not won', () => {
    const ask = { vehicle: 'kestrel', paint: { warden: 4, kestrel: 1 } }
    expect(parseSave(JSON.stringify(ask))).toMatchObject({ vehicle: 'warden', paint: { kestrel: 1 } })
    expect(parseSave(JSON.stringify(ask)).paint.warden).toBeUndefined()
    const best: Save['best'] = { warden: Object.fromEntries(ROUTES.map((r) => [r.id, { time: r.medals[0], splits: Array(r.controls + 1).fill(9) }])) }
    expect(parseSave(JSON.stringify({ ...ask, best }))).toMatchObject({ vehicle: 'kestrel', paint: { warden: 4 } })
    expect(parseSave(JSON.stringify({ paint: { warden: 5, drover: 5 }, clean: ['drover'] })).paint).toEqual({ drover: 5 })
    expect(parseSave(JSON.stringify({ vehicle: 'original' })).vehicle).toBe('warden')
  })
  it('does not open a night route you have not won, and remembers one that you have', () => {
    const night = NIGHTS[1]
    expect(parseSave(JSON.stringify({ route: night.id })).route).toBe('morning-loop')
    const best = { warden: Object.fromEntries([...ROUTES.slice(0, 4), night].map((r) => [r.id, { time: r.medals[0], splits: Array(r.controls + 1).fill(9) }])) }
    const s = parseSave(JSON.stringify({ route: night.id, best }))
    expect(s.route).toBe(night.id)
    expect(s.best).toEqual(best)
  })
})
