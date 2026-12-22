import * as THREE from 'three'
import type { RouteConfig } from '../world/routes'
import { shared } from './atmosphere'
import type { GroundData } from './groundData'
import type { Quality } from './quality'

const quads = (count: number, material: THREE.ShaderMaterial, order: number) => {
  const g = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  g.setAttribute('position', quad.attributes.position)
  g.setIndex(quad.index)
  g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => Math.random()), 4))
  g.instanceCount = count
  const mesh = new THREE.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  return mesh
}

/** Rain or snow in a box around the camera. Drops that leave on one side come back on the other. */
export class Fall {
  readonly group = new THREE.Group()
  private readonly last = new THREE.Vector3(NaN, 0, 0)
  private readonly uniforms

  constructor(cfg: RouteConfig, ground: GroundData, q: Quality) {
    const snow = cfg.weather === 'snow'
    const fog = new THREE.Color().setRGB(...cfg.sky.fogColor)
    this.uniforms = {
      ...shared,
      uHeightMap: { value: ground.height },
      uFallSpeed: { value: snow ? new THREE.Vector3(1.5 * cfg.wind, -1.5, 0.7 * cfg.wind) : new THREE.Vector3(0.9 * cfg.wind, -9.5, 0.4 * cfg.wind) },
      uEyeSpeed: { value: new THREE.Vector3() },
      uTint: { value: snow ? fog.clone().lerp(new THREE.Color(1, 1, 1), 0.12).multiplyScalar(1.45) : fog.clone().multiplyScalar(1.7) },
    }
    const falling = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms, defines: snow ? { SNOW: 1 } : {},
      vertexShader: /* glsl */ `
attribute vec4 iSeed;
uniform float uTime; uniform float uWind; uniform vec3 uFallSpeed; uniform vec3 uEyeSpeed;
uniform vec3 uHeadPos; uniform vec3 uHeadDir; uniform float uHeadPower; uniform vec3 uTint;
varying vec2 vAt; varying vec4 vLook;
const vec3 BOX = vec3(24.0, 13.0, 24.0);
void main() {
  vec3 speed = uFallSpeed * (0.75 + 0.5 * iSeed.w);
  vec3 p = iSeed.xyz * BOX + speed * uTime;
#ifdef SNOW
  p.xz += vec2(sin(uTime * 1.3 + iSeed.x * 40.0), cos(uTime * 1.1 + iSeed.z * 40.0)) * 0.3 * uWind;
#endif
  p = mod(p - cameraPosition + BOX * 0.5, BOX) - BOX * 0.5;
  float d = length(p);
  vec3 seen = speed - uEyeSpeed;
  float pace = length(seen);
  vec3 along = seen / max(pace, 0.01);
  vec3 across = normalize(cross(along, p / max(d, 0.01)) + vec3(1e-4));
#ifdef SNOW
  float wide = mix(0.013, 0.036, iSeed.w * iSeed.w);
  float tall = wide + pace * 0.0045;
  float solid = 0.9;
#else
  float wide = 0.0045;
  float tall = 0.05 + pace * 0.014;
  float solid = 0.6;
#endif
  // Thinner than a pixel would flicker, so far drops get wider and fainter instead.
  float least = d * 0.0011;
  solid *= min(1.0, wide / least * 1.3);
  wide = max(wide, least);
  p += along * position.y * 2.0 * tall + across * position.x * 2.0 * wide;
  vAt = position.xy * 2.0;
  vec3 world = p + cameraPosition;
  vec3 beam = world - uHeadPos;
  float far = length(beam);
  float lit = uHeadPower * smoothstep(0.86, 0.985, dot(beam / far, uHeadDir)) / (1.0 + far * far * 0.02);
  vLook = vec4(uTint + vec3(1.0, 0.92, 0.78) * lit * 2.2, solid * smoothstep(0.7, 2.2, d) * smoothstep(12.0, 8.5, max(abs(p.x), abs(p.z))) * (1.0 + lit * 0.8));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt; varying vec4 vLook;
void main() {
#ifdef SNOW
  float a = smoothstep(1.0, 0.25, length(vAt));
#else
  float a = (1.0 - vAt.x * vAt.x) * smoothstep(1.0, 0.2, abs(vAt.y));
#endif
  gl_FragColor = vec4(vLook.rgb, min(1.0, a * vLook.a));
}`,
    })
    this.group.add(quads(Math.round(q.fall * (snow ? 1.5 : 1) * (0.12 + 0.88 * cfg.fall)), falling, 16))
    if (snow) return

    // Where drops hit the ground or the river, a little crown jumps up.
    const hits = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
attribute vec4 iSeed;
uniform float uTime; uniform sampler2D uHeightMap; uniform vec4 uCar; uniform vec4 uCarSize;
varying vec2 vAt; varying float vAge; varying float vSolid;
void main() {
  float beat = uTime * 3.2 + iSeed.w * 7.0;
  float turn = floor(beat);
  vAge = fract(beat);
  vec2 home = fract(iSeed.xy + vec2(turn * 0.7548, turn * 0.5698)) * 26.0;
  vec2 xz = mod(home - cameraPosition.xz + 13.0, 26.0) - 13.0 + cameraPosition.xz;
  float y = max(0.0, texture2D(uHeightMap, (xz + 512.5) / 1025.0).r);
  vec2 c = xz - uCar.xy;
  vec2 q = abs(vec2(c.x * uCar.w - c.y * uCar.z, c.x * uCar.z + c.y * uCar.w)) - uCarSize.xy;
  float size = (0.035 + 0.05 * iSeed.z) * (0.4 + vAge) * step(0.0, max(q.x, q.y));
  vec4 p = viewMatrix * vec4(xz.x, y + size * 0.55, xz.y, 1.0);
  vSolid = smoothstep(14.0, 6.0, -p.z) * smoothstep(0.6, 1.6, -p.z) * (1.0 - vAge);
  p.xy += position.xy * 2.0 * size;
  vAt = position.xy * 2.0;
  gl_Position = projectionMatrix * p;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vAt; varying float vAge; varying float vSolid; uniform vec3 uTint;
void main() {
  // A thin arc of thrown up water.
  float arc = abs(length(vAt * vec2(1.0, 1.4) + vec2(0.0, 1.0)) - 1.0);
  float a = smoothstep(0.28, 0.0, arc) * smoothstep(1.0, 0.7, abs(vAt.x)) * vSolid * 0.5;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uTint, a);
}`,
    })
    this.group.add(quads(Math.round(q.fall * 0.28 * cfg.fall), hits, 14))
  }

  /** The faster you go, the more the drops seem to come at you. */
  update(eye: THREE.Vector3, dt: number) {
    if (dt <= 0) return
    v.subVectors(eye, this.last).divideScalar(dt)
    this.last.copy(eye)
    // A jump to another place is not speed.
    if (v.length() < 70) this.uniforms.uEyeSpeed.value.lerp(v, Math.min(1, dt * 9))
  }

  dispose() {
    for (const m of this.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
const v = new THREE.Vector3()
