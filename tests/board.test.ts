import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Board, type Outcome } from '../src/game/board'
import { Ghost, storeGhost } from '../src/game/ghost'

/** What the server got, and what it says. */
let asked: { path: string; message: Record<string, unknown> | null }[]
let answers: (path: string, message: Record<string, unknown> | null) => { status?: number; body: unknown } | 'offline'
let box: Record<string, string>

beforeEach(() => {
  asked = []
  answers = (path) => ({ body: path === 'name' ? { id: 'me', name: 'Fox' } : path === 'run' ? { place: 3 } : {} })
  box = {}
  for (const [name, value] of Object.entries({ getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => void (box[k] = v), removeItem: (k: string) => delete box[k] })) Object.defineProperty(box, name, { value, enumerable: false })
  vi.stubGlobal('localStorage', box)
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    const path = new URL(url).pathname.slice(1)
    const message = init?.body ? JSON.parse(init.body) : null
    asked.push({ path, message })
    const a = answers(path, message)
    if (a === 'offline') throw new TypeError('no network')
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 })
  })
})
afterEach(() => vi.unstubAllGlobals())

const ghost = (time: number, paint?: number) => new Ghost(time, new Int16Array(800).fill(5), paint)
const send = async (board: Board, run?: { car: string; route: string }) => {
  const heard: Outcome[] = []
  board.sync(() => 2, run, (o) => heard.push(o))
  // Waits for whatever is still being sent.
  await (board as unknown as { queue: Promise<void> }).queue
  return heard
}
const runs = () => asked.filter((a) => a.path === 'run').map((a) => `${a.message!.car} ${a.message!.route} ${a.message!.time} ${a.message!.paint}`)
const LOOP = { car: 'warden', route: 'morning-loop' }

describe('you on the leaderboard', () => {
  it('sends nothing before you join', async () => {
    storeGhost('warden', 'morning-loop', ghost(140))
    const board = new Board()
    expect([board.name, board.mayAsk]).toEqual([undefined, true])
    expect(await send(board, LOOP)).toEqual([])
    expect(asked).toEqual([])
  })

  it('takes along what you drove before, the last drive first', async () => {
    storeGhost('drover', 'ridge-run', ghost(170, 4))
    storeGhost('warden', 'morning-loop', ghost(140))
    const board = new Board()
    await board.join('fox')
    expect([board.name, board.id, board.mayAsk]).toEqual(['Fox', 'me', false])
    expect(await send(board, LOOP)).toEqual([{ place: 3 }])
    // An old recording does not know its colour, so it gets the one of now.
    expect(runs()).toEqual(['warden morning-loop 140 2', 'drover ridge-run 170 4'])
  })

  it('sends every time once, also after a new visit, until you are faster', async () => {
    storeGhost('warden', 'morning-loop', ghost(140))
    const board = new Board()
    await board.join('fox')
    await send(board)
    const again = new Board()
    expect([again.name, again.id]).toEqual(['Fox', 'me'])
    expect(await send(again, LOOP)).toEqual([])
    expect(runs()).toHaveLength(1)
    storeGhost('warden', 'morning-loop', ghost(131, 1))
    expect(await send(again, LOOP)).toEqual([{ place: 3 }])
    expect(runs()).toEqual(['warden morning-loop 140 2', 'warden morning-loop 131 1'])
  })

  it('stays the same player', async () => {
    const board = new Board()
    await board.join('fox')
    await new Board().join('otter')
    expect(asked[0].message!.key).toMatch(/^[0-9a-f]{32}$/)
    expect(asked[1].message!.key).toBe(asked[0].message!.key)
  })

  it('waits when there is no connection or the server is too busy, and does not go on with the rest', async () => {
    storeGhost('warden', 'morning-loop', ghost(140))
    storeGhost('drover', 'ridge-run', ghost(170))
    const board = new Board()
    await board.join('fox')
    const good = answers
    for (const bad of ['offline', { status: 429, body: { error: 'too fast' } }, { status: 500, body: {} }] as const) {
      asked = []
      answers = () => bad
      expect(await send(board, LOOP)).toEqual(['later'])
      expect(runs()).toHaveLength(1)
    }
    asked = []
    answers = good
    await send(board)
    expect(runs()).toHaveLength(2)
  })

  it('does not keep sending what was refused', async () => {
    storeGhost('warden', 'morning-loop', ghost(140))
    storeGhost('drover', 'ridge-run', ghost(170))
    const board = new Board()
    await board.join('fox')
    answers = () => ({ status: 422, body: { error: 'refused' } })
    expect(await send(board, LOOP)).toEqual(['refused'])
    expect(await send(board, LOOP)).toEqual([])
    expect(runs()).toHaveLength(2)
  })

  it('asks only once, and is quiet after leaving or being removed', async () => {
    const board = new Board()
    board.decline()
    expect(new Board().mayAsk).toBe(false)
    await board.join('fox')
    storeGhost('warden', 'morning-loop', ghost(140))
    await send(board)
    await board.leave()
    expect([board.name, board.mayAsk]).toEqual([undefined, false])
    // Whoever joins again brings everything again.
    await board.join('fox')
    await send(board)
    expect(runs()).toHaveLength(2)
    storeGhost('warden', 'morning-loop', ghost(139))
    answers = () => ({ status: 403, body: { error: 'no player' } })
    await send(board)
    expect([board.name, board.mayAsk]).toEqual([undefined, false])
  })

  it('tells what is wrong with a name', async () => {
    answers = () => ({ status: 409, body: { error: 'taken' } })
    await expect(new Board().join('fox')).rejects.toMatchObject({ code: 'taken' })
    expect(new Board().name).toBeUndefined()
  })
})

describe('the number one', () => {
  const first = { id: 'x', name: 'Heron', time: 120, ghost: ghost(120).toText() }
  it('comes with its recording, and stays when the connection goes', async () => {
    const board = new Board()
    answers = () => ({ body: first })
    expect(await board.champion('warden', 'morning-loop')).toMatchObject({ id: 'x', name: 'Heron', ghost: { time: 120, length: 100 } })
    answers = () => 'offline'
    expect((await board.champion('warden', 'morning-loop'))!.name).toBe('Heron')
    expect(await board.champion('drover', 'morning-loop')).toBeNull()
  })
  it('is nobody when the board is empty or the recording is broken', async () => {
    const board = new Board()
    answers = () => ({ status: 404, body: { error: 'nobody' } })
    expect(await board.champion('warden', 'morning-loop')).toBeNull()
    answers = () => ({ body: { ...first, ghost: '%%' } })
    expect(await board.champion('warden', 'morning-loop')).toBeNull()
  })
})
