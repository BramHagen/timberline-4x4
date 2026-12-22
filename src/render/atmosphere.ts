import * as THREE from 'three'
import type { SkyConfig } from '../world/routes'

/** Values every material in the game shares: sun, fog, wind and the baked light on the ground. */
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogDensity: { value: 0.004 },
  uMist: { value: 0.5 },
  uFogColor: { value: new THREE.Color() },
  uFogSun: { value: new THREE.Color() },
  /** Per metre: slope X, slope Z, open sky, sunlight that gets through the trees. */
  uGroundMap: { value: null as THREE.Texture | null },
  /** Car position (xz) and direction (sin, cos), for the soft shade under the car. */
  uCar: { value: new THREE.Vector4(0, 0, 0, 1) },
  uCarSize: { value: new THREE.Vector4(1, 2, 0, 0) },
  /** Real shadows fade out at this distance from the shadow centre. */
  uShadowCentre: { value: new THREE.Vector3() },
  uWind: { value: 1 },
  /** How much snow lies on everything, and how hard it rains. */
  uSnow: { value: 0 },
  uRain: { value: 0 },
  /** Headlights of the car. Handled here instead of with real lamps, so switching them on costs nothing. */
  uHeadPos: { value: new THREE.Vector3() },
  uHeadDir: { value: new THREE.Vector3(0, 0, 1) },
  uHeadPower: { value: 0 },
}

/** Rings from raindrops on standing water, as a slope. */
export const RINGS = /* glsl */ `
vec2 rings(vec2 p, float t) {
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 i = floor(p), f = fract(p) - 0.5;
    float h = fract(sin(dot(i, vec2(127.1, 311.7)) + float(k) * 7.3) * 43758.5453);
    float age = fract(t * 1.4 + h);
    f -= (vec2(fract(h * 91.7 + floor(t * 1.4 + h) * 0.618), fract(h * 57.3 + floor(t * 1.4 + h) * 0.755)) - 0.5) * 0.5;
    float r = length(f);
    sum += f / max(r, 0.01) * sin((r - age * 0.45) * 60.0) * smoothstep(0.09, 0.0, abs(r - age * 0.45)) * (1.0 - age);
    p = p * 1.31 + 5.7;
  }
  return sum;
}`

let installed = false

/** Replaces the standard fog with mist that glows toward the sun and hangs low in the valley. */
export const installAtmosphere = () => {
  if (installed) return
  installed = true
  const C = THREE.ShaderChunk
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vWorld;
#endif`
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vWorld = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;
#endif`
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vWorld;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform vec3 uFogSun;
  uniform float uFogDensity;
  uniform float uMist;
  uniform float uTime;
  uniform sampler2D uGroundMap;
  uniform vec4 uCar;
  uniform vec4 uCarSize;
  uniform vec3 uShadowCentre;
  uniform vec3 uHeadPos;
  uniform vec3 uHeadDir;
  uniform float uHeadPower;
  uniform float uSnow;
  uniform float uRain;
  const vec3 SNOW = vec3(0.79, 0.84, 0.91);

  // Snow lies on what faces the sky. \`grain\` from 0 to 1 gives it a ragged edge.
  vec3 snowed(vec3 color, float up, float grain) { return uSnow > 0.0 ? mix(color, SNOW, uSnow * smoothstep(0.42, 0.72, up + (grain - 0.5) * 0.5)) : color; }

  vec3 headlight(vec3 world, out vec3 toLamp) {
    toLamp = uHeadPos - world;
    float d = length(toLamp);
    toLamp /= d;
    float ahead = dot(-toLamp, uHeadDir);
    if (ahead < 0.3) return vec3(0.0);
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uHeadDir));
    float x = dot(-toLamp, side);
    float y = dot(-toLamp, cross(uHeadDir, side));
    float beam = exp(-(pow(abs(x) - 0.09, 2.0) * 26.0 + y * y * 60.0)) + 0.30 * exp(-(x * x * 4.0 + y * y * 14.0));
    return vec3(1.0, 0.92, 0.78) * uHeadPower * 42.0 * beam / (1.0 + d * d * 0.02) * smoothstep(0.3, 0.55, ahead) * smoothstep(0.0, 1.5, d);
  }

  vec4 groundLight(vec2 xz) { return texture2D(uGroundMap, (xz + 512.5) / 1025.0); }

  vec4 fogAt(vec3 world) {
    vec3 d = world - cameraPosition;
    float len = max(length(d), 0.001);
    vec3 dir = d / len;
    // Mist that gets thinner with height, summed along the view ray.
    const float k = 0.09;
    float h = clamp(d.y * k, -30.0, 30.0);
    float slab = abs(h) < 0.001 ? 1.0 : (1.0 - exp(-h)) / h;
    float low = uMist * 0.012 * exp(-max(cameraPosition.y - 1.0, 0.0) * k) * slab * len;
    float far = len * uFogDensity;
    float amount = 1.0 - exp(-(far * min(1.0, 0.35 + len * 0.004) + low));
    float s = max(dot(dir, uSunDir), 0.0);
    float glow = pow(s, 5.0) * 0.6 + pow(s, 28.0) * 0.7;
    return vec4(mix(uFogColor, uFogSun, min(glow, 1.0) * 0.8) * (1.0 + glow * 0.35), amount);
  }
