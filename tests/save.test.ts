import { describe, expect, it } from 'vitest'
import { parseSave } from '../src/game/save'
import { ROUTES, WEATHERS } from '../src/world/routes'

const splits = Array.from({ length: ROUTES[0].controls + 1 }, (_, i) => i + 1)

describe('the list of routes', () => {
  it('has an easy, a medium, a hard and an extreme one for every kind of weather', () => {
    for (const [weather] of WEATHERS) expect(ROUTES.filter((r) => r.weather === weather).map((r) => r.difficulty)).toEqual(['Easy', 'Medium', 'Hard', 'Extreme'])
    expect(new Set(ROUTES.map((r) => r.id)).size).toBe(12)
    // Only the extreme ones have no trail.
    for (const r of ROUTES) expect(r.wild === true).toBe(r.difficulty === 'Extreme')
  })
})

describe('saved data', () => {
  it('starts with sensible choices', () => {
    expect(parseSave(null)).toMatchObject({ route: 'morning-loop', vehicle: 'warden', quality: 'medium', best: {}, taught: false })
    expect(parseSave(null, true).quality).toBe('low')
  })
  it('comes back the way it was stored', () => {
    const s = parseSave(null)
    Object.assign(s, { route: 'last-light', vehicle: 'drover', quality: 'high', volume: 0.2, view: 'hood', taught: true, paint: { drover: 2 }, best: { 'morning-loop': { time: 140, splits, vehicle: 'warden' } } })
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
  it('survives nonsense', () => {
    for (const t of ['', '{', 'null', '5', '[]', '"x"']) expect(parseSave(t)).toEqual(parseSave(null))
    const odd = { route: 'moon', vehicle: 7, quality: 'ultra', volume: 9, view: 'x', paint: { warden: 99 }, best: { 'morning-loop': { time: 100, splits: [1, 2] }, 'ridge-run': null } }
    expect(parseSave(JSON.stringify(odd))).toEqual({ ...parseSave(null), volume: 1 })
  })
})
