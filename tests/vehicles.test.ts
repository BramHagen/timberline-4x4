import { beforeAll, describe, expect, it } from 'vitest'
import { statsOf, VEHICLES, type VehicleSpec } from '../src/game/vehicles'
import { initPhysics, PhysicsWorld, STEP } from '../src/physics/physics'
import { damageFor, Vehicle } from '../src/physics/vehicle'
import type { World } from '../src/world/worldgen'
import { ROUTES } from '../src/world/routes'
import { flatWorld } from './flat'

beforeAll(initPhysics)

const onRoad = (spec: VehicleSpec, world: World, run: (car: Vehicle, step: (drive: number, steer?: number) => void) => number): number => {
  const phys = new PhysicsWorld(world)
  const car = new Vehicle(spec, phys)
  car.place(0, world.trail.y[0] + 0.05, -450, 0)
  for (let i = 0; i < 1 / STEP; i++) car.step({ drive: 0, steer: 0, handbrake: true })
  const out = run(car, (drive, steer = 0) => car.step({ drive, steer, handbrake: false }))
  phys.free()
  return out
}

const flat = flatWorld()
/** Seconds from standing still to 60 km/h. */
const sprint = (v: VehicleSpec) => onRoad(v, flat, (car, step) => {
  let t = 0
  for (; car.speed < 60 / 3.6 && t < 40; t += STEP) step(1)
  return t
})
/** Speed in km/h after 850 metres of full throttle. */
const flatOut = (v: VehicleSpec) => onRoad(v, flat, (car, step) => {
  for (let t = 0; car.body.translation().z < 400 && t < 90; t += STEP) step(1)
  return car.speed * 3.6
})
/** Metres sideways, 1.2 seconds after turning the wheel at 60 km/h. */
const swerve = (v: VehicleSpec) => onRoad(v, flat, (car, step) => {
  while (car.speed < 60 / 3.6) step(1)
  const x = car.body.translation().x
  for (let t = 0; t < 1.2; t += STEP) step(0.2, 1)
  return car.body.translation().x - x
})
/** Damage from driving over deep holes at 45 km/h. */
const holes = (v: VehicleSpec) => onRoad(v, flatWorld((_, z) => 5 + 0.42 * Math.sin(z * 0.62)), (car, step) => {
  let hits = 0
  car.onImpact = (i) => (hits += i.force)
  for (let t = 0; t < 14; t += STEP) step(car.speed < 45 / 3.6 ? 0.8 : 0)
  return hits
})

const order = (score: (v: VehicleSpec) => number) => [...VEHICLES].sort((a, b) => score(b) - score(a)).map((v) => v.id)

describe('the bars in the vehicle picker tell the truth', () => {
  it('top speed', () => expect(order((v) => statsOf(v).speed)).toEqual(order(flatOut)))
  it('acceleration', () => expect(order((v) => statsOf(v).acceleration)).toEqual(order((v) => -sprint(v))))
  it('handling', () => expect(order((v) => statsOf(v).handling)).toEqual(order(swerve)))
  it('rough ground: the low SUV hits its belly most', () => {
    const [warden, meridian, drover] = VEHICLES.map(holes)
    expect(meridian).toBeGreaterThan(warden)
    expect(meridian).toBeGreaterThan(drover)
    expect(order((v) => statsOf(v).offroad).at(-1)).toBe('meridian')
  })
  it('toughness', () => expect(order((v) => statsOf(v).toughness)).toEqual(order((v) => -damageFor(8, v.toughness, false))))
  it('every bar fits its track', () => {
    for (const v of VEHICLES) for (const s of Object.values(statsOf(v))) {
      expect(s).toBeGreaterThanOrEqual(0.08)
      expect(s).toBeLessThanOrEqual(1)
    }
  })
})

describe('damage', () => {
  it('forgives a nudge, punishes a real crash', () => {
    expect(damageFor(1.4, 1, false)).toBe(0)
    expect(damageFor(3, 1, false)).toBeLessThan(6)
    expect(damageFor(14, 1, false)).toBeGreaterThan(50)
    expect(damageFor(25, 1, false)).toBeGreaterThan(100)
  })
  it('counts a hard landing for less than a tree', () => expect(damageFor(8, 1, true)).toBeLessThan(damageFor(8, 1, false) / 3))
  it('does not hurt the car while it just drives', () => {
    for (const v of VEHICLES) expect(onRoad(v, flat, (car, step) => {
      for (let t = 0; t < 8; t += STEP) step(1, Math.sin(t) * 0.4)
      return car.damage
    })).toBe(0)
  })
})

describe('driving', () => {
  it('brakes from 60 km/h in a believable distance', () => {
    for (const v of VEHICLES) {
      const metres = onRoad(v, flat, (car, step) => {
        while (car.speed < 60 / 3.6) step(1)
        const z = car.body.translation().z
        while (car.speed > 0.8) step(-1)
        return car.body.translation().z - z
      })
      expect(metres).toBeGreaterThan(12)
      expect(metres).toBeLessThan(32)
    }
  })
  it('needs more room to stop in the rain, and most of all in the snow', () => {
    for (const v of VEHICLES) {
      const [dry, rain, snow] = (['dry', 'rain', 'snow'] as const).map((weather) =>
        onRoad(v, { ...flat, cfg: ROUTES.find((r) => r.weather === weather)! }, (car, step) => {
          while (car.speed < 50 / 3.6) step(0.6)
          const z = car.body.translation().z
          while (car.speed > 0.8) step(-1)
          return car.body.translation().z - z
        }),
      )
      expect(rain).toBeGreaterThan(dry * 1.05)
      expect(snow).toBeGreaterThan(rain * 1.1)
      expect(snow).toBeLessThan(dry * 2.2)
    }
  })
  it('reverses after stopping', () => {
    for (const v of VEHICLES) expect(onRoad(v, flat, (car, step) => {
      for (let t = 0; t < 3; t += STEP) step(-1)
      return car.speed
    })).toBeLessThan(-1.5)
  })
  it('stays on its wheels at full lock and full throttle', () => {
    for (const v of VEHICLES) expect(onRoad(v, flat, (car, step) => {
      let lowest = 1
      for (let t = 0; t < 9; t += STEP) {
        step(1, t < 3 ? 0 : t < 6 ? 1 : -1)
        lowest = Math.min(lowest, car.upright)
      }
      return lowest
    })).toBeGreaterThan(0.8)
  })
})
