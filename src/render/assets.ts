import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { file } from '../core/files'
import { groundFiles } from './files'

let done = 0
let total = 0
let report: ((p: number) => void) | null = null
export const onLoadProgress = (fn: (p: number) => void) => (report = fn)

const track = <T>(p: Promise<T>): Promise<T> => {
  total++
  return p.finally(() => {
    done++
    report?.(done / total)
  })
}

const bitmap = async (path: string): Promise<ImageBitmap> =>
  createImageBitmap(await file(path), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' })

const texture = async (path: string, srgb: boolean, repeat = false): Promise<THREE.Texture> => {
  const t = new THREE.Texture(await bitmap(path))
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  // The bitmap is flipped while decoding, on a separate thread.
  t.flipY = false
  t.anisotropy = 4
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

/** Stacks same-sized images in one array texture, so the ground needs only two samplers. */
const stack = async (renderer: THREE.WebGLRenderer, paths: string[], srgb: boolean): Promise<THREE.DataArrayTexture> => {
  const images = await Promise.all(paths.map(bitmap))
  const size = images[0].width
  const array = new THREE.DataArrayTexture(new Uint8Array(size * size * 4 * images.length), size, size, images.length)
  array.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  array.wrapS = array.wrapT = THREE.RepeatWrapping
  array.minFilter = THREE.LinearMipmapLinearFilter
  array.magFilter = THREE.LinearFilter
  array.anisotropy = 4
  array.needsUpdate = true
  renderer.initTexture(array)
  // The empty pixels were only needed to reserve the memory on the GPU.
  array.image.data = null
  images.forEach((image, layer) => {
    const t = new THREE.Texture(image)
    t.colorSpace = array.colorSpace
    t.flipY = false
    t.generateMipmaps = false
    t.needsUpdate = true
    // Mipmaps are made once, after the last layer.
    array.generateMipmaps = layer === images.length - 1
    renderer.copyTextureToTexture(t, array, null, new THREE.Vector3(0, 0, layer))
    t.dispose()
    image.close()
  })
  return array
}

export interface Assets {
  /** Whether the ground is the half size version for low quality. */
  small: boolean
  ground: THREE.DataArrayTexture
  groundNormal: THREE.DataArrayTexture
  boughs: THREE.Texture
  undergrowth: THREE.Texture
  bark: THREE.Texture[]
  barkNormal: THREE.Texture[]
  planks: THREE.Texture
  planksNormal: THREE.Texture
  rocks: THREE.Mesh[]
  wood: THREE.Mesh[]
}

const gltf = new GLTFLoader()
export const loadModel = (path: string) => track(file(path).then((b) => b.arrayBuffer()).then((b) => gltf.parseAsync(b, '')))
const meshes = async (path: string) => {
  const list: THREE.Mesh[] = []
  ;(await loadModel(path)).scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh)
  })
  return list
}

export const loadGround = async (renderer: THREE.WebGLRenderer, small: boolean): Promise<Pick<Assets, 'small' | 'ground' | 'groundNormal'>> => {
  const { colors, normals } = groundFiles(small)
  const [ground, groundNormal] = await Promise.all([track(stack(renderer, colors, true)), track(stack(renderer, normals, false))])
  return { small, ground, groundNormal }
}

export const loadAssets = async (renderer: THREE.WebGLRenderer, small: boolean): Promise<Assets> => {
  const [ground, boughs, undergrowth, bark0, bark1, bark0n, bark1n, planks, planksNormal, rocks, wood] = await Promise.all([
    loadGround(renderer, small),
    track(texture('tex/boughs.webp', true)),
    track(texture('tex/undergrowth.webp', true)),
    track(texture('tex/bark0.webp', true, true)),
    track(texture('tex/bark1.webp', true, true)),
    track(texture('tex/bark0_n.jpg', false, true)),
    track(texture('tex/bark1_n.jpg', false, true)),
    track(texture('tex/planks.webp', true, true)),
    track(texture('tex/planks_n.jpg', false, true)),
    meshes('models/rocks.glb'),
    meshes('models/wood.glb'),
  ])
  return { ...ground, boughs, undergrowth, bark: [bark0, bark1], barkNormal: [bark0n, bark1n], planks, planksNormal, rocks, wood }
}

const skies = new Map<string, Promise<THREE.Texture>>()
/** Kept, so it can be asked for early and used again. */
export const loadSky = (id: string) => {
  let found = skies.get(id)
  if (!found) {
    found = track(texture(`sky/${id}.jpg`, false))
    found.catch(() => skies.delete(id))
    skies.set(id, found)
  }
  return found
}
