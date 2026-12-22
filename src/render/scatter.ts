import * as THREE from 'three'
import { F, HALF, SIZE, STRIDE } from '../world/worldgen'
import { patch } from './atmosphere'

/**
 * Draws thousands of copies of a model. Position, size and rotation come from two small
 * attributes, and `fill` decides every few frames which copies are worth drawing.
 */
export class Batch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>
  count = 0
  private readonly a: THREE.InstancedBufferAttribute
  private readonly b: THREE.InstancedBufferAttribute

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly max: number,
    shareWith?: Batch,
  ) {
    const g = new THREE.InstancedBufferGeometry()
    for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute)
    g.setIndex(geometry.index)
    this.a = shareWith?.a ?? new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
    this.b = shareWith?.b ?? new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4)
    this.a.setUsage(THREE.DynamicDrawUsage)
    this.b.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('iPlace', this.a)
    g.setAttribute('iLook', this.b)
    g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

  begin() {
    this.count = 0
  }

  push(list: Float32Array, i: number) {
    if (this.count >= this.max) return
    const k = this.count++ * 4
    const a = this.a.array
    const b = this.b.array
    a[k] = list[i + F.x]
    a[k + 1] = list[i + F.y]
    a[k + 2] = list[i + F.z]
    a[k + 3] = list[i + F.scale]
    b[k] = list[i + F.rot]
    b[k + 1] = list[i + F.tint]
    b[k + 2] = list[i + F.kind]
  }

  end() {
    this.mesh.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    for (const attribute of [this.a, this.b]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, this.count * 4)
      attribute.needsUpdate = true
    }
  }

  dispose() {
    this.mesh.geometry.dispose()
  }
}

const CELL = 32
const CELLS = SIZE / CELL

/** Sorts objects into a grid, so whole blocks behind you or far away are skipped at once. */
export class Grid {
  private readonly cells: { x: number; z: number; y: number; items: number[]; d: number }[]

  constructor(
    readonly list: Float32Array,
    private readonly tall: number,
  ) {
    this.cells = Array.from({ length: CELLS * CELLS }, (_, i) => ({
      x: ((i % CELLS) + 0.5) * CELL - HALF,
      z: (Math.floor(i / CELLS) + 0.5) * CELL - HALF,
      y: 0,
      items: [],
      d: 0,
    }))
    for (let i = 0; i < list.length; i += STRIDE) {
      const cx = Math.min(CELLS - 1, Math.max(0, Math.floor((list[i] + HALF) / CELL)))
      const cz = Math.min(CELLS - 1, Math.max(0, Math.floor((list[i + 2] + HALF) / CELL)))
      const c = this.cells[cz * CELLS + cx]
      c.items.push(i)
      c.y += list[i + 1]
    }
    for (const c of this.cells) if (c.items.length) c.y /= c.items.length
  }

  /** Calls `visit` for objects within `far` that may be in view, nearest blocks first. */
  visit(eye: THREE.Vector3, frustum: THREE.Frustum | null, far: number, visit: (i: number, dist: number) => void) {
    const near: typeof this.cells = []
    for (const c of this.cells) {
      if (!c.items.length) continue
      c.d = Math.hypot(c.x - eye.x, c.z - eye.z)
      if (c.d - CELL * 0.71 > far) continue
      if (frustum) {
        sphere.center.set(c.x, c.y + this.tall / 2, c.z)
        sphere.radius = CELL * 0.71 + this.tall / 2 + 8
        if (!frustum.intersectsSphere(sphere)) continue
      }
      near.push(c)
    }
    near.sort((a, b) => a.d - b.d)
    for (const c of near)
      for (const i of c.items) {
        const d = Math.hypot(this.list[i] - eye.x, this.list[i + 2] - eye.z)
        if (d < far) visit(i, d)
      }
  }
}
const sphere = new THREE.Sphere()

