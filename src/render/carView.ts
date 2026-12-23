import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, damp } from '../core/math'
import type { Paint, VehicleSpec } from '../game/vehicles'
import type { Impact, Vehicle } from '../physics/vehicle'
import { loadModel } from './assets'
import { patch, shared } from './atmosphere'
import { GhostView } from './ghostView'

/** Every material on the car: colour, roughness, metalness and clear coat. */
const SURFACES: Record<string, [r: number, g: number, b: number, rough: number, metal: number, coat: number]> = {
  paint: [0.09, 0.13, 0.06, 0.42, 0, 1],
  roofpaint: [0.62, 0.6, 0.53, 0.45, 0, 0.8],
  plastic: [0.022, 0.023, 0.024, 0.62, 0, 0],
  rubber: [0.016, 0.016, 0.017, 0.9, 0, 0],
  steel: [0.05, 0.052, 0.055, 0.45, 0.7, 0],
  chrome: [0.6, 0.61, 0.63, 0.18, 1, 0],
  rim: [0.5, 0.5, 0.48, 0.4, 0.6, 0],
  headlight: [0.75, 0.76, 0.76, 0.1, 0.3, 0],
  taillight: [0.3, 0.008, 0.006, 0.18, 0, 0],
  indicator: [0.75, 0.24, 0.02, 0.25, 0, 0],
  interior: [0.045, 0.042, 0.038, 0.85, 0, 0],
  leather: [0.13, 0.085, 0.055, 0.65, 0, 0],
  canvas: [0.15, 0.13, 0.085, 0.95, 0, 0],
  plate: [0.8, 0.6, 0.07, 0.5, 0, 0],
  wood: [0.2, 0.13, 0.07, 0.85, 0, 0],
}
/** Roughness, metalness and clear coat of special paint. A coat below zero means paint without lacquer, and at -2 it gets a pattern. At 2 it is cut like a gem. */
const FINISHES: Record<NonNullable<Paint['finish']>, [rough: number, metal: number, coat: number]> = { metal: [0.05, 1, 1], platinum: [0.04, 1, 1], diamond: [0.03, 1, 2], matt: [0.58, 0, -1], camo: [0.72, 0, -2] }
const NAMES = Object.keys(SURFACES)
const indexOf = (name: string) => Math.max(0, NAMES.indexOf(name.replace(/\.\d+$/, '')))

interface Model {
  body: THREE.BufferGeometry
  /** Not every car has windows. */
  glass: THREE.BufferGeometry | null
  wheel: THREE.BufferGeometry
  spare: THREE.Matrix4 | null
}

/** Glues all parts of a model together, and remembers per point which material it had. */
const merge = (meshes: THREE.Mesh[]): THREE.BufferGeometry => {
  const parts = meshes.map((m) => {
    const g = m.geometry.clone()
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name)
    // The shading between parts is baked into the points; one number per point is enough.
    const shade = g.attributes.color as THREE.BufferAttribute | undefined
    g.setAttribute('aShade', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position.count }, (_, i) => shade?.getX(i) ?? 1), 1))
    g.deleteAttribute('color')
    g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(indexOf((m.material as THREE.Material).name)), 1))
    return g
  })
  return mergeGeometries(parts)
}

const models = new Map<string, Promise<Model>>()
export const loadCar = (spec: VehicleSpec): Promise<Model> => {
  let found = models.get(spec.id)
  if (!found) {
    found = (async () => {
      const gltf = await loadModel(`models/${spec.id}.glb`)
      const list: Record<'body' | 'glass' | 'wheel', THREE.Mesh[]> = { body: [], glass: [], wheel: [] }
      let spare: THREE.Matrix4 | null = null
      gltf.scene.updateMatrixWorld(true)
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (o.name === 'spare') spare = o.matrixWorld.clone()
        if (!mesh.isMesh) return
        const part = `${o.name} ${o.parent?.name ?? ''}`
        if (part.includes('spare')) return
        if (part.includes('wheel')) list.wheel.push(mesh)
        else if ((mesh.material as THREE.Material).name.startsWith('glass')) list.glass.push(mesh)
        else list.body.push(mesh)
      })
      return { body: merge(list.body), glass: list.glass.length ? merge(list.glass) : null, wheel: merge(list.wheel), spare }
    })()
    models.set(spec.id, found)
    found.catch(() => models.delete(spec.id))
  }
  return found
}

