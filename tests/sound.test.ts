import { describe, expect, it } from 'vitest'
import { crashSound, engineLoop, gravelLoop, noiseLoop } from '../src/audio/sound'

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

/** Strength of the sound at a row of frequencies, over a part of it. */
const spectrum = (a: Float32Array, from: number, to: number, hz: number[]) => {
  const part = a.subarray(Math.floor(from * RATE), Math.floor(to * RATE))
  return hz.map((f) => {
    const w = (2 * Math.PI * f) / RATE
    let re = 0
    let im = 0
    part.forEach((v, i) => {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / part.length)
      re += v * window * Math.cos(w * i)
      im += v * window * Math.sin(w * i)
    })
    return re * re + im * im
  })
}
const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) }, (_, i) => from + i * by)
const total = (a: number[]) => a.reduce((x, y) => x + y, 0)
/** How far the strongest note sticks out above the notes right around it. Noise stays low, a bell goes sky-high. */
const ringing = (a: Float32Array, from: number, to: number) => {
  const s = spectrum(a, from, to, steps(150, 5000, 6))
  return Math.max(...s.map((v, i) => {
    const near = s.slice(Math.max(0, i - 30), i + 31).sort((x, y) => x - y)
    return v / near[near.length >> 1]
  }))
}
const bell = Float32Array.from({ length: RATE }, (_, i) => [310, 487, 743, 1170, 1890].reduce((v, f) => v + Math.sin((2 * Math.PI * f * i) / RATE) * Math.exp(-i / RATE / 0.1), 0))

describe('gravel', () => {
  const gravel = gravelLoop(RATE, 2, 13)
  it('is low: most of it sits under 1000 Hz', () => {
    const s = spectrum(gravel, 0, 1, steps(50, 8000, 25))
    expect(total(s.slice(0, 38))).toBeGreaterThan(total(s) * 0.5)
  })
  it('crunches in separate stones instead of hissing like a stream', () => {
    const loud = Array.from({ length: 200 }, (_, k) => Math.sqrt(gravel.subarray(k * 480, (k + 1) * 480).reduce((x, v) => x + v * v, 0) / 480))
    const mean = total(loud) / loud.length
    expect(Math.sqrt(total(loud.map((v) => (v - mean) ** 2)) / loud.length) / mean).toBeGreaterThan(0.45)
  })
})

describe('a crash', () => {
  const hits = [0.15, 0.45, 0.75, 1].map((f, i) => crashSound(RATE, f, false, 31 + i * 2))
  it('does not ring like metal cups', () => {
    expect(ringing(bell, 0.08, 0.3)).toBeGreaterThan(1000)
    for (const a of hits) expect(ringing(a, 0.05, 0.27)).toBeLessThan(100)
  })
  it('is low and heavy', () => {
    for (const a of hits) {
      const s = spectrum(a, 0, 0.4, steps(30, 8000, 20))
      expect(total(s.slice(0, 48))).toBeGreaterThan(total(s) * 0.8)
    }
  })
  it('lasts longer when it is harder, and ends in silence', () => {
    for (let i = 1; i < hits.length; i++) expect(hits[i].length).toBeGreaterThan(hits[i - 1].length)
    for (const a of [...hits, crashSound(RATE, 0.6, true, 5)]) {
      expect(Math.abs(a[a.length - 1])).toBeLessThan(0.01)
      expect(a.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeCloseTo(0.9, 2)
    }
  })
})
