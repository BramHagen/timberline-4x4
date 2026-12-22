import { clamp, damp, lerp, mulberry32, smoothstep } from '../core/math'
import type { VehicleSpec } from '../game/vehicles'
import type { Vehicle } from '../physics/vehicle'

const RATE_REVS = 1500

/** One second or more of noise that loops without a click. `color` 0 is white, 1 is brown. */
export const noiseLoop = (rate: number, seconds: number, color: number, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const n = Math.floor(rate * seconds)
  const fade = Math.floor(rate * 0.1)
  const raw = new Float32Array(n + fade)
  let brown = 0
  for (let i = 0; i < raw.length; i++) {
    const w = rng() * 2 - 1
    brown = brown * 0.985 + w * 0.12
    raw[i] = lerp(w * 0.5, brown, color)
  }
  const out = raw.slice(0, n)
  // The end runs over into the beginning.
  for (let i = 0; i < fade; i++) {
    const k = i / fade
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k)
  }
  return out
}

/** Gravel under the tyres: lots of tiny ticks of different strength. */
export const gravelLoop = (rate: number, seconds: number, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const n = Math.floor(rate * seconds)
  const out = new Float32Array(n)
  const ticks = Math.floor(seconds * 420)
  for (let k = 0; k < ticks; k++) {
    const at = Math.floor(rng() * n)
    const strength = rng() ** 4
    const length = Math.floor(rate * (0.001 + rng() * 0.005))
    const f = 0.15 + rng() * 0.9
    for (let i = 0; i < length * 5; i++) out[(at + i) % n] += Math.sin(i * f) * (rng() * 0.6 + 0.4) * strength * Math.exp(-i / length)
  }
  return normalize(out, 0.8)
}

/**
 * A few engine cycles at 1500 rpm. Every cylinder gives one thump per two turns, each a bit
 * different, and the thumps ring in the exhaust. Played faster or slower to follow the revs.
 */
export const engineLoop = (rate: number, cylinders: number, load: boolean, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const cycles = 8
  const cycle = Math.round((rate * 120) / RATE_REVS)
  const n = cycle * cycles
  const pulses = new Float32Array(n)
  const uneven = Array.from({ length: cylinders }, () => 0.8 + rng() * 0.4)
  // A V8 with a cross-plane crank fires unevenly per side, which gives the burble.
  const shift = Array.from({ length: cylinders }, (_, i) => (cylinders === 8 ? [0, 0.16, -0.1, 0.07, 0, -0.14, 0.12, -0.05][i] : (rng() - 0.5) * 0.05))
  for (let c = 0; c < cycles; c++)
    for (let k = 0; k < cylinders; k++) {
      const at = Math.round(((c + (k + shift[k]) / cylinders) * cycle + n) % n)
      const power = uneven[k] * (0.92 + rng() * 0.16)
      const width = rate * (load ? 0.0011 : 0.002)
      const length = Math.floor(rate * 0.02)
      for (let i = 0; i < length; i++) {
        const t = i / width
        const push = t * Math.exp(1 - t) - 0.42 * (t / 2.6) * Math.exp(1 - t / 2.6)
        pulses[(at + i) % n] += power * (push + (load ? (rng() - 0.5) * 0.22 * Math.exp(-t / 3) : 0))
      }
    }
  // Exhaust pipe and body: a handful of resonances. Run twice so the loop has no seam.
  const tones: [number, number, number][] = [[72, 5, 1], [138, 5, 0.8], [265, 4, 0.55], [520, 3, load ? 0.42 : 0.16], [1150, 2.5, load ? 0.22 : 0.05]]
  const out = new Float32Array(n)
  for (const [f, q, gain] of tones) {
    const w = (2 * Math.PI * f) / rate
    const r = Math.exp(-w / (2 * q))
    const a1 = 2 * r * Math.cos(w)
    const a2 = -r * r
    let y1 = 0
    let y2 = 0
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < n; i++) {
        const y = pulses[i] * (1 - r) * 2 + a1 * y1 + a2 * y2
        y2 = y1
        y1 = y
        if (pass === 1) out[i] += y * gain
      }
  }
  const centre = () => {
    let mean = 0
    for (const v of out) mean += v / n
    for (let i = 0; i < n; i++) out[i] -= mean
  }
  centre()
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.6)
  // Squashing the peaks moves the middle again.
  centre()
  return normalize(out, 0.8)
}

