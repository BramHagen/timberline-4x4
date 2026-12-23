// Looks after the leaderboard, from this computer. Works on the real one, or on the one for testing with LOCAL=1.
//   npm run people                                    who is on it
//   npm run people -- show drover ridge-run           one board
//   npm run people -- remove "Name"                   takes away all times of somebody
//   npm run people -- remove "Name" drover ridge-run  takes away one time
//   npm run people -- bar "Name"                      takes away all times and refuses new ones
//   npm run people -- unbar "Name"
//   npm run people -- rename "Name" "Other name"
//   npm run people -- add "Name" drover ridge-run 2:30.2 4   writes down a time without a recording, so without a ghost (4 is the paint)
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [what = 'list', name, ...rest] = process.argv.slice(2)
const text = (v) => `'${String(v).replaceAll("'", "''")}'`
const plainOf = (v) => v.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '')
const board = (car, route) => text(`${car}:${route}`)
const sql = (command) => {
  const r = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', process.env.LOCAL ? '--local' : '--remote', '--json', '--command', command], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' })
  try {
    return JSON.parse(r.stdout.slice(r.stdout.indexOf('['))).at(-1).results
  } catch {
    console.error(r.stdout, r.stderr)
    process.exit(1)
  }
}
const idOf = () => {
  const [p] = sql(`SELECT id, name FROM players WHERE plain = ${text(plainOf(name ?? ''))}`)
  if (!p) {
    console.error(`There is nobody called ${name}.`)
    process.exit(1)
  }
  return text(p.id)
}
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`

if (what === 'list') console.table(sql('SELECT p.name, p.barred, COUNT(r.board) AS times, date(p.made / 1000, \'unixepoch\') AS since FROM players p LEFT JOIN runs r ON r.player = p.id GROUP BY p.id ORDER BY p.made DESC LIMIT 200'))
else if (what === 'show') console.table(sql(`SELECT p.name, r.time, r.paint, datetime(r.made / 1000, 'unixepoch') AS driven FROM runs r JOIN players p ON p.id = r.player WHERE r.board = ${board(name, rest[0])} ORDER BY r.time, r.made`).map((r) => ({ ...r, time: clock(r.time) })))
else if (what === 'remove' || what === 'bar') {
  const id = idOf()
  const only = rest.length ? ` AND board = ${board(...rest)}` : ''
  sql(`DELETE FROM ghosts WHERE player = ${id}${only}; DELETE FROM runs WHERE player = ${id}${only};${what === 'bar' ? ` UPDATE players SET barred = 1 WHERE id = ${id};` : ''}`)
  console.log(`${name}: times taken away${what === 'bar' ? ', and new ones are refused' : ''}.`)
} else if (what === 'unbar') sql(`UPDATE players SET barred = 0 WHERE id = ${idOf()}`)
else if (what === 'rename') sql(`UPDATE players SET name = ${text(rest[0])}, plain = ${text(plainOf(rest[0]))} WHERE id = ${idOf()}`)
else if (what === 'add') {
  const [car, route, time, paint = 0] = rest
  const seconds = time.split(':').reduce((n, v) => n * 60 + Number(v), 0)
  if (!(seconds > 30)) throw new Error('Write the time like 2:30.2')
  const id = idOf()
  sql(`DELETE FROM ghosts WHERE board = ${board(car, route)} AND player = ${id}; INSERT OR REPLACE INTO runs (board, player, time, paint, made, trace) VALUES (${board(car, route)}, ${id}, ${seconds}, ${Number(paint)}, ${Date.now()}, '')`)
  console.log(`${name}: ${clock(seconds)} on ${route} with the ${car}.`)
} else console.error('list, show, remove, bar, unbar, rename or add. See the top of tools/people.mjs.')
