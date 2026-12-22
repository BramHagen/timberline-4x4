import * as THREE from 'three'
import { HALF, WATER_LEVEL, type World } from '../world/worldgen'
import { define, patch } from './atmosphere'
import type { GroundData } from './groundData'

/** The river and the lake: see-through at the edge, dark in the middle, with moving ripples. */
export class Water {
  readonly mesh: THREE.Mesh
  private readonly material: THREE.MeshStandardMaterial

  constructor(world: World, ground: GroundData, shadowRadius: number) {
    const step = 4
    const columns = 9
    const pos: number[] = []
    const index: number[] = []
    let row = 0
    for (let x = -HALF; x <= HALF; x += step, row++) {
      const mid = world.river.z(x)
      const half = world.river.halfWidth(x) + 9
      for (let c = 0; c < columns; c++) pos.push(x, WATER_LEVEL, mid + ((c / (columns - 1)) * 2 - 1) * half)
      if (row > 0)
        for (let c = 0; c < columns - 1; c++) {
          const a = (row - 1) * columns + c
          index.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns)
        }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    g.setIndex(index)

    const m = (this.material = new THREE.MeshStandardMaterial({ color: 0x10140c, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false }))
    define(m, { GROUND_LIT: 1, SHADOW_RADIUS: shadowRadius.toFixed(1) })
    patch(m, 'water', (shader) => {
      shader.uniforms.uHeightMap = { value: ground.height }
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
uniform sampler2D uHeightMap;
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0; }
float gn(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(dot(h22(i), f), dot(h22(i + vec2(1, 0)), f - vec2(1, 0)), u.x), mix(dot(h22(i + vec2(0, 1)), f - vec2(0, 1)), dot(h22(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
}
float ripples(vec2 p, float t) { return gn(p * vec2(1.1, 1.9) - vec2(t * 0.9, 0.0)) * 0.6 + gn(p * vec2(2.7, 3.6) - vec2(t * 1.7, t * 0.2)) * 0.28 + gn(p * 7.0 - vec2(t * 2.3, -t * 0.3)) * 0.1; }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
float depth = -texture2D(uHeightMap, (vWorld.xz + 512.5) / 1025.0).r;
if (depth < -0.12) discard;
float e = 0.06;
float r0 = ripples(vWorld.xz, uTime);
vec2 slope = vec2(ripples(vWorld.xz + vec2(e, 0.0), uTime) - r0, ripples(vWorld.xz + vec2(0.0, e), uTime) - r0) / e;
float calm = mix(0.075, 0.03, smoothstep(20.0, 120.0, length(vViewPosition)));
float foam = smoothstep(0.10, 0.0, depth + r0 * 0.09) * smoothstep(0.2, 0.55, gn(vWorld.xz * 5.0 - vec2(uTime * 1.2, 0.0)) + 0.5);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.47, 0.44), foam * 0.6);
diffuseColor.a = clamp(1.0 - exp(-max(depth, 0.0) * 2.6) + foam * 0.35, 0.0, 0.97) * smoothstep(-0.03, 0.06, depth);`,
        )
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x * calm * 2.2, 1.0, -slope.y * calm * 2.2)), 0.0)).xyz);')
        // Seen at a low angle water is a mirror, however clear it is.
        .replace(
          '#include <opaque_fragment>',
          `float glance = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 4.0);
diffuseColor.a = max(diffuseColor.a, glance * 0.9 * smoothstep(0.0, 0.1, depth));
#include <opaque_fragment>`,
        )
    })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.receiveShadow = true
    this.mesh.renderOrder = 5
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
