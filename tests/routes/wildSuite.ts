import { beforeAll, describe, expect, it } from 'vitest'
import { Autopilot } from '../../src/game/autopilot'
import { Race } from '../../src/game/race'
import { VEHICLES } from '../../src/game/vehicles'
import { initPhysics, PhysicsWorld, STEP } from '../../src/physics/physics'
import { Vehicle } from '../../src/physics/vehicle'
import { generateWorld } from '../../src/world/generate'
import { ROUTES } from '../../src/world/routes'
import { eachObstacle, lengthOf, Ways, type Point } from '../../src/world/ways'
import { heightAt, STAMP_RADIUS } from '../../src/world/worldgen'
import { Scout } from '../scout'
import { groundError, platinumRun, sameWorld } from './suite'

/** Everything a route without a trail has to get right. */
export const testWildRoute = (id: string) => {
  const cfg = ROUTES.find((r) => r.id === id)!
  const w = generateWorld(cfg)
  const { trail, river } = w

  describe(`the forest of "${cfg.name}"`, () => {
    it('has all its controls, spread over the forest', () => {
      expect(w.controls).toHaveLength(cfg.controls + 1)
      expect(cfg.km).toBe(Math.round(trail.n / 100) / 10)
      const stops = [w.start, ...w.controls]
      w.controls.forEach((c, i) => expect(Math.hypot(c.x - stops[i].x, c.z - stops[i].z)).toBeGreaterThan(100))
    })

    it('shows no trace of a trail', () => {
      expect(w.trailDist.every((d) => d === STAMP_RADIUS)).toBe(true)
      // Trees stand as close to the hidden way as they do anywhere else in open forest.
      const near = (shift: number) => {
        let count = 0
        const seen = new Set<string>()
        for (let i = 0; i < trail.n; i++) seen.add(`${Math.round((trail.x[i] + trail.tz[i] * shift) / 4)},${Math.round((trail.z[i] - trail.tx[i] * shift) / 4)}`)
        eachObstacle(w, (x, z) => void (seen.has(`${Math.round(x / 4)},${Math.round(z / 4)}`) && count++))
        return count / seen.size
      }
      expect(near(6)).toBeGreaterThan(near(40) * 0.5)
    })

    it('leaves room for a car on the hidden way', () => {
      let worst = Infinity
      eachObstacle(w, (x, z, r) => {
        for (let i = 0; i < trail.n; i += 2) worst = Math.min(worst, Math.hypot(trail.x[i] - x, trail.z[i] - z) - r)
      })
      expect(worst).toBeGreaterThan(1.9)
    })

    it('has more than one way to every control', () => {
      const ways = new Ways(w, cfg.maxGrade)
      const stops = [w.start, ...w.controls]
      w.controls.forEach((c, i) => {
        const a = stops[i]
        const ends: [Point, Point] = [[a.x, a.z], [c.x, c.z]]
        const best = ways.find(...ends)
        expect(best, `no way to control ${i + 1}`).not.toBeNull()
        // Close a wide circle in the middle of the best way. There must be another one, and not much longer.
        const [x, z] = best![Math.floor(best!.length / 2)]
        const other = ways.find(...ends, { avoid: { x, z, r: Math.min(35, lengthOf(best!) / 4) } })
        expect(other, `only one way to control ${i + 1}`).not.toBeNull()
        expect(lengthOf(other!)).toBeLessThan(lengthOf(best!) * 1.7)
      })
    })

    it('has a deep river with a bridge and shallow places to cross', () => {
      expect(river.shallows.length).toBeGreaterThan(1)
      for (const x of river.shallows) for (const off of [-10, 0, 10]) {
        const y = heightAt(w.heights, x + off, river.z(x + off))
        expect(y).toBeLessThan(-0.15)
        expect(y).toBeGreaterThan(-0.65)
      }
      const middle = (river.shallows[0] + river.shallows[2]) / 2
      expect(heightAt(w.heights, middle, river.z(middle))).toBeLessThan(-0.95)
      for (const side of [-1, 1]) expect(Math.abs(heightAt(w.heights, w.bridge.x, w.bridge.z + side * (w.bridge.halfLength + 1)) - w.bridge.y)).toBeLessThan(0.15)
    })

    it('is the same forest every time', () => {
      expect(sameWorld(generateWorld(cfg), w)).toBe(true)
    })
  })

  describe(`driving through "${cfg.name}"`, () => {
    beforeAll(initPhysics)

    it('has solid ground exactly where you see it', () => {
      expect(groundError(w)).toBeLessThan(0.02)
    })

    it.each(VEHICLES)('the $name fits through without damage', (spec) => {
      const phys = new PhysicsWorld(w)
      const car = new Vehicle(spec, phys)
      const pilot = new Autopilot(w, 0.7)
      const race = new Race(w, car)
      car.place(w.start.x, w.start.y + 0.3, w.start.z, w.start.heading)
      while (race.phase !== 'finished' && race.time < 500) {
        const input = pilot.drive(car)
        car.step(race.steerable(input))
        race.step(STEP, input)
      }
      console.info(`${cfg.id} ${spec.id}: ${race.time.toFixed(0)} s for ${trail.n} m, damage ${car.damage.toFixed(1)}%`)
      expect(race.phase).toBe('finished')
      expect(race.wrecks + race.resets).toBe(0)
      expect(car.damage).toBeLessThan(5)
      expect(race.time).toBeLessThan(cfg.medals[0])
      phys.free()
    })

    it('has a platinum time that even the slowest car can beat', () => {
      expect(platinumRun(w, 1).time).toBeLessThan(cfg.platinum)
    })

    it('can be finished by someone who has never been there, with only the map and the arrow', () => {
      const phys = new PhysicsWorld(w)
      const car = new Vehicle(VEHICLES[0], phys)
      const scout = new Scout(w)
      const race = new Race(w, car)
      car.place(w.start.x, w.start.y + 0.3, w.start.z, w.start.heading)
      while (race.phase !== 'finished' && race.time < 1300) {
        const input = scout.drive(car, w.controls[race.next], STEP)
        car.step(race.steerable(input))
        race.step(STEP, input)
        if (race.hint) race.reset()
      }
      console.info(`${cfg.id} scout: ${race.time.toFixed(0)} s, ${race.wrecks} wrecks, ${race.resets} resets, controls at ${race.splits.map((s) => s.toFixed(0)).join(' ')}`)
      expect(race.phase).toBe('finished')
      expect(race.resets).toBeLessThan(25)
      phys.free()
      // Only a limit for the computer, which may be busy. The limit for the driver is the race time above.
    }, 240000)
  })
}
