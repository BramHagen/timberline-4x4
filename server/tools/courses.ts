import { writeFileSync } from 'node:fs'
import { generateWorld } from '../../src/world/generate'
import { ROUTES } from '../../src/world/routes'
import { F, heightAt, STRIDE } from '../../src/world/worldgen'
import { join, pack, type Course } from '../src/course'

const [, , out, share, shares] = process.argv
// The night routes are the same worlds as by day.
const courses: Record<string, Course> = {}
ROUTES.forEach((r, i) => {
  if (i % Number(shares) !== Number(share)) return
  const w = generateWorld(r)
  courses[r.id] = pack(w, STRIDE, F, (x, z) => heightAt(w.heights, x, z))
})
const { index, data } = join(courses)
writeFileSync(`${out}/${share}.json`, JSON.stringify(index))
writeFileSync(`${out}/${share}.bin`, data)
