import { F, HALF, N, STRIDE, type Control, type World } from '../world/worldgen'

/** Colours from printed orienteering maps. */
export const MAP = {
  open: '#fbd98a', forest: '#ffffff', thick: '#bfe0b4', thicker: '#8cc58a', water: '#58b7e6', shallow: '#c4e8f7', shore: '#1d5f86',
  contour: '#c17a3f', track: '#3a342c', course: '#c0269f', ink: '#23261f',
}

/** A printed map: the picture, how many pixels go in a metre, and which spot is in the middle. */
export interface Sheet {
  base: HTMLCanvasElement | ImageBitmap
  scale: number
  cx: number
  cz: number
}

/** The printed map of a world, with the way from metres to pixels. North (+Z) is up, so +X points left. */
export interface RouteMap extends Sheet {
  world: World
  x(wx: number): number
  y(wz: number): number
}

export const routeMap = (world: World, sheet: Sheet): RouteMap => {
  const { base, scale, cx, cz } = sheet
  return { ...sheet, world, x: (wx) => base.width / 2 - (wx - cx) * scale, y: (wz) => base.width / 2 - (wz - cz) * scale }
}

/**
 * A canvas that also works outside the page, on another thread. It stays in normal memory: when the graphics
 * chip loses its memory, a picture in there is empty for good, and the map with it.
 */
const canvas = (size: number) => {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(size, size) : document.createElement('canvas')
  c.width = c.height = size
  return { c, g: c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D }
}

/** Lines of equal height, found cell by cell on a grid of `step` metres. */
const contours = (h: Float32Array, n: number, interval: number, path: (level: number) => Path2D, px: (i: number, j: number) => [number, number]) => {
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = h[j * n + i]
      const b = h[j * n + i + 1]
      const c = h[(j + 1) * n + i + 1]
      const d = h[(j + 1) * n + i]
      const lo = Math.min(a, b, c, d)
      const hi = Math.max(a, b, c, d)
      for (let level = Math.max(1, Math.ceil(lo / interval)); level * interval < hi; level++) {
        const v = level * interval
        const cut: [number, number][] = []
        if (a < v !== b < v) cut.push([i + (v - a) / (b - a), j])
        if (b < v !== c < v) cut.push([i + 1, j + (v - b) / (c - b)])
        if (c < v !== d < v) cut.push([i + (v - d) / (c - d), j + 1])
        if (d < v !== a < v) cut.push([i, j + (v - a) / (d - a)])
        const p = path(level)
        for (let k = 0; k + 1 < cut.length; k += 2) {
          p.moveTo(...px(...cut[k]))
          p.lineTo(...px(...cut[k + 1]))
        }
      }
    }
}

