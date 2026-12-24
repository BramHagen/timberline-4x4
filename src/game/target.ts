import type { Row } from './board'
import { MEDALS, type Medal } from './medals'
import { clockText } from './race'

const SHORT: Partial<Record<Medal, string>> = { platinum: 'Plat.', diamond: 'Diam.' }

/**
 * The time to beat next, for under the clock: everyone on the leaderboard one after the other, the fastest first.
 * When you are behind all of them, the medals that are still ahead. `me` is your own number on the leaderboard.
 */
export const targetText = (time: number, rows: Row[], me: string | undefined, goals: [Medal, number][], short: boolean): string => {
  const place = rows.findIndex((r) => time <= r.time)
  if (place >= 0) {
    const shown = clockText(rows[place].time)
    return short ? `#${place + 1} ${shown}` : `Number ${place + 1}${rows[place].id === me ? ' (you)' : ''} until ${shown}`
  }
  const goal = goals.find(([, t]) => time <= t)
  if (!goal) return short ? 'No medal' : 'No medal left'
  const [medal, limit] = goal
  return short ? `${SHORT[medal] ?? MEDALS[medal]} ${clockText(limit, 0)}` : `${MEDALS[medal]} until ${clockText(limit, medal === 'diamond' ? 1 : 0)}`
}
