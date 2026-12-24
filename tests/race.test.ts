import { describe, expect, it, vi } from 'vitest'
import { clockText, COUNTDOWN, gapText, Race, RESET_PENALTY, WRECK_PAUSE, type RaceEvents } from '../src/game/race'
import { medalFor } from '../src/game/medals'
import type { Vehicle } from '../src/physics/vehicle'
import { ROUTES } from '../src/world/routes'
import { flatWorld } from './flat'

const DT = 1 / 60
const GO = { drive: 1, steer: 0, handbrake: false }

/** A stand-in for the car that goes exactly where the test says. */
const setup = (on: RaceEvents = {}, world = flatWorld()) => {
  const p = { x: 0, y: 5, z: -400 }
  const car = { body: { translation: () => ({ ...p }) }, damage: 0, speed: 10, upright: 1, place: vi.fn((x: number, y: number, z: number) => Object.assign(p, { x, y, z })) }
  const race = new Race(world, car as unknown as Vehicle, on)
  const wait = (s: number) => { for (let t = 0; t < s - 1e-9; t += DT) race.step(DT, GO) }
  const to = (x: number, z: number) => {
    const from = { ...p }
    const n = Math.max(1, Math.ceil(Math.hypot(x - p.x, z - p.z) / 0.4))
    for (let i = 1; i <= n; i++) {
      p.x = from.x + ((x - from.x) * i) / n
      p.z = from.z + ((z - from.z) * i) / n
      race.step(DT, GO)
    }
  }
  const start = () => wait(COUNTDOWN + 0.1)
  return { race, car, p, wait, to, start }
}

describe('the start', () => {
  it('counts 3, 2, 1, go and holds the car until then', () => {
    const count = vi.fn()
    const { race, wait } = setup({ count })
    wait(1.5)
    expect(race.phase).toBe('countdown')
    expect(race.steerable(GO).handbrake).toBe(true)
    expect(race.time).toBe(0)
    wait(2)
    expect(count.mock.calls.flat()).toEqual([3, 2, 1, 0])
    expect(race.phase).toBe('driving')
    expect(race.steerable(GO)).toBe(GO)
  })
})

describe('a pause during the start', () => {
  it('begins the 3, 2, 1 again, and changes nothing once you are driving', () => {
    const count = vi.fn()
    const { race, wait } = setup({ count })
    wait(1.5)
    race.recount()
    wait(2.5)
    expect(race.phase).toBe('countdown')
    wait(0.7)
    expect(count.mock.calls.flat()).toEqual([3, 2, 3, 2, 1, 0])
    expect(race.phase).toBe('driving')
    race.recount()
    expect(race.phase).toBe('driving')
  })
})

describe('controls', () => {
  it('count one by one, and the last one ends the race', () => {
    const control = vi.fn()
    const finished = vi.fn()
    const { race, start, to } = setup({ control, finished })
    start()
    to(1, -290)
    expect(race.next).toBe(1)
    to(-1, -90)
    expect(control.mock.calls.map((c) => c[0])).toEqual([0, 1])
    expect(race.phase).toBe('finished')
    const r = finished.mock.calls[0][0]
    expect(r.splits).toHaveLength(3)
    expect(r.time).toBe(r.splits[2])
    expect([...r.splits].sort((a, b) => a - b)).toEqual(r.splits)
    expect(r).toMatchObject({ medal: 'diamond', wrecks: 0, resets: 0, damage: 0 })
  })
  it('do not count when you drive around the posts, and you hear about it once', () => {
    const missed = vi.fn()
    const { race, start, to } = setup({ missed })
    start()
    to(8, -320)
    to(8, -290)
    expect(race.next).toBe(0)
    expect(missed).toHaveBeenCalledTimes(1)
    to(8, -310)
    to(8, -290)
    expect(missed).toHaveBeenCalledTimes(1)
    // Coming back through from the other side is fine.
    to(0, -290)
    to(0, -310)
    expect(race.next).toBe(1)
  })
  it('cannot be skipped', () => {
    const { race, start, to } = setup()
    start()
    to(40, -350)
    to(40, -210)
    to(0, -210)
    to(0, -190)
    expect(race.next).toBe(0)
  })
})