const NOISE = /* glsl */ `
float cell(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cell(i), cell(i + vec3(1,0,0)), f.x), mix(cell(i + vec3(0,1,0)), cell(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cell(i + vec3(0,0,1)), cell(i + vec3(1,0,1)), f.x), mix(cell(i + vec3(0,1,1)), cell(i + vec3(1,1,1)), f.x), f.y), f.z);
}`

/**
 * Gold, platinum and diamond are mirrors. Where the reflected ray ends decides what you see: the road, the trees beside you or the sky.
 * Those are places in the world, so the picture slides over the car while you drive. Real reflections would mean drawing the forest again.
 */
const MIRROR = /* glsl */ `
// Cut like a gem: planes through the body divide it into facets that each look their own way. The last number is how close the edge is.
const mat4x3 CUTS = mat4x3(2.82, 2.43, 0.66, -1.05, 2.70, 2.49, 2.58, -0.84, 2.73, -2.13, 2.31, -2.07);
vec4 facet(vec3 pixel) {
  vec4 q = vLocal * CUTS;
  vec3 id = floor(q.xyz) + floor(q.w) * vec3(7.0, 13.0, 5.0);
  vec4 e = (0.5 - abs(fract(q) - 0.5)) / (pixel * mat4x3(abs(CUTS[0]), abs(CUTS[1]), abs(CUTS[2]), abs(CUTS[3])) + 0.004);
  return vec4(vec3(cell(id), cell(id + 3.7), cell(id + 9.1)) - 0.5, min(min(e.x, e.y), min(e.z, e.w)));
}
vec3 mirrored(vec3 n, vec3 toEye, vec3 pixel) {
  vec3 r = transformDirectionByInverseViewMatrix(reflect(-toEye, n), viewMatrix);
  // Sheets of metal bulge a little and are never perfectly flat, so one door shows road, trees and sky.
  bool gem = vSurf.z > 1.5;
  vec4 cut = facet(pixel);
  r += gem ? cut.xyz * 1.1 : (vec3(noise3(vLocal * 1.7), noise3(vLocal * 1.7 + 17.0), noise3(vLocal * 1.7 + 31.0)) - 0.5) * 0.22;
  r.y += (vLocal.y - 0.85) * 0.7;
  r = normalize(r);
  float level = max(length(r.xz), 0.001);
  vec2 way = r.xz / level;
  // The picture of the sky has its own trees up to 32 degrees, so look over them.
  vec3 sky = textureLod(envMap, envMapRotation * normalize(vec3(way.x, max(r.y / level, 0.62), way.y)), 0.0).rgb * 2.1;
  // Trees stand eight metres away and close nine metres above you, except where the forest is open.
  float far = min(8.0 / level, 9.0 / max(r.y, 0.01));
  vec2 at = vWorld.xz + r.xz * far;
  float high = r.y * far;
  float leaves = noise3(vec3(at * 1.1, high * 0.3)) * 0.65 + noise3(vec3(at * 3.1, high * 1.1)) * 0.35;
  // Branches high above you are softer than the trunks beside you.
  float open = 0.26 + high * 0.006 + groundLight(at).z * 0.2;
  vec3 wood = textureLod(envMap, envMapRotation * normalize(vec3(way.x, 0.12, way.y)), 2.0).rgb * mix(0.6, 0.35, uSnow);
  vec3 seen = mix(sky, wood, smoothstep(open - 0.04 - high * 0.018, open + 0.06 + high * 0.022, leaves));
  // The road, with the spots where the sun gets through. Far away the stones blend together, or they turn into thin lines.
  float reach = min(max(vLocal.y, 0.15) / max(-r.y, 0.01), 25.0);
  vec2 spot = vWorld.xz + r.xz * reach;
  float stones = mix(noise3(vec3(spot * 2.2, 1.0)), 0.5, smoothstep(1.0, 6.0, reach));
  vec3 road = textureLod(envMap, envMapRotation * vec3(0.0, -1.0, 0.0), 3.0).rgb * (0.5 + stones) * (1.0 + 5.0 * groundLight(spot).w * (1.0 - uSnow));
  seen = mix(seen, road, smoothstep(0.03, -0.05, r.y));
  if (gem) {
    // A gem holds light, splits it into colours and throws flashes when you or the car move.
    float turn = dot(r, vec3(3.1, 4.3, 2.3)) + cut.x * 5.0;
    vec3 fire = 0.5 + 0.5 * cos(6.2832 * (turn * 0.35 + vec3(0.0, 0.33, 0.67)));
    // The stone itself is clear, so it takes the light of the sky but hardly the blue.
    vec3 light = mix(sky, vec3(dot(sky, vec3(0.3, 0.55, 0.15))), 0.8);
    // Deep facets next to bright ones, with the colours where it is bright.
    float deep = pow(abs(sin(turn * 1.7 + cut.z * 9.0)), 2.0);
    seen = mix(mix(seen, vec3(dot(seen, vec3(0.3, 0.55, 0.15))), 0.6), light, 0.42) * mix(0.13, 1.1, deep) * mix(vec3(1.0), fire * 1.8, 0.4 * deep);
    seen += light * mix(vec3(1.0), fire * 1.6, 0.4) * (pow(abs(sin(turn * 4.0)), 60.0) * step(0.2, cut.y) * 3.5 + 0.08 * smoothstep(1.2, 0.2, cut.w));
  }
  return seen * envMapIntensity;
}`

