import * as THREE from 'three'
import { mulberry32, TAU } from '../core/math'
import { LOG_LENGTH } from '../physics/physics'
import { F, PLANT, type World } from '../world/worldgen'
import type { Assets } from './assets'
import { define, patch } from './atmosphere'
import type { GroundData } from './groundData'
import type { Quality } from './quality'
import { Batch, Grid, instanced, shadowMaterial } from './scatter'

/** Upright cards crossing each other, all showing the same cell of the undergrowth atlas. */
const crossed = (cells: [number, number][], width: number, height: number, planes: number, lean = 0): THREE.BufferGeometry => {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const index: number[] = []
  for (let k = 0; k < planes; k++) {
    const a = (k / planes) * Math.PI + 0.3
    const [cx, cy] = cells[k % cells.length]
    const c = Math.cos(a)
    const s = Math.sin(a)
    const at = pos.length / 3
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) {
      pos.push(c * x * width - s * lean * y, y * height, s * x * width + c * lean * y)
      nor.push(c * x * 0.6, 1, s * x * 0.6)
      uv.push((cx + 0.01 + (x + 0.5) * 0.98) / 4, (cy + 0.008 + y * 0.985) / 2)
      col.push(0.5 + 0.5 * y, y * 1.6, 1)
    }
    index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2)
  }
  return geometry(pos, nor, uv, col, index)
}

const geometry = (pos: number[], nor: number[], uv: number[], col: number[], index: number[]) => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(index)
  return g
}

/** A fern: fronds that rise from the middle and bend over. */
const fern = (): THREE.BufferGeometry => {
  const rng = mulberry32(3)
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const index: number[] = []
  const fronds = 10
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * TAU + rng() * 0.5
    const len = 0.7 + rng() * 0.3
    const steep = 1.0 + rng() * 0.35
    const c = Math.cos(a)
    const s = Math.sin(a)
    const column = k % 4
    let r = 0.03
    let y = 0
    const steps = 4
    const first = pos.length / 3
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const w = 0.105 * (i === 0 ? 0.8 : 1)
      const slope = steep - t * 1.55
      for (const side of [-1, 1]) {
        pos.push(c * r - s * side * w, y, s * r + c * side * w)
        nor.push(-c * Math.sin(slope) * 0.6, 1, -s * Math.sin(slope) * 0.6)
        uv.push((3 + (column + 0.5 + side * 0.46) / 4) / 4, (0.004 + t * 0.984) / 2)
        col.push(0.6 + 0.4 * t, t, 1)
      }
      r += (Math.cos(slope) * len) / steps
      y += (Math.sin(slope) * len) / steps
    }
    for (let i = 0; i < steps; i++) {
      const v = first + i * 2
      index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
    }
  }
  return geometry(pos, nor, uv, col, index)
}

