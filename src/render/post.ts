import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import type { Quality } from './quality'

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }'

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }))

const LEVELS = 5

const meshOf = (quad: FullScreenQuad) => (quad as unknown as { _mesh: THREE.Mesh })._mesh

const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide }

/** three.js picks the materials for shadows while it draws them. This makes the same choice in advance. */
const shadowPrograms = (r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => {
  const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
  const made = new Map<THREE.Material, THREE.MeshDepthMaterial>()
  const plain = new THREE.MeshDepthMaterial()
  const twin = (from: THREE.Material, own: THREE.Material | undefined) => {
    const m = from as THREE.MeshStandardMaterial
    const found = (own as THREE.MeshDepthMaterial | undefined) ?? made.get(m) ?? plain.clone()
    if (!own) made.set(m, found)
    found.side = m.shadowSide ?? SHADOW_SIDE[m.side]
    found.map = m.map ?? null
    found.alphaMap = m.alphaMap ?? null
    found.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest
    return found
  }
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    swapped.push([mesh, mesh.material])
    if (mesh.castShadow) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => twin(m, mesh.customDepthMaterial)) : twin(mesh.material, mesh.customDepthMaterial)
    else mesh.material = plain
  })
  const { fog } = scene
  scene.fog = null
  const ready = r.compileAsync(scene, camera)
  scene.fog = fog
  for (const [mesh, material] of swapped) mesh.material = material
  // The programs stay alive as long as a material uses them, so let go only after the first picture.
  return { ready, release: () => [plain, ...made.values()].forEach((m) => m.dispose()) }
}

/** Turns the raw rendering into the final picture: sun rays, glow, film colours and sharpening. */
export class Post {
  private scene!: THREE.WebGLRenderTarget
  private raysA!: THREE.WebGLRenderTarget
  private raysB!: THREE.WebGLRenderTarget
  private glow: THREE.WebGLRenderTarget[] = []
  private w = 0
  private h = 0
  exposure = 1
  /** False when clouds hide the sun, so there are no rays. */
  sunny = true
  /** 0 to 1: drains colour, used when the car is wrecked or the game is paused. */
  fade = 0

