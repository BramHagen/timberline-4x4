import { beforeAll, describe, expect, it } from 'vitest'
import { Autopilot } from '../src/game/autopilot'
import { Ghost, Recorder } from '../src/game/ghost'
import { Race } from '../src/game/race'
import { VEHICLES } from '../src/game/vehicles'
import { initPhysics, PhysicsWorld, STEP } from '../src/physics/physics'
import { Vehicle } from '../src/physics/vehicle'
import { EVERY_ROUTE } from '../src/world/routes'
import { generateWorld } from '../src/world/generate'

beforeAll(initPhysics)

/** Drives a whole route, with a reset at one moment and wrecks at some others. */
const finish = (route: string, resetAt = Infinity, wrecksAt: number[] = []) => {
  const w = generateWorld(EVERY_ROUTE.find((r) => r.id === route)!)
  const phys = new PhysicsWorld(w)
  const car = new Vehicle(VEHICLES[0], phys)
  const race = new Race(w, car)
  const recorder = new Recorder(race)
  const pilot = new Autopilot(w, 0.9)
  const wrecks = [...wrecksAt]
  let reset = false
  car.place(w.start.x, w.start.y + 0.1, w.start.z, w.start.heading)
  while (race.phase !== 'finished' && race.time < 900) {
    if (!reset && race.time > resetAt) {
      reset = true
      race.reset()
    }
    if (race.time > wrecks[0]) {
      wrecks.shift()
      car.damage = 100
    }
    const input = pilot.drive(car)
    car.step(race.steerable(input))
    race.step(STEP, input)
    recorder.step()
    if (race.hint) race.reset()
  }
  phys.free()
  expect(race.phase).toBe('finished')
  const ghost = recorder.finish(race.time)!
  return { race, w, ghost: Ghost.fromText(ghost.time, ghost.toText())! }
}
const worst = (a: number[], b: number[]) => Math.max(...a.map((t, i) => Math.abs(t - b[i])))

describe('the times at the controls, from a recording', () => {
  it('are those of the race', () => {
    const { race, w, ghost } = finish('morning-loop')
    const splits = ghost.splits(w)!
    expect(splits).toHaveLength(race.splits.length)
    expect(worst(splits, race.splits)).toBeLessThan(0.05)
    expect(splits.at(-1)).toBe(ghost.time)
  })
  it('also after a reset and with wrecks, just before and just after a control', () => {
    const first = finish('ridge-run').race.splits
    const { race, w, ghost } = finish('ridge-run', first[1] + 4, [first[3] - 0.4, first[5] + 6])
    expect([race.wrecks, race.resets]).toEqual([2, 1])
    expect(worst(ghost.splits(w)!, race.splits)).toBeLessThan(0.05)
  })
  it('also without a trail', () => {
    const { race, w, ghost } = finish('deep-woods', 60)
    expect(race.resets).toBeGreaterThan(0)
    expect(worst(ghost.splits(w)!, race.splits)).toBeLessThan(0.05)
  })
  it('are not there for a drive that stops halfway or belongs to another route', () => {
    const { w, ghost } = finish('morning-loop')
    expect(new Ghost(50, ghost.data.slice(0, 500 * 8)).splits(w)).toBeNull()
    expect(ghost.splits(generateWorld(EVERY_ROUTE.find((r) => r.id === 'white-ridge')!))).toBeNull()
  })
})