export interface InstanceLook {
  /** Bends with the wind; needs the sway value in the vertex colours. */
  wind?: boolean
  /** Fades in between these distances. */
  fadeIn?: [number, number]
  fadeOut?: [number, number]
  /** Extra GLSL that may change `diffuseColor` in the fragment shader. */
  color?: string
  /** GLSL functions that `color` needs. */
  pars?: string
  /** Light that shines through thin leaves. */
  thin?: boolean
  /** Keep the see-through parts from vanishing in the distance. */
  cutout?: boolean
  /** Let trees melt away right in front of the camera. */
  clearView?: boolean
  uniforms?: Record<string, THREE.IUniform>
}

export const INSTANCE_VERTEX = /* glsl */ `
attribute vec4 iPlace;
attribute vec4 iLook;
varying vec3 vLook;
uniform float uTime;
uniform float uWind;
vec3 placed(vec3 p) {
  float c = cos(iLook.x), s = sin(iLook.x);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 windAt(vec3 base, float height, float sway) {
  float gust = sin(uTime * 0.9 + base.x * 0.045 + base.z * 0.06) * 0.5 + 0.5;
  float lean = height * height * 0.0011 * (0.35 + gust) * uWind;
  float flutter = sin(uTime * 2.7 + base.x * 1.9 + height * 1.3 + iLook.x * 7.0) * 0.045 * sway * (0.4 + gust) * uWind;
  return vec3(lean + flutter, flutter * 0.7, lean * 0.4 - flutter * 0.5);
}
`

/** Teaches a normal three.js material to draw a `Batch`. */
export const instanced = (material: THREE.Material, key: string, look: InstanceLook) => {
  const place = (sway: boolean) => /* glsl */ `
vec3 transformed = placed(position) * iPlace.w;
${sway ? 'transformed += windAt(iPlace.xyz, transformed.y, color.g);' : ''}
transformed += iPlace.xyz;
vLook = vec3(iLook.y, distance(iPlace.xz, cameraPosition.xz), iLook.z);
`
  patch(material, key, (shader) => {
    Object.assign(shader.uniforms, look.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${INSTANCE_VERTEX}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = placed(normal);\n#ifdef USE_TANGENT\nvec3 objectTangent = placed(tangent.xyz);\n#endif')
      .replace('#include <begin_vertex>', place(!!look.wind))
    const fade: string[] = []
    if (look.fadeIn) fade.push(`if (dither > smoothstep(${look.fadeIn[0].toFixed(1)}, ${look.fadeIn[1].toFixed(1)}, vLook.y)) discard;`)
    if (look.fadeOut) fade.push(`if (dither < smoothstep(${look.fadeOut[0].toFixed(1)}, ${look.fadeOut[1].toFixed(1)}, vLook.y)) discard;`)
    if (look.clearView) fade.push('if (dither > smoothstep(1.4, 4.2, length(vWorld - cameraPosition))) discard;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLook;\n${Object.keys(look.uniforms ?? {}).map((u) => `uniform sampler2D ${u};`).join('\n')}\n${look.pars ?? ''}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
${fade.join('\n')}
#include <map_fragment>
${look.cutout ? /* glsl */ `
{
  // Smaller mipmaps blur the cut-out away, so make up for it.
  vec2 texel = vMapUv * vec2(textureSize(map, 0));
  vec2 ddx = dFdx(texel), ddy = dFdy(texel);
  float lod = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
  diffuseColor.a *= 1.0 + lod * 0.28;
}` : ''}
`,
      )
      .replace('#include <color_fragment>', look.color ?? '')
    if (look.thin)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  // Sunlight through the needles when you look toward the sun.
  float through = pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 3.0) * 0.55 + 0.12;
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.05, 1.1, 0.5) * through * 0.32;
}
#endif`,
      )
  })
}

/** The matching material for shadows. */
export const shadowMaterial = (map: THREE.Texture | null, alphaTest: number): THREE.MeshDepthMaterial => {
  const m = new THREE.MeshDepthMaterial({ map, alphaTest, side: THREE.DoubleSide })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    shader.uniforms.uWind = { value: 0 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${INSTANCE_VERTEX}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = placed(position) * iPlace.w + iPlace.xyz; vLook = vec3(0.0);')
  }
  m.customProgramCacheKey = () => `scatter-shadow-${map ? 1 : 0}`
  return m
}