/** Draws the terrain of a route like a printed map: forest, clearings, water, contours and the track. */
export const drawSheet = (world: World, pixels: number): Sheet => {
  const { trail, heights } = world
  const wild = world.cfg.wild === true
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  const add = (wx: number, wz: number) => {
    x0 = Math.min(x0, wx)
    x1 = Math.max(x1, wx)
    z0 = Math.min(z0, wz)
    z1 = Math.max(z1, wz)
  }
  // The edges of the map must not give away the hidden way.
  if (wild) for (const c of [...world.controls, world.bridge]) add(c.x, c.z)
  else for (let i = 0; i < trail.n; i++) add(trail.x[i], trail.z[i])
  const span = Math.min(HALF * 2 - 8, Math.max(x1 - x0, z1 - z0) + (wild ? 290 : 150))
  const keep = (c: number) => Math.min(HALF - span / 2 - 2, Math.max(-HALF + span / 2 + 2, c))
  const cx = keep((x0 + x1) / 2)
  const cz = keep((z0 + z1) / 2)
  const scale = pixels / span
  const x = (wx: number) => pixels / 2 - (wx - cx) * scale
  const y = (wz: number) => pixels / 2 - (wz - cz) * scale

  const { c: base, g } = canvas(pixels)
  g.fillStyle = MAP.forest
  g.fillRect(0, 0, pixels, pixels)

  // How close the trees stand, from the real tree list. Blurred by drawing a tiny picture large.
  const cell = 16
  const m = (HALF * 2) / cell
  const count = new Float32Array(m * m)
  for (let i = 0; i < world.trees.length; i += STRIDE) {
    const u = Math.floor((world.trees[i + F.x] + HALF) / cell)
    const v = Math.floor((world.trees[i + F.z] + HALF) / cell)
    if (u >= 0 && v >= 0 && u < m && v < m) count[v * m + u]++
  }
  const sorted = Float32Array.from(count).sort()
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))]
  const [few, many, most] = [at(0.2), at(0.68), at(0.9)]
  const { c: soft, g: sg } = canvas(512)
  const tiny = new ImageData(m, m)
  for (let i = 0; i < m * m; i++) tiny.data.set([Math.min(255, (count[i] / Math.max(1, most)) * 128), 0, 0, 255], i * 4)
  const { c: small, g: tg } = canvas(m)
  tg.putImageData(tiny, 0, 0)
  sg.imageSmoothingQuality = 'high'
  sg.filter = 'blur(5px)'
  sg.drawImage(small, 0, 0, 512, 512)
  const dens = sg.getImageData(0, 0, 512, 512)
  const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))
  const tones = [MAP.open, MAP.forest, MAP.thick, MAP.thicker].map(rgb)
  const limit = [few, many, most].map((v) => (v / Math.max(1, most)) * 128)
  for (let i = 0; i < 512 * 512; i++) {
    const v = dens.data[i * 4]
    const t = tones[v < limit[0] ? 0 : v < limit[1] ? 1 : v < limit[2] * 0.97 ? 2 : 3]
    dens.data.set([t[0], t[1], t[2], 255], i * 4)
  }
  sg.filter = 'none'
  sg.putImageData(dens, 0, 0)
  g.save()
  // The tiny picture runs along +X; the map runs the other way in both directions.
  g.translate(x(-HALF), y(-HALF))
  g.scale(-1, -1)
  g.imageSmoothingQuality = 'high'
  g.drawImage(soft, 0, 0, HALF * 2 * scale, HALF * 2 * scale)
  g.restore()

  // Heights on a coarser, slightly smoothed grid give calm lines.
  const step = 4
  const n = Math.floor((N - 1) / step) + 1
  const h = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let sum = 0
      let weight = 0
      for (let b = -4; b <= 4; b += 4)
        for (let a = -4; a <= 4; a += 4) {
          const u = Math.min(N - 1, Math.max(0, i * step + a))
          const v = Math.min(N - 1, Math.max(0, j * step + b))
          const w = a === 0 && b === 0 ? 4 : a === 0 || b === 0 ? 2 : 1
          sum += heights[v * N + u] * w
          weight += w
        }
      h[j * n + i] = sum / weight
    }
  const place = (i: number, j: number): [number, number] => [x(i * step - HALF), y(j * step - HALF)]

  // Water: the banks of the river, with the lake as its widest part.
  const wet = new Path2D()
  const { river } = world
  for (let wx = -HALF; wx <= HALF; wx += 3) wet.lineTo(x(wx), y(river.z(wx) + river.halfWidth(wx)))
  for (let wx = HALF; wx >= -HALF; wx -= 3) wet.lineTo(x(wx), y(river.z(wx) - river.halfWidth(wx)))
  wet.closePath()
  g.strokeStyle = MAP.shore
  g.lineWidth = pixels / 420
  g.stroke(wet)
  g.fillStyle = MAP.water
  g.fill(wet)
  // Light blue: shallow enough to drive through.
  if (river.shallows.length) {
    g.save()
    g.clip(wet)
    g.fillStyle = MAP.shallow
    for (const s of river.shallows) g.fillRect(x(s + 13), y(river.z(s) + 30), 26 * scale, 60 * scale)
    g.restore()
  }

  const thin = new Path2D()
  const thick = new Path2D()
  contours(h, n, 4, (level) => (level % 5 === 0 ? thick : thin), place)
  g.strokeStyle = MAP.contour
  g.lineCap = g.lineJoin = 'round'
  g.lineWidth = pixels / 1050
  g.stroke(thin)
  g.lineWidth = pixels / 520
  g.stroke(thick)

  // Boulders are black dots on these maps.
  g.fillStyle = MAP.ink
  for (let i = 0; i < world.rocks.length; i += STRIDE) {
    if (world.rocks[i + F.radius] < 1.35) continue
    g.beginPath()
    g.arc(x(world.rocks[i + F.x]), y(world.rocks[i + F.z]), pixels / 620, 0, 7)
    g.fill()
  }

  if (!wild) {
    const line = trailPath(world, x, y, 0, trail.n)
    g.strokeStyle = MAP.track
    g.lineWidth = pixels / 150
    g.stroke(line)
    g.strokeStyle = '#f1e3c4'
    g.lineWidth = pixels / 270
    g.stroke(line)
  }
  // Bridge: two short black bars beside the track.
  const { bridge } = world
  g.strokeStyle = MAP.ink
  g.lineWidth = pixels / 330
  for (const s of [-1, 1]) {
    const ox = Math.cos(bridge.heading) * 5.5 * s
    const oz = -Math.sin(bridge.heading) * 5.5 * s
    const lx = Math.sin(bridge.heading) * (bridge.halfLength + 2)
    const lz = Math.cos(bridge.heading) * (bridge.halfLength + 2)
    g.beginPath()
    g.moveTo(x(bridge.x + ox - lx), y(bridge.z + oz - lz))
    g.lineTo(x(bridge.x + ox + lx), y(bridge.z + oz + lz))
    g.stroke()
  }
  return { base: 'transferToImageBitmap' in base ? base.transferToImageBitmap() : base, scale, cx, cz }
}

