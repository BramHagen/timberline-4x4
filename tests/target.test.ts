import { describe, expect, it } from 'vitest'
import type { Row } from '../src/game/board'
import { goalsFor } from '../src/game/medals'
import { targetText } from '../src/game/target'
import { ROUTES } from '../src/world/routes'

const rows: Row[] = [94.23, 106.3, 141.27].map((time, i) => ({ id: 'abc'[i], name: 'Fox', time, paint: 0 }))
const route = ROUTES[0]
const [gold, , bronze] = route.medals
const goals = goalsFor(route, null)

describe('the time to beat under the clock', () => {
  it('goes along the leaderboard, one place further every time you are too late', () => {
    expect([0, 94.23, 94.24, 106.3, 106.31].map((t) => targetText(t, rows, 'b', goals, false))).toEqual(['Number 1 until 1:34.2', 'Number 1 until 1:34.2', 'Number 2 (you) until 1:46.3', 'Number 2 (you) until 1:46.3', 'Number 3 until 2:21.2'])
    expect([0, 95, 107].map((t) => targetText(t, rows, 'b', goals, true))).toEqual(['#1 1:34.2', '#2 1:46.3', '#3 2:21.2'])
  })
  it('goes on with the medals that are left', () => {
    expect(gold).toBeGreaterThan(141.27)
    expect(targetText(141.28, rows, undefined, goals, false)).toMatch(/^Gold until \d:\d\d$/)
    expect(targetText(gold + 1, rows, undefined, goals, true)).toMatch(/^Silver \d:\d\d$/)
    expect([false, true].map((short) => targetText(bronze + 1, rows, undefined, goals, short))).toEqual(['No medal left', 'No medal'])
  })
  it('shows the medals when there is nobody on it, or no connection', () => {
    expect(targetText(0, [], undefined, goals, false)).toMatch(/^Gold until/)
    const all = goalsFor(route, { time: route.platinum, splits: [] })
    expect([targetText(0, [], undefined, all, false), targetText(0, [], undefined, all, true)]).toEqual(['Diamond until 1:48.9', 'Diam. 1:48'])
  })
})
