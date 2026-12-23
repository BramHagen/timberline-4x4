import type Rapier from '@dimforge/rapier3d-compat'
import { clamp, damp, lerp, smoothstep } from '../core/math'
import type { VehicleSpec } from '../game/vehicles'
import type { Weather } from '../world/routes'
import { heightAt, sampleGrid, WATER_LEVEL } from '../world/worldgen'
import { GRAVITY, RAPIER, STEP, type PhysicsWorld } from './physics'

export interface Controls {
  /** -1 is full brake or reverse, 1 is full throttle. */
  drive: number
  /** -1 is right, 1 is left. */
  steer: number
  handbrake: boolean
}

export type Surface = 'trail' | 'forest' | 'water' | 'wood' | 'air'

type Ground = Record<Surface, { grip: number; drag: number }>

/** Grip and rolling drag (in g) for each surface, per kind of weather. */
export const SURFACES: Record<Weather, Ground> = {
  dry: {
    trail: { grip: 0.94, drag: 0.02 },
    forest: { grip: 0.78, drag: 0.055 },
    water: { grip: 0.7, drag: 0.07 },
    wood: { grip: 0.88, drag: 0.015 },
    air: { grip: 0, drag: 0 },
  },
  rain: {
    trail: { grip: 0.76, drag: 0.028 },
    forest: { grip: 0.66, drag: 0.07 },
    water: { grip: 0.66, drag: 0.07 },
    wood: { grip: 0.66, drag: 0.015 },
    air: { grip: 0, drag: 0 },
  },
  snow: {
    trail: { grip: 0.6, drag: 0.03 },
    forest: { grip: 0.54, drag: 0.095 },
    water: { grip: 0.62, drag: 0.07 },
    wood: { grip: 0.56, drag: 0.02 },
    air: { grip: 0, drag: 0 },
  },
}

export interface Wheel {
  /** Where the suspension is bolted on, in car space. */
  x: number
  y: number
  z: number
  front: boolean
  /** Current distance from the mount to the wheel centre. */
  length: number
  compression: number
  spin: number
  spinSpeed: number
  steer: number
  load: number
  /** How much the tyre slides, 0 to 1. */
  slip: number
  surface: Surface
  contact: [number, number, number]
}

export interface Impact {
  /** Change of speed in m/s. */
  force: number
  damage: number
  x: number
  y: number
  z: number
  ground: boolean
}

type V3 = [number, number, number]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const rotate = (q: Rapier.Rotation, v: V3): V3 => {
  const { x, y, z, w } = q
  const tx = 2 * (y * v[2] - z * v[1])
  const ty = 2 * (z * v[0] - x * v[2])
  const tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}

/** Engine pull across the rev range, 1 at its best. */
const torqueAt = (r: number) => clamp(0.62 + 1.25 * r - 1.0 * r * r - 1.6 * Math.max(0, r - 0.92), 0, 1)
/** Highest torque x revs of that curve, used to match the power in the spec. */
const PEAK = 0.853

/** Damage in percent for a hit that changes the car's speed by `dv` metres per second. */
export const damageFor = (dv: number, toughness: number, ground: boolean) =>
  (Math.max(0, dv - (ground ? 4.2 : 1.5)) ** 1.35 * (ground ? 0.8 : 2.1)) / toughness

export class Vehicle {
  readonly body: Rapier.RigidBody
  readonly wheels: Wheel[]
  readonly colliders: Rapier.Collider[]
  /** Forward speed in m/s, negative in reverse. */
  speed = 0
  gear = 1
  /** Engine speed from 0 (stalled) to 1 (rev limit). */
  revs = 0.2
  throttle = 0
  braking = false
  steer = 0
  damage = 0
  airborne = 0
  onImpact: ((i: Impact) => void) | null = null

