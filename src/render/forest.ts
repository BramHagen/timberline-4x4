import * as THREE from 'three'
import { F, type World } from '../world/worldgen'
import type { Assets } from './assets'
import { patch } from './atmosphere'
import type { Quality } from './quality'
import { Batch, Grid, instanced, INSTANCE_VERTEX, shadowMaterial } from './scatter'
import { buildTrees, type TreeModel } from './treeGeometry'

const VIEWS = 8

/** Leaf colour per tree: every tree its own shade, broadleaf ones may turn yellow and orange. */
const LEAF_COLOR = (autumn: number) => /* glsl */ `
{
  float tint = vLook.x;
  vec3 tone = mix(vec3(0.78, 0.92, 0.80), vec3(1.22, 1.12, 0.86), tint);
  if (vLook.z > 2.5) {
    float turn = smoothstep(${(1 - autumn).toFixed(2)}, ${(1.12 - autumn).toFixed(2)}, tint + 0.04);
    tone = mix(vec3(0.82, 1.02, 0.62) * (0.8 + tint * 0.4), mix(vec3(1.7, 1.0, 0.32), vec3(1.75, 0.62, 0.24), fract(tint * 7.3)), turn);
  } else if (vLook.z > 1.5) tone *= vec3(1.12, 1.16, 0.96);
  diffuseColor.rgb *= tone * 1.25;
}`

/** How much snow a bit of a branch carries: more on top of the tree and on the outside, in clumps. */
const SNOW_LOAD = /* glsl */ `
float snowLoad(float up, float shade, float leaf, vec2 uv) {
  float clump = sin(uv.x * 43.0 + sin(uv.y * 31.0) * 1.7) * sin(uv.y * 53.0 + sin(uv.x * 37.0) * 1.9) * 0.5 + 0.5;
  return smoothstep(0.30, 0.72, up * 0.42 + shade * 0.34 + clump * 0.26 + leaf * 0.5 - 0.16);
}`

