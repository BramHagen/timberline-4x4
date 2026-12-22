import { clamp, damp, lerp, mulberry32, smoothstep } from '../core/math'
import type { VehicleSpec } from '../game/vehicles'
import type { Vehicle } from '../physics/vehicle'
import type { RouteConfig } from '../world/routes'

const RATE_REVS = 1500
/** More cylinders give a fuller sound; this keeps every vehicle equally loud. */
const engineLevel = (cylinders: number) => 0.5 * (4 / cylinders) ** 1.1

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

/**
 * Adds one short crunch: a puff of noise around frequency `f` that dies out in `fade` seconds.
 * Noise on purpose: a short fading tone sounds like a drop of water, or like a bell when it is longer.
 */
const crunch = (out: Float32Array, rate: number, rng: () => number, at: number, f: number, fade: number, volume: number) => {
  const n = out.length
  const length = Math.floor(rate * fade * 5)
  const low = 1 - Math.exp((-2 * Math.PI * f * 1.5) / rate)
  const high = 1 - Math.exp((-2 * Math.PI * f * 0.5) / rate)
  // Low grains let less noise through; make them just as strong.
  const level = volume / Math.sqrt(low)
  const attack = Math.max(1, rate * 0.0006)
  let a = 0
  let b = 0
  let c = 0
  for (let i = 0; i < length; i++) {
    a += (rng() * 2 - 1 - a) * low
    b += (a - b) * low
    c += (b - c) * high
    out[(at + i) % n] += (b - c) * level * Math.min(1, i / attack) * Math.exp(-i / (rate * fade))
  }
}

/** Gravel under the tyres: separate stones that crunch, most of them soft and a few hard. An even hiss would sound like a stream. */
export const gravelLoop = (rate: number, seconds: number, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const out = new Float32Array(Math.floor(rate * seconds))
  for (let k = 0; k < seconds * 260; k++) crunch(out, rate, rng, Math.floor(rng() * out.length), 170 * 6 ** (rng() ** 1.4), 0.002 + rng() * 0.01, 0.08 + 1.5 * rng() ** 7)
  return normalize(out, 0.8)
}

/** A car hitting something. `force` runs from 0 to 1; `ground` is a hard landing instead of a tree. */
export const crashSound = (rate: number, force: number, ground: boolean, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const n = Math.floor(rate * (0.45 + force * 0.75))
  const bits = new Float32Array(n)
  // Bodywork folding: a dense crumple that thins out, and then loose parts coming down.
  const busy = ground ? 0.1 : 0.1 + force * 0.34
  const count = ground ? 26 : 40 + force * 170
  for (let k = 0; k < count; k++) {
    const when = busy * rng() ** 1.7
    crunch(bits, rate, rng, Math.floor(when * rate), (ground ? 110 : 210) * (ground ? 3 : 8) ** rng(), 0.004 + rng() * 0.016, (0.25 + rng() ** 2) * (1 - (when / busy) * 0.65))
  }
  if (!ground) for (let k = 0; k < force * 26; k++) crunch(bits, rate, rng, Math.floor((busy + rng() ** 1.5 * 0.35) * rate), 200 * 5 ** rng(), 0.004 + rng() * 0.012, 0.3 * rng())
  // Broken glass: only in a bad crash, and only as a soft sprinkle.
  if (!ground && force > 0.6) for (let k = 0; k < 28; k++) crunch(bits, rate, rng, Math.floor((0.04 + rng() * 0.4) * rate), 1800 + rng() * 1500, 0.002 + rng() * 0.004, 0.16 * rng())

  // The hollow body around it. These die within a few hundredths of a second, so they colour the noise and never ring.
  const out = Float32Array.from(bits)
  for (let k = 0; k < (ground ? 4 : 11); k++) {
    const w = (2 * Math.PI * (ground ? 70 + k * 45 + rng() * 25 : 105 * 1.21 ** k * (0.94 + rng() * 0.12))) / rate
    const r = Math.exp(-w / 9)
    const a1 = 2 * r * Math.cos(w)
    let y1 = 0
    let y2 = 0
    for (let i = 0; i < n; i++) {
      const y = bits[i] * (1 - r) * 1.7 + a1 * y1 - r * r * y2
      y2 = y1
      y1 = y
      out[i] += y
    }
  }
  normalize(out, 1)
  // The blow itself: two tons coming to a stop.
  let phase = 0
  const weight = 0.09 + force * 0.09
  for (let i = 0; i < n; i++) {
    const s = i / rate
    phase += (2 * Math.PI * (44 + 90 * Math.exp(-s / 0.035))) / rate
    const blow = Math.sin(phase) * Math.min(1, s / 0.002) * Math.exp(-s / weight)
    // Overdriven: that gives the blow overtones, so small speakers let you hear it too.
    out[i] = Math.tanh((out[i] * (ground ? 0.8 : 1.7) + blow * (ground ? 1.1 : 0.95)) * (1.6 + force * 1.6)) * Math.min(1, (n - i) / (rate * 0.12))
  }
  return normalize(out, 0.9)
}