/** Keeps the original shape, so dents can be pushed in and knocked out again. */
class Dents {
  private readonly p0: Float32Array
  private readonly n0: Float32Array
  private readonly c0: Float32Array
  private readonly mark: THREE.BufferAttribute
  private readonly work: THREE.BufferGeometry
  /** The same shape, but always without dents. */
  readonly smooth: THREE.BufferGeometry
  dirty = false

  constructor(private readonly g: THREE.BufferGeometry) {
    const p = g.attributes.position as THREE.BufferAttribute
    this.p0 = (p.array as Float32Array).slice()
    this.n0 = (g.attributes.normal.array as Float32Array).slice()
    this.smooth = new THREE.BufferGeometry().setIndex(g.index)
    this.smooth.setAttribute('position', new THREE.BufferAttribute(this.p0, 3))
    this.smooth.setAttribute('normal', new THREE.BufferAttribute(this.n0, 3))
    this.mark = new THREE.BufferAttribute(new Float32Array(p.count), 1)
    g.setAttribute('aDent', this.mark)
    // Normals worked out from the bare triangles, before and after a hit. The difference is added to the real ones.
    this.work = new THREE.BufferGeometry().setAttribute('position', p).setIndex(g.index)
    this.work.computeVertexNormals()
    this.c0 = (this.work.attributes.normal.array as Float32Array).slice()
  }

  hit(at: THREE.Vector3, depth: number, radius: number) {
    const p = this.g.attributes.position.array as Float32Array
    const n = this.g.attributes.normal.array as Float32Array
    const mark = this.mark.array as Float32Array
    const { p0, n0, c0 } = this
    const ix = -at.x
    const iy = (0.8 - at.y) * 0.5
    const iz = clamp(at.z, -0.9, 0.9) - at.z
    const l = Math.hypot(ix, iy, iz) || 1
    for (let i = 0; i < p0.length; i += 3) {
      const d = Math.hypot(p0[i] - at.x, p0[i + 1] - at.y, p0[i + 2] - at.z)
      if (d > radius) continue
      const f = (1 - d / radius) ** 1.4
      // Creases instead of one smooth bowl.
      const crease = 0.62 + 0.38 * Math.sin(p0[i] * 17 + p0[i + 1] * 23) * Math.sin(p0[i + 2] * 19 - p0[i + 1] * 11)
      let push = depth * f * crease
      const gone = Math.hypot(p[i] - p0[i], p[i + 1] - p0[i + 1], p[i + 2] - p0[i + 2])
      push = Math.min(push, Math.max(0, 0.24 - gone))
      p[i] += (ix / l) * push
      p[i + 1] += (iy / l) * push
      p[i + 2] += (iz / l) * push
      mark[i / 3] = Math.min(1, mark[i / 3] + f * depth * 6)
    }
    this.work.computeVertexNormals()
    const c = this.work.attributes.normal.array as Float32Array
    for (let i = 0; i < n.length; i += 3) {
      const x = n0[i] + c[i] - c0[i]
      const y = n0[i + 1] + c[i + 1] - c0[i + 1]
      const z = n0[i + 2] + c[i + 2] - c0[i + 2]
      const m = Math.hypot(x, y, z) || 1
      n[i] = x / m
      n[i + 1] = y / m
      n[i + 2] = z / m
    }
    this.upload()
    this.dirty = true
  }