/** Takes pictures of a tree from eight sides, for the thousands that stand far away. */
const photographTrees = (renderer: THREE.WebGLRenderer, models: TreeModel[], assets: Assets, snow: number): THREE.WebGLRenderTarget => {
  const w = 128
  const h = 256
  const target = new THREE.WebGLRenderTarget(w * VIEWS, h * models.length, {
    colorSpace: THREE.NoColorSpace,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    samples: 4,
  })
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera()
  // Plain colour times the shade in the vertex colours, stored as a square root to keep dark tones smooth.
  const flat = (map: THREE.Texture, cut: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uSnow: { value: cut ? snow : 0 } },
      vertexColors: true,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying float vShade; varying float vUp; void main() { vUv = uv; vShade = color.r; vUp = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float uSnow; varying vec2 vUv; varying float vShade; varying float vUp; ${SNOW_LOAD} void main() { vec4 c = texture2D(map, vUv); ${cut ? 'if (c.a < 0.35) discard;' : ''} vec3 leaf = c.rgb * vShade; leaf = mix(leaf, vec3(0.79, 0.84, 0.91) * (0.55 + 0.45 * vShade), uSnow * snowLoad(normalize(vec3(0.0, vUp, 0.0) + 1e-5).y * abs(vUp), vShade, c.g, vUv)); gl_FragColor = vec4(sqrt(leaf), 1.0); }`,
    })
  const leaf = flat(assets.boughs, true)
  const barks = assets.bark.map((b) => flat(b, false))
  const old = renderer.getRenderTarget()
  const oldClear = renderer.getClearColor(new THREE.Color())
  const oldAlpha = renderer.getClearAlpha()
  // Dark green behind the cut-out keeps the edges from turning black.
  renderer.setClearColor(new THREE.Color(0.2, 0.24, 0.14), 0)
  renderer.setRenderTarget(target)
  renderer.clear()
  renderer.autoClear = false
  models.forEach((m, row) => {
    const tree = new THREE.Group()
    tree.add(new THREE.Mesh(m.near.leaves, leaf), new THREE.Mesh(m.near.wood, barks[m.bark]))
    scene.add(tree)
    camera.left = -m.radius
    camera.right = m.radius
    camera.bottom = 0
    camera.top = m.height
    camera.near = 0.1
    camera.far = 60
    camera.updateProjectionMatrix()
    for (let v = 0; v < VIEWS; v++) {
      const a = (v / VIEWS) * Math.PI * 2
      camera.position.set(Math.sin(a) * 30, 0, Math.cos(a) * 30)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      target.viewport.set(v * w, row * h, w, h)
      target.scissor.set(v * w, row * h, w, h)
      target.scissorTest = true
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    }
    scene.remove(tree)
  })
  target.viewport.set(0, 0, w * VIEWS, h * models.length)
  target.scissorTest = false
  renderer.setRenderTarget(old)
  renderer.autoClear = true
  renderer.setClearColor(oldClear, oldAlpha)
  leaf.dispose()
  barks.forEach((b) => b.dispose())
  return target
}

export class Forest {
  readonly group = new THREE.Group()
  private readonly grid: Grid
  private readonly kinds: { near: Batch[]; mid: Batch[]; shade: Batch[] }[] = []
  private readonly far: Batch
  private readonly photos: THREE.WebGLRenderTarget
  private readonly lastEye = new THREE.Vector3(1e9, 0, 0)
  private readonly lastDir = new THREE.Vector3()
  private readonly materials: THREE.Material[] = []

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly world: World,
    assets: Assets,
    private readonly q: Quality,
  ) {
    const models = buildTrees()
    this.grid = new Grid(world.trees, 18)
    this.photos = photographTrees(renderer, models, assets, world.cfg.snow)
    const color = LEAF_COLOR(world.cfg.autumn)
    // The next version appears completely before the old one goes, so there are never holes in a tree.
    const midIn: [number, number] = [q.treeNear - 5, q.treeNear - 1]
    const nearOut: [number, number] = [q.treeNear - 1, q.treeNear + 3]
    const farIn: [number, number] = [q.treeMid - 12, q.treeMid - 4]
    const midOut: [number, number] = [q.treeMid - 4, q.treeMid + 4]

    const leaf = (key: string, fade: Partial<{ fadeIn: [number, number]; fadeOut: [number, number] }>, clearView: boolean) => {
      const m = new THREE.MeshLambertMaterial({ map: assets.boughs, side: THREE.DoubleSide, alphaTest: 0.42, vertexColors: true, alphaToCoverage: q.msaa > 0 })
      instanced(m, `leaf-${key}-${world.cfg.id}-${q.treeNear}`, {
        wind: true, thin: true, cutout: true, clearView, ...fade,
        pars: SNOW_LOAD,
        color: `
float load = uSnow > 0.0 ? uSnow * snowLoad(dot(normalize(vNormal), viewMatrix[1].xyz), vColor.r, diffuseColor.g, vMapUv) : 0.0;
diffuseColor.rgb *= vColor.r;
${color}
diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * (0.55 + 0.45 * vColor.r), load);`,
      })
      // The crown decides how a leaf is lit, whichever side you see.
      const before = m.onBeforeCompile
      m.onBeforeCompile = (s, r) => {
        before(s, r)
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      }
      this.materials.push(m)
      return m
    }
    const bark = (key: string, i: number, fade: Partial<{ fadeIn: [number, number]; fadeOut: [number, number] }>, clearView: boolean) => {
      const m = new THREE.MeshLambertMaterial({ map: assets.bark[i], vertexColors: true, normalMap: clearView ? assets.barkNormal[i] : null })
      instanced(m, `bark-${key}-${i}-${q.treeNear}`, {
        clearView, ...fade,
        // A snowstorm sticks to the side of the trunk that faces the wind.
        color: `diffuseColor.rgb *= vColor.r * mix(vec3(0.85, 0.82, 0.8), vec3(1.25, 1.12, 1.0), vLook.x) * (1.0 - uRain * 0.35);
diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * vColor.r, uSnow * 0.75 * smoothstep(0.5, 0.95, dot(normalize(vNormal), normalize((viewMatrix * vec4(-1.0, 0.25, -0.45, 0.0)).xyz)) + (diffuseColor.g - 0.1) * 0.8));`,
      })
      this.materials.push(m)
      return m
    }
    const leafNear = leaf('near', { fadeOut: nearOut }, true)
    const leafMid = leaf('mid', { fadeIn: midIn, fadeOut: midOut }, false)
    const leafShade = shadowMaterial(assets.boughs, 0.4)
    const woodShade = shadowMaterial(null, 0)
    this.materials.push(leafShade, woodShade)

    for (const m of models) {
      const nearLeaves = new Batch(m.near.leaves, leafNear, 260)
      const nearWood = new Batch(m.near.wood, bark('near', m.bark, { fadeOut: nearOut }, true), 260, nearLeaves)
      const midLeaves = new Batch(m.mid.leaves, leafMid, 1100)
      const midWood = new Batch(m.mid.wood, bark('mid', m.bark, { fadeIn: midIn, fadeOut: midOut }, false), 1100, midLeaves)
      for (const b of [nearLeaves, nearWood, midLeaves, midWood]) b.mesh.receiveShadow = true

      // Shadows come from trees all around, also those behind you. These copies only exist in the shadow pass.
      const shadeLeaves = new Batch(m.mid.leaves, leafMid, 700)
      const shadeWood = new Batch(m.mid.wood, leafMid, 700, shadeLeaves)
      shadeLeaves.mesh.customDepthMaterial = leafShade
      shadeWood.mesh.customDepthMaterial = woodShade
      for (const b of [shadeLeaves, shadeWood]) {
        b.mesh.castShadow = true
        b.mesh.onBeforeShadow = () => void (b.mesh.geometry.instanceCount = b.count)
        b.mesh.onBeforeRender = () => void (b.mesh.geometry.instanceCount = 0)
      }
      this.kinds.push({ near: [nearLeaves, nearWood], mid: [midLeaves, midWood], shade: [shadeLeaves, shadeWood] })
      this.group.add(...[nearLeaves, nearWood, midLeaves, midWood, shadeLeaves, shadeWood].map((b) => b.mesh))
    }

    this.far = new Batch(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.farMaterial(models, color, farIn), 24000)
    this.group.add(this.far.mesh)
  }

  /** Flat pictures that turn toward you, lit as if they were round. */
  private farMaterial(models: TreeModel[], color: string, band: [number, number]) {
    const m = new THREE.MeshLambertMaterial({ map: this.photos.texture, alphaTest: 0.38, alphaToCoverage: this.q.msaa > 0 })
    const sizes = models.map((k) => `vec2(${k.radius.toFixed(3)}, ${k.height.toFixed(3)})`).join(', ')
    patch(m, `far-${this.world.cfg.id}-${this.q.treeMid}`, (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${INSTANCE_VERTEX}\nvarying vec2 vFar;\nconst vec2 SIZES[4] = vec2[4](${sizes});`)
        .replace('#include <uv_vertex>', '')
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
vec2 toEye = normalize(cameraPosition.xz - iPlace.xz);
vec3 farRight = vec3(toEye.y, 0.0, -toEye.x);
// The four corners get normals that point outward, like a cone.
vec3 objectNormal = normalize(farRight * position.x * 1.7 + vec3(toEye.x, 0.0, toEye.y) * 0.75 + vec3(0.0, 0.25 + position.y * 0.55, 0.0));`,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
int kind = int(iLook.z + 0.5);
vec2 box = SIZES[kind];
vec3 transformed = iPlace.xyz + (farRight * position.x * 2.0 * box.x + vec3(0.0, position.y * box.y, 0.0)) * iPlace.w;
transformed += windAt(iPlace.xyz, position.y * box.y * iPlace.w, 0.0);
float turn = (atan(toEye.x, toEye.y) - iLook.x) / 6.2831853;
float view = mod(floor(turn * ${VIEWS}.0 + 0.5), ${VIEWS}.0);
vMapUv = vec2((view + clamp(position.x + 0.5, 0.01, 0.99)) / ${VIEWS}.0, (float(kind) + clamp(position.y, 0.004, 0.996)) / 4.0);
vFar = position.xy;
vLook = vec3(iLook.y, distance(iPlace.xz, cameraPosition.xz), iLook.z);`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLook;\nvarying vec2 vFar;')
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
if (dither > smoothstep(${band[0].toFixed(1)}, ${band[1].toFixed(1)}, vLook.y)) discard;
vec4 photo = texture2D(map, vMapUv);
{
  vec2 texel = vMapUv * vec2(textureSize(map, 0));
  vec2 ddx = dFdx(texel), ddy = dFdy(texel);
  float lod = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
  photo.a *= 1.0 + lod * 0.35;
}
diffuseColor = vec4(photo.rgb * photo.rgb, photo.a);
vec3 plain = diffuseColor.rgb;
{ ${color} }
// The photo already has the snow in it. Snow is bluish and bright, needles never are.
diffuseColor.rgb = mix(diffuseColor.rgb, plain, uSnow > 0.0 ? smoothstep(0.10, 0.34, plain.b) : 0.0);
// Lower parts of the forest stand in each other's shade.
diffuseColor.rgb *= 0.42 + 0.58 * smoothstep(0.05, 0.85, vFar.y);`,
        )
    })
    this.materials.push(m)
    return m
  }

  /** Picks which trees to draw, and how detailed. Cheap enough to run whenever the view changes a little. */
  update(camera: THREE.PerspectiveCamera, frustum: THREE.Frustum, focus: THREE.Vector3, subject: THREE.Vector3 | null) {
    const eye = camera.position
    camera.getWorldDirection(dir)
    if (eye.distanceToSquared(this.lastEye) < 0.6 && dir.dot(this.lastDir) > 0.9995) return
    this.lastEye.copy(eye)
    this.lastDir.copy(dir)
    const { q } = this
    const list = this.world.trees
    for (const k of this.kinds) for (const b of [k.near[0], k.mid[0], k.shade[0]]) b.begin()
    this.far.begin()
    // While showing the car, leave out trees that stand between it and the camera.
    const sx = subject ? subject.x - eye.x : 0
    const sz = subject ? subject.z - eye.z : 0
    const reach = Math.hypot(sx, sz)
    this.grid.visit(eye, frustum, q.treeFar, (i, d) => {
      if (subject && d < reach + 3) {
        const tx = list[i + F.x] - eye.x
        const tz = list[i + F.z] - eye.z
        const t = Math.min(1, Math.max(0, (tx * sx + tz * sz) / (reach * reach)))
        if (Math.hypot(tx - sx * t, tz - sz * t) < 4.6) return
      }
      const k = this.kinds[list[i + F.kind]]
      if (d < q.treeNear + 3) k.near[0].push(list, i)
      if (d > q.treeNear - 5 && d < q.treeMid + 4) k.mid[0].push(list, i)
      if (d > q.treeMid - 12) this.far.push(list, i)
    })
    this.grid.visit(focus, null, q.shadowRadius + 14, (i) => this.kinds[list[i + F.kind]].shade[0].push(list, i))
    for (const k of this.kinds)
      for (const pair of [k.near, k.mid, k.shade]) {
        pair[1].count = pair[0].count
        pair[0].end()
        pair[1].mesh.geometry.instanceCount = pair[0].count
        pair[1].mesh.visible = pair[0].count > 0
      }
    this.far.end()
  }

  dispose() {
    for (const k of this.kinds) for (const b of [...k.near, ...k.mid, ...k.shade]) b.dispose()
    this.far.dispose()
    this.photos.dispose()
    this.materials.forEach((m) => m.dispose())
  }
}
const dir = new THREE.Vector3()
