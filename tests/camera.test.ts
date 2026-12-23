import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { VEHICLES } from '../src/game/vehicles'
import type { Vehicle } from '../src/physics/vehicle'
import { CameraRig } from '../src/render/cameraRig'

const SHAPES = [[3840, 1080], [3440, 1440], [1536, 730], [1024, 768], [844, 340], [390, 664], [360, 800]]

describe('the car in the menu', () => {
  it.each(SHAPES)('keeps its shape and stays in the free space at %ix%i', (w, h) => {
    const free = w > h ? { left: 0.35, right: 1, top: 0.03, bottom: 0.7 } : { left: 0, right: 1, top: 0.08, bottom: 0.3 }
    for (const spec of VEHICLES) {
      const rig = new CameraRig(() => null)
      const pos = new Vector3(12, 3, -40)
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.8)
      rig.showroom = true
      rig.free = free
      for (let i = 0; i < 9; i++) {
        // The screen is measured again before every frame.
        rig.camera.aspect = w / h
        rig.update({ spec, speed: 0 } as Vehicle, pos, turn, 10, 0, false)
        rig.camera.updateMatrixWorld()
        const pixel = (x: number, y: number, z: number) => {
          const p = new Vector3(x, y, z).applyQuaternion(turn).add(pos).project(rig.camera)
          return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h]
        }
        const e = rig.camera.projectionMatrix.elements
        expect((e[0] * w) / (e[5] * h)).toBeCloseTo(1, 3)
        const { halfWidth, roof, front, rear } = spec.body
        for (const x of [-halfWidth, halfWidth]) for (const y of [0, roof]) for (const z of [rear, front]) {
          const [px, py] = pixel(x, y, z)
          expect(px).toBeGreaterThan(free.left * w)
          expect(px).toBeLessThan(free.right * w)
          expect(py).toBeGreaterThan(free.top * h)
          expect(py).toBeLessThan(free.bottom * h)
        }
      }
    }
  })
})