  repair() {
    if (!this.dirty) return
    ;(this.g.attributes.position.array as Float32Array).set(this.p0)
    ;(this.g.attributes.normal.array as Float32Array).set(this.n0)
    ;(this.mark.array as Float32Array).fill(0)
    this.upload()
    this.dirty = false
  }

  private upload() {
    for (const name of ['position', 'normal', 'aDent']) this.g.attributes[name].needsUpdate = true
  }
}
const dents = new WeakMap<THREE.BufferGeometry, Dents>()
const dentsOf = (g: THREE.BufferGeometry) => {
  let d = dents.get(g)
  if (!d) dents.set(g, (d = new Dents(g)))
  return d
}

/** The car you see: body, glass, four turning wheels, dirt, dents and lights. */
export class CarView {
  readonly group = new THREE.Group()
  /** Your best run in the same car. */
  readonly ghost: GhostView
  /** Mud on the car, 0 to 1. */
  dirt = 0.12
  lights = false
  private readonly wheels: THREE.InstancedMesh
  private readonly bodyDents: Dents
  private readonly glassDents: Dents | null
  private readonly uniforms = {
    uTint: { value: NAMES.map((n) => new THREE.Vector3(...(SURFACES[n].slice(0, 3) as [number, number, number]))) },
    uSurf: { value: NAMES.map((n) => new THREE.Vector3(...(SURFACES[n].slice(3) as [number, number, number]))) },
    uGlow: { value: NAMES.map(() => new THREE.Vector3()) },
    uDirt: { value: 0 },
    uSoil: { value: new THREE.Vector3(0.135, 0.098, 0.064) },
    uOpen: { value: 1 },
  }
  private brake = 0

  static async create(spec: VehicleSpec, paint: Paint) {
    return new CarView(spec, await loadCar(spec), paint)
  }

  private constructor(
    readonly spec: VehicleSpec,
    model: Model,
    paint: Paint,
  ) {
    this.bodyDents = dentsOf(model.body)
    this.glassDents = model.glass && dentsOf(model.glass)
    this.repair()
    const body = new THREE.Mesh(model.body, this.solid(false))
    this.wheels = new THREE.InstancedMesh(model.wheel, this.solid(true), model.spare ? 5 : 4)
    if (model.spare) this.wheels.setMatrixAt(4, model.spare)
    for (const m of [body, this.wheels]) m.castShadow = m.receiveShadow = true
    this.group.add(body, this.wheels)
    if (model.glass) {
      const glass = new THREE.Mesh(model.glass, this.glass())
      glass.renderOrder = 12
      this.group.add(glass)
    }
    for (const m of this.group.children) m.frustumCulled = false
    this.ghost = new GhostView(spec, this.bodyDents.smooth, model.wheel, model.spare)
    this.setPaint(paint)
  }

  /** What sticks to the car: brown mud, or grey-white slush in the snow. */
  setSoil(snow: boolean) {
    if (snow) this.uniforms.uSoil.value.set(0.5, 0.53, 0.57)
    else this.uniforms.uSoil.value.set(0.135, 0.098, 0.064)
  }

  setPaint({ color, finish }: Paint) {
    const c = new THREE.Color(color)
    const { roofShade } = this.spec
    const surface = finish ? FINISHES[finish] : (SURFACES.paint.slice(3) as [number, number, number])
    for (const [name, shade] of [['paint', 1], ['roofpaint', roofShade]] as const) {
      if (!shade) continue
      this.uniforms.uTint.value[indexOf(name)].set(c.r, c.g, c.b).multiplyScalar(shade)
      this.uniforms.uSurf.value[indexOf(name)].set(...surface)
    }
  }