  private readonly mask = pass(
    /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tDepth; uniform vec2 uSun; uniform float uAspect;
void main() {
  float sky = step(0.99999, texture2D(tDepth, vUv).r);
  vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
  float near = exp(-dot(d, d) * 8.0);
  gl_FragColor = vec4(min(texture2D(tScene, vUv).rgb, vec3(6.0)) * sky * near, 1.0);
}`,
    { tScene: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } },
  )
  private readonly blur = pass(
    /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uSun; uniform float uStep;
void main() {
  vec2 d = (uSun - vUv) * uStep;
  vec3 c = vec3(0.0); float w = 1.0, sum = 0.0;
  vec2 p = vUv + d * (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5) * 0.9;
  for (int i = 0; i < 14; i++) { c += texture2D(tMap, p).rgb * w; sum += w; w *= 0.95; p += d; }
  gl_FragColor = vec4(c / sum, 1.0);
}`,
    { tMap: { value: null }, uSun: { value: new THREE.Vector2() }, uStep: { value: 0.1 } },
  )
  private readonly down = pass(
    /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst;
vec3 get(vec2 o) { vec3 c = texture2D(tMap, vUv + o * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
void main() {
  vec3 c = get(vec2(0.0)) * 0.25 + (get(vec2(-1, -1)) + get(vec2(1, -1)) + get(vec2(-1, 1)) + get(vec2(1, 1))) * 0.125
    + (get(vec2(-2, 0)) + get(vec2(2, 0)) + get(vec2(0, -2)) + get(vec2(0, 2))) * 0.0625;
  gl_FragColor = vec4(min(c, vec3(24.0)), 1.0);
}`,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
  )
  private readonly up = pass(
    /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb * 0.25;
  c += (texture2D(tMap, vUv + uTexel * vec2(1, 0)).rgb + texture2D(tMap, vUv - uTexel * vec2(1, 0)).rgb + texture2D(tMap, vUv + uTexel * vec2(0, 1)).rgb + texture2D(tMap, vUv - uTexel * vec2(0, 1)).rgb) * 0.125;
  c += (texture2D(tMap, vUv + uTexel).rgb + texture2D(tMap, vUv - uTexel).rgb + texture2D(tMap, vUv + uTexel * vec2(1, -1)).rgb + texture2D(tMap, vUv + uTexel * vec2(-1, 1)).rgb) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true },
  )
  private readonly final = pass(
    /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tGlow; uniform sampler2D tRays;
uniform vec2 uTexel; uniform float uTime; uniform float uFade; uniform float uRays; uniform float uSmooth; uniform float uSpeed;
#include <tonemapping_pars_fragment>
vec3 film(vec3 c) {
  c = AgXToneMapping(c);
  // A little more punch than plain AgX: deeper shadows, richer greens.
  c = pow(max(c, vec3(0.0)), vec3(1.24)) * 1.17;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(l), c, 1.24), vec3(0.0));
}
vec3 at(vec2 uv) { return film(texture2D(tScene, uv).rgb); }
float luma(vec3 c) { return dot(sqrt(c), vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 c = at(vUv);
  vec3 n = at(vUv + vec2(0.0, uTexel.y)), s = at(vUv - vec2(0.0, uTexel.y)), e = at(vUv + vec2(uTexel.x, 0.0)), w = at(vUv - vec2(uTexel.x, 0.0));
  if (uSmooth > 0.5) {
    // Without multisampling: blur along edges, a small version of FXAA.
    float ln = luma(n), ls = luma(s), le = luma(e), lw = luma(w), lc = luma(c);
    float range = max(max(max(ln, ls), max(le, lw)), lc) - min(min(min(ln, ls), min(le, lw)), lc);
    if (range > 0.09) {
      vec2 dir = vec2(-(ln - ls), le - lw);
      dir = dir / (min(abs(dir.x), abs(dir.y)) + 0.05);
      dir = clamp(dir, -4.0, 4.0) * uTexel;
      c = mix(c, 0.5 * (at(vUv + dir * 0.17) + at(vUv - dir * 0.17)), 0.85);
    }
  } else {
    // With multisampling the edges are smooth, so sharpen the texture detail.
    vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
    c = clamp(c + (c * 4.0 - n - s - e - w) * 0.16, lo, hi);
  }
  vec3 light = texture2D(tGlow, vUv).rgb * 0.05 + texture2D(tRays, vUv).rgb * uRays;
  // Added after the tone curve as a screen blend: it lifts the haze and never burns out.
  c = 1.0 - (1.0 - min(c, vec3(1.0))) * exp(-light * toneMappingExposure);
  vec2 q = vUv - 0.5;
  c *= 1.0 - smoothstep(0.32, 0.95, length(q * vec2(1.05, 1.0))) * (0.42 + uSpeed * 0.18);
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))) * 0.62, uFade * 0.75);
  c = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float grain = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(c + (grain - 0.5) * 0.016, 1.0);
}`,
    {
      tScene: { value: null }, tGlow: { value: null }, tRays: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uFade: { value: 0 }, uRays: { value: 0 }, uSmooth: { value: 0 }, uSpeed: { value: 0 }, toneMappingExposure: { value: 1 },
    },
  )

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private q: Quality,
  ) {}

  setQuality(q: Quality) {
    this.q = q
    this.w = 0
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return
    this.release()
    this.w = w
    this.h = h
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture, generateMipmaps: false })
    const small = (d: number) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d)), { type: THREE.HalfFloatType, depthBuffer: false })
    this.raysA = small(4)
    this.raysB = small(4)
    this.glow = Array.from({ length: LEVELS }, (_, i) => small(2 ** (i + 1)))
  }

  private release() {
    if (!this.scene) return
    this.scene.depthTexture?.dispose()
    for (const t of [this.scene, this.raysA, this.raysB, ...this.glow]) t.dispose()
  }

  private run(quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null, set: Record<string, unknown>) {
    const u = (quad.material as THREE.ShaderMaterial).uniforms
    for (const k in set) u[k].value = set[k]
    this.renderer.setRenderTarget(target)
    quad.render(this.renderer)
  }

  /** Prepares every program the picture needs, all at the same time. Resolves when drawing will not have to wait. */
  async prepare(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer: r } = this
    const old = r.getRenderTarget()
    // A program made for the screen does not fit a render target, so aim at the place where it will be used.
    r.setRenderTarget(this.scene)
    const waits = [r.compileAsync(scene, camera)]
    const shades = shadowPrograms(r, scene, camera)
    waits.push(shades.ready)
    const passes = this.q.rays ? [this.mask, this.blur, this.down, this.up] : [this.down, this.up]
    for (const quad of passes) waits.push(r.compileAsync(meshOf(quad), camera))
    r.setRenderTarget(null)
    waits.push(r.compileAsync(meshOf(this.final), camera))
    r.setRenderTarget(old)
    await Promise.all(waits)
    return shades.release
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, time: number, speed: number) {
    const { renderer: r, q } = this
    r.setRenderTarget(this.scene)
    r.render(scene, camera)
    const auto = r.autoClear
    r.autoClear = false

    // Sun rays, only while the sun is somewhere in front of you.
    let rays = 0
    if (q.rays && this.sunny) {
      p.copy(camera.position).addScaledVector(sun, 1000).project(camera)
      const facing = camera.getWorldDirection(d).dot(sun)
      rays = Math.max(0, Math.min(1, (facing - 0.1) * 2.0)) * 0.11
      if (rays > 0) {
        const at = new THREE.Vector2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5)
        this.run(this.mask, this.raysA, { tScene: this.scene.texture, tDepth: this.scene.depthTexture, uSun: at, uAspect: this.w / this.h })
        this.run(this.blur, this.raysB, { tMap: this.raysA.texture, uSun: at, uStep: 0.062 })
        this.run(this.blur, this.raysA, { tMap: this.raysB.texture, uSun: at, uStep: 0.0075 })
      }
    }
    let from: THREE.WebGLRenderTarget = this.scene
    this.glow.forEach((t, i) => {
      this.run(this.down, t, { tMap: from.texture, uTexel: new THREE.Vector2(1 / from.width, 1 / from.height), uFirst: i === 0 ? 1 : 0 })
      from = t
    })
    for (let i = LEVELS - 1; i > 0; i--)
      this.run(this.up, this.glow[i - 1], { tMap: this.glow[i].texture, uTexel: new THREE.Vector2(1 / this.glow[i].width, 1 / this.glow[i].height) })

    this.run(this.final, null, {
      tScene: this.scene.texture, tGlow: this.glow[0].texture, tRays: this.raysA.texture, uTexel: new THREE.Vector2(1 / this.w, 1 / this.h),
      uTime: time % 10, uFade: this.fade, uRays: rays, uSmooth: q.msaa > 0 ? 0 : 1, uSpeed: speed, toneMappingExposure: this.exposure,
    })
    r.autoClear = auto
  }
}
const p = new THREE.Vector3()
const d = new THREE.Vector3()
