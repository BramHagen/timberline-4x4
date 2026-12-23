import * as THREE from 'three'
import { clamp } from '../core/math'
import type { GroundMaps } from '../world/ground'
import { HALF, N } from '../world/worldgen'

export interface GroundData {
  height: THREE.DataTexture
  light: THREE.DataTexture
  trail: THREE.DataTexture
  /** Open sky and sunlight as numbers, for things lit on the CPU. */
  canopy: (x: number, z: number) => { open: number; sun: number }
}

/** Turns what is known about the ground into textures. */
export const groundTextures = ({ height, light, trail }: GroundMaps): GroundData => {
  const make = (data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, format: THREE.PixelFormat, type: THREE.TextureDataType, mips: boolean) => {
    const t = new THREE.DataTexture(data, N, N, format, type)
    t.magFilter = THREE.LinearFilter
    t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    t.generateMipmaps = mips
    t.needsUpdate = true
    return t
  }
  return {
    height: make(height, THREE.RedFormat, THREE.HalfFloatType, false),
    light: make(light, THREE.RGBAFormat, THREE.UnsignedByteType, true),
    trail: make(trail, THREE.RGBAFormat, THREE.UnsignedByteType, true),
    canopy: (x, z) => {
      const k = (clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)) * 4
      return { open: light[k + 2] / 255, sun: light[k + 3] / 255 }
    },
  }
}
