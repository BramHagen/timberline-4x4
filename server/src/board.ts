import { LONGEST, METRE, SIZE } from '../../src/game/ghost'
import { VEHICLES } from '../../src/game/vehicles'
import { EVERY_ROUTE } from '../../src/world/routes'
import { check } from './check'
import { toBytes } from './course'
import { terrainOf } from './courses'
import { plainOf, tidy } from './names'

/** The parts of Cloudflare that this uses. */
interface Statement {
  bind(...values: unknown[]): Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
interface Limiter {
  limit(of: { key: string }): Promise<{ success: boolean }>
}
export interface Env {
  DB: { prepare(sql: string): Statement; batch(all: Statement[]): Promise<unknown> }
  /** Websites the game runs on, with commas in between. A star is any website. */
  ORIGINS: string
  RUNS?: Limiter
  NAMES?: Limiter
}

/** How many people a board has room for, and how many of them keep their recording. */
export const PEOPLE = 100
export const GHOSTS = 10
/** Places compared between two runs, and how close together makes one a copy, in steps of the recording. */
const POINTS = 64
const NEAR = 0.6 * METRE
/** The longest recording there is, as text, with some room for the rest of the message. */
const BIGGEST = Math.ceil((LONGEST * SIZE * 2 * 4) / 3) + 1000

/** Something the player gets to hear. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code)
  }
}

const boardOf = (car: unknown, route: unknown) => {
  const spec = VEHICLES.find((v) => v.id === car)
  const cfg = EVERY_ROUTE.find((r) => r.id === route)
  if (!spec || !cfg) throw new Refusal(404, 'no such board')
  return { spec, cfg, board: `${spec.id}:${cfg.id}` }
}

/** The public number of a player. Nobody can get back from it to the secret. */
const idOf = async (secret: unknown) => {
  if (typeof secret !== 'string' || !/^[0-9a-f]{32}$/.test(secret)) throw new Refusal(400, 'no player')
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return [...new Uint8Array(hash).subarray(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const traceOf = (data: Int16Array): Int16Array => {
  const n = data.length / SIZE
  const trace = new Int16Array(POINTS * 2)
  for (let k = 0; k < POINTS; k++) {
    const i = Math.round((k / (POINTS - 1)) * (n - 1)) * SIZE
    trace[k * 2] = data[i]
    trace[k * 2 + 1] = data[i + 2]
  }
  return trace
}

/** Nobody drives the same metres as somebody else at the same moments, all the way round. */
const copies = (mine: Int16Array, text: string) => {
  const other = text.split(',')
  if (other.length !== mine.length) return false
  let apart = 0
  // Not from the start to the finish, because everybody is close together there. Most runs differ at once this way.
  for (let i = 0; i < POINTS && apart < POINTS * 0.1; i++) {
    const k = ((i * 23 + POINTS / 2) % POINTS) * 2
    if (Math.abs(mine[k] - Number(other[k])) > NEAR || Math.abs(mine[k + 1] - Number(other[k + 1])) > NEAR) apart++
  }
  return apart < POINTS * 0.1
}

interface Message {
  key?: unknown
  name?: unknown
  car?: unknown
  route?: unknown
  time?: unknown
  paint?: unknown
  ghost?: unknown
}

const top = async (env: Env, car: string, route: string) => {
  const { board } = boardOf(car, route)
  const { results } = await env.DB.prepare('SELECT r.player AS id, p.name, r.time, r.paint FROM runs r JOIN players p ON p.id = r.player WHERE r.board = ? ORDER BY r.time, r.made LIMIT ?').bind(board, PEOPLE).all()
  return Response.json({ rows: results })
}

/** The recording of the fastest one that has one. */
const ghost = async (env: Env, car: string, route: string, known: string | null) => {
  const { board } = boardOf(car, route)
  const first = await env.DB.prepare('SELECT r.player AS id, p.name, r.time FROM runs r JOIN ghosts g ON g.board = r.board AND g.player = r.player JOIN players p ON p.id = r.player WHERE r.board = ? ORDER BY r.time, r.made LIMIT 1')
    .bind(board)
    .first<{ id: string; name: string; time: number }>()
  if (!first) throw new Refusal(404, 'nobody')
  const headers = { etag: `"${first.id}-${first.time}"`, 'cache-control': 'no-cache' }
  if (known?.replace(/^W\//, '') === headers.etag) return new Response(null, { status: 304, headers })
  const recording = await env.DB.prepare('SELECT data FROM ghosts WHERE board = ? AND player = ?').bind(board, first.id).first<{ data: string }>()
  if (!recording) throw new Refusal(404, 'nobody')
  return Response.json({ ...first, ghost: recording.data }, { headers })
}

const run = async (env: Env, m: Message) => {
  const { spec, cfg, board } = boardOf(m.car, m.route)
  const id = await idOf(m.key)
  const { time, paint } = m
  if (typeof time !== 'number' || typeof m.ghost !== 'string' || !Number.isInteger(paint) || !spec.paints[paint as number]) throw new Refusal(400, 'not a run')
  const player = await env.DB.prepare('SELECT barred FROM players WHERE id = ?').bind(id).first<{ barred: number }>()
  if (!player) throw new Refusal(403, 'no player')
  if (player.barred) throw new Refusal(403, 'barred')

  const { results: rows } = await env.DB.prepare('SELECT player, time, trace FROM runs WHERE board = ? ORDER BY time, made LIMIT ?').bind(board, PEOPLE).all<{ player: string; time: number; trace: string }>()
  const mine = rows.findIndex((r) => r.player === id)
  if (mine >= 0 && rows[mine].time <= time) return Response.json({ place: mine + 1 })
  const place = rows.filter((r) => r.player !== id && r.time <= time).length + 1
  if (place > PEOPLE) return Response.json({ place: null })

  let bytes: Uint8Array
  try {
    bytes = toBytes(m.ghost)
  } catch {
    throw new Refusal(400, 'not a run')
  }
  if (bytes.length % (SIZE * 2)) throw new Refusal(400, 'not a run')
  const data = new Int16Array(bytes.buffer)
  const trace = traceOf(data)
  const wrong = check(data, time, terrainOf(cfg.dayOf ?? cfg.id), spec, cfg) ?? (rows.some((r) => r.player !== id && copies(trace, r.trace)) ? 'a copy of another run' : null)
  if (wrong) {
    // To find out later whether the check was right.
    console.warn(`refused ${board} ${time.toFixed(2)} by ${id}: ${wrong}`)
    throw new Refusal(422, 'refused')
  }

  const { DB } = env
  const work = [DB.prepare('INSERT OR REPLACE INTO runs (board, player, time, paint, made, trace) VALUES (?, ?, ?, ?, ?, ?)').bind(board, id, time, paint, Date.now(), trace.join(','))]
  const keep = 'player NOT IN (SELECT player FROM runs WHERE board = ?1 ORDER BY time, made LIMIT ?2)'
  if (place <= GHOSTS) {
    work.push(DB.prepare('INSERT OR REPLACE INTO ghosts (board, player, data) VALUES (?, ?, ?)').bind(board, id, m.ghost))
    work.push(DB.prepare(`DELETE FROM ghosts WHERE board = ?1 AND ${keep}`).bind(board, GHOSTS))
  } else if (mine >= 0) work.push(DB.prepare('DELETE FROM ghosts WHERE board = ? AND player = ?').bind(board, id))
  if (rows.length >= PEOPLE) work.push(DB.prepare(`DELETE FROM runs WHERE board = ?1 AND ${keep}`).bind(board, PEOPLE))
  await DB.batch(work)
  return Response.json({ place })
}

const name = async (env: Env, m: Message) => {
  const id = await idOf(m.key)
  const wanted = tidy(m.name)
  if (!wanted) throw new Refusal(400, 'bad name')
  const plain = plainOf(wanted)
  const other = await env.DB.prepare('SELECT id FROM players WHERE plain = ?').bind(plain).first<{ id: string }>()
  if (other && other.id !== id) throw new Refusal(409, 'taken')
  await env.DB.prepare('INSERT INTO players (id, name, plain, made) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, plain = excluded.plain').bind(id, wanted, plain, Date.now()).run()
  return Response.json({ id, name: wanted })
}

/** Takes somebody off the leaderboard who asks for it. Who is barred stays known, or this would be a way around it. */
const forget = async (env: Env, m: Message) => {
  const id = await idOf(m.key)
  await env.DB.batch([env.DB.prepare('DELETE FROM runs WHERE player = ?').bind(id), env.DB.prepare('DELETE FROM ghosts WHERE player = ?').bind(id), env.DB.prepare('DELETE FROM players WHERE id = ? AND barred = 0').bind(id)])
  return Response.json({})
}

const answer = async (request: Request, env: Env): Promise<Response> => {
  const [, what, car, route] = new URL(request.url).pathname.split('/')
  if (request.method === 'GET') {
    if (what === 'top') return top(env, car, route)
    if (what === 'ghost') return ghost(env, car, route, request.headers.get('if-none-match'))
    throw new Refusal(404, 'nothing here')
  }
  const work = { run, name, forget }[what]
  if (request.method !== 'POST' || !work) throw new Refusal(404, 'nothing here')
  // Only counted for a minute, and never written down.
  const key = request.headers.get('cf-connecting-ip') ?? ''
  const limiter = what === 'run' ? env.RUNS : env.NAMES
  if (limiter && !(await limiter.limit({ key })).success) throw new Refusal(429, 'too fast')
  if (Number(request.headers.get('content-length')) > BIGGEST) throw new Refusal(413, 'too big')
  const text = await request.text()
  if (text.length > BIGGEST) throw new Refusal(413, 'too big')
  let message: unknown
  try {
    message = JSON.parse(text)
  } catch {
    throw new Refusal(400, 'unreadable')
  }
  if (typeof message !== 'object' || message === null) throw new Refusal(400, 'unreadable')
  return work(env, message)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin')
    const welcome = env.ORIGINS === '*' || !origin || env.ORIGINS.split(',').includes(origin)
    let response: Response
    try {
      if (!welcome) throw new Refusal(403, 'not from here')
      response = await answer(request, env)
    } catch (e) {
      // Two people can ask for the same name at the same moment. The database only lets one of them have it.
      const taken = e instanceof Error && /UNIQUE constraint failed: players.plain/.test(e.message)
      const known = taken ? new Refusal(409, 'taken') : e instanceof Refusal ? e : null
      if (!known) console.error(e)
      response = Response.json({ error: known?.code ?? 'broken' }, { status: known?.status ?? 500 })
    }
    if (origin && welcome) response.headers.set('access-control-allow-origin', origin)
    response.headers.set('vary', 'origin')
    return response
  },
}
