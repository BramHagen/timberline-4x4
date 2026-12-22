import { describe, expect, it } from 'vitest'
import { engineLoop, gravelLoop, noiseLoop } from '../src/audio/sound'

const RATE = 48000
const loops: [string, Float32Array][] = [
  ...[4, 6, 8].flatMap((c): [string, Float32Array][] => [[`engine ${c}, on the gas`, engineLoop(RATE, c, true, 1)], [`engine ${c}, off the gas`, engineLoop(RATE, c, false, 2)]]),
  ['gravel', gravelLoop(RATE, 2, 3)],
  ['wind', noiseLoop(RATE, 2, 0.75, 4)],
  ['hiss', noiseLoop(RATE, 2, 0.15, 5)],
]

describe.each(loops)('%s', (_, a) => {
  it('is audible, never too loud and centred', () => {
    let peak = 0
    let sum = 0
    let power = 0
    for (const v of a) {
      peak = Math.max(peak, Math.abs(v))
      sum += v
      power += v * v
    }
    expect(peak).toBeLessThanOrEqual(1.6)
    expect(Math.sqrt(power / a.length)).toBeGreaterThan(0.01)
    expect(Math.abs(sum / a.length)).toBeLessThan(0.05)
  })
  it('loops without a click', () => {
    let step = 0
    for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]))
    expect(Math.abs(a[0] - a[a.length - 1])).toBeLessThanOrEqual(step * 1.05)
  })
})

describe('the engine', () => {
  it('fires at the right pitch for its cylinders', () => {
    for (const c of [4, 6, 8]) {
      const a = engineLoop(RATE, c, false, 2)
      const f = (1500 / 120) * c
      const level = (hz: number) => {
        let re = 0
        let im = 0
        for (let i = 0; i < a.length; i++) {
          re += a[i] * Math.cos((2 * Math.PI * hz * i) / RATE)
          im += a[i] * Math.sin((2 * Math.PI * hz * i) / RATE)
        }
        return Math.hypot(re, im)
      }
      // Louder at the firing rate than between the harmonics of one engine cycle.
      expect(level(f)).toBeGreaterThan(level(f + 6.25) * 4)
    }
  })
})
