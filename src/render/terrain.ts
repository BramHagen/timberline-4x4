import * as THREE from 'three'
import { mulberry32 } from '../core/math'
import { N, SIZE, HALF, type World } from '../world/worldgen'
import type { Assets } from './assets'
import { define, patch, RINGS } from './atmosphere'
import type { GroundData } from './groundData'

const CHUNK = 64
const COUNT = SIZE / CHUNK
const SIDE = CHUNK + 1
const STRIDES = [1, 2, 4, 8]

/** Triangles for one chunk, skipping points for the far versions. The skirt hides cracks between them. */
const chunkIndex = (step: number): number[] => {
  const out: number[] = []
  const at = (x: number, z: number) => z * SIDE + x
  for (let z = 0; z < CHUNK; z += step)
    for (let x = 0; x < CHUNK; x += step) {
      const a = at(x, z)
      const b = at(x + step, z)
      const c = at(x, z + step)
      const d = at(x + step, z + step)
      // Same diagonal as the physics ground, so wheels never float or sink.
      out.push(a, c, b, b, c, d)
    }
  const ring: number[] = []
  for (let i = 0; i < CHUNK; i += step) ring.push(at(i, 0))
  for (let i = 0; i < CHUNK; i += step) ring.push(at(CHUNK, i))
  for (let i = CHUNK; i > 0; i -= step) ring.push(at(i, CHUNK))
  for (let i = CHUNK; i > 0; i -= step) ring.push(at(0, i))
  const low = new Map(edgeOrder.map((v, i) => [v, SIDE * SIDE + i]))
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const la = low.get(a)!
    const lb = low.get(b)!
    out.push(a, b, la, b, lb, la)
  }
  return out
}
const edgeOrder: number[] = []
for (let i = 0; i < CHUNK; i++) edgeOrder.push(i)
for (let i = 0; i < CHUNK; i++) edgeOrder.push(i * SIDE + CHUNK)
for (let i = CHUNK; i > 0; i--) edgeOrder.push(CHUNK * SIDE + i)
for (let i = CHUNK; i > 0; i--) edgeOrder.push(i * SIDE)

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray uGround;
uniform highp sampler2DArray uGroundNormal;
uniform sampler2D uTrailMap;
uniform float uHalfWidth;
uniform float uWet;
uniform float uAutumn;

uniform sampler2D uNoise;
${RINGS}
// Smooth noise with one texture read: the texture holds random numbers and blends between them.
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}
`

const FRAGMENT_COLOR = /* glsl */ `
vec2 xz = vWorld.xz;
vec2 mapUv = (xz + 512.5) / 1025.0;
vec4 groundInfo = texture2D(uGroundMap, mapUv);
vec4 trailInfo = texture2D(uTrailMap, mapUv);
vec3 slopeN = vec3(groundInfo.r * 2.0 - 1.0, 0.0, groundInfo.g * 2.0 - 1.0);
slopeN.y = sqrt(max(0.05, 1.0 - dot(slopeN.xz, slopeN.xz)));

float side = (trailInfo.r - 0.5) * 16.0;
float dist = trailInfo.g * 16.0;
float n1 = vnoise(xz * 0.31);
float n2 = vnoise(xz * 0.047 + 7.0);
float n3 = vnoise(xz * 1.7 + 3.0);

