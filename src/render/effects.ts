import * as THREE from 'three'
import { clamp } from '../core/math'
import type { Vehicle } from '../physics/vehicle'
import { heightAt, WATER_LEVEL, type World } from '../world/worldgen'
import { shared } from './atmosphere'

const MAX = 420
type Kind = 'dust' | 'mud' | 'water' | 'smoke' | 'chip'

/** Dust, mud, splashes and smoke. */
class Particles {
  readonly mesh: THREE.Mesh
  private readonly place = new Float32Array(MAX * 4)
  private readonly look = new Float32Array(MAX * 4)
  private readonly tone = new Float32Array(MAX * 3)
  private readonly v = new Float32Array(MAX * 3)
  private readonly life = new Float32Array(MAX * 4)
  private next = 0
  private readonly geometry = new THREE.InstancedBufferGeometry()
  readonly light = { value: new THREE.Color(1, 1, 1) }

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1)
    this.geometry.setAttribute('position', quad.attributes.position)
    this.geometry.setAttribute('uv', quad.attributes.uv)
    this.geometry.setIndex(quad.index)
    this.geometry.setAttribute('iPlace', new THREE.InstancedBufferAttribute(this.place, 4).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('iLook', new THREE.InstancedBufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('iTone', new THREE.InstancedBufferAttribute(this.tone, 3).setUsage(THREE.DynamicDrawUsage))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...shared, uLight: this.light },
      vertexShader: /* glsl */ `
attribute vec4 iPlace; attribute vec4 iLook; attribute vec3 iTone;
varying vec2 vUv; varying vec4 vLook; varying vec3 vTone; varying float vDist;
void main() {
  vUv = uv; vLook = iLook; vTone = iTone;
  vec4 p = viewMatrix * vec4(iPlace.xyz, 1.0);
  float c = cos(iLook.y), s = sin(iLook.y);
  p.xy += mat2(c, s, -s, c) * position.xy * iPlace.w;
  vDist = -p.z;
  gl_Position = projectionMatrix * p;
  // Tested as if it floats a bit closer, so the ground does not cut clouds off in a straight line.
  vec4 front = projectionMatrix * vec4(p.xy, p.z + iPlace.w * 0.6 * iLook.z, 1.0);
  gl_Position.z = front.z / front.w * gl_Position.w;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vUv; varying vec4 vLook; varying vec3 vTone; varying float vDist; uniform vec3 uLight;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float soft = vLook.z;
  float cloud = n(q * 2.1 + vLook.w * 40.0) * 0.6 + n(q * 4.7 + vLook.w * 90.0) * 0.4;
  float a = mix(smoothstep(1.0, 0.75, r), smoothstep(1.0, 0.1, r + (cloud - 0.5) * 0.9), soft);
  a *= vLook.x * smoothstep(0.5, 2.2, vDist);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vTone * uLight * (0.75 + cloud * 0.5), a);
}`,
    })
    this.mesh = new THREE.Mesh(this.geometry, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 15
    this.life.fill(0)
  }

  emit(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, tone: [number, number, number], alpha: number, seconds: number) {
    const i = this.next
    this.next = (this.next + 1) % MAX
    this.place.set([x, y, z, size], i * 4)
    this.look.set([alpha, Math.random() * 6.28, kind === 'mud' || kind === 'chip' ? 0 : 1, Math.random()], i * 4)
    this.tone.set(tone, i * 3)
    this.v.set([vx, vy, vz], i * 3)
    this.life.set([seconds, seconds, alpha, kind === 'dust' ? 0 : kind === 'smoke' ? 1 : kind === 'water' ? 2 : 3], i * 4)
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      const l = i * 4
      if (this.life[l] <= 0) {
        this.look[l] = 0
        this.place[l + 3] = 0
        continue
      }
      this.life[l] -= dt
      const t = clamp(this.life[l] / this.life[l + 1], 0, 1)
      const kind = this.life[l + 3]
      const v = i * 3
      const heavy = kind >= 2
      if (heavy) this.v[v + 1] -= 9.8 * dt
      else {
        const slow = Math.exp(-dt * 1.8)
        this.v[v] *= slow
        this.v[v + 1] = this.v[v + 1] * slow + (kind === 1 ? 0.9 : 0.12) * dt
        this.v[v + 2] *= slow
      }
      this.place[l] += this.v[v] * dt
      this.place[l + 1] += this.v[v + 1] * dt
      this.place[l + 2] += this.v[v + 2] * dt
      if (kind < 3) this.place[l + 3] += dt * (kind === 0 ? 1.5 : kind === 1 ? 1.1 : 1.8)
      this.look[l] = this.life[l + 2] * (kind === 3 ? Math.min(1, t * 3) : kind === 2 ? t : t * t * Math.min(1, (1 - t) * 8 + 0.2))
    }
    for (const name of ['iPlace', 'iLook', 'iTone']) this.geometry.attributes[name].needsUpdate = true
  }
}