/**
 * A few engine cycles at 1500 rpm. Every cylinder gives one thump per two turns, each a bit
 * different. Played faster or slower to follow the revs. The exhaust is not in here: its tone
 * has to stay where it is when the revs rise, or the engine sounds like a tape at double speed.
 */
export const engineLoop = (rate: number, cylinders: number, load: boolean, seed: number): Float32Array => {
  const rng = mulberry32(seed)
  const cycles = 8
  const cycle = Math.round((rate * 120) / RATE_REVS)
  const n = cycle * cycles
  const pulses = new Float32Array(n)
  const uneven = Array.from({ length: cylinders }, () => 0.7 + rng() * 0.6)
  // A V8 with a cross-plane crank fires unevenly per side, which gives the burble.
  const shift = Array.from({ length: cylinders }, (_, i) => (cylinders === 8 ? [0, 0.16, -0.1, 0.07, 0, -0.14, 0.12, -0.05][i] : (rng() - 0.5) * 0.05))
  for (let c = 0; c < cycles; c++)
    for (let k = 0; k < cylinders; k++) {
      const at = Math.round(((c + (k + shift[k]) / cylinders) * cycle + n) % n)
      const power = uneven[k] * (0.92 + rng() * 0.16)
      const width = rate * (load ? 0.0013 : 0.0024)
      const length = Math.floor(rate * 0.025)
      for (let i = 0; i < length; i++) {
        const t = i / width
        const push = t * Math.exp(1 - t) - 0.42 * (t / 2.6) * Math.exp(1 - t / 2.6)
        pulses[(at + i) % n] += power * (push + (load ? (rng() - 0.5) * 0.22 * Math.exp(-t / 3) : 0))
      }
    }
  const out = pulses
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
  /** How much the wheels move up and down, in metres per second. */
  private rough = 0
  private duck = 0
  private crashes: { force: number; ground: boolean; buffer: AudioBuffer }[] = []
  private lastCrash = { at: -1, force: 0 }
  private spec: VehicleSpec | null = null
  private horn: { gain: GainNode; tones: OscillatorNode[] } | null = null
  private night = false
  private place: Pick<RouteConfig, 'weather' | 'fall' | 'wind'> = { weather: 'dry', fall: 0, wind: 1 }
  private birdTimer = 1
  private wheelLength = [0, 0, 0, 0]
  private noise!: AudioBuffer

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
      trees: this.loop(wind, 'bandpass', 300, 0.5),
      wind: this.loop(wind, 'lowpass', 300, 0.5),
      roll: this.loop(wind, 'lowpass', 170, 0.9),
      gravel: this.loop(gravel, 'lowpass', 1500, 0.3),
      slide: this.loop(gravel, 'lowpass', 800, 0.4),
      water: this.loop(hiss, 'bandpass', 520, 0.4),
      splash: this.loop(hiss, 'bandpass', 480, 0.35),
      // Rain is a low, soft rush in the trees plus a dull patter on the roof. No tones, or it sounds like a tap.
      rain: this.loop(hiss, 'lowpass', 750, 0.3),
      roof: this.loop(gravel, 'bandpass', 420, 0.5),
    }
    this.noise = hiss
    this.crashes = [0.15, 0.45, 0.75, 1].flatMap((force, i) => [false, true].map((ground) => ({ force, ground, buffer: this.buffer(crashSound(ctx.sampleRate, force, ground, 31 + i * 2 + Number(ground))) })))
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

  setPlace(cfg: RouteConfig) {
    this.night = cfg.sky.night > 0
    this.place = cfg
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
    // Overdriven a little: the thumps get body, and overtones that small speakers can play.
    const growl = ctx.createWaveShaper()
    growl.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 3.2))
    // Exhaust and engine bay: these tones stay put while the revs go up and down.
    let from: AudioNode = growl
    for (const [f, q, db] of [[85, 0.9, 4], [170, 1.1, 4], [340, 1, 8], [680, 1, 7], [2200, 0.7, -8]]) {
      const tone = ctx.createBiquadFilter()
      tone.type = 'peaking'
      tone.frequency.value = f
      tone.Q.value = q
      tone.gain.value = db
      from = from.connect(tone)
    }
    const mix = ctx.createGain()
    mix.gain.value = engineLevel(spec.cylinders)
    from.connect(mix).connect(this.world)
    this.engine = {
      mix,
      on: this.loop(this.buffer(engineLoop(ctx.sampleRate, spec.cylinders, true, 21)), 'lowpass', 900, 0.4, growl),
      off: this.loop(this.buffer(engineLoop(ctx.sampleRate, spec.cylinders, false, 22)), 'lowpass', 360, 0.4, growl),
    }
  }

  /** Call once per frame. `river` is the distance to the water in metres. */
  update(car: Vehicle | null, dt: number, river: number, canopy: number) {
    const { ctx } = this
    if (!ctx || ctx.state !== 'running') return
    const now = ctx.currentTime
    const to = (p: AudioParam, v: number, t = 0.06) => p.setTargetAtTime(v, now, t)
    // A hard crash drowns out everything else for a moment.
    this.duck = Math.max(0, this.duck - dt * 1.3)
    to(this.world.gain, this.quiet ? 0.16 : 1 - Math.min(0.75, this.duck), this.duck > 0 ? 0.03 : 0.25)
    const l = this.loops
    const gust = 0.5 + 0.5 * Math.sin(now * 0.31) * Math.sin(now * 0.17 + 1)
    const { weather, fall, wind } = this.place
    const snow = weather === 'snow'
    const rain = weather === 'rain' ? fall : 0
    to(l.trees.gain.gain, (0.04 + gust * 0.05) * wind ** 1.3, 0.6)
    to(l.rain.gain.gain, rain * 0.28, 0.5)
    to(l.roof.gain.gain, rain * (0.26 + gust * 0.08), 0.5)
    // Only right beside the river, and softly.
    to(l.water.gain.gain, 0.06 * smoothstep(26, 2, river), 0.3)
    this.wildlife(dt, canopy)
    if (!car || !this.engine || !this.spec) return

    const speed = Math.abs(car.speed)
    const rpm = car.revs * this.spec.redline
    // Calmer than the real revs: a heavy car that works hard, not a small one that screams.
    const rate = clamp((450 + rpm * 0.45) / RATE_REVS, 0.3, 2.6)
    const load = car.throttle
    const { on, off } = this.engine
    for (const e of [on, off]) to(e.source.playbackRate, rate, 0.03)
    to(on.gain.gain, load * (0.32 + 0.3 * car.revs), 0.07)
    to(off.gain.gain, (1 - load * 0.75) * (0.3 + 0.14 * car.revs), 0.1)
    to(on.filter.frequency, 700 + 1300 * car.revs, 0.08)
    // A damaged engine loses its exhaust.
    to(off.filter.frequency, 420 + car.damage * 8, 0.3)

    let grip = 0
    let slip = 0
    let wet = 0
    let soft = 0
    let shake = 0
    car.wheels.forEach((w, i) => {
      if (w.surface !== 'air') grip += 0.25
      if (w.surface === 'water') wet += 0.25
      if (w.surface === 'forest') soft += 0.25
      if (w.surface === 'trail' || w.surface === 'forest') slip += w.slip * 0.25
      // Thud when the suspension takes a hard bump.
      const moved = this.wheelLength[i] - w.length
      this.wheelLength[i] = w.length
      shake += Math.abs(moved) * 0.25
      if (moved > 0.085 && dt < 0.05 && !this.quiet) this.thud(66, 0.1, clamp(moved * 2, 0, 0.35))
    })
    // The ground is heard through the wheels: every bump swells, smooth ground is nearly silent.
    if (dt > 0) this.rough += (Math.min(1.5, shake / dt) - this.rough) * damp(14, dt)
    const v = smoothstep(0, 22, speed)
    to(l.roll.gain.gain, grip * v * (0.12 + this.rough * 0.55), 0.04)
    to(l.roll.filter.frequency, 110 + speed * 14, 0.1)
    // Snow swallows the sharp sounds: what is left is a dull crunch.
    to(l.gravel.filter.frequency, snow ? 520 : rain ? 1000 : 1500, 0.2)
    to(l.slide.filter.frequency, snow ? 420 : 800, 0.2)
    to(l.gravel.gain.gain, (snow ? 1.1 : 1) * (grip - soft * 0.55 - wet) * smoothstep(0.5, 18, speed) * (0.24 + this.rough * 0.6), 0.04)
    to(l.gravel.source.playbackRate, (snow ? 0.55 : 0.75) + speed * 0.012, 0.1)
    to(l.slide.gain.gain, slip * 0.9 * smoothstep(1, 7, speed + load * 6), 0.05)
    to(l.splash.gain.gain, wet * smoothstep(0.8, 9, speed) * 0.5, 0.06)
    to(l.wind.gain.gain, smoothstep(9, 42, speed) * 0.3, 0.2)
    to(l.wind.filter.frequency, 180 + speed * 11, 0.2)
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
    s.buffer = this.noise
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
    const ctx = this.ctx!
    const t = ctx.currentTime
    // One crash is many small hits in a row; only a harder one may cut in.
    if (t - this.lastCrash.at < 0.12 && force <= this.lastCrash.force * 1.3) return
    this.lastCrash = { at: t, force }
    const v = clamp(force / 11, 0.05, 1)
    const best = this.crashes.filter((c) => c.ground === ground).reduce((a, b) => (Math.abs(b.force - v) < Math.abs(a.force - v) ? b : a))
    const s = ctx.createBufferSource()
    s.buffer = best.buffer
    s.playbackRate.value = 0.88 + Math.random() * 0.2
    const g = ctx.createGain()
    g.gain.value = (ground ? 0.55 : 1) * (0.3 + 1.1 * v)
    if (!ground) this.duck = Math.max(this.duck, v)
    s.connect(g).connect(this.master)
    s.start(t)
  }

  control() {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    ;[330, 494].forEach((f, i) => {
      this.tone(f, t + i * 0.1, 0.6, 0.2)
      this.tone(f * 2, t + i * 0.1, 0.25, 0.03)
    })
  }

  finish(medal: boolean) {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    ;(medal ? [262, 330, 392, 523, 659] : [262, 330, 392]).forEach((f, i) => {
      this.tone(f, t + i * 0.13, 1.1, 0.17)
      this.tone(f * 2, t + i * 0.13, 0.5, 0.05, 'triangle')
    })
  }

  count(n: number) {
    if (this.ready) this.tone(n > 0 ? 247 : 370, this.ctx!.currentTime, n > 0 ? 0.16 : 0.5, 0.2, 'triangle')
  }

  warn() {
    if (!this.ready) return
    const t = this.ctx!.currentTime
    this.tone(220, t, 0.16, 0.2, 'triangle')
    this.tone(165, t + 0.15, 0.26, 0.2, 'triangle')
  }

  click() {
    if (!this.ready) return
    this.burst(this.ctx!.currentTime, 0.035, 0.3, 800, 0.8)
  }

  honk() {
    if (!this.ready || this.horn) return
    const ctx = this.ctx!
    const t = ctx.currentTime
    const gain = ctx.createGain()
    const soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 1100
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02)
    gain.gain.setValueAtTime(0.12, t + 0.42)
    gain.gain.linearRampToValueAtTime(0, t + 0.5)
    soft.connect(gain).connect(this.master)
    const low = this.spec && this.spec.mass > 2300 ? 233 : 294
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
    // Birds and crickets keep quiet in bad weather.
    if (this.place.fall > 0.3) return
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
        ;[0, 0.42, 0.62, 1.1].forEach((d, i) => this.tone(i === 3 ? 290 : 310, t + d, i === 3 ? 0.7 : 0.2, 0.05, 'sine', 0.94, far))
        this.birdTimer = 3
      } else {
        const f = 2700 + Math.random() * 300
        for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) this.tone(f, t + k * 0.42 + i * 0.03, 0.026, 0.008, 'sine', 1, far)
        this.birdTimer = 1.1 + Math.random() * 2
      }
      return
    }
    const kind = Math.random()
    const f = 1350 + Math.random() * 1000
    if (kind < 0.45) for (let i = 0; i < 3 + Math.random() * 5; i++) this.tone(f * (1 + (i % 2) * 0.16), t + i * 0.13, 0.1, 0.018, 'sine', 1.25, far)
    else if (kind < 0.8) for (let i = 0; i < 9; i++) this.tone(f * 1.2 * (1 - i * 0.03), t + i * 0.065, 0.05, 0.015, 'sine', 0.8, far)
    else for (let i = 0; i < 2; i++) this.tone(660 - i * 110, t + i * 0.3, 0.26, 0.03, 'sine', 0.98, far)
    this.birdTimer = 0.9 + Math.random() * 4.5
  }

  /** Lets the engine drop to silence when no car is running, for example behind the results. */
  idle(dt: number) {
    if (!this.ctx || !this.engine) return
    const g = this.engine.mix.gain
    g.value += (0 - g.value) * damp(2, dt)
  }

  run() {
    if (this.engine && this.spec) this.engine.mix.gain.value = engineLevel(this.spec.cylinders)
  }
}
