import * as THREE from 'three'
import { clamp, smoothstep } from '../core/math'
import type { Ghost } from '../game/ghost'
import type { VehicleSpec } from '../game/vehicles'
import type { Vehicle } from '../physics/vehicle'
import { shared } from './atmosphere'

/** Seconds that it stays at the finish. */
const LINGER = 2

/** A see-through car that drives an earlier run. Nothing can touch it. */
export class GhostView {
  readonly group = new THREE.Group()
  /** The run to show, or nothing. */
  run: Ghost | null = null
  /** Where it is now, for the map. */
  place: { x: number; z: number } | null = null
  private readonly wheels: THREE.InstancedMesh[]
  private readonly materials: THREE.ShaderMaterial[]
  private readonly show = { value: 0 }
  private spin = 0
  private before = 0

  constructor(
    private readonly spec: VehicleSpec,
    body: THREE.BufferGeometry,
    wheel: THREE.BufferGeometry,
    spare: THREE.Matrix4 | null,
  ) {
    const shader = (extra: THREE.ShaderMaterialParameters) =>
      new THREE.ShaderMaterial({
        uniforms: { uFogColor: shared.uFogColor, uSnow: shared.uSnow, uShow: this.show },
        vertexShader: /* glsl */ `
varying vec3 vNormalSeen; varying vec3 vEye;
void main() {
  vec4 p = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  p = modelViewMatrix * p;
  vNormalSeen = normalMatrix * n; vEye = -p.xyz;
  gl_Position = projectionMatrix * p;
}`,
        fragmentShader: /* glsl */ `
varying vec3 vNormalSeen; varying vec3 vEye; uniform vec3 uFogColor; uniform float uSnow; uniform float uShow;
void main() {
  // The edges stand out and the middle lets you see the road. The colour of the mist is about as bright as the day or the night around it.
  float edge = 1.0 - abs(dot(normalize(vNormalSeen), normalize(vEye)));
  float light = dot(uFogColor, vec3(0.33));
  // Pale in a dark forest, deep blue in a white one.
  vec3 tone = mix(vec3(1.18, 1.71, 1.90), vec3(0.10, 0.36, 0.95), uSnow);
  gl_FragColor = vec4(tone * (light + 0.01), (0.26 + 0.08 * uSnow + 0.58 * edge * edge) * uShow);
}`,
        ...extra,
      })
    // First only its depth, so you see the outside of the car and not everything that is in it.
    this.materials = [shader({ colorWrite: false }), shader({ transparent: true, depthWrite: false })]
    this.wheels = this.materials.map((m) => new THREE.InstancedMesh(wheel, m, spare ? 5 : 4))
    this.materials.forEach((m, i) => {
      if (spare) this.wheels[i].setMatrixAt(4, spare)
      for (const mesh of [new THREE.Mesh(body, m), this.wheels[i]]) {
        // Over everything else that you can see through.
        mesh.renderOrder = 30 + i
        mesh.frustumCulled = false
        this.group.add(mesh)
      }
    })
    // Sorted along with the see-through things, or it would be drawn too early.
    this.materials[0].transparent = true
    this.group.visible = false
  }

  /** `time` is what the clock shows, `eye` is where you look from. */
  update(time: number, car: Vehicle, mine: THREE.Vector3, eye: THREE.Vector3) {
    const { run, group, spec } = this
    group.visible = false
    this.place = null
    if (!run || time > run.time + LINGER) return
    const p = (this.place = run.pose(time))
    group.position.set(p.x, p.y, p.z)
    group.quaternion.set(...p.q)
    const away = Math.min(group.position.distanceTo(mine), group.position.distanceTo(eye) - 1)
    // It never blocks your view: when you drive through it, it is gone.
    this.show.value = smoothstep(2.2, 7.5, away) * clamp(run.time + LINGER - time, 0, 1)
    if (this.show.value < 0.01) return
    group.visible = true

    // How far it rolled since the last picture.
    const step = clamp(time - this.before, -0.2, 0.2)
    this.before = time
    const last = run.pose(time - step)
    dir.set(p.x - last.x, p.y - last.y, p.z - last.z)
    this.spin += dir.dot(ahead.set(0, 0, 1).applyQuaternion(group.quaternion)) / spec.wheelRadius
    car.wheels.forEach((w, i) => {
      e.set(this.spin, w.front ? p.steer : 0, 0, 'YXZ')
      m4.makeRotationFromEuler(e)
      if (w.x < 0) m4.multiply(FLIP)
      m4.setPosition(w.x, spec.wheelRadius, w.z)
      for (const mesh of this.wheels) mesh.setMatrixAt(i, m4)
    })
    for (const mesh of this.wheels) mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    for (const m of this.materials) m.dispose()
    for (const w of this.wheels) w.dispose()
  }
}
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI)
const m4 = new THREE.Matrix4()
const e = new THREE.Euler()
const dir = new THREE.Vector3()
const ahead = new THREE.Vector3()
