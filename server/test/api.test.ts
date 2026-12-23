import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { ROUTES } from '../../src/world/routes'
import { initPhysics } from '../../src/physics/physics'
import { generateWorld } from '../../src/world/generate'
import worker, { GHOSTS, PEOPLE, type Env } from '../src/board'
import { plainOf, tidy } from '../src/names'
import { drive, type Drive } from './drive'

/** The same database as Cloudflare's, but on this computer and empty. */
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>
let env: Env
/** Honest drives, from slow to fast. */
let runs: Drive[]
const BOARD = { car: 'drover', route: 'morning-loop' }
const HOME = 'https://game.example'
const key = (n: number) => n.toString(16).padStart(32, '0')

beforeAll(async () => {
  await initPhysics()
  const w = generateWorld(ROUTES[0])
  runs = [0.7, 0.8, 0.9, 1].map((pace) => drive(w, BOARD.car, pace))
  proxy = await getPlatformProxy<Env>({ configPath: new URL('../wrangler.jsonc', import.meta.url).pathname.replace(/^\/(?=\w:)/, ''), persist: false })
  env = { DB: proxy.env.DB, ORIGINS: HOME }
  const sql = readFileSync(new URL('../migrations/0001_start.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '')
  for (const s of sql.split(';')) if (s.trim()) await env.DB.prepare(s).run()
})
afterAll(() => proxy?.dispose())

const call = async (path: string, message?: unknown, headers: Record<string, string> = {}) => {
  const response = await worker.fetch(new Request(`https://board.example/${path}`, message === undefined ? { headers: { origin: HOME, ...headers } } : { method: 'POST', body: typeof message === 'string' ? message : JSON.stringify(message), headers: { origin: HOME, ...headers } }), env)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, headers: response.headers, body: (response.status === 304 ? null : await response.json()) as any }
}
const join = (n: number, name: string) => call('name', { key: key(n), name })
const send = (n: number, run: Drive, more = {}) => call('run', { key: key(n), ...BOARD, time: run.time, paint: 1, ghost: run.ghost, ...more })
const top = async () => (await call(`top/${BOARD.car}/${BOARD.route}`)).body.rows as { id: string; name: string; time: number; paint: number }[]
const count = async (table: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n

// In this order: every part builds on the one before.
describe('the leaderboard', () => {
  it('begins empty', async () => {
    expect(await top()).toEqual([])
    expect((await call('ghost/drover/morning-loop')).status).toBe(404)
  })

  it('wants a name before a time', async () => {
    expect((await send(1, runs[0])).body).toEqual({ error: 'no player' })
    expect((await join(1, '  Forest   Fox ')).body).toMatchObject({ name: 'Forest Fox' })
    expect((await send(1, runs[1])).body).toEqual({ place: 1 })
    expect(await top()).toMatchObject([{ name: 'Forest Fox', time: runs[1].time, paint: 1 }])
  })

  it('gives every name to one player only, however it is written', async () => {
    for (const name of ['Forest Fox', 'forest-fox', 'FORESTFOX.']) expect((await join(2, name)).status).toBe(409)
    expect((await join(2, 'Badger')).status).toBe(200)
    // Your own you may write differently.
    expect((await join(1, 'forest fox')).status).toBe(200)
    expect((await join(1, 'Forest Fox')).status).toBe(200)
  })

  it('keeps one time per player and only a faster one replaces it', async () => {
    expect((await send(1, runs[0])).body).toEqual({ place: 1 })
    expect((await top()).map((r) => r.time)).toEqual([runs[1].time])
    expect((await send(2, runs[2])).body).toEqual({ place: 1 })
    expect((await send(1, runs[1])).body).toEqual({ place: 2 })
    expect((await send(1, runs[3], { paint: 4 })).body).toEqual({ place: 1 })
    expect(await top()).toMatchObject([{ name: 'Forest Fox', time: runs[3].time, paint: 4 }, { name: 'Badger', time: runs[2].time }])
    expect([await count('runs'), await count('ghosts')]).toEqual([2, 2])
  })

  it('hands out the recording of the number one, and only once', async () => {
    const first = await call('ghost/drover/morning-loop')
    expect(first.body).toMatchObject({ name: 'Forest Fox', time: runs[3].time, ghost: runs[3].ghost })
    expect((await call('ghost/drover/morning-loop', undefined, { 'if-none-match': first.headers.get('etag')! })).status).toBe(304)
  })

  it('refuses a copy of the number one, also by another name or a little changed', async () => {
    await join(3, 'Magpie')
    expect((await send(3, runs[3])).body).toEqual({ error: 'refused' })
    const data = runs[3].data.map((v, i) => (i % 8 === 0 ? v + 6 : v))
    const ghost = Buffer.from(data.buffer).toString('base64')
    expect((await send(3, { ...runs[3], ghost })).body).toEqual({ error: 'refused' })
    expect(await top()).toHaveLength(2)
  })

  it('refuses times without a drive that fits', async () => {
    expect((await send(3, { ...runs[2], time: runs[2].time - 20 })).status).toBe(422)
    expect((await send(3, { ...runs[2], ghost: 'AAAA' })).status).toBe(400)
    expect((await send(3, { ...runs[2], ghost: '%%%' })).status).toBe(400)
    expect((await send(3, runs[2], { route: 'drizzle-loop' })).status).toBe(422)
    expect((await send(3, runs[2], { route: 'nowhere' })).status).toBe(404)
    expect((await send(3, runs[2], { paint: 99 })).status).toBe(400)
    expect((await send(3, runs[2], { time: '90' })).status).toBe(400)
  })

  it('has separate boards per car and per route, by night too', async () => {
    expect((await call('top/warden/morning-loop')).body.rows).toEqual([])
    expect((await send(3, runs[0], { route: 'midnight-loop' })).body).toEqual({ place: 1 })
    expect(await top()).toHaveLength(2)
  })

  it('has room for a hundred people, and ten recordings', async () => {
    const work = Array.from({ length: PEOPLE - 2 }, (_, i) => [
      env.DB.prepare('INSERT INTO players (id, name, plain, made) VALUES (?, ?, ?, 0)').bind(`p${i}`, `Driver ${i}`, `driver${i}`),
      env.DB.prepare('INSERT INTO runs (board, player, time, paint, made, trace) VALUES (?, ?, ?, 0, 0, ?)').bind('drover:morning-loop', `p${i}`, runs[1].time + 1 + i / 10, ''),
      ...(i < GHOSTS - 2 ? [env.DB.prepare('INSERT INTO ghosts (board, player, data) VALUES (?, ?, ?)').bind('drover:morning-loop', `p${i}`, 'x')] : []),
    ]).flat()
    await env.DB.batch(work)
    const slowest = (await top()).at(-1)!
    expect(await top()).toHaveLength(PEOPLE)
    // Too slow is no mistake, but there is no place for it.
    await join(4, 'Snail')
    expect((await send(4, { ...runs[0], time: slowest.time + 1 })).body).toEqual({ place: null })
    expect((await send(4, runs[1])).body).toEqual({ place: 3 })
    const rows = await top()
    expect(rows).toHaveLength(PEOPLE)
    expect(rows.map((r) => r.id)).not.toContain(slowest.id)
    const { results } = await env.DB.prepare("SELECT player FROM ghosts WHERE board = 'drover:morning-loop'").all<{ player: string }>()
    expect(results).toHaveLength(GHOSTS)
    expect(results.map((r) => r.player)).toContain(rows[2].id)
  })

  it('forgets a player who asks for it', async () => {
    expect((await call('forget', { key: key(1) })).status).toBe(200)
    expect((await top())[0].name).toBe('Badger')
    expect((await send(1, runs[3])).body).toEqual({ error: 'no player' })
    expect((await join(5, 'Forest Fox')).status).toBe(200)
  })

  it('keeps out who is barred, also after being forgotten', async () => {
    await env.DB.prepare("UPDATE players SET barred = 1 WHERE name = 'Badger'").run()
    expect((await send(2, runs[3])).body).toEqual({ error: 'barred' })
    await call('forget', { key: key(2) })
    await join(2, 'Badger')
    expect((await send(2, runs[3])).body).toEqual({ error: 'barred' })
  })

  it('only listens to the game', async () => {
    expect((await call('top/drover/morning-loop')).headers.get('access-control-allow-origin')).toBe(HOME)
    const other = await call('top/drover/morning-loop', undefined, { origin: 'https://other.example' })
    expect([other.status, other.headers.get('access-control-allow-origin')]).toEqual([403, null])
    for (const message of ['{', '3', 'null', '[]']) expect((await call('run', message)).status).toBeGreaterThanOrEqual(400)
    expect((await call('run', 'x'.repeat(400_000))).status).toBe(413)
    expect((await call('name', { key: 'short', name: 'Otter' })).status).toBe(400)
    expect((await call('nothing', {})).status).toBe(404)
    env.NAMES = { limit: async () => ({ success: false }) }
    expect((await join(6, 'Otter')).status).toBe(429)
    delete env.NAMES
  })
})

describe('a nickname', () => {
  it('is short and readable', () => {
    for (const [from, to] of [['Bo', 'Bo'], [' Jean-Luc ', 'Jean-Luc'], ['Żółć 4x4', 'Żółć 4x4'], ["O'Neil", "O'Neil"], ['山田さん', '山田さん']]) expect(tidy(from)).toBe(to)
    for (const bad of ['', 'x', ' . ', '...', 'a'.repeat(17), 'www.x.com/y', '<b>hi</b>', 'a\u202Eb', 'z\u0300\u0301\u0302\u0303', 'hi\u0000there', 12, null, undefined]) expect(tidy(bad), String(bad)).toBeNull()
  })
  it('looks the same as another one or not', () => {
    expect(plainOf('J. Fox')).toBe(plainOf('jfox'))
    expect(plainOf('Fox 1')).not.toBe(plainOf('Fox 2'))
  })
})
