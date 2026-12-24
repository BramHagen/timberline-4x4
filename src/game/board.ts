import { Ghost, ghostTimes, loadGhost } from './ghost'

/**
 * Where the leaderboard lives. See server/README.md. Without an address the game leaves everything about it out.
 * While you work on the game it is the one on your own computer.
 */
const ADDRESS: string = import.meta.env.DEV ? 'http://localhost:8787' : 'https://board.timberline4x4.workers.dev'
export const ONLINE = ADDRESS !== ''

/** How many people are on a board. */
export const PEOPLE = 100
const KEY = 'timberline-4x4-player'

export interface Row {
  id: string
  name: string
  time: number
  paint: number
}
export interface Champion {
  id: string
  name: string
  ghost: Ghost
}
/** What became of a time: a place on the board, no place because it is full of faster ones, or refused. */
export type Outcome = { place: number | null } | 'refused' | 'later'

interface Player {
  /** Proves that you are you. It never leaves this browser, except to the leaderboard. */
  key: string
  /** The public side of it, or nothing as long as you did not join. */
  id?: string
  name?: string
  /** You were asked, and did not want to. */
  declined?: boolean
  /** The times that were sent, per car and route. */
  sent: Record<string, number>
}

/** What went wrong, in the words of the server. 'offline' if it did not answer. */
export class BoardError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

const ask = async <T>(path: string, message?: object): Promise<T> => {
  let response: Response
  try {
    // As plain text, because then the browser does not have to ask for permission first.
    response = await fetch(`${ADDRESS}/${path}`, { signal: AbortSignal.timeout(12000), ...(message && { method: 'POST', body: JSON.stringify(message) }) })
  } catch {
    throw new BoardError('offline')
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new BoardError((body as { error?: string }).error ?? 'broken')
  return body as T
}

const read = (): Player => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Player> | null
    if (p && typeof p.key === 'string' && /^[0-9a-f]{32}$/.test(p.key)) return { ...p, key: p.key, sent: p.sent ?? {} }
  } catch {
    /* see loadSave */
  }
  const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return { key, sent: {} }
}

/** You on the leaderboard. */
export class Board {
  private player = read()
  /** Everything that is sent goes one after the other. */
  private queue: Promise<void> = Promise.resolve()
  private readonly champions = new Map<string, Champion | null>()
  private readonly tops = new Map<string, Row[]>()

  get name(): string | undefined {
    return this.player.id && this.player.name
  }
  get id(): string | undefined {
    return this.player.id
  }
  /** Whether the game may ask you to join. It only does that once. */
  get mayAsk(): boolean {
    return ONLINE && !this.player.id && !this.player.declined
  }

  private keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.player))
    } catch {
      /* see loadSave */
    }
  }

  decline() {
    this.player.declined = true
    this.keep()
  }

  /** Joins, or changes your name. */
  async join(name: string) {
    // Kept before it is sent. If the answer gets lost, the name still belongs to this browser.
    this.keep()
    const { id, name: tidy } = await ask<{ id: string; name: string }>('name', { key: this.player.key, name })
    Object.assign(this.player, { id, name: tidy })
    this.keep()
  }

  /** Takes you and all your times off the leaderboard. */
  async leave() {
    await this.queue
    await ask('forget', { key: this.player.key })
    this.player = { key: this.player.key, declined: true, sent: {} }
    this.champions.clear()
    this.tops.clear()
    this.keep()
  }

  async top(car: string, route: string): Promise<Row[]> {
    const { rows } = await ask<{ rows: Row[] }>(`top/${car}/${route}`)
    this.tops.set(`${car}:${route}`, rows)
    return rows
  }

  /** What `top` said the last time, for as long as there is no new answer. */
  known(car: string, route: string): Row[] {
    return this.tops.get(`${car}:${route}`) ?? []
  }

  /** The number one with its recording, or nobody if there is none. When the leaderboard does not answer, the one from before. */
  async champion(car: string, route: string): Promise<Champion | null> {
    const board = `${car}:${route}`
    try {
      const c = await ask<{ id: string; name: string; time: number; ghost: string }>(`ghost/${car}/${route}`)
      const ghost = Ghost.fromText(c.time, c.ghost)
      this.champions.set(board, ghost && { id: c.id, name: c.name, ghost })
    } catch (e) {
      if (e instanceof BoardError && e.code === 'nobody') this.champions.set(board, null)
    }
    return this.champions.get(board) ?? null
  }

  /** Sends one of your best runs. `paint` is for recordings from before the colour was written down. */
  private async send(car: string, route: string, paint: number): Promise<Outcome> {
    const ghost = loadGhost(car, route)
    if (!ghost) return 'later'
    const done = () => {
      this.player.sent[`${car}:${route}`] = ghost.time
      this.keep()
    }
    try {
      const { place } = await ask<{ place: number | null }>('run', { key: this.player.key, car, route, time: ghost.time, paint: ghost.paint ?? paint, ghost: ghost.toText() })
      done()
      return { place }
    } catch (e) {
      const { code } = e as BoardError
      if (code === 'no player') {
        // Removed by whoever looks after the leaderboard. Asking again would only be a nuisance.
        this.player = { key: this.player.key, declined: true, sent: {} }
        this.keep()
      }
      if (!['refused', 'barred', 'not a run', 'too big'].includes(code)) return 'later'
      done()
      return 'refused'
    }
  }

  /**
   * Sends every best run that the leaderboard does not have yet: the one you just drove, those from before you joined,
   * and those from when there was no connection. `tell` hears what became of the one you just drove, before the rest goes.
   */
  sync(paintOf: (car: string) => number, driven?: { car: string; route: string }, tell: (o: Outcome) => void = () => {}) {
    this.queue = this.queue.then(async () => {
      const first = (g: { car: string; route: string }) => g.car === driven?.car && g.route === driven.route
      const todo = ghostTimes().filter((g) => !(this.player.sent[`${g.car}:${g.route}`] <= g.time))
      todo.sort((a, b) => Number(first(b)) - Number(first(a)))
      for (const g of todo) {
        if (!this.player.id) return
        const outcome = await this.send(g.car, g.route, paintOf(g.car))
        if (first(g)) tell(outcome)
        if (outcome === 'later') return
      }
    })
  }
}
