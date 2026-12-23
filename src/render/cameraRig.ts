import * as THREE from 'three'
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math'
import type { VehicleSpec } from '../game/vehicles'
import type { Vehicle } from '../physics/vehicle'
import { heightAt, type World } from '../world/worldgen'

export const VIEWS = ['chase', 'far', 'hood'] as const
export type View = (typeof VIEWS)[number]

/** Follows the car, or circles around it in the menu. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.12, 1400)
  view: View = 'chase'
  /** Menu: walk around the parked car. */
  showroom = false
  /** Menu: the part of the screen that is free for the car, as fractions from the top left. */
  free = { left: 0, right: 1, top: 0, bottom: 1 }
  /** From which side to look, measured from the nose of the car. */
  side = 0.75
  private yaw = 0
  private y = 0
  private shake = 0
  private orbit = 0.6
  private readonly look = new THREE.Vector3()

  constructor(private readonly world: () => World | null) {}

  snap(heading: number) {
    this.yaw = heading
    this.y = NaN
  }

  bump(force: number) {
    this.shake = Math.min(1, this.shake + force * 0.07)
  }

  /** Zooms and shifts the picture so the whole car sits in the middle of the free part of the screen. */
  private fit(spec: VehicleSpec, pos: THREE.Vector3, quat: THREE.Quaternion) {
    const { camera, free } = this
    const { halfWidth, roof, front, rear } = spec.body
    const { aspect } = camera
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity
    for (let i = 0; i < 8; i++) {
      // With some extra for the mirrors, the roof rack and the spare wheel.
      const p = f.set((i & 1 ? 1 : -1) * (halfWidth + 0.08), i & 2 ? roof + 0.25 : 0, i & 4 ? front + 0.1 : rear - 0.2)
      p.applyQuaternion(quat).add(pos).applyMatrix4(camera.matrixWorldInverse)
      left = Math.min(left, p.x / -p.z)
      right = Math.max(right, p.x / -p.z)
      low = Math.min(low, p.y / -p.z)
      high = Math.max(high, p.y / -p.z)
    }
    const lens = Math.max((right - left) / ((free.right - free.left) * aspect), (high - low) / (free.bottom - free.top)) / 2 / 0.9
    const x = free.left + free.right - 1 - (left + right) / 2 / (lens * aspect)
    const y = 1 - free.top - free.bottom - (low + high) / 2 / lens
    camera.fov = (Math.atan(lens) * 360) / Math.PI
    // three.js takes the shape of the picture from the first two numbers, so they have to match the screen.
    camera.setViewOffset(aspect, 1, (-x * aspect) / 2, y / 2, aspect, 1)
  }

  update(car: Vehicle, pos: THREE.Vector3, quat: THREE.Quaternion, dt: number, time: number, lookBack: boolean) {
    const { camera } = this
    const world = this.world()
    const spec = car.spec
    const fwd = f.set(0, 0, 1).applyQuaternion(quat)
    const heading = Math.atan2(fwd.x, fwd.z)
    const speed = Math.abs(car.speed)
    this.shake *= Math.exp(-dt * 5)

    if (this.showroom) {
      this.orbit += dt * 0.07
      const a = heading + this.side + Math.sin(this.orbit) * 0.32
      // Not further back: there it is off the trail, in the tall grass.
      camera.position.set(pos.x + Math.sin(a) * 6.8, pos.y + 1.5, pos.z + Math.cos(a) * 6.8)
      if (world) camera.position.y = Math.max(camera.position.y, heightAt(world.heights, camera.position.x, camera.position.z) + 0.75)
      camera.lookAt(pos.x, pos.y + 1, pos.z)
      camera.updateMatrixWorld()
      this.fit(spec, pos, quat)
      return
    }
    if (camera.view) camera.clearViewOffset()

    if (this.view === 'hood') {
      camera.position.set(0, spec.body.waist + 0.42, spec.body.cabinFront + 0.12).applyQuaternion(quat).add(pos)
      this.look.set(0, spec.body.waist + 0.22, 14).applyQuaternion(quat).add(pos)
      camera.up.set(0, 1, 0).applyQuaternion(quat).lerp(UP, 0.35).normalize()
      camera.lookAt(this.look)
      camera.up.copy(UP)
      camera.fov = 66
    } else {
      const far = this.view === 'far'
      // Swing behind the car, a bit toward where it is really going.
      const v = car.body.linvel()
      const moving = Math.hypot(v.x, v.z)
      const drift = moving > 3 && car.speed > 0 ? clamp(wrapAngle(Math.atan2(v.x, v.z) - heading), -0.5, 0.5) * 0.45 : 0
      const goal = heading + drift + (lookBack ? Math.PI : 0) + (car.speed < -2 && !lookBack ? 0 : 0)
      this.yaw += wrapAngle(goal - this.yaw) * damp(lookBack ? 14 : lerp(3.2, 6.2, smoothstep(2, 14, speed)), dt)
      const length = spec.body.front - spec.body.rear
      const dist = (far ? 9.2 : 5.6) + (length - 4) * 0.55 + smoothstep(5, 30, speed) * 1.1
      const height = (far ? 3.6 : 2.25) + (spec.body.roof - 1.8) * 0.5
      const y = pos.y + height
      this.y = Number.isNaN(this.y) ? y : this.y + (y - this.y) * damp(9, dt)
      camera.position.set(pos.x - Math.sin(this.yaw) * dist, this.y, pos.z - Math.cos(this.yaw) * dist)
      if (world) camera.position.y = Math.max(camera.position.y, heightAt(world.heights, camera.position.x, camera.position.z) + 1.0)
      this.look.set(pos.x + Math.sin(this.yaw) * 3.2, pos.y + (far ? 1.1 : 1.3), pos.z + Math.cos(this.yaw) * 3.2)
      camera.lookAt(this.look)
      camera.fov = 56 + smoothstep(6, 32, speed) * 11
    }
    // Rumble on rough ground, and a jolt after a hit.
    const rough = smoothstep(4, 25, speed) * 0.004 + this.shake * 0.05
    camera.rotateX((Math.sin(time * 41) + Math.sin(time * 27.3)) * rough * 0.5)
    camera.rotateY((Math.sin(time * 36.7) + Math.sin(time * 23.9)) * rough * 0.4)
    // On a phone held upright, look wider so the trail stays in view.
    if (camera.aspect < 1) camera.fov = Math.min(88, camera.fov * 1.35)
    camera.updateProjectionMatrix()
  }
}
const UP = new THREE.Vector3(0, 1, 0)
const f = new THREE.Vector3()