describe('a wreck', () => {
  it('starts you again from the last control, repaired, while the clock runs', () => {
    const wrecked = vi.fn()
    const moved = vi.fn()
    const { race, car, p, start, to, wait } = setup({ wrecked, moved })
    start()
    to(0, -260)
    car.damage = 100
    wait(0.1)
    expect(race.phase).toBe('wrecked')
    expect(race.steerable(GO).drive).toBe(0)
    const t = race.time
    wait(WRECK_PAUSE + 0.1)
    expect(race.phase).toBe('driving')
    expect(car.damage).toBe(0)
    expect(p.z).toBeCloseTo(-300, 0)
    expect(race.next).toBe(1)
    expect(race.time).toBeGreaterThan(t + WRECK_PAUSE - 0.1)
    expect(wrecked).toHaveBeenCalledTimes(1)
    expect(moved).toHaveBeenCalledWith('wreck')
  })
  it('before the first control sends you back to the start', () => {
    const { car, p, start, to, wait } = setup()
    start()
    to(3, -340)
    car.damage = 100
    wait(WRECK_PAUSE + 0.2)
    expect(p.z).toBeCloseTo(-400, 0)
  })
  it('shows up in the result, together with all damage taken', () => {
    const finished = vi.fn()
    const { car, start, to, wait } = setup({ finished })
    start()
    car.damage = 100
    wait(WRECK_PAUSE + 0.2)
    car.damage = 20
    to(0, -95)
    expect(finished.mock.calls[0][0]).toMatchObject({ wrecks: 1, damage: 120 })
  })
})

describe('getting back on the trail', () => {
  it('costs five seconds, keeps the damage and never gains ground', () => {
    const { race, car, p, start, to } = setup()
    start()
    to(0, -340)
    to(30, -330)
    car.damage = 40
    const t = race.time
    race.reset()
    expect(race.time).toBeCloseTo(t + RESET_PENALTY)
    expect(p.x).toBe(0)
    expect(p.z).toBeLessThanOrEqual(-330)
    expect(p.z).toBeGreaterThan(-340)
    expect(car.damage).toBe(40)
  })
  it('never puts you past the control you still have to reach', () => {
    const { race, p, start, to } = setup()
    start()
    to(40, -350)
    to(40, -150)
    race.reset()
    expect(p.z).toBeLessThan(-300)
    expect(race.next).toBe(0)
  })
  it('is offered when you are upside down or stuck, and automatic in deep water', () => {
    const moved = vi.fn()
    const { race, car, p, start, wait } = setup({ moved })
    start()
    Object.assign(car, { speed: 0, upright: -1 })
    wait(1.3)
    expect(race.hint).toBe('flipped')
    car.upright = 1
    wait(3)
    expect(race.hint).toBe('stuck')
    p.y = -2
    wait(1.5)
    expect(moved).toHaveBeenCalledWith('water')
  })
  it('does nothing before the start', () => {
    const { race, car } = setup()
    race.reset()
    expect(car.place).not.toHaveBeenCalled()
  })
})

describe('a route without a trail', () => {
  const wild = () => ({ ...flatWorld(), cfg: ROUTES.find((r) => r.wild)! })

  it('counts a control from any side, but only when you are really there', () => {
    const missed = vi.fn()
    const { race, start, to } = setup({ missed }, wild())
    start()
    to(9, -320)
    to(9, -280)
    expect(race.next).toBe(0)
    expect(missed).not.toHaveBeenCalled()
    // Straight from the side, where a normal gate has its post.
    to(20, -300)
    to(1, -300)
    expect(race.next).toBe(1)
  })
  it('takes you back over your own tracks instead of to a trail, and further every time you ask', () => {
    const { race, p, start, to } = setup({}, wild())
    start()
    to(60, -400)
    to(60, -360)
    const t = race.time
    race.reset()
    expect(race.time).toBeCloseTo(t + RESET_PENALTY)
    // Not to x = 0, where the hidden way is.
    expect(p.x).toBeCloseTo(60, 0)
    expect(p.z).toBeLessThan(-365)
    expect(p.z).toBeGreaterThan(-371)
    const first = p.z
    race.reset()
    expect(p.z).toBeLessThan(first - 5)
    for (let i = 0; i < 12; i++) race.reset()
    // Out of tracks: back to the start.
    expect([p.x, p.z]).toEqual([0, -400])
  })
  it('never puts you back in the river or on its banks', () => {
    const world = wild()
    const { race, p, start, to } = setup({}, world)
    const bank = world.river.z(30) - world.river.halfWidth(30)
    start()
    to(30, -330)
    to(30, bank - 1)
    race.reset()
    expect(p.z).toBeLessThan(bank - 8)
  })
})

describe('times', () => {
  it('read like a stopwatch', () => {
    expect(clockText(83.27)).toBe('1:23.2')
    expect(clockText(59.99)).toBe('0:59.9')
    expect(clockText(0)).toBe('0:00.0')
    expect(clockText(150, 0)).toBe('2:30')
    expect(gapText(1.44)).toBe('+1.4')
    expect(gapText(-0.81)).toBe('\u22120.8')
    expect(gapText(0.01)).toBe('\u00b10.0')
  })
  it('earn the right medal on every route', () => {
    for (const r of ROUTES) {
      const [g, s, b] = r.medals
      expect(g < s && s < b).toBe(true)
      expect([medalFor(r, g), medalFor(r, g + 0.1), medalFor(r, b), medalFor(r, b + 0.1)]).toEqual(['gold', 'silver', 'bronze', null])
    }
  })
})