const SEGMENTS = 260

/** Tyre marks: four ribbons that follow the wheels over the ground. */
class Tracks {
  readonly mesh: THREE.Mesh
  private readonly pos: Float32Array
  private readonly strength: Float32Array
  private readonly head = [0, 0, 0, 0]
  private readonly last: (THREE.Vector3 | null)[] = [null, null, null, null]
  private readonly geometry = new THREE.BufferGeometry()

  constructor(private readonly world: World) {
    // Packed snow turns bluish grey; wet earth only gets darker.
    const dark = world.cfg.weather === 'snow' ? 'vec3(0.34, 0.30, 0.25)' : 'vec3(0.30)'
    const n = 4 * SEGMENTS * 4
    this.pos = new Float32Array(n * 3)
    this.strength = new Float32Array(n * 2)
    const index: number[] = []
    for (let i = 0; i < 4 * SEGMENTS; i++) {
      const v = i * 4
      index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('aMark', new THREE.BufferAttribute(this.strength, 2).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setIndex(index)
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
        vertexShader: 'attribute vec2 aMark; varying vec2 vMark; varying vec3 vW; void main() { vMark = aMark; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vMark; varying vec3 vW; void main() { float edge = smoothstep(1.0, 0.72, abs(vMark.y)); float lug = 0.72 + 0.28 * step(0.45, fract(vW.x * 5.3 + vW.z * 4.1)); float a = vMark.x * edge * lug * smoothstep(60.0, 25.0, distance(vW, cameraPosition)); gl_FragColor = vec4(1.0 - ${dark} * a, 1.0); }`,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
  }

  update(car: Vehicle) {
    let changed = false
    car.wheels.forEach((w, i) => {
      const soft = w.surface === 'trail' || w.surface === 'forest'
      if (!soft) {
        this.last[i] = null
        return
      }
      const [x, , z] = w.contact
      const last = this.last[i]
      if (!last) {
        this.last[i] = new THREE.Vector3(x, 0, z)
        return
      }
      const dx = x - last.x
      const dz = z - last.z
      const l = Math.hypot(dx, dz)
      if (l < 0.35) return
      if (l < 3) {
        const half = car.spec.wheelWidth * 0.5
        const nx = (-dz / l) * half
        const nz = (dx / l) * half
        const k = (i * SEGMENTS + this.head[i]) * 4
        const strength = clamp(0.55 + w.slip * 0.6, 0, 1)
        const put = (v: number, px: number, pz: number, side: number) => {
          this.pos.set([px, heightAt(this.world.heights, px, pz) + 0.02, pz], (k + v) * 3)
          this.strength.set([strength, side], (k + v) * 2)
        }
        put(0, last.x - nx, last.z - nz, -1)
        put(1, last.x + nx, last.z + nz, 1)
        put(2, x - nx, z - nz, -1)
        put(3, x + nx, z + nz, 1)
        this.head[i] = (this.head[i] + 1) % SEGMENTS
        changed = true
      }
      last.set(x, 0, z)
    })
    if (changed) for (const name of ['position', 'aMark']) this.geometry.attributes[name].needsUpdate = true
  }

  lift() {
    this.last.fill(null)
  }
}

export class Effects {
  readonly group = new THREE.Group()
  private readonly particles = new Particles()
  private readonly tracks: Tracks
  private owed = 0

  constructor(private readonly world: World) {
    this.tracks = new Tracks(world)
    this.group.add(this.tracks.mesh, this.particles.mesh)
  }

  setLight(c: THREE.Color) {
    this.particles.light.value.copy(c)
  }

  lift() {
    this.tracks.lift()
  }

  crash(x: number, y: number, z: number, force: number, ground: boolean) {
    const snow = this.world.cfg.weather === 'snow'
    const n = Math.min(26, Math.round(4 + force * 2))
    for (let i = 0; i < n; i++) {
      const s = 1 + Math.random() * force * 0.35
      const a = Math.random() * 6.28
      const bark: [number, number, number] = Math.random() < 0.5 ? [0.16, 0.11, 0.07] : [0.1, 0.13, 0.05]
      this.particles.emit('chip', x, y, z, Math.cos(a) * s, 1 + Math.random() * 3.5, Math.sin(a) * s, 0.03 + Math.random() * 0.08, bark, 1, 0.9 + Math.random() * 0.6)
      if (i % 3 === 0) this.particles.emit('dust', x, y, z, Math.cos(a) * s * 0.4, 0.4 + Math.random(), Math.sin(a) * s * 0.4, 0.5, snow ? [0.8, 0.84, 0.9] : ground ? [0.3, 0.24, 0.17] : [0.24, 0.21, 0.16], snow ? 0.6 : 0.35, 1.2)
    }
    // A knock against a tree shakes the snow out of it.
    if (snow && !ground) for (let i = 0; i < 18 + force * 3; i++) this.particles.emit('dust', x + (Math.random() - 0.5) * 3, y + 1.5 + Math.random() * 3, z + (Math.random() - 0.5) * 3, 0, -1.6 - Math.random() * 1.5, 0, 0.25 + Math.random() * 0.4, [0.85, 0.89, 0.95], 0.5, 1.6)
  }

  update(car: Vehicle, dt: number) {
    this.tracks.update(car)
    const { wetness: wet, weather } = this.world.cfg
    const speed = Math.abs(car.speed)
    this.owed = Math.min(6, this.owed + dt * 34)
    const v = car.body.linvel()
    while (this.owed >= 1) {
      this.owed--
      const w = car.wheels[Math.floor(Math.random() * 4)]
      if (w.surface === 'air' || w.surface === 'wood') continue
      const [x, y, z] = w.contact
      const j = () => (Math.random() - 0.5) * 0.35
      if (w.surface === 'water') {
        if (speed < 0.8) continue
        const s = Math.min(1, speed / 9)
        // Spray: a few torn white sheets, and many small drops that fly further.
        this.particles.emit('water', x + j(), WATER_LEVEL + 0.1, z + j(), v.x * 0.5 + j() * 7 * s, 1 + Math.random() * 2.6 * s, v.z * 0.5 + j() * 7 * s, 0.25 + Math.random() * 0.45 * s, [0.72, 0.77, 0.76], 0.5 * s, 0.6)
        for (let k = 0; k < 4; k++)
          this.particles.emit('chip', x + j(), WATER_LEVEL + 0.05, z + j(), v.x * 0.5 + j() * 13 * s, 1 + Math.random() * 4.6 * s, v.z * 0.5 + j() * 13 * s, 0.015 + Math.random() * 0.035, [0.7, 0.75, 0.75], 0.75, 0.8)
        continue
      }
      const effort = w.slip * 0.9 + (speed > 5 ? speed / 45 : 0)
      if (Math.random() > effort * 1.7) continue
      if (weather === 'snow') {
        // Powder thrown up by the wheels, with a few lumps in it.
        this.particles.emit('dust', x + j(), y + 0.1, z + j(), v.x * 0.35 + j() * 2, 0.5 + Math.random() * 0.9, v.z * 0.35 + j() * 2, 0.22 + Math.random() * 0.4, [0.82, 0.86, 0.93], 0.16 + effort * 0.35, 0.8 + Math.random() * 0.7)
        if (w.slip > 0.15) this.particles.emit('chip', x + j(), y + 0.1, z + j(), v.x * 0.35 + j() * 5, 1 + Math.random() * 2.4, v.z * 0.35 + j() * 5, 0.015 + Math.random() * 0.035, [0.8, 0.84, 0.9], 1, 0.8)
        continue
      }
      // In the rain the tyres pull up a low mist.
      if (weather === 'rain' && speed > 6 && Math.random() < 0.5) this.particles.emit('dust', x + j(), y + 0.15, z + j(), v.x * 0.4 + j(), 0.5 + Math.random() * 0.4, v.z * 0.4 + j(), 0.3 + Math.random() * 0.4, [0.5, 0.52, 0.53], Math.min(0.16, speed * 0.008), 0.7)
      if (weather === 'rain' || Math.random() < 0.25 + wet * 0.55) {
        if (w.slip > 0.12 || speed > 8)
          this.particles.emit('mud', x + j(), y + 0.1, z + j(), v.x * 0.35 + j() * 5, 1.2 + Math.random() * 2.6, v.z * 0.35 + j() * 5, 0.015 + Math.random() * 0.03, [0.1, 0.075, 0.05], 1, 0.9)
      } else this.particles.emit('dust', x + j(), y + 0.12, z + j(), v.x * 0.22 + j(), 0.45 + Math.random() * 0.5, v.z * 0.22 + j(), 0.35 + Math.random() * 0.5, [0.4, 0.355, 0.29], (0.06 + effort * 0.2) * (1 - wet * 0.5), 1.5 + Math.random())
    }
    if (car.damage > 55 && Math.random() < dt * (car.damage - 45) * 0.45) {
      const p = car.body.translation()
      const q = new THREE.Quaternion().copy(car.body.rotation() as THREE.Quaternion)
      const hood = new THREE.Vector3((Math.random() - 0.5) * 0.6, car.spec.body.waist + 0.05, car.spec.body.front - 0.6).applyQuaternion(q)
      const g = car.damage > 80 ? 0.1 : 0.45
      this.particles.emit('smoke', p.x + hood.x, p.y + hood.y, p.z + hood.z, v.x * 0.6, 1.2, v.z * 0.6, 0.35, [g, g, g], 0.32, 2.2)
    }
    this.particles.update(dt)
  }
}