/** Grass around the camera. The same tufts are used again and again, moved along by the shader. */
const buildGrass = (world: World, ground: GroundData, assets: Assets, q: Quality) => {
  const tuft = crossed([[0, 1], [1, 1]], 0.85, 0.5, 2, 0.06)
  const g = new THREE.InstancedBufferGeometry()
  for (const [name, attribute] of Object.entries(tuft.attributes)) g.setAttribute(name, attribute)
  g.setIndex(tuft.index)
  const rng = mulberry32(99)
  const seeds = new Float32Array(q.grass * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng()
  g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = q.grass

  const m = new THREE.MeshLambertMaterial({ map: assets.undergrowth, side: THREE.DoubleSide, alphaTest: 0.36, vertexColors: true, alphaToCoverage: q.msaa > 0 })
  define(m, { GROUND_LIT: 1, CAR_SHADE: 1, SHADOW_RADIUS: q.shadowRadius.toFixed(1) })
  const size = (q.grassRadius * 2).toFixed(1)
  patch(m, `grass-${size}`, (shader) => {
    Object.assign(shader.uniforms, {
      uHeightMap: { value: ground.height },
      uTrailMap: { value: ground.trail },
      uHalfWidth: { value: world.cfg.trailWidth / 2 },
      uAutumn: { value: world.cfg.autumn },
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
attribute vec4 iSeed;
uniform sampler2D uHeightMap;
uniform sampler2D uTrailMap;
uniform sampler2D uGroundMap;
uniform float uHalfWidth;
uniform float uTime;
uniform float uWind;
uniform float uSnow;
uniform vec4 uCar;
uniform vec4 uCarSize;
varying vec3 vTuft;
float patches(vec2 p) { return sin(p.x * 0.21 + sin(p.y * 0.13) * 2.0) * 0.5 + sin(p.y * 0.27 + sin(p.x * 0.17) * 2.4) * 0.5; }`,
      )
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x += step(0.62, iSeed.w) * 0.5;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
vec2 home = iSeed.xy * ${size};
vec2 xz = home + floor((cameraPosition.xz - home) / ${size} + 0.5) * ${size};
vec2 mapUv = (xz + 512.5) / 1025.0;
vec4 trail = texture2D(uTrailMap, mapUv);
vec4 light = texture2D(uGroundMap, mapUv);
float dist = trail.g * 16.0;
float beside = smoothstep(uHalfWidth - 0.35, uHalfWidth + 0.5, dist);
float verge = 1.0 - smoothstep(uHalfWidth + 0.8, uHalfWidth + 5.0, dist);
float lush = clamp(0.42 + verge * 0.6 + (light.b - 0.45) * 1.0 + patches(xz) * 0.38, 0.0, 1.0);
lush *= 1.0 - uSnow * 0.62;
float grows = step(iSeed.z, lush) * beside * (1.0 - smoothstep(0.35, 0.7, trail.b));
float away = distance(xz, cameraPosition.xz);
grows *= 1.0 - smoothstep(${(q.grassRadius * 0.72).toFixed(1)}, ${(q.grassRadius * 0.98).toFixed(1)}, away);
float tall = step(0.62, iSeed.w);
float big = (0.62 + iSeed.z * 0.75) * mix(0.72, 1.45, tall) * grows;
float spin = iSeed.w * 43.0;
vec3 transformed = vec3(cos(spin) * position.x + sin(spin) * position.z, position.y, cos(spin) * position.z - sin(spin) * position.x) * big;
float gust = sin(uTime * 1.3 + xz.x * 0.16 + xz.y * 0.21) * 0.5 + 0.5;
transformed.xz += vec2(0.09, 0.04) * position.y * big * 2.0 * (gust + 0.35 * sin(uTime * 5.0 + iSeed.x * 60.0)) * uWind;
// The car flattens what is under it.
vec2 c = xz - uCar.xy;
vec2 inCar = abs(vec2(c.x * uCar.w - c.y * uCar.z, c.x * uCar.z + c.y * uCar.w)) - uCarSize.xy;
transformed.y *= mix(0.22, 1.0, smoothstep(-0.15, 0.35, max(inCar.x, inCar.y)));
transformed += vec3(xz.x, texture2D(uHeightMap, mapUv).r - 0.02 - uSnow * 0.09 * step(0.001, grows), xz.y);
vTuft = vec3(iSeed.y, tall, patches(xz * 0.7 + 30.0));`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTuft;\nuniform float uAutumn;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
vec3 tone = mix(vec3(0.72, 0.92, 0.52), vec3(1.22, 1.15, 0.72), vTuft.x);
tone = mix(tone, vec3(1.5, 1.12, 0.55), clamp(uAutumn * (0.5 + vTuft.z * 0.6) + vTuft.y * 0.15, 0.0, 0.85));
// The short grass is photographed much darker than the tall kind.
if (vTuft.y < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.05, 1.1, 0.62), 0.45) * 2.5;
diffuseColor.rgb *= tone * vColor.r * 1.45 * (1.0 - uRain * 0.42);
// In winter only dry stalks are left, with a bit of snow in the tips.
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1)) * vec3(1.5, 1.2, 0.8), uSnow * 0.8);
diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * 0.9, uSnow * 0.6 * smoothstep(0.62, 0.95, vColor.r));`,
      )
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.receiveShadow = true
  return mesh
}

/** Moves a scanned model to the origin and scales it, so one unit is one unit in the world list. */
const normalized = (mesh: THREE.Mesh, scale: number, sink: number): THREE.BufferGeometry => {
  const g = mesh.geometry.clone()
  mesh.updateWorldMatrix(true, false)
  g.applyMatrix4(new THREE.Matrix4().extractRotation(mesh.matrixWorld))
  g.computeBoundingBox()
  const b = g.boundingBox!
  const c = b.getCenter(new THREE.Vector3())
  const size = b.getSize(new THREE.Vector3())
  g.translate(-c.x, -b.min.y - size.y * sink, -c.z)
  g.scale(scale, scale, scale)
  g.deleteAttribute('color')
  return g
}

interface Layer {
  grid: Grid
  far: number
  batches: Batch[]
  pick: (kind: number) => number
  shadow: boolean
}

/** Everything on the forest floor that is not a tree. */
export class Undergrowth {
  readonly group = new THREE.Group()
  private readonly layers: Layer[] = []
  private readonly grass: THREE.Mesh
  private readonly lastEye = new THREE.Vector3(1e9, 0, 0)
  private readonly lastDir = new THREE.Vector3()
  private readonly materials: THREE.Material[] = []

  constructor(world: World, ground: GroundData, assets: Assets, q: Quality) {
    this.grass = buildGrass(world, ground, assets, q)
    this.group.add(this.grass)

    // Ferns, shrubs and young firs
    const autumn = world.cfg.autumn
    const leafy = new THREE.MeshLambertMaterial({ map: assets.undergrowth, side: THREE.DoubleSide, alphaTest: 0.38, vertexColors: true, alphaToCoverage: q.msaa > 0 })
    define(leafy, { GROUND_LIT: 1, SHADOW_RADIUS: q.shadowRadius.toFixed(1) })
    instanced(leafy, `plants-${world.cfg.id}-${q.plantFar}`, {
      wind: true, thin: true, cutout: true, clearView: true, fadeOut: [q.plantFar * 0.78, q.plantFar * 0.98],
      color: /* glsl */ `
{
  vec3 tone = mix(vec3(0.75, 0.95, 0.6), vec3(1.2, 1.15, 0.75), vLook.x);
  if (vLook.z < 0.5) tone = mix(tone, vec3(1.7, 0.95, 0.4), smoothstep(${(1.05 - autumn).toFixed(2)}, ${(1.25 - autumn).toFixed(2)}, vLook.x + 0.1));
  diffuseColor.rgb *= tone * vColor.r * (vLook.z < 0.5 ? 1.75 : 1.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * 0.95, uSnow * smoothstep(0.55, 0.95, vColor.r + (diffuseColor.g - 0.12) * 1.4));
}`,
    })
    const before = leafy.onBeforeCompile
    leafy.onBeforeCompile = (s, r) => {
      before(s, r)
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    }
    const shapes = [fern(), crossed([[0, 0], [1, 0]], 1.05, 0.95, 3), crossed([[2, 0]], 1.65, 2.0, 3)]
    this.materials.push(leafy)
    this.layer(world.plants, 2.4, q.plantFar, shapes.map((g) => new Batch(g, leafy, 1600)), (k) => (k === PLANT.fern ? 0 : k === PLANT.shrub ? 1 : 2), false)

    // Rocks, logs and stumps from scans
    const solid = (source: THREE.Mesh, key: string, tone: string) => {
      const from = source.material as THREE.MeshStandardMaterial
      const m = new THREE.MeshStandardMaterial({ map: from.map, normalMap: from.normalMap, roughness: 0.92 })
      define(m, { GROUND_LIT: 1, SHADOW_RADIUS: q.shadowRadius.toFixed(1) })
      instanced(m, key, { fadeOut: [q.treeMid * 1.5, q.treeMid * 1.5 + 12], color: tone })
      this.materials.push(m)
      return m
    }
    const widest = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox()
      const s = g.boundingBox!.getSize(new THREE.Vector3())
      return Math.max(s.x, s.z)
    }
    // Rain makes them darker, snow stays on top.
    const topped = ' diffuseColor.rgb = snowed(diffuseColor.rgb * (1.0 - uRain * 0.4), dot(normalize(vNormal), viewMatrix[1].xyz), clamp(diffuseColor.g * 6.0 + 0.2, 0.0, 1.0));'
    const rockTone = 'diffuseColor.rgb *= mix(vec3(0.72, 0.78, 0.66), vec3(1.12, 1.08, 1.0), vLook.x) * (vWorld.y < 0.45 ? 0.62 : 1.0);' + topped
    const rocks = assets.rocks.map((r, i) => new Batch(normalized(r, 2.25 / widest(normalized(r, 1, 0)), 0.06), solid(r, `rock-${q.treeMid}-${i}`, rockTone), 260))
    this.layer(world.rocks, 2, q.treeMid * 1.5 + 12, rocks, (k) => k % rocks.length, true)
    const byName = (n: string) => assets.wood.find((m) => m.name.startsWith(n))!
    const woodTone = 'diffuseColor.rgb *= mix(vec3(0.7, 0.72, 0.62), vec3(1.1, 1.0, 0.9), vLook.x);' + topped
    const logs = ['dead_tree_trunk', 'dead_tree_trunk_02'].map((n, i) => {
      const source = assets.wood.find((m) => m.name === n) ?? byName(n)
      const unit = normalized(source, 1, 0)
      return new Batch(normalized(source, LOG_LENGTH[i] / widest(unit), 0.08), solid(source, `log-${q.treeMid}-${i}`, woodTone), 90)
    })
    this.layer(world.logs, 2, q.treeMid * 1.5 + 12, logs, (k) => k, true)
    const stump = byName('tree_stump')
    const stumps = [new Batch(normalized(stump, 1.9 / widest(normalized(stump, 1, 0)), 0.12), solid(stump, `stump-${q.treeMid}`, woodTone), 90)]
    this.layer(world.stumps, 1.5, q.treeMid * 1.5 + 12, stumps, () => 0, true)
  }

  private layer(list: Float32Array, tall: number, far: number, batches: Batch[], pick: (k: number) => number, shadow: boolean) {
    const shade = shadow ? shadowMaterial(null, 0) : null
    if (shade) this.materials.push(shade)
    for (const b of batches) {
      b.mesh.receiveShadow = true
      if (shade) {
        b.mesh.castShadow = true
        b.mesh.customDepthMaterial = shade
      }
      this.group.add(b.mesh)
    }
    this.layers.push({ grid: new Grid(list, tall), far, batches, pick, shadow })
  }

  update(camera: THREE.PerspectiveCamera, frustum: THREE.Frustum) {
    const eye = camera.position
    camera.getWorldDirection(dir)
    if (eye.distanceToSquared(this.lastEye) < 0.6 && dir.dot(this.lastDir) > 0.9995) return
    this.lastEye.copy(eye)
    this.lastDir.copy(dir)
    for (const l of this.layers) {
      const list = l.grid.list
      for (const b of l.batches) b.begin()
      l.grid.visit(eye, frustum, l.far, (i) => l.batches[l.pick(list[i + F.kind])].push(list, i))
      for (const b of l.batches) b.end()
    }
  }

  dispose() {
    this.grass.geometry.dispose()
    ;(this.grass.material as THREE.Material).dispose()
    for (const l of this.layers) for (const b of l.batches) b.dispose()
    this.materials.forEach((m) => m.dispose())
  }
}
const dir = new THREE.Vector3()