export const trailPath = (world: World, x: (v: number) => number, y: (v: number) => number, from: number, count: number): Path2D => {
  const { trail } = world
  const p = new Path2D()
  for (let k = 0; k <= count; k += 3) {
    const i = (from + Math.min(k, count)) % trail.n
    if (k === 0) p.moveTo(x(trail.x[i]), y(trail.z[i]))
    else p.lineTo(x(trail.x[i]), y(trail.z[i]))
  }
  return p
}

/** Prints the course over the map: start triangle, a numbered circle per control and a double circle for the finish. */
export const drawCourse = (g: CanvasRenderingContext2D, map: RouteMap, size: number, font: string, progress = 1) => {
  const k = size / map.base.width
  const { world } = map
  const { controls, start, trail } = world
  const x = (v: number) => map.x(v) * k
  const y = (v: number) => map.y(v) * k
  const r = size / 46
  const line = size / 210
  g.save()
  g.strokeStyle = g.fillStyle = MAP.course
  g.lineWidth = line * 1.15
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  const stops: Control[] = [start, ...controls]
  const shown = progress * controls.length
  const gap = Math.ceil(r / (map.scale * k)) + 1
  // The line leaves the inside of every circle free, so you can read the map there.
  // Without a trail there is no line at all: how you get there is up to you.
  if (!world.cfg.wild) for (let i = 0; i < controls.length; i++) {
    const part = Math.min(1, shown - i)
    if (part <= 0) break
    const from = stops[i].s
    const full = (stops[i + 1].s - from + trail.n) % trail.n || trail.n
    const length = Math.max(0, full * part - gap * 2)
    g.stroke(trailPath(world, x, y, (from + gap) % trail.n, Math.round(length)))
  }
  g.globalCompositeOperation = 'multiply'
  const ring = (c: Control, radius: number) => {
    g.beginPath()
    g.arc(x(c.x), y(c.z), radius, 0, 7)
    g.stroke()
  }
  controls.forEach((c, i) => {
    if (i + 1 > shown + 0.02) return
    if (i === controls.length - 1) {
      ring(c, r * 1.28)
      return
    }
    ring(c, r)
  })
  // The start triangle points to where you are going.
  const a = Math.atan2(-Math.cos(start.heading), -Math.sin(start.heading))
  g.beginPath()
  for (let i = 0; i < 3; i++) {
    const t = a + (i * Math.PI * 2) / 3
    g.lineTo(x(start.x) + Math.cos(t) * r * 1.02, y(start.z) + Math.sin(t) * r * 1.02)
  }
  g.closePath()
  g.stroke()

  g.font = `700 ${Math.round(size / 27)}px ${font}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  controls.slice(0, -1).forEach((c, i) => {
    if (i + 1 > shown + 0.02) return
    // Beside the track, on the side that is furthest from other parts of it.
    const nx = Math.cos(c.heading)
    const nz = -Math.sin(c.heading)
    const off = (r * 2.1) / (map.scale * k)
    let best = -1
    let where: [number, number] = [0, 0]
    for (const s of [-1, 1]) {
      const wx = c.x + nx * off * s
      const wz = c.z + nz * off * s
      let near = Infinity
      if (!world.cfg.wild) for (let j = 0; j < trail.n; j += 4) near = Math.min(near, Math.hypot(trail.x[j] - wx, trail.z[j] - wz))
      for (const o of stops) if (o !== c) near = Math.min(near, Math.hypot(o.x - wx, o.z - wz) * 0.8)
      if (near > best) {
        best = near
        where = [wx, wz]
      }
    }
    g.fillText(String(i + 1), x(where[0]), y(where[1]) + size / 400)
  })
  g.restore()
}
