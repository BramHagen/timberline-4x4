// Writes down what the server has to know about every route: `npm run courses`. Needed again after every change to the routes.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const out = here('../courses')
const script = `${out}/make.mjs`
mkdirSync(out, { recursive: true })
await build({ entryPoints: [here('courses.ts')], bundle: true, format: 'esm', platform: 'node', outfile: script, logLevel: 'error', external: ['@dimforge/rapier3d-compat'] })
// Four at a time, because every route is a few seconds of hard work.
const run = (share, shares) => new Promise((done, fail) => spawn(process.execPath, [script, out, share, shares], { stdio: 'inherit' }).on('exit', (code) => (code ? fail(new Error(`stopped with ${code}`)) : done())))
const parts = [0, 1, 2, 3]
await Promise.all(parts.map((k) => run(k, parts.length)))
const courses = {}
const data = []
let at = 0
for (const k of parts) {
  const part = readFileSync(`${out}/${k}.bin`)
  for (const [id, c] of Object.entries(JSON.parse(readFileSync(`${out}/${k}.json`, 'utf8')))) courses[id] = { ...c, at: c.at + at }
  data.push(part)
  at += part.length
}
writeFileSync(`${out}/courses.json`, JSON.stringify(courses))
writeFileSync(`${out}/courses.bin`, Buffer.concat(data))
for (const f of [script, ...parts.flatMap((k) => [`${out}/${k}.json`, `${out}/${k}.bin`])]) rmSync(f)
console.log(`${Object.keys(courses).length} routes written down`)