  private shiftTimer = 0
  private hit = { dv: 0, quiet: 0, point: [0, 0, 0] as V3, ground: true }
  private readonly spring: number
  private readonly damperBump: number
  private readonly damperRebound: number
  private readonly restLength: number
  private readonly pull: number
  private readonly ground: Ground
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 })

  constructor(
    readonly spec: VehicleSpec,
    private readonly phys: PhysicsWorld,
  ) {
    const b = spec.body
    const { world } = phys
    this.ground = SURFACES[phys.data.cfg.weather]
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAngularDamping(0.25))
    const box = (y0: number, y1: number, z0: number, z1: number, hw: number, round: number) =>
      world.createCollider(
        RAPIER.ColliderDesc.roundCuboid(hw - round, (y1 - y0) / 2 - round, (z1 - z0) / 2 - round, round)
          .setTranslation(0, (y0 + y1) / 2, (z0 + z1) / 2)
          .setDensity(0)
          .setFriction(0.3)
          .setRestitution(0.1),
        this.body,
      )
    this.colliders = [
      box(b.bottom, b.waist, b.rear, b.front, b.halfWidth, 0.12),
      box(b.waist - 0.1, b.roof, b.cabinRear, b.cabinFront, b.halfWidth - 0.1, 0.1),
    ]
    const m = spec.mass
    const w = b.halfWidth * 2
    const l = b.front - b.rear
    const h = 1.35
    this.body.setAdditionalMassProperties(
      m,
      { x: 0, y: spec.comHeight, z: (spec.frontAxle + spec.rearAxle) / 2 },
      { x: (m * (l * l + h * h)) / 12, y: (m * (l * l + w * w)) / 12, z: ((m * (w * w + h * h)) / 12) * 1.25 },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    )

    const omega = spec.springHz * Math.PI * 2
    const corner = m / 4
    this.spring = corner * omega * omega
    this.damperBump = 2 * spec.damping * 0.8 * corner * omega
    this.damperRebound = 2 * spec.damping * 1.25 * corner * omega
    const sag = GRAVITY / (omega * omega)
    const mount = 0.46
    this.restLength = mount + sag
    this.pull = (3.6 * spec.power * 1000) / PEAK

    const wheel = (x: number, z: number, front: boolean): Wheel => ({
      x, y: spec.wheelRadius + mount, z, front,
      length: mount, compression: 0, spin: 0, spinSpeed: 0, steer: 0, load: 0, slip: 0, surface: 'air', contact: [0, 0, 0],
    })
    const t = spec.track / 2
    this.wheels = [wheel(t, spec.frontAxle, true), wheel(-t, spec.frontAxle, true), wheel(t, spec.rearAxle, false), wheel(-t, spec.rearAxle, false)]
  }

  get maxSpeed() {
    return this.spec.gears[this.spec.gears.length - 1] / 3.6
  }

  place(x: number, y: number, z: number, heading: number) {
    this.body.setTranslation({ x, y, z }, true)
    this.body.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, true)
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.speed = 0
    this.steer = 0
    this.gear = 1
    this.revs = 0.2
    this.hit = { dv: 0, quiet: 0, point: [0, 0, 0], ground: true }
  }

  /** Up direction of the car. 1 is level, -1 is on its roof. */
  get upright() {
    const q = this.body.rotation()
    return 1 - 2 * (q.x * q.x + q.z * q.z)
  }

  /** One physics step. The world itself is stepped here too. */
  step(input: Controls) {
    const dt = STEP
    const { spec, body } = this
    const world = this.phys.world
    const q = body.rotation()
    const p = body.translation()
    this.phys.follow(p.x, p.z)
    const com = body.worldCom()
    const up = rotate(q, [0, 1, 0])
    const fwd = rotate(q, [0, 0, 1])
    const lv = body.linvel()
    const v: V3 = [lv.x, lv.y, lv.z]
    this.speed = dot(v, fwd)
    const speed = Math.abs(this.speed)

    // Steering: less angle at speed, and the wheels need time to turn.
    const limit = spec.steerAngle * lerp(1, 0.2, smoothstep(3, 30, speed))
    const target = clamp(input.steer, -1, 1) * limit
    const rate = spec.steerRate * (Math.abs(target) < Math.abs(this.steer) ? 1.5 : 1) * dt * lerp(1, 0.6, smoothstep(5, 28, speed))
    this.steer += clamp(target - this.steer, -rate, rate)

    // Pressing back brakes first, then reverses.
    let throttle = 0
    let brake = 0
    if (input.drive > 0) {
      if (this.speed < -0.6) brake = input.drive
      else throttle = input.drive
    } else if (input.drive < 0) {
      if (this.speed > 0.8) brake = -input.drive
      else throttle = input.drive
    }
    this.throttle = Math.abs(throttle)
    this.braking = brake > 0 || input.handbrake
    const engine = this.runGearbox(throttle, dt)
    const parked = throttle === 0 && speed < 0.7

    // Suspension rays.
    let grounded = 0
    const hits = this.wheels.map((w) => {
      const a = rotate(q, [w.x, w.y, w.z])
      const mount: V3 = [p.x + a[0], p.y + a[1], p.z + a[2]]
      this.ray.origin = { x: mount[0], y: mount[1], z: mount[2] }
      this.ray.dir = { x: -up[0], y: -up[1], z: -up[2] }
      const reach = this.restLength + spec.wheelRadius
      const h = world.castRayAndGetNormal(this.ray, reach, true, undefined, undefined, undefined, body)
      w.steer = w.front ? this.steer : 0
      if (!h) {
        w.length += (this.restLength - w.length) * damp(12, dt)
        w.compression = 0
        w.load = 0
        w.slip = 0
        w.surface = 'air'
        return null
      }
      grounded++
      const length = Math.max(this.restLength - spec.travel, h.timeOfImpact - spec.wheelRadius)
      const compression = this.restLength - (h.timeOfImpact - spec.wheelRadius)
      const n: V3 = [h.normal.x, h.normal.y, h.normal.z]
      const contact: V3 = [mount[0] - up[0] * h.timeOfImpact, mount[1] - up[1] * h.timeOfImpact, mount[2] - up[2] * h.timeOfImpact]
      const pv = body.velocityAtPoint({ x: contact[0], y: contact[1], z: contact[2] })
      w.length = length
      w.compression = compression
      w.contact = contact
      w.surface = this.surfaceAt(contact, h.collider)
      return { n, contact, pv: [pv.x, pv.y, pv.z] as V3, mount }
    })
    this.airborne = grounded === 0 ? this.airborne + dt : 0

    for (let axle = 0; axle < 4; axle += 2) {
      const roll = this.wheels[axle].compression - this.wheels[axle + 1].compression
      for (let side = 0; side < 2; side++) {
        const w = this.wheels[axle + side]
        const h = hits[axle + side]
        if (!h) {
          w.spinSpeed += (engine * 0.02 - w.spinSpeed * 0.4) * dt * 10
          w.spin += w.spinSpeed * dt
          continue
        }
        const closing = -dot(h.pv, up)
        let load = this.spring * w.compression + closing * (closing > 0 ? this.damperBump : this.damperRebound)
        load += (side === 0 ? roll : -roll) * this.spring * spec.antiRoll
        // Bump stop: gets very stiff at the end of the travel.
        const over = w.compression - spec.travel
        if (over > 0) load += over * this.spring * 6 + Math.max(0, closing) * this.damperBump
        load = clamp(load, 0, spec.mass * GRAVITY * 2.6)
        w.load = load

        const surface = this.ground[w.surface]
        // Tyre directions, flat on the ground.
        const cs = Math.cos(w.steer)
        const sn = Math.sin(w.steer)
        const left = rotate(q, [1, 0, 0])
        const heading: V3 = [fwd[0] * cs + left[0] * sn, fwd[1] * cs + left[1] * sn, fwd[2] * cs + left[2] * sn]
        const along = norm(cross(cross(h.n, heading), h.n))
        const across = cross(h.n, along)
        const vAlong = dot(h.pv, along)
        const vAcross = dot(h.pv, across)

        const mu = spec.grip * surface.grip * (w.front ? 1.0 : 1.05)
        const max = mu * load
        const share = spec.mass / 4

        // Sideways: slip-angle curve at speed, plain friction when almost standing still.
        const angle = Math.atan2(vAcross, Math.abs(vAlong) + 1.2)
        const curve = Math.sin(1.45 * Math.atan(7.5 * angle))
        const hold = (-vAcross * share * 0.35) / dt
        const slow = smoothstep(4, 0.5, Math.hypot(vAlong, vAcross))
        let fy = lerp(-curve * max, clamp(hold, -max, max), slow)
        if (input.handbrake && !w.front) fy *= 0.5

        // Forwards: engine, brakes and rolling drag.
        let fx = (engine / 4) * (w.front ? 0.9 : 1.1)
        const stop = (-vAlong * share * 0.6) / dt
        let braking = brake * spec.brakes * share * GRAVITY * (w.front ? 1.2 : 0.8)
        if (input.handbrake && !w.front) braking = Math.max(braking, max * 0.85)
        if (parked) braking = Math.max(braking, max)
        else if (throttle === 0) braking += share * 0.55
        braking += surface.drag * share * GRAVITY
        fx += clamp(stop, -braking, braking)

        // One tyre can only push so hard in total.
        const wanted = Math.hypot(fx, fy)
        const k = wanted > max ? max / wanted : 1
        w.slip = clamp((wanted / Math.max(max, 1) - 1) * 0.8, 0, 1) * smoothstep(0.5, 3, speed + this.throttle * 2)
        w.slip = Math.max(w.slip, smoothstep(0.14, 0.5, Math.abs(angle)) * smoothstep(3, 8, speed))
        fx *= k
        fy *= k

        const j = dt
        const s = load * j
        body.applyImpulseAtPoint({ x: h.n[0] * s, y: h.n[1] * s, z: h.n[2] * s }, { x: h.mount[0], y: h.mount[1], z: h.mount[2] }, true)
        // Side forces act a little below the centre of mass. That keeps the car from tipping over in every bend.
        const lift = dot([com.x - h.contact[0], com.y - h.contact[1], com.z - h.contact[2]], up)
        const at: V3 = [h.contact[0] + up[0] * lift * 0.62, h.contact[1] + up[1] * lift * 0.62, h.contact[2] + up[2] * lift * 0.62]
        body.applyImpulseAtPoint(
          { x: (along[0] * fx + across[0] * fy) * j, y: (along[1] * fx + across[1] * fy) * j, z: (along[2] * fx + across[2] * fy) * j },
          { x: at[0], y: at[1], z: at[2] },
          true,
        )

        const locked = input.handbrake && !w.front ? 0 : 1
        const wheelspin = k < 1 && this.throttle > 0 ? Math.sign(engine) * (1 - k) * 14 : 0
        w.spinSpeed = ((vAlong + wheelspin) / spec.wheelRadius) * locked
        w.spin += w.spinSpeed * dt
      }
    }

    // Air, water, and a little help to keep the nose where you steer.
    const airDrag = spec.drag * Math.hypot(v[0], v[1], v[2])
    const depth = clamp(WATER_LEVEL - heightAt(this.phys.data.heights, p.x, p.z), 0, 1.2) * (p.y < WATER_LEVEL + 0.3 ? 1 : 0)
    const drag = (airDrag + depth * 340 * (1 + speed * 0.25)) * dt
    body.applyImpulse({ x: -v[0] * drag, y: 0, z: -v[2] * drag }, true)
    const av = body.angvel()
    const yaw = av.x * up[0] + av.y * up[1] + av.z * up[2]
    if (grounded >= 2) {
      const wanted = clamp((this.speed * Math.tan(this.steer)) / (spec.frontAxle - spec.rearAxle), -1.6, 1.6)
      const help = (wanted - yaw) * spec.mass * (input.handbrake ? 0.4 : 1.5) * smoothstep(3, 10, speed) * dt
      body.applyTorqueImpulse({ x: up[0] * help, y: up[1] * help, z: up[2] * help }, true)
    } else if (grounded === 0) {
      const calm = spec.mass * 0.9 * dt
      body.applyTorqueImpulse({ x: -av.x * calm, y: -av.y * calm * 0.5, z: -av.z * calm }, true)
    }

    // Whatever changes the speed during the step, and is not gravity, was a collision.
    const before = body.linvel()
    const spinBefore = body.angvel()
    world.step()
    const after = body.linvel()
    const spinAfter = body.angvel()
    const dv =
      Math.hypot(after.x - before.x, after.y - before.y + GRAVITY * dt, after.z - before.z) +
      0.35 * Math.hypot(spinAfter.x - spinBefore.x, spinAfter.y - spinBefore.y, spinAfter.z - spinBefore.z)
    this.trackHit(dv)
  }

  private runGearbox(throttle: number, dt: number): number {
    const { gears } = this.spec
    const reverse = throttle < 0
    const kmh = Math.abs(this.speed) * 3.6
    const ratio = reverse ? gears[0] * 0.85 : gears[this.gear - 1]
    const wheelRevs = kmh / ratio
    this.shiftTimer = Math.max(0, this.shiftTimer - dt)
    if (!reverse && this.shiftTimer === 0) {
      const top = 0.72 + 0.2 * this.throttle
      if (wheelRevs > top && this.gear < gears.length) this.shift(1)
      else if (this.gear > 1 && kmh / gears[this.gear - 2] < 0.48 + 0.18 * this.throttle) this.shift(-1)
    }
    const slipping = Math.max(...this.wheels.map((w) => w.slip)) * this.throttle * 0.25
    const idle = 0.17
    const clutch = Math.max(idle, 0.17 + 0.28 * this.throttle)
    const goal = clamp(Math.max(wheelRevs + slipping, clutch), idle, 1.02)
    this.revs += (goal - this.revs) * damp(this.shiftTimer > 0 ? 9 : 14, dt)
    if (throttle === 0 || this.shiftTimer > 0.05) return 0
    if (wheelRevs > 1) return 0
    const worn = 1 - 0.3 * smoothstep(55, 100, this.damage)
    return (throttle * worn * this.pull * torqueAt(Math.max(wheelRevs, clutch))) / ratio
  }

  private shift(d: number) {
    this.gear += d
    this.shiftTimer = 0.24
  }

  private surfaceAt(c: V3, collider: Rapier.Collider): Surface {
    if (this.phys.isWood(collider)) return 'wood'
    if (c[1] < WATER_LEVEL - 0.04) return 'water'
    return sampleGrid(this.phys.data.trailDist, c[0], c[2]) < this.phys.data.cfg.trailWidth / 2 + 0.4 ? 'trail' : 'forest'
  }

  private trackHit(dv: number) {
    const hit = this.hit
    if (dv > 0.22) {
      if (hit.dv === 0) hit.ground = true
      for (const c of this.colliders) {
        this.phys.world.contactPairsWith(c, (other) => {
          this.phys.world.contactPair(c, other, (m, flipped) => {
            if (m.numContacts() === 0) return
            const local = flipped ? m.localContactPoint2(0) : m.localContactPoint1(0)
            if (local) {
              const t = c.translation()
              const r = rotate(c.rotation(), [local.x, local.y, local.z])
              hit.point = [t.x + r[0], t.y + r[1], t.z + r[2]]
            }
            if (!this.phys.isGround(other)) hit.ground = false
          })
        })
      }
      hit.dv += dv
      hit.quiet = 0
      return
    }
    // A hit is over after a few calm steps. Only then is it counted, as one blow.
    if (hit.dv > 0 && ++hit.quiet > 4) {
      const damage = damageFor(hit.dv, this.spec.toughness, hit.ground)
      this.damage = Math.min(100, this.damage + damage)
      const [x, y, z] = hit.point
      this.onImpact?.({ force: hit.dv, damage, x, y, z, ground: hit.ground })
      hit.dv = 0
      hit.quiet = 0
    }
  }
}