  private solid(wheel: boolean) {
    const m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05, roughness: 1, metalness: 1 })
    patch(m, `car-${wheel}`, (s) => {
      Object.assign(s.uniforms, this.uniforms)
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aMat; attribute float aShade; varying float vShade;
${wheel ? '' : 'attribute float aDent;'}
uniform vec3 uTint[${NAMES.length}]; uniform vec3 uSurf[${NAMES.length}]; uniform vec3 uGlow[${NAMES.length}];
varying vec3 vTint; varying vec3 vSurf; varying vec3 vGlow; varying vec3 vLocal; varying float vDent; varying float vUp;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
int kind = int(aMat + 0.5);
vTint = uTint[kind]; vSurf = uSurf[kind]; vGlow = uGlow[kind]; vLocal = position; vUp = normal.y; vShade = aShade; vDent = ${wheel ? '0.0' : 'aDent'};`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uDirt; uniform vec3 uSoil; uniform float uOpen; varying float vShade;
varying vec3 vTint; varying vec3 vSurf; varying vec3 vGlow; varying vec3 vLocal; varying float vDent; varying float vUp;
${NOISE}
// Soft patches, sprayed one colour over the other.
vec3 camouflage(vec3 p, vec3 base) {
  p += (vec3(noise3(p * 3.1), noise3(p * 3.1 + 17.0), noise3(p * 3.1 + 31.0)) - 0.5) * 0.35;
  base = mix(base, vec3(0.040, 0.062, 0.026), smoothstep(0.50, 0.53, noise3(p * vec3(1.9, 2.6, 1.5) + 5.0)));
  base = mix(base, vec3(0.085, 0.050, 0.026), smoothstep(0.58, 0.61, noise3(p * vec3(2.2, 3.0, 1.7) + 23.0)));
  return mix(base, vec3(0.011, 0.012, 0.010), smoothstep(0.66, 0.69, noise3(p * vec3(2.6, 3.4, 2.0) + 41.0)));
}`,
        )
        .replace(
          '#include <color_fragment>',
          `
float grit = noise3(vLocal * 5.0) * 0.55 + noise3(vLocal * 19.0) * 0.3 + noise3(vLocal * 61.0) * 0.15;
float reach = ${wheel ? '0.95' : '1.35 - smoothstep(0.35, 1.0 + uDirt * 0.9, vLocal.y) * 1.25 + max(vUp, 0.0) * 0.12'};
float dirt = smoothstep(0.42, 0.95, uDirt * reach + (grit - 0.5) * 0.75 + uDirt * 0.18) * 0.92;
float bare = smoothstep(0.35, 0.6, vDent * (0.45 + grit * 1.1)) * step(0.5, abs(vSurf.z));
vec3 paint = vTint;
if (vSurf.z < -1.5) paint = camouflage(vLocal, vTint);
diffuseColor.rgb = mix(mix(paint, vec3(0.16, 0.155, 0.15), bare * 0.8), uSoil * (0.7 + grit * 0.6), dirt);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(vSurf.x, 0.6, bare), 0.95, dirt);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(vSurf.y, 0.5, bare) * (1.0 - dirt);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow * (1.0 - dirt * 0.6);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= clamp(vSurf.z, 0.0, 1.0) * (1.0 - dirt) * (1.0 - bare);')
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${wheel ? '' : MIRROR}`)
        .replace(
          '#include <lights_fragment_maps>',
          wheel
            ? '#include <lights_fragment_maps>\nfloat gild = 0.0;'
            : `#include <lights_fragment_maps>
// Only these paints are both metal and lacquered.
float gild = step(0.5, vSurf.y * vSurf.z) * (1.0 - dirt) * (1.0 - bare);
// Worked out before the choice, because not every phone can do it after.
vec3 pixel = fwidth(vLocal);
if (gild > 0.0) {
  vec3 seen = mirrored(geometryNormal, geometryViewDir, pixel);
  radiance = mix(radiance, seen * mix(2.6, 1.6, uSnow), gild);
  clearcoatRadiance = mix(clearcoatRadiance, seen, gild);
}`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
float ambientOcclusion = clamp(vShade * 1.08, 0.0, 1.0);
reflectedLight.indirectDiffuse *= uOpen * ambientOcclusion; reflectedLight.indirectSpecular *= mix(uOpen, 1.0, gild * 0.6) * mix(1.0, ambientOcclusion, 0.7);
clearcoatSpecularIndirect *= mix(0.45, 1.25, uOpen) * mix(1.0, ambientOcclusion, 0.7);
reflectedLight.directDiffuse *= mix(1.0, ambientOcclusion, 0.5);
// Fewer sparks from the sun along the edges of gold.
reflectedLight.directSpecular *= 1.0 - 0.4 * gild;`,
        )
    })
    return m
  }

  private glass() {
    const m = new THREE.MeshStandardMaterial({ color: 0x0b1110, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.6, depthWrite: false })
    patch(m, 'car-glass', (s) => {
      Object.assign(s.uniforms, this.uniforms)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDent; varying float vDent; varying vec3 vLocal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDent = aDent; vLocal = position;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uDirt; uniform vec3 uSoil; uniform float uOpen; varying float vDent; varying vec3 vLocal;\n${NOISE}`)
        .replace(
          '#include <color_fragment>',
          `
float film = uDirt * uDirt * (0.10 + 0.5 * smoothstep(0.55, 0.9, noise3(vLocal * 6.0) * 0.6 + noise3(vLocal * 40.0) * 0.4));
// Cracks spread out from where the glass was hit.
float web = min(abs(noise3(vLocal * 9.0) - 0.5), abs(noise3(vLocal * 21.0 + 7.0) - 0.5));
float crack = smoothstep(0.03, 0.0, web) * smoothstep(0.12, 0.5, vDent);
diffuseColor = mix(diffuseColor, vec4(min(uSoil * 2.4, vec3(0.75)), 0.95), film);
diffuseColor = mix(diffuseColor, vec4(0.6, 0.65, 0.65, 1.0), crack * 0.8);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
vec3 shine = (reflectedLight.directSpecular + reflectedLight.indirectSpecular * uOpen);
outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * uOpen + shine / max(diffuseColor.a, 0.2);
diffuseColor.a = clamp(diffuseColor.a + dot(shine, vec3(0.2)), 0.0, 1.0);
#include <opaque_fragment>`,
        )
    })
    return m
  }

  /** Pushes a dent into the body where the car was hit. */
  dent(i: Impact) {
    if (i.damage < 0.6) return
    const at = v.set(i.x, i.y, i.z).sub(this.group.position).applyQuaternion(q.copy(this.group.quaternion).invert())
    const b = this.spec.body
    at.set(clamp(at.x, -b.halfWidth, b.halfWidth), clamp(at.y, b.bottom, b.roof), clamp(at.z, b.rear, b.front))
    const depth = clamp(0.03 + i.damage * 0.008, 0.03, 0.24)
    const radius = clamp(0.35 + i.damage * 0.014, 0.35, 0.85)
    this.bodyDents.hit(at, depth, radius)
    this.glassDents?.hit(at, depth, radius)
  }

  repair() {
    this.bodyDents.repair()
    this.glassDents?.repair()
  }

  update(car: Vehicle, pos: THREE.Vector3, quat: THREE.Quaternion, dt: number, light: { open: number; sun: number }) {
    this.group.position.copy(pos)
    this.group.quaternion.copy(quat)
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i]
      e.set(w.spin, w.steer, 0, 'YXZ')
      m4.makeRotationFromEuler(e)
      // The model is a left wheel; turned around it is a right one.
      if (w.x < 0) m4.multiply(FLIP)
      m4.setPosition(w.x, w.y - w.length, w.z)
      this.wheels.setMatrixAt(i, m4)
    }
    this.wheels.instanceMatrix.needsUpdate = true

    const u = this.uniforms
    u.uDirt.value = this.dirt
    u.uOpen.value += (0.35 + 0.65 * light.open - u.uOpen.value) * (dt > 0 ? damp(5, dt) : 1)
    this.brake += ((car.braking ? 1 : 0) - this.brake) * (dt > 0 ? damp(18, dt) : 1)
    const tail = (this.lights ? 0.35 : 0) + this.brake * 1.05
    u.uGlow.value[indexOf('taillight')].set(tail, tail * 0.012, tail * 0.01)
    const lamp = this.lights ? 1 : 0
    u.uGlow.value[indexOf('headlight')].set(9 * lamp, 8.2 * lamp, 6.6 * lamp)

    const b = this.spec.body
    shared.uHeadPower.value = this.lights ? 1 : 0
    shared.uHeadPos.value.set(0, b.waist - 0.2, b.front + 0.02).applyQuaternion(quat).add(pos)
    shared.uHeadDir.value.set(0, -0.055, 1).normalize().applyQuaternion(quat)
  }

  dispose() {
    for (const o of this.group.children) ((o as THREE.Mesh).material as THREE.Material).dispose()
    this.wheels.dispose()
    this.ghost.dispose()
  }
}
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI)
const m4 = new THREE.Matrix4()
const e = new THREE.Euler()
const v = new THREE.Vector3()
const q = new THREE.Quaternion()