// How much of each layer lies here.
float w[7];
float steep = smoothstep(0.80, 0.62, slopeN.y + (n1 - 0.5) * 0.12);
float open = groundInfo.b;
float edge = uHalfWidth + (n1 - 0.5) * 1.3 + (n3 - 0.5) * 0.35;
float onTrail = 1.0 - smoothstep(edge - 0.55, edge + 0.35, dist);
float verge = (1.0 - smoothstep(edge + 0.2, edge + 3.2, dist)) * (1.0 - onTrail);
float rut = exp(-pow((abs(side) - 0.80) / 0.30, 2.0));
float bed = smoothstep(0.55, 0.95, trailInfo.b + (n1 - 0.5) * 0.25);
float damp = uWet * smoothstep(0.25, 0.8, n2 * 0.75 + trailInfo.a * 0.5);
float grassy = clamp(smoothstep(0.72, 1.0, open + (n2 - 0.5) * 0.55) * 0.9 + verge * 0.7 * (0.5 + n1), 0.0, 1.0);
float moss = smoothstep(0.38, 0.62, n2 * 0.65 + n1 * 0.35);
w[0] = (1.0 - grassy) * moss;
w[1] = (1.0 - grassy) * (1.0 - moss);
w[5] = grassy;
for (int i = 0; i < 7; i++) if (i == 0 || i == 1 || i == 5) w[i] *= (1.0 - onTrail) * (1.0 - steep) * (1.0 - bed);
float muddy = clamp(rut * (0.35 + damp * 0.9) + damp * 0.45 * n1, 0.0, 1.0);
w[2] = onTrail * (1.0 - muddy) * (1.0 - bed * 0.8);
w[3] = onTrail * muddy * (1.0 - bed * 0.8);
w[4] = steep * (1.0 - onTrail);
w[6] = max(bed * (1.0 - steep), onTrail * bed * 0.8);

float lies = 0.0, worn = 0.0, buried = 0.0;
if (uSnow > 0.0) {
  // Not on steep rock, not in the river, thinner under the trees and worn away where wheels go.
  lies = smoothstep(0.55, 0.76, slopeN.y + (n3 - 0.5) * 0.22) * smoothstep(0.02, 0.26, vWorld.y + (n1 - 0.5) * 0.24);
  worn = onTrail * (rut * 0.75 + n1 * 0.3) * (1.25 - uSnow * 0.85) + (1.0 - groundInfo.b) * (1.0 - onTrail) * (1.15 - uSnow) * 0.9;
  buried = lies * smoothstep(0.62, 0.72, uSnow - worn + (n3 - 0.5) * 0.3);
}

// Scales differ, so the repeats never line up. Every layer has its own metres per tile.
float scale[7] = float[7](0.31, 0.37, 0.29, 0.24, 0.13, 0.41, 0.33);
vec2 dx = dFdx(xz), dy = dFdy(xz);
bool relief = dot(vViewPosition, vViewPosition) < 3600.0;
vec3 colSum = vec3(0.0);
vec3 nrSum = vec3(0.0);
float sum = 0.0;
for (int i = 0; i < 7; i++) {
  // Under a closed layer of snow there is nothing to see.
  if (w[i] < 0.05 || buried > 0.99) continue;
  float s = scale[i];
  vec2 uv = xz * s;
  // Turn the texture a little per layer.
  uv = mat2(0.8, -0.6, 0.6, 0.8) * uv + float(i) * 0.37;
  mat2 turn = mat2(0.8, -0.6, 0.6, 0.8) * s;
  vec4 c = textureGrad(uGround, vec3(uv, float(i)), turn * dx, turn * dy);
  vec3 nr = vec3(0.0, 0.0, 0.9);
  if (relief) {
    nr = textureGrad(uGroundNormal, vec3(uv, float(i)), turn * dx, turn * dy).rgb;
    nr.xy = (nr.xy * 2.0 - 1.0) * mat2(0.8, -0.6, 0.6, 0.8);
  }
  // Stones stick out of the dirt instead of fading into it.
  float k = w[i] * (0.15 + c.a * 1.6);
  k *= k;
  colSum += c.rgb * k;
  nrSum += nr * k;
  sum += k;
}
colSum /= max(sum, 1e-5);
nrSum /= max(sum, 1e-5);

