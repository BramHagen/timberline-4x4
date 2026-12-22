import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../core/math'
import { heightAt, type Control, type World } from '../world/worldgen'
import type { Assets } from './assets'
import { define, patch } from './atmosphere'

export const CONTROL_ORANGE = '#f26a1b'
export const COURSE_PURPLE = '#c0269f'

/** A box with UVs in metres, so wood grain has the same size on every plank. */
const plank = (w: number, h: number, l: number, seed: number) => {
  const g = new THREE.BoxGeometry(w, h, l)
  const p = g.attributes.position
  const n = g.attributes.normal
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)) > 0.5
    const ay = Math.abs(n.getY(i)) > 0.5
    const long = w > l ? p.getX(i) : h > l ? p.getY(i) : p.getZ(i)
    const across = w > l ? (ay ? p.getZ(i) : p.getY(i)) : h > l ? (ax ? p.getZ(i) : p.getX(i)) : ax ? p.getY(i) : p.getX(i)
    uv.setXY(i, across * 0.55 + seed * 0.37, long * 0.55 + seed * 0.71)
  }
  return g
}

/** Square control flag as used in orienteering: white above, orange below, split corner to corner. */
const flagTexture = () => {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  x.fillStyle = '#f4f2ec'
  x.fillRect(0, 0, 256, 256)
  x.fillStyle = CONTROL_ORANGE
  x.beginPath()
  x.moveTo(256, 0)
  x.lineTo(256, 256)
  x.lineTo(0, 256)
  x.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const signTexture = (text: string, font: string) => {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 160
  const x = c.getContext('2d')!
  x.fillStyle = '#f4f2ec'
  x.fillRect(0, 0, 1024, 160)
  x.fillStyle = CONTROL_ORANGE
  for (const side of [0, 1]) {
    x.beginPath()
    x.moveTo(side ? 1024 : 160, 0)
    x.lineTo(side ? 1024 : 160, 160)
    x.lineTo(side ? 864 : 0, 160)
    x.fill()
  }
  x.fillStyle = '#23261f'
  x.font = `800 112px ${font}`
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(text, 512, 86)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

interface Gate {
  group: THREE.Group
  flags: THREE.Mesh[]
  beacon: THREE.Mesh
  passed: number
}

/** Gates, the bridge and other things people made. */
export class Props {
  readonly group = new THREE.Group()
  readonly gates: Gate[] = []
  private readonly lit: THREE.MeshStandardMaterial
  private readonly dim: THREE.MeshStandardMaterial
  private readonly beaconMaterial: THREE.ShaderMaterial

  constructor(world: World, assets: Assets, shadowRadius: number, font: string) {
    const ground = { GROUND_LIT: 1, SHADOW_RADIUS: shadowRadius.toFixed(1) }
    const wood = new THREE.MeshStandardMaterial({ map: assets.planks, normalMap: assets.planksNormal, roughness: 0.85, color: 0xb9ab95 })
    const dark = new THREE.MeshStandardMaterial({ map: assets.planks, normalMap: assets.planksNormal, roughness: 0.9, color: 0x6d6253 })
    const flag = flagTexture()
    this.lit = new THREE.MeshStandardMaterial({ map: flag, side: THREE.DoubleSide, roughness: 0.7, emissiveMap: flag, emissive: 0xffffff, emissiveIntensity: 0.25 })
    this.dim = new THREE.MeshStandardMaterial({ map: flag, side: THREE.DoubleSide, roughness: 0.8, color: 0x8a8a8a })
    for (const m of [wood, dark, this.lit, this.dim]) define(m, ground)
    for (const m of [wood, dark]) this.weathered(m)

    // A soft column of light over the control you have to reach next.
    this.beaconMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(COURSE_PURPLE) }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { float rim = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); float near = smoothstep(4.0, 16.0, length(vV)); gl_FragColor = vec4(uColor * 1.6, pow(1.0 - vUv.y, 1.6) * rim * near * (0.36 + 0.08 * sin(uTime * 2.4))); }',
    })

    const post = plank(0.13, 2.7, 0.13, 1).translate(0, 1.15, 0)
    const cloth = new THREE.PlaneGeometry(0.62, 0.62, 6, 6)
    const column = new THREE.CylinderGeometry(0.7, 0.7, 26, 20, 1, true).translate(0, 13, 0)
    const all: [Control, boolean][] = [[world.start, true], ...world.controls.slice(0, -1).map((c): [Control, boolean] => [c, false])]
    all.forEach(([c, big]) => {
      const g = new THREE.Group()
      g.position.set(c.x, 0, c.z)
      g.rotation.y = c.heading
      const flags: THREE.Mesh[] = []
      for (const side of [-1, 1]) {
        const x = (side * c.width) / 2
        const y = heightAt(world.heights, c.x + Math.cos(c.heading) * x, c.z - Math.sin(c.heading) * x)
        const p = new THREE.Mesh(post, wood)
        p.position.set(x, y, 0)
        p.scale.y = big ? 1.55 : 1
        p.castShadow = p.receiveShadow = true
        g.add(p)
        if (big) continue
        const f = new THREE.Mesh(cloth, this.dim)
        f.position.set(x - side * 0.4, y + 2.05, 0)
        f.castShadow = true
        g.add(f)
        flags.push(f)
      }
      if (big) {
        const board = new THREE.MeshStandardMaterial({ map: signTexture('START / FINISH', font), roughness: 0.75 })
        define(board, ground)
        const sign = new THREE.Mesh(new THREE.BoxGeometry(c.width + 0.3, 0.86, 0.07), [wood, wood, wood, wood, board, board])
        sign.position.set(0, c.y + 3.55, 0)
        sign.castShadow = sign.receiveShadow = true
        g.add(sign)
      }
      const beacon = new THREE.Mesh(column, this.beaconMaterial)
      beacon.position.y = c.y
      beacon.visible = false
      beacon.renderOrder = 20
      g.add(beacon)
      this.group.add(g)
      this.gates.push({ group: g, flags, beacon, passed: -1 })
    })
    this.buildBridge(world, wood, dark)
  }

  /** Wet wood is darker, and snow lies on top of it. On the bridge the wheels have worn it away. */
  private weathered(m: THREE.Material) {
    patch(m, 'weathered', (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        `diffuseColor.rgb *= 1.0 - uRain * 0.45;
float planks = clamp(diffuseColor.g * 3.0, 0.0, 1.0);
diffuseColor.rgb = snowed(diffuseColor.rgb, dot(normalize(vNormal), viewMatrix[1].xyz) - 0.42 * planks, planks);`,
      )
    })
  }

  private buildBridge(world: World, wood: THREE.Material, dark: THREE.Material) {
    const { bridge, cfg } = world
    const rng = mulberry32(5)
    const half = cfg.trailWidth / 2
    const deck: THREE.BufferGeometry[] = []
    const frame: THREE.BufferGeometry[] = []
    const length = bridge.halfLength
    let k = 0
    for (let z = -length - 0.5; z < length + 0.5; z += 0.285, k++) {
      const g = plank(cfg.trailWidth + 0.5 + rng() * 0.16, 0.09, 0.255, k)
      g.rotateY((rng() - 0.5) * 0.018)
      deck.push(g.translate((rng() - 0.5) * 0.08, -0.05 + (rng() - 0.5) * 0.016, z))
    }
    // Two worn wheel boards on top of the deck
    for (const x of [-0.8, 0.8]) for (let i = 0; i < 2; i++) frame.push(plank(0.26, 0.03, length * 2 + 0.6, 60 + i + x).translate(x + (i - 0.5) * 0.29, 0.005, 0))
    for (const x of [-half + 0.4, 0, half - 0.4]) frame.push(plank(0.3, 0.42, length * 2 + 1.4, 80 + x).translate(x, -0.31, 0))
    for (const side of [-1, 1]) {
      const x = side * (half + 0.12)
      for (let z = -length; z <= length + 0.01; z += (length * 2) / 8) frame.push(plank(0.14, 1.25, 0.14, z).translate(x, 0.45, z))
      frame.push(plank(0.1, 0.16, length * 2 + 0.5, 91).translate(x, 1.0, 0), plank(0.06, 0.13, length * 2 + 0.4, 92).translate(x, 0.55, 0))
    }
    for (const z of [-length * 0.42, length * 0.42]) for (const x of [-half + 0.4, half - 0.4]) frame.push(plank(0.32, 4, 0.32, z).translate(x, -2.3, z))
    const g = new THREE.Group()
    g.position.set(bridge.x, bridge.y, bridge.z)
    g.rotation.y = bridge.heading
    for (const [parts, material] of [[deck, wood], [frame, dark]] as const) {
      const m = new THREE.Mesh(mergeGeometries(parts), material)
      m.castShadow = m.receiveShadow = true
      g.add(m)
    }
    this.group.add(g)
  }

  /** Lights up the control you are heading for. `next` counts from 0; the last one is the finish. */
  setNext(next: number, total: number) {
    this.gates.forEach((g, i) => {
      const active = i === 0 ? next === total - 1 : next === i - 1
      g.beacon.visible = active
      for (const f of g.flags) f.material = next >= i ? this.dim : this.lit
    })
  }

  /** Makes the flags of a gate swing after you drive through. */
  touch(i: number, time: number) {
    const g = this.gates[i]
    if (g) g.passed = time
  }

  update(time: number) {
    this.beaconMaterial.uniforms.uTime.value = time
    this.gates.forEach((g, i) => {
      const since = time - g.passed
      const kick = g.passed >= 0 && since < 4 ? Math.exp(-since * 1.3) * Math.sin(since * 9) * 0.9 : 0
      g.flags.forEach((f, s) => {
        f.rotation.y = Math.sin(time * 1.1 + i * 1.7 + s * 2.1) * 0.22 + kick
        f.rotation.x = Math.sin(time * 1.6 + i + s) * 0.05 + kick * 0.4
      })
    })
  }
}
