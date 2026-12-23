import { beforeAll, describe, expect, it } from 'vitest'
import { Autopilot } from '../../src/game/autopilot'
import { Race } from '../../src/game/race'
import { VEHICLES } from '../../src/game/vehicles'
import { initPhysics, PhysicsWorld, RAPIER, STEP } from '../../src/physics/physics'
import { Vehicle } from '../../src/physics/vehicle'
import { ROUTES } from '../../src/world/routes'
import type { World } from '../../src/world/worldgen'
import { generateWorld } from '../../src/world/generate'
import { F, heightAt, STRIDE } from '../../src/world/worldgen'

/** The biggest difference in metres between the ground you see and the ground you drive on. */
export const groundError = (w: World) => {
  const { trail } = w
  const phys = new PhysicsWorld(w)
  let worst = 0
  for (let i = 0; i < trail.n; i += 7) {
    const x = trail.x[i] + 2.37
    const z = trail.z[i] - 1.81
    const top = heightAt(w.heights, x, z)
    const hit = phys.world.castRay(new RAPIER.Ray({ x, y: top + 1, z }, { x: 0, y: -1, z: 0 }), 3, true)
    // The bridge deck lies above the river bed on purpose.
    if (hit && Math.hypot(x - w.bridge.x, z - w.bridge.z) > 20) worst = Math.max(worst, Math.abs(1 - hit.timeOfImpact))
  }
  phys.free()
  return worst
}

export const sameWorld = (a: World, b: World) => {
  const same = (p: Float32Array, q: Float32Array) => p.length === q.length && p.every((v, i) => v === q[i])
  return same(a.trees, b.trees) && same(a.heights, b.heights) && same(a.trail.x, b.trail.x)
}

/** The heaviest car with the least power for its weight, driven briskly over the whole route. */
export const platinumRun = (w: World, pace: number): Race => {
  const slowest = [...VEHICLES].sort((a, b) => a.power / a.mass - b.power / b.mass)[0]
  const phys = new PhysicsWorld(w)
  const car = new Vehicle(slowest, phys)
  const pilot = new Autopilot(w, pace)
  const race = new Race(w, car)
  car.place(w.start.x, w.start.y + 0.3, w.start.z, w.start.heading)
  while (race.phase !== 'finished' && race.time < 500) {
    const input = pilot.drive(car)
    car.step(race.steerable(input))
    race.step(STEP, input)
  }
  phys.free()
  console.info(`${w.cfg.id} ${slowest.id} briskly: ${race.time.toFixed(0)} s, platinum is ${w.cfg.platinum} s`)
  return race
}