// Large soft patches of light and dark break up the repetition.
float macro = 0.72 + 0.56 * vnoise(xz * 0.021) * (0.6 + 0.8 * vnoise(xz * 0.11 + 20.0));
colSum *= macro;
vec3 grassTint = mix(vec3(0.62, 0.86, 0.36), vec3(1.15, 0.82, 0.38), uAutumn * smoothstep(0.3, 0.8, n2));
colSum *= mix(vec3(1.0), grassTint, w[5] * 0.75);
colSum *= mix(vec3(1.0), vec3(0.72, 0.95, 0.52), w[0] * 0.55);
colSum *= mix(1.0, 1.45, onTrail * (1.0 - damp) * (1.0 - uRain));
// Soaked earth is darker and browner than dry gravel.
colSum *= mix(vec3(1.0), vec3(0.74, 0.63, 0.52), uRain * onTrail);

// Wet ground is darker and shines; the deepest ruts hold water.
float wetness = clamp(onTrail * damp * (0.5 + rut * 0.6) + bed * smoothstep(0.7, 0.1, vWorld.y), 0.0, 1.0);
// Rain makes everything darker and glossier, not only the trail.
wetness = max(wetness, uRain * (0.6 + 0.4 * n1) * (1.0 - steep * 0.4));
float puddle = onTrail * damp * smoothstep(0.62, 0.74, vnoise(xz * 0.42 + 40.0) * 0.6 + rut * (0.32 + uRain * 0.1) + uRain * 0.03) * smoothstep(0.985 - uRain * 0.012, 0.996 - uRain * 0.008, slopeN.y);
colSum *= mix(1.0, 0.55, wetness);
colSum = mix(colSum, vec3(0.030, 0.024, 0.017), puddle * 0.85);
float groundRough = mix(mix(0.72 + 0.28 * nrSum.z, 0.42, wetness * 0.8), 0.04, puddle);