const normalize = (a: Float32Array, peak: number) => {
  let max = 0
  for (const v of a) max = Math.max(max, Math.abs(v))
  if (max > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / max
  return a
}

interface Loop {
  source: AudioBufferSourceNode
  gain: GainNode
  filter: BiquadFilterNode
}

/** All sound is made here, in the browser. There are no audio files. */
export class Sound {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private world!: GainNode
  private volume = 0.7
  private quiet = true
  private loops: Record<string, Loop> = {}
  private engine: { on: Loop; off: Loop; mix: GainNode } | null = null
  private spec: VehicleSpec | null = null
  private horn: { gain: GainNode; tones: OscillatorNode[] } | null = null
  private night = false
  private birdTimer = 1
  private wheelLength = [0, 0, 0, 0]

  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain()
    this.master.gain.value = this.volume ** 1.6
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.ratio.value = 6
    this.master.connect(limiter).connect(ctx.destination)
    this.world = ctx.createGain()
    this.world.gain.value = 0
    this.world.connect(this.master)
    const wind = this.buffer(noiseLoop(ctx.sampleRate, 5, 0.75, 11))
    const hiss = this.buffer(noiseLoop(ctx.sampleRate, 3, 0.15, 12))
    const gravel = this.buffer(gravelLoop(ctx.sampleRate, 3, 13))
    this.loops = {
      trees: this.loop(wind, 'bandpass', 420, 0.5),
      wind: this.loop(wind, 'lowpass', 500, 0.6),
      roll: this.loop(wind, 'lowpass', 170, 0.9),
      gravel: this.loop(gravel, 'bandpass', 2300, 0.5),
      slide: this.loop(hiss, 'bandpass', 900, 0.7),
      water: this.loop(hiss, 'bandpass', 1300, 0.4),
      splash: this.loop(hiss, 'highpass', 700, 0.4),
    }
    if (this.spec) this.buildEngine(this.spec)
  }

  setVolume(v: number) {
    this.volume = v
    if (this.ctx) this.master.gain.setTargetAtTime(v ** 1.6, this.ctx.currentTime, 0.05)
  }

  /** Fades the world out in menus and while paused. Clicks and chimes stay audible. */
  setQuiet(quiet: boolean) {
    this.quiet = quiet
  }

  setPlace(night: boolean) {
    this.night = night
  }

  setVehicle(spec: VehicleSpec) {
    if (this.spec === spec && this.engine) return
    this.spec = spec
    if (this.ctx) this.buildEngine(spec)
  }

  private buffer(data: Float32Array): AudioBuffer {
    const b = this.ctx!.createBuffer(1, data.length, this.ctx!.sampleRate)
    b.getChannelData(0).set(data)
    return b
  }

  private loop(buffer: AudioBuffer, type: BiquadFilterType, frequency: number, q: number, to: AudioNode = this.world): Loop {
    const ctx = this.ctx!
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(to)
    source.start(0, Math.random() * buffer.duration)
    return { source, gain, filter }
  }

  private buildEngine(spec: VehicleSpec) {
    const ctx = this.ctx!
    if (this.engine) for (const l of [this.engine.on, this.engine.off]) l.source.stop()
    this.engine?.mix.disconnect()
    const mix = ctx.createGain()
    mix.gain.value = 0.5
    mix.connect(this.world)
    this.engine = {
      mix,
      on: this.loop(this.buffer(engineLoop(ctx.sampleRate, spec.cylinders, true, 21)), 'lowpass', 1800, 0.5, mix),
      off: this.loop(this.buffer(engineLoop(ctx.sampleRate, spec.cylinders, false, 22)), 'lowpass', 700, 0.5, mix),
    }
  }

  /** Call once per frame. `river` is the distance to the water in metres. */
  update(car: Vehicle | null, dt: number, river: number, canopy: number) {
    const { ctx } = this
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    const to = (p: AudioParam, v: number, t = 0.06) => p.setTargetAtTime(v, now, t)
    to(this.world.gain, this.quiet ? 0.16 : 1, 0.25)
    const l = this.loops
    const gust = 0.5 + 0.5 * Math.sin(now * 0.31) * Math.sin(now * 0.17 + 1)
    to(l.trees.gain.gain, 0.05 + gust * 0.07, 0.6)
    to(l.water.gain.gain, 0.16 * smoothstep(75, 4, river), 0.3)
    this.wildlife(dt, canopy)
    if (!car || !this.engine || !this.spec) return

    const speed = Math.abs(car.speed)
    const rpm = car.revs * this.spec.redline
    const rate = clamp(rpm / RATE_REVS, 0.3, 4.5)
    const load = car.throttle
    const { on, off } = this.engine
    for (const e of [on, off]) to(e.source.playbackRate, rate, 0.03)
    to(on.gain.gain, load * (0.32 + 0.3 * car.revs), 0.07)
    to(off.gain.gain, (1 - load * 0.75) * (0.3 + 0.14 * car.revs), 0.1)
    to(on.filter.frequency, 900 + 3200 * car.revs, 0.08)
    // A damaged engine loses its exhaust.
    to(off.filter.frequency, 480 + car.damage * 14, 0.3)

    let grip = 0
    let slip = 0
    let wet = 0
    let soft = 0
    car.wheels.forEach((w, i) => {
      if (w.surface !== 'air') grip += 0.25
      if (w.surface === 'water') wet += 0.25
      if (w.surface === 'forest') soft += 0.25
      if (w.surface === 'trail' || w.surface === 'forest') slip += w.slip * 0.25
      // Thud when the suspension takes a hard bump.
      const moved = this.wheelLength[i] - w.length
      this.wheelLength[i] = w.length
      if (moved > 0.085 && dt < 0.05 && !this.quiet) this.thud(90, 0.08, clamp(moved * 2, 0, 0.35))
    })
    const v = smoothstep(0, 22, speed)
    to(l.roll.gain.gain, grip * v * 0.75, 0.08)
    to(l.roll.filter.frequency, 110 + speed * 14, 0.1)
    to(l.gravel.gain.gain, (grip - soft * 0.55 - wet) * smoothstep(0.5, 18, speed) * 0.34, 0.08)
    to(l.gravel.source.playbackRate, 0.65 + speed * 0.028, 0.1)
    to(l.slide.gain.gain, slip * 0.42 * smoothstep(1, 7, speed + load * 6), 0.05)
    to(l.splash.gain.gain, wet * smoothstep(0.8, 9, speed) * 0.5, 0.06)
    to(l.wind.gain.gain, smoothstep(9, 42, speed) * 0.4, 0.2)
    to(l.wind.filter.frequency, 300 + speed * 26, 0.2)
  }

  // ------------------------------------------------------------ single sounds

  private tone(f: number, at: number, length: number, volume: number, type: OscillatorType = 'sine', slide = 1, to: AudioNode = this.master) {
    const ctx = this.ctx!
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, at)
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * slide, at + length)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(volume, at + Math.min(0.012, length * 0.2))
    g.gain.exponentialRampToValueAtTime(0.0001, at + length)
    o.connect(g).connect(to)
    o.start(at)
    o.stop(at + length + 0.02)
  }

  private burst(at: number, length: number, volume: number, frequency: number, q: number, to: AudioNode = this.master) {
    const ctx = this.ctx!
    const s = ctx.createBufferSource()
    s.buffer = this.loops.slide.source.buffer
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = frequency
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(volume, at)
    g.gain.exponentialRampToValueAtTime(0.0001, at + length)
    s.connect(f).connect(g).connect(to)
    s.start(at, Math.random() * 2)
    s.stop(at + length)
  }

  private thud(f: number, length: number, volume: number) {
    this.tone(f, this.ctx!.currentTime, length, volume, 'sine', 0.5, this.world)
  }

  private get ready() {
    return this.ctx?.state === 'running'
  }

  crash(force: number, ground: boolean) {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    const v = clamp(force / 9, 0.08, 1)
    this.tone(ground ? 75 : 95, t, 0.28, v * 0.9, 'sine', 0.4)
    this.burst(t, 0.12 + v * 0.18, v * (ground ? 0.4 : 0.9), ground ? 300 : 700, 0.6)
    if (ground) return
    // Bent metal, and glass when it is bad.
    for (const f of [310, 487, 743, 1170, 1890]) this.tone(f * (0.92 + Math.random() * 0.16), t + Math.random() * 0.02, 0.1 + Math.random() * 0.3 * v, v * 0.09, 'triangle', 0.97)
    if (force > 6) for (let i = 0; i < 9; i++) this.tone(3000 + Math.random() * 4500, t + 0.03 + Math.random() * 0.3, 0.06 + Math.random() * 0.09, 0.03)
  }

  control() {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    ;[784, 1175].forEach((f, i) => {
      this.tone(f, t + i * 0.09, 0.7, 0.2)
      this.tone(f * 2.76, t + i * 0.09, 0.25, 0.035)
    })
  }

  finish(medal: boolean) {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    ;(medal ? [523, 659, 784, 1047, 1319] : [523, 659, 784]).forEach((f, i) => {
      this.tone(f, t + i * 0.13, 1.1, 0.17)
      this.tone(f * 2, t + i * 0.13, 0.5, 0.05, 'triangle')
    })
  }

  count(n: number) {
    if (this.ready) this.tone(n > 0 ? 440 : 880, this.ctx!.currentTime, n > 0 ? 0.16 : 0.5, 0.2, 'triangle')
  }

  warn() {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    this.tone(330, t, 0.16, 0.16, 'triangle')
    this.tone(262, t + 0.15, 0.26, 0.16, 'triangle')
  }

  click() {
    if (!this.ready) return
    this.burst(this.ctx!.currentTime, 0.03, 0.18, 2400, 1.2)
  }

  honk() {
    if (!this.ready || this.horn) return
    const ctx = this.ctx!
    const t = ctx.currentTime
    const gain = ctx.createGain()
    const soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 1900
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02)
    gain.gain.setValueAtTime(0.12, t + 0.42)
    gain.gain.linearRampToValueAtTime(0, t + 0.5)
    soft.connect(gain).connect(this.master)
    const low = this.spec && this.spec.mass > 2300 ? 311 : 392
    const tones = [low, low * 1.26].map((f) => {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.connect(soft)
      o.start(t)
      o.stop(t + 0.52)
      return o
    })
    this.horn = { gain, tones }
    tones[0].onended = () => (this.horn = null)
  }

  /** Birds by day; crickets and an owl at dusk. */
  private wildlife(dt: number, canopy: number) {
    this.birdTimer -= dt
    if (this.birdTimer > 0) return
    const ctx = this.ctx!
    const t = ctx.currentTime + 0.02
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    const far = ctx.createGain()
    far.gain.value = (0.25 + Math.random() * 0.75) * (0.5 + canopy * 0.5)
    far.connect(pan).connect(this.world)
    setTimeout(() => pan.disconnect(), 4000)
    if (this.night) {
      if (Math.random() < 0.1) {
        ;[0, 0.42, 0.62, 1.1].forEach((d, i) => this.tone(i === 3 ? 330 : 350, t + d, i === 3 ? 0.7 : 0.2, 0.05, 'sine', 0.94, far))
        this.birdTimer = 3
      } else {
        const f = 4100 + Math.random() * 500
        for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) this.tone(f, t + k * 0.42 + i * 0.03, 0.026, 0.014, 'sine', 1, far)
        this.birdTimer = 1.1 + Math.random() * 2
      }
      return
    }
    const kind = Math.random()
    const f = 2300 + Math.random() * 2200
    if (kind < 0.45) for (let i = 0; i < 3 + Math.random() * 5; i++) this.tone(f * (1 + (i % 2) * 0.16), t + i * 0.13, 0.1, 0.032, 'sine', 1.25, far)
    else if (kind < 0.8) for (let i = 0; i < 9; i++) this.tone(f * 1.2 * (1 - i * 0.03), t + i * 0.065, 0.05, 0.026, 'sine', 0.8, far)
    else for (let i = 0; i < 2; i++) this.tone(1150 - i * 190, t + i * 0.3, 0.26, 0.035, 'sine', 0.98, far)
    this.birdTimer = 0.9 + Math.random() * 4.5
  }

  /** Lets the engine drop to silence when no car is running, for example behind the results. */
  idle(dt: number) {
    if (!this.ctx || !this.engine) return
    const g = this.engine.mix.gain
    g.value += (0 - g.value) * damp(2, dt)
  }

  run() {
    if (this.engine) this.engine.mix.gain.value = 0.5
  }
}