/** Everything a route has to get right. Each route has its own test file, so they run side by side. */
export const testRoute = (id: string) => {
  const cfg = ROUTES.find((r) => r.id === id)!
  const w = generateWorld(cfg)
  const { trail } = w

  describe(`the world of "${cfg.name}"`, () => {
    it('is a playable size', () => {
      expect(trail.n).toBeGreaterThan(2100)
      expect(trail.n).toBeLessThan(3600)
      expect(w.controls).toHaveLength(cfg.controls + 1)
      // The menu shows this number without having to build the world.
      expect(cfg.km).toBe(Math.round(trail.n / 100) / 10)
    })

    it('keeps every obstacle off the trail', () => {
      const near = new Map<string, number[]>()
      for (let i = 0; i < trail.n; i++) {
        const key = `${Math.floor(trail.x[i] / 8)},${Math.floor(trail.z[i] / 8)}`
        near.set(key, [...(near.get(key) ?? []), i])
      }
      const clearance = (list: Float32Array) => {
        let worst = Infinity
        for (let k = 0; k < list.length; k += STRIDE) {
          const x = list[k + F.x]
          const z = list[k + F.z]
          for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
              for (const i of near.get(`${Math.floor(x / 8) + a},${Math.floor(z / 8) + b}`) ?? [])
                worst = Math.min(worst, Math.hypot(trail.x[i] - x, trail.z[i] - z) - list[k + F.radius])
        }
        return worst
      }
      expect(clearance(w.trees)).toBeGreaterThan(cfg.trailWidth / 2 + 0.5)
      expect(clearance(w.rocks)).toBeGreaterThan(cfg.trailWidth / 2 - 0.55)
      expect(clearance(w.stumps)).toBeGreaterThan(cfg.trailWidth / 2 + 0.5)
    })

    it('has bends you can steer through and climbs you can drive', () => {
      let tightest = Infinity
      let steepest = 0
      for (let i = 0; i < trail.n; i++) {
        const j = (i + 4) % trail.n
        const turn = Math.acos(Math.min(1, trail.tx[i] * trail.tx[j] + trail.tz[i] * trail.tz[j]))
        tightest = Math.min(tightest, 4 / Math.max(turn, 1e-6))
        steepest = Math.max(steepest, Math.abs(trail.y[j] - trail.y[i]) / 4)
      }
      expect(tightest).toBeGreaterThan(8.5)
      expect(steepest).toBeLessThan(0.36)
    })

    it('crosses the river once by bridge and once through shallow water', () => {
      expect(heightAt(w.heights, w.bridge.x, w.bridge.z)).toBeLessThan(-0.5)
      expect(w.bridge.y).toBeGreaterThan(1.5)
      const ford = heightAt(w.heights, w.ford.x, w.ford.z)
      expect(ford).toBeLessThan(-0.1)
      expect(ford).toBeGreaterThan(-0.6)
      const near = (i: number, s: number) => Math.min(Math.abs(i - s), trail.n - Math.abs(i - s)) < 30
      let lowest = Infinity
      for (let i = 0; i < trail.n; i++)
        if (!near(i, w.ford.s) && !near(i, w.bridge.s)) lowest = Math.min(lowest, heightAt(w.heights, trail.x[i], trail.z[i]))
      expect(lowest).toBeGreaterThan(0.4)
    })

    it('is the same world every time', () => {
      expect(sameWorld(generateWorld(cfg), w)).toBe(true)
    })
  })

  describe(`driving "${cfg.name}"`, () => {
    beforeAll(initPhysics)

    it('has solid ground exactly where you see it', () => {
      expect(groundError(w)).toBeLessThan(0.02)
    })

    it.each(VEHICLES)('the $name can finish it without damage', (spec) => {
      const phys = new PhysicsWorld(w)
      const car = new Vehicle(spec, phys)
      const pilot = new Autopilot(w, 0.8)
      car.place(w.start.x, w.start.y + 0.15, w.start.z, w.start.heading)
      let time = 0
      let progress = 0
      let last = 0
      let lowest = 1
      let next = 0
      while (progress < trail.n - 4 && time < 400) {
        car.step(pilot.drive(car))
        time += STEP
        let d = pilot.s - last
        if (d < -trail.n / 2) d += trail.n
        progress += d
        last = pilot.s
        lowest = Math.min(lowest, car.upright)
        const p = car.body.translation()
        const c = w.controls[next]
        if (c && Math.hypot(c.x - p.x, c.z - p.z) < c.width / 2) next++
      }
      console.info(`${cfg.id} ${spec.id}: ${time.toFixed(0)} s for ${trail.n} m, damage ${car.damage.toFixed(1)}%`)
      expect(progress).toBeGreaterThanOrEqual(trail.n - 4)
      expect(next).toBeGreaterThanOrEqual(cfg.controls)
      expect(car.damage).toBeLessThan(5)
      expect(lowest).toBeGreaterThan(0.8)
      // Gold is hard but possible: this careful driver must be close to it.
      expect(time).toBeLessThan(cfg.medals[1])
      phys.free()
    })

    it('has a platinum time that even the slowest car can beat', () => {
      expect(platinumRun(w, 1).time).toBeLessThan(cfg.platinum)
    })
  })
}