if (uSnow > 0.0) {
  float snow = lies * smoothstep(0.22, 0.62, uSnow - worn + (n3 - 0.5) * 0.3 - (nrSum.z - 0.9) * 0.25);
  float packed = onTrail * (0.35 + 0.65 * rut);
  colSum = mix(colSum, SNOW * mix(0.94 + 0.1 * n2, 0.8, packed * 0.8), snow);
  wetness *= 1.0 - snow;
  puddle *= 1.0 - snow;
  groundRough = mix(groundRough, mix(0.82, 0.55, packed), snow);
  // Soft dunes and footprints instead of the stones below.
  vec2 e = vec2(0.09, 0.0);
  #define DUNES(p) (vnoise((p) * 0.9) * 0.34 + vnoise((p) * 3.1 + 5.0) * 0.11)
  if (relief) {
    float here = DUNES(xz);
    vec2 lean = vec2(here - DUNES(xz + e.xy), here - DUNES(xz + e.yx)) / e.x;
    nrSum = mix(nrSum, vec3(lean.x, -lean.y, 0.9) * mix(1.0, 0.7, packed), snow);
  }
}
diffuseColor.rgb = colSum;
`

const FRAGMENT_NORMAL = /* glsl */ `
{
  float strength = 1.15 * smoothstep(60.0, 22.0, length(vViewPosition)) * (1.0 - puddle * 0.97);
  vec3 g = normalize(slopeN + vec3(nrSum.x, 0.0, -nrSum.y) * strength);
  if (uRain > 0.0 && puddle > 0.05 && relief) { vec2 r = rings(xz * 4.5, uTime) * puddle * uRain * 0.35; g = normalize(g + vec3(r.x, 0.0, r.y)); }
  normal = normalize((viewMatrix * vec4(g, 0.0)).xyz);
}
`

let noise: THREE.DataTexture | null = null
const noiseTexture = () => {
  if (noise) return noise
  const rng = mulberry32(5)
  noise = new THREE.DataTexture(Uint8Array.from({ length: 256 * 256 }, () => rng() * 256), 256, 256, THREE.RedFormat)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = noise.minFilter = THREE.LinearFilter
  noise.needsUpdate = true
  return noise
}

export class Terrain {
  readonly group = new THREE.Group()
  private readonly chunks: { mesh: THREE.Mesh; lods: THREE.BufferGeometry[]; x: number; z: number }[] = []
  private readonly material: THREE.MeshStandardMaterial
  private readonly pictures = { uGround: { value: null as THREE.Texture | null }, uGroundNormal: { value: null as THREE.Texture | null } }

  constructor(world: World, ground: GroundData, assets: Assets, shadowRadius: number) {
    const m = (this.material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }))
    define(m, { GROUND_LIT: 1, CAR_SHADE: 1, SHADOW_RADIUS: shadowRadius.toFixed(1) })
    this.setGround(assets)
    const uniforms = {
      ...this.pictures,
      uTrailMap: { value: ground.trail },
      uHalfWidth: { value: world.cfg.trailWidth / 2 },
      uWet: { value: world.cfg.wetness },
      uAutumn: { value: world.cfg.autumn },
      uNoise: { value: noiseTexture() },
    }
    patch(m, 'terrain', (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAGMENT_PARS}`)
        .replace('#include <map_fragment>', FRAGMENT_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundRough;')
        .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
    })

    const indices = STRIDES.map((s) => new THREE.BufferAttribute(new Uint16Array(chunkIndex(s)), 1))
    const { heights } = world
    for (let cz = 0; cz < COUNT; cz++)
      for (let cx = 0; cx < COUNT; cx++) {
        const pos = new Float32Array((SIDE * SIDE + edgeOrder.length) * 3)
        let lo = Infinity
        let hi = -Infinity
        for (let z = 0; z < SIDE; z++)
          for (let x = 0; x < SIDE; x++) {
            const gx = cx * CHUNK + x
            const gz = cz * CHUNK + z
            const h = heights[gz * N + gx]
            const i = (z * SIDE + x) * 3
            pos[i] = gx - HALF
            pos[i + 1] = h
            pos[i + 2] = gz - HALF
            lo = Math.min(lo, h)
            hi = Math.max(hi, h)
          }
        edgeOrder.forEach((v, i) => {
          const o = (SIDE * SIDE + i) * 3
          pos[o] = pos[v * 3]
          pos[o + 1] = pos[v * 3 + 1] - 2.5
          pos[o + 2] = pos[v * 3 + 2]
        })
        const attribute = new THREE.BufferAttribute(pos, 3)
        // The shader takes normals from the ground map; this one only satisfies the vertex shader.
        const normal = new THREE.BufferAttribute(new Int8Array(pos.length).map((_, i) => (i % 3 === 1 ? 127 : 0)), 3, true)
        const x = (cx + 0.5) * CHUNK - HALF
        const z = (cz + 0.5) * CHUNK - HALF
        const sphere = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(CHUNK * 0.71, (hi - lo) / 2 + 2.5))
        const lods = indices.map((index) => {
          const g = new THREE.BufferGeometry()
          g.setAttribute('position', attribute)
          g.setAttribute('normal', normal)
          g.setIndex(index)
          g.boundingSphere = sphere
          return g
        })
        const mesh = new THREE.Mesh(lods[0], m)
        mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        this.group.add(mesh)
        this.chunks.push({ mesh, lods, x, z })
      }
  }

  setGround({ ground, groundNormal }: Pick<Assets, 'ground' | 'groundNormal'>) {
    this.pictures.uGround.value = ground
    this.pictures.uGroundNormal.value = groundNormal
  }

  update(camera: THREE.Vector3) {
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(c.x - camera.x), Math.abs(c.z - camera.z)) - CHUNK / 2
      c.mesh.geometry = c.lods[d < 40 ? 0 : d < 110 ? 1 : d < 240 ? 2 : 3]
      c.mesh.visible = d < 520
      // After the trees and nearest first, so ground that is hidden anyway is never worked out.
      c.mesh.renderOrder = 5 + Math.max(0, d) * 0.001
    }
  }

  dispose() {
    for (const c of this.chunks) for (const g of c.lods) g.dispose()
    this.material.dispose()
  }
}
