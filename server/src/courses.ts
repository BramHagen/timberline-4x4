import data from '../courses/courses.bin'
import index from '../courses/courses.json'
import { courseIn, Terrain, type Index } from './course'

const terrains = new Map<string, Terrain>()

/** What the server knows of a route by day. Made by `npm run courses`. */
export const courseOf = (id: string) => courseIn(index as unknown as Index, data, id)
export const terrainOf = (id: string): Terrain => {
  let t = terrains.get(id)
  if (!t) terrains.set(id, (t = new Terrain(courseOf(id))))
  return t
}