#endif`
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  { vec4 mist = fogAt(vWorld); gl_FragColor.rgb = mix(gl_FragColor.rgb, mist.rgb, mist.a); }
#endif`

  // Materials with GROUND_LIT also use the light that was baked under the trees:
  // open sky for the ambient light, and tree shade where the real shadows stop.
  const begin = C.lights_fragment_begin
  const key = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'
  const at = begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 )')
  const call = begin.indexOf(key, at)
  if (at < 0 || call < 0) throw new Error('three.js changed its light shader; update atmosphere.ts')
  C.lights_fragment_begin =
    begin.slice(0, call) +
    /* glsl */ `
		#ifdef GROUND_LIT
			directLight.color *= mix(1.0, bakedSun, smoothstep(SHADOW_RADIUS * 0.72, SHADOW_RADIUS * 0.96, distance(vWorld.xz, uShadowCentre.xz)));
		#endif
		` +
    begin.slice(call)
  const after = C.lights_fragment_begin
  const spot = after.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )')
  if (spot < 0) throw new Error('three.js changed its light shader; update atmosphere.ts')
  C.lights_fragment_begin =
    after.slice(0, spot) +
    /* glsl */ `
#if defined( USE_FOG ) && defined( RE_Direct )
  if (uHeadPower > 0.0) {
    vec3 toLamp;
    directLight.color = headlight(vWorld, toLamp);
    directLight.direction = normalize((viewMatrix * vec4(toLamp, 0.0)).xyz);
    directLight.visible = true;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif
` +
    after.slice(spot)
  C.lights_fragment_begin =
    /* glsl */ `
#ifdef GROUND_LIT
  vec4 baked = groundLight(vWorld.xz);
  float bakedSun = baked.a;
#endif
` + C.lights_fragment_begin
  C.aomap_fragment += /* glsl */ `
#ifdef GROUND_LIT
  {
    float open = mix(baked.b, 1.0, clamp((vWorld.y - uShadowCentre.y) * 0.06, 0.0, 0.5));
    #ifdef CAR_SHADE
      // Soft shade under the car: a box with blurred edges.
      vec2 c = vWorld.xz - uCar.xy;
      vec2 q = abs(vec2(c.x * uCar.w - c.y * uCar.z, c.x * uCar.z + c.y * uCar.w)) - uCarSize.xy;
      float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      open *= mix(0.16, 1.0, smoothstep(-0.55, 0.5, box + uCarSize.z));
    #endif
    reflectedLight.indirectDiffuse *= open;
    reflectedLight.indirectSpecular *= open;
  }
#endif`

  THREE.Material.prototype.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
  }
}

/** Adds shader edits to a material, on top of the shared values. */
export const patch = (
  material: THREE.Material,
  key: string,
  edit: (shader: THREE.WebGLProgramParametersWithUniforms) => void,
) => {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
    edit(shader)
  }
  material.customProgramCacheKey = () => key
}

export const define = (material: THREE.Material, defines: Record<string, string | number>) => {
  material.defines = { ...material.defines, ...defines }
}

/** Finds the sun in the sky picture, so light and shadows match what you see. */
const findSun = (pixels: Uint8ClampedArray, w: number, h: number): THREE.Vector3 => {
  let best = -1
  let bx = 0
  let by = 0
  let weight = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      best = Math.max(best, pixels[i] + pixels[i + 1] + pixels[i + 2])
    }
  let first = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] < best - 3) continue
      if (first < 0) first = x
      if (Math.abs(x - first) > w / 8) continue
      bx += x
      by += y
      weight++
    }
  const az = ((bx / weight + 0.5) / w) * Math.PI * 2
  // The picture runs from straight up to 6 degrees below the horizon.
  const el = ((90 - ((by / weight + 0.5) / h) * 96) * Math.PI) / 180
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
}

