import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Autopilot } from '../src/game/autopilot'
import { Ghost, loadGhost, Recorder, storeGhost } from '../src/game/ghost'
import { Race } from '../src/game/race'
import { VEHICLES } from '../src/game/vehicles'
import { initPhysics, PhysicsWorld, STEP } from '../src/physics/physics'
import { Vehicle } from '../src/physics/vehicle'
import { ROUTES } from '../src/world/routes'
import { generateWorld } from '../src/world/generate'

beforeAll(initPhysics)
afterEach(() => vi.unstubAllGlobals())

/** Drives for a while and writes it down. `each` runs before every step. */
const drive = (seconds: number, each: (race: Race, car: Vehicle) => void) => {
  const w = generateWorld(ROUTES[0])
  const phys = new PhysicsWorld(w)
  const car = new Vehicle(VEHICLES[0], phys)
  const race = new Race(w, car)
  const recorder = new Recorder(race)
  const pilot = new Autopilot(w, 0.9)
  car.place(w.start.x, w.start.y + 0.1, w.start.z, w.start.heading)
  while (race.time < seconds) {
    each(race, car)
    const input = pilot.drive(car)
    car.step(race.steerable(input))
    race.step(STEP, input)
    recorder.step()
  }
  phys.free()
  return recorder.finish(race.time)!
}

describe('the ghost', () => {
  it('drives where you drove, also after it was stored', () => {
    const real: [number, number, number, number, number][] = []
    const ghost = drive(40, (race, car) => {
      const p = car.body.translation()
      const q = car.body.rotation()
      if (race.time > 0) real.push([race.time, p.x, p.y, p.z, q.y * q.y + q.w * q.w])
    })
    const again = Ghost.fromText(ghost.time, ghost.toText())!
    expect(again.length).toBe(ghost.length)
    let off = 0
    let far = 0
    for (const [t, x, y, z] of real) {
      const g = again.pose(t)
      off = Math.max(off, Math.hypot(g.x - x, g.y - y, g.z - z))
      far = Math.max(far, Math.hypot(x - real[0][1], z - real[0][3]))
      expect(Math.hypot(...g.q)).toBeCloseTo(1, 3)
    }
    expect(far).toBeGreaterThan(150)
    expect(off).toBeLessThan(0.25)
  })

  it('waits where you got stuck, for as long as being put back costs', () => {
    let asked = -1
    let at = { x: 0, z: 0 }
    const ghost = drive(30, (race, car) => {
      if (asked >= 0 || race.time < 14) return
      asked = race.time
      at = { ...car.body.translation() }
      race.reset()
    })
    for (const later of [0.2, 2, 4.8]) {
      const g = ghost.pose(asked + later)
      expect(Math.hypot(g.x - at.x, g.z - at.z)).toBeLessThan(0.5)
    }
    const g = ghost.pose(asked + 9)
    expect(Math.hypot(g.x - at.x, g.z - at.z)).toBeGreaterThan(5)
  })

  it('stands still before the start and after the end', () => {
    const ghost = drive(5, () => {})
    expect(ghost.pose(-1)).toEqual(ghost.pose(0))
    expect(ghost.pose(500)).toEqual(ghost.pose(ghost.length / 10))
  })
})

describe('kept ghosts', () => {
  const storage = (limit = Infinity) => {
    const box: Record<string, string> = {}
    const hide = (name: string, value: unknown) => Object.defineProperty(box, name, { value, enumerable: false })
    hide('getItem', (k: string) => box[k] ?? null)
    hide('removeItem', (k: string) => delete box[k])
    hide('setItem', (k: string, v: string) => {
      if (Object.entries(box).reduce((n, [a, b]) => n + (a === k ? 0 : b.length), v.length) > limit) throw new Error('full')
      box[k] = v
    })
    vi.stubGlobal('localStorage', box)
    return box
  }
  const ghost = (time: number, places = 1000) => new Ghost(time, new Int16Array(places * 8).fill(7))

  it('belong to a car and a route', () => {
    storage()
    storeGhost('warden', 'morning-loop', ghost(140))
    expect(loadGhost('warden', 'morning-loop')).toEqual(ghost(140))
    expect(loadGhost('drover', 'morning-loop')).toBeNull()
    storeGhost('warden', 'morning-loop', ghost(130))
    expect(loadGhost('warden', 'morning-loop')!.time).toBe(130)
  })
  it('never take the room the medals need: the oldest go first', () => {
    const box = storage()
    box['timberline-4x4'] = 'medals'
    vi.useFakeTimers()
    // Each of these takes 85 thousand characters, together far too much.
    for (let i = 0; i < 80; i++) {
      vi.setSystemTime(1000 + i)
      storeGhost('warden', `route-${i}`, ghost(100 + i, 4000))
    }
    vi.useRealTimers()
    expect(Object.values(box).reduce((n, v) => n + v.length, 0)).toBeLessThan(3_700_000)
    expect(box['timberline-4x4']).toBe('medals')
    expect(loadGhost('warden', 'route-0')).toBeNull()
    expect(loadGhost('warden', 'route-79')!.time).toBe(179)
    expect(loadGhost('warden', 'route-45')).not.toBeNull()
  })
  it('do not matter when the browser refuses or the text is broken', () => {
    const box = storage(100)
    storeGhost('warden', 'morning-loop', ghost(140))
    expect(loadGhost('warden', 'morning-loop')).toBeNull()
    for (const text of ['x', '|', '12|3|%%%', '12|3|AAAA', '-1|3|AAAAAAAAAAAAAAAAAAAAAA==']) {
      box['timberline-4x4-ghost:warden:morning-loop'] = text
      expect(loadGhost('warden', 'morning-loop')).toBeNull()
    }
    vi.unstubAllGlobals()
    expect(loadGhost('warden', 'morning-loop')).toBeNull()
  })
})