const skyShader = {
  vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`,
  fragmentShader: /* glsl */ `
varying vec3 vDir;
uniform sampler2D uSky;
uniform float uLevel;
uniform vec3 uFogColor;
uniform vec3 uFogSun;
uniform vec3 uSunDir;
uniform float uFogDensity;
uniform float uForest;
uniform float uSnow;
uniform vec3 uSunGlow;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, d.z) / 6.2831853;
  float el = asin(clamp(d.y, -1.0, 1.0)) * 57.29578;
  vec2 uv = vec2(fract(az), clamp((el + 6.0) / 96.0, 0.002, 0.998));
  // No mipmaps here: the seam where the angle wraps around would show.
  vec3 c = pow(textureLod(uSky, uv, 0.0).rgb, vec3(2.2));
  c = min(c / (1.004 - c), vec3(28.0)) * uLevel;
  float s = max(dot(d, uSunDir), 0.0);
  float glow = pow(s, 5.0) * 0.6 + pow(s, 28.0) * 0.7;
  vec3 haze = mix(uFogColor, uFogSun, min(glow, 1.0)) * (1.0 + glow * 0.9);
  c = mix(c, haze, exp(-max(el, 0.0) * 0.10 / (0.4 + uFogDensity * 130.0)) * 0.96);
  c += uSunGlow * (pow(s, 900.0) * 6.0 + pow(s, 90.0) * 0.35);
  if (uForest > 0.5) {
    // For reflections: a dark line of trees around you and the forest floor below.
    float a = az * 90.0;
    float i = floor(a);
    float line = mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, fract(a))) * 14.0 + 15.0;
    float tree = smoothstep(line + 3.0, line - 5.0, el);
    vec3 forest = mix(mix(vec3(0.030, 0.042, 0.022), haze * 0.42, uSnow), haze * 0.30, smoothstep(-2.0, 18.0, el) * 0.5);
    c = mix(c, forest, tree * 0.93);
    // Snow on the ground throws light back up, against the sides and the belly of the car.
    c = mix(c, mix(vec3(0.050, 0.044, 0.030) * (0.6 + 0.8 * uLevel), uFogColor * 0.75, uSnow), smoothstep(0.0, -10.0, el));
  }
  gl_FragColor = vec4(c, 1.0);
}`,
}

export class Sky {
  readonly dome: THREE.Mesh
  readonly sun = new THREE.DirectionalLight(0xffffff, 4)
  environment: THREE.Texture | null = null
  private target: THREE.WebGLRenderTarget | null = null
  private readonly material: THREE.ShaderMaterial

  constructor(private readonly scene: THREE.Scene) {
    this.material = new THREE.ShaderMaterial({
      ...skyShader,
      uniforms: { ...shared, uSky: { value: null }, uLevel: { value: 1 }, uForest: { value: 0 }, uSunGlow: { value: new THREE.Color() } },
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = 10
    scene.add(this.dome, this.sun, this.sun.target)
    // Colour and strength come from the shared fog values; this only switches fog on in the materials.
    scene.fog = new THREE.FogExp2(0x000000, 0.001)
  }

  apply(renderer: THREE.WebGLRenderer, cfg: SkyConfig, picture: THREE.Texture) {
    const image = picture.image as ImageBitmap
    const w = 512
    const h = 128
    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    // The bitmap is stored upside down for WebGL; turn it back to read it.
    ctx.translate(0, h)
    ctx.scale(1, -1)
    ctx.drawImage(image, 0, 0, w, h)
    const dir = findSun(ctx.getImageData(0, 0, w, h).data, w, h)
    const el = Math.max(Math.asin(dir.y), (cfg.minElevation * Math.PI) / 180)
    const az = Math.atan2(dir.x, dir.z)
    shared.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
    shared.uFogColor.value.setRGB(...cfg.fogColor)
    shared.uFogSun.value.setRGB(...cfg.fogSun)
    shared.uFogDensity.value = cfg.fogDensity
    shared.uMist.value = cfg.mist

    picture.wrapS = THREE.RepeatWrapping
    picture.generateMipmaps = false
    picture.minFilter = THREE.LinearFilter
    const u = this.material.uniforms
    u.uSky.value = picture
    u.uLevel.value = cfg.level ?? (cfg.night > 0 ? 0.42 : 1)
    u.uSunGlow.value.setRGB(...cfg.sunColor).multiplyScalar(cfg.overcast ? 0 : cfg.night > 0 ? 0.12 : 1)

    this.sun.color.setRGB(...cfg.sunColor)
    this.sun.intensity = cfg.sunIntensity

    // Light from the whole sky, including the trees around you.
    const pmrem = new THREE.PMREMGenerator(renderer)
    const box = new THREE.Scene()
    u.uForest.value = 1
    box.add(this.dome)
    this.target?.dispose()
    this.target = pmrem.fromScene(box, 0, 0.1, 10)
    u.uForest.value = 0
    this.scene.add(this.dome)
    this.scene.environment = this.environment = this.target.texture
    this.scene.environmentIntensity = cfg.ambient
    pmrem.dispose()
  }
}
