import * as THREE from 'three'
import { mulberry32, TAU, type Rng } from '../core/math'

/** Cells of the bough atlas: left, bottom. Each is half the picture. */
const CELL = { firA: [0, 0.5], firB: [0.5, 0.5], pine: [0, 0], leaf: [0.5, 0] } as const

/** Collects triangles with position, normal, uv and a colour that holds [shade, sway, translucency]. */
class Builder {
  p: number[] = []
  n: number[] = []
  uv: number[] = []
  c: number[] = []
  i: number[] = []

  vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, shade: number, sway: number, thin: number) {
    this.p.push(p.x, p.y, p.z)
    this.n.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.c.push(shade, sway, thin)
    return this.p.length / 3 - 1
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.i)
    return g
  }
}

const UP = new THREE.Vector3(0, 1, 0)

/** Tapered tube along a line of points. */
const tube = (b: Builder, points: THREE.Vector3[], radii: number[], sides: number, vScale: number, flare = 0, seed = 1) => {
  const rng = mulberry32(seed)
  const lump = Array.from({ length: sides }, () => 0.75 + rng() * 0.6)
  const rows: number[][] = []
  let along = 0
  points.forEach((p, k) => {
    const dir = (points[k + 1] ?? p).clone().sub(points[k - 1] ?? p).normalize()
    const a = new THREE.Vector3(1, 0, 0)
    if (Math.abs(dir.x) > 0.9) a.set(0, 0, 1)
    const s = a.cross(dir).normalize()
    const t = dir.clone().cross(s)
    if (k > 0) along += p.distanceTo(points[k - 1])
    const row: number[] = []
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * TAU
      const n = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w))
      const r = radii[k] * (1 + (k === 0 ? flare * lump[i % sides] : 0))
      row.push(b.vertex(p.clone().addScaledVector(n, r), n, (i / sides) * Math.max(1, Math.round(radii[0] * 6)), along * vScale, k === 0 ? 0.55 : 0.85, 0, 0))
    }
    rows.push(row)
  })
  for (let k = 0; k < rows.length - 1; k++)
    for (let i = 0; i < sides; i++) {
      const [p, q, r, s] = [rows[k][i], rows[k][i + 1], rows[k + 1][i], rows[k + 1][i + 1]]
      b.i.push(p, r, q, q, r, s)
    }
}

interface Bough {
  at: THREE.Vector3
  dir: THREE.Vector3
  /** Direction the upper side of the bough faces. */
  up: THREE.Vector3
  length: number
  width: number
  droop: number
  cell: readonly [number, number]
  shade: number
  crown: (p: THREE.Vector3) => THREE.Vector3
}

/** One bough: a card that bends down along its length and folds down at the sides. */
const bough = (b: Builder, o: Bough, along: number, folded: boolean) => {
  const side = o.dir.clone().cross(o.up).normalize()
  const top = side.clone().cross(o.dir).normalize()
  const cols = folded ? [-1, 0, 1] : [-1, 1]
  const rows: number[][] = []
  for (let k = 0; k <= along; k++) {
    const t = k / along
    const c = o.at
      .clone()
      .addScaledVector(o.dir, o.length * t)
      .addScaledVector(UP, -o.droop * t * t * o.length)
    rows.push(
      cols.map((x) => {
        const p = c.clone().addScaledVector(side, (x * o.width) / 2)
        if (folded) p.addScaledVector(top, (Math.abs(x) ? -0.16 : 0.05) * o.width)
        const n = o.crown(p).lerp(top, 0.35).normalize()
        const u = o.cell[0] + (x * 0.5 + 0.5) * 0.49 + 0.005
        const v = o.cell[1] + 0.004 + t * 0.492
        // Deep inside the crown it is darker.
        return b.vertex(p, n, u, v, o.shade * (0.5 + 0.5 * t), 0.25 + 0.75 * t, 1)
      }),
    )
  }
  for (let k = 0; k < along; k++)
    for (let x = 0; x < cols.length - 1; x++) {
      const [p, q, r, s] = [rows[k][x], rows[k][x + 1], rows[k + 1][x], rows[k + 1][x + 1]]
      b.i.push(p, q, r, q, s, r)
    }
}

export interface TreeParts {
  leaves: THREE.BufferGeometry
  wood: THREE.BufferGeometry
}
export interface TreeModel {
  near: TreeParts
  mid: TreeParts
  /** Size of the box around the tree, used for the far version. */
  height: number
  radius: number
  bark: 0 | 1
}

const trunkLine = (h: number, bend: number, rng: Rng, n: number) => {
  const a = rng() * TAU
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const off = Math.sin(t * Math.PI) * bend
    return new THREE.Vector3(Math.cos(a) * off, h * t, Math.sin(a) * off)
  })
}
const pointOn = (line: THREE.Vector3[], t: number) => {
  const f = Math.min(t, 0.9999) * (line.length - 1)
  const i = Math.floor(f)
  return line[i].clone().lerp(line[i + 1], f - i)
}

interface Conifer {
  height: number
  crownStart: number
  radius: number
  shape: (t: number) => number
  whorls: number
  perWhorl: number
  pitch: [number, number]
  droop: number
  cells: (readonly [number, number])[]
  trunk: number
  width: number
  gaps: number
  dead: number
}

const conifer = (o: Conifer, seed: number, detail: 'near' | 'mid'): TreeParts => {
  const rng = mulberry32(seed)
  const near = detail === 'near'
  const leaves = new Builder()
  const wood = new Builder()
  const line = trunkLine(o.height, o.height * 0.012, rng, near ? 7 : 3)
  tube(wood, line, line.map((_, i) => o.trunk * (1 - (i / (line.length - 1)) * 0.93)), near ? 9 : 5, 0.42, 0.42, seed)
  const crown = (p: THREE.Vector3) => new THREE.Vector3(p.x, o.radius * 0.35 + (p.y / o.height) * 0.9, p.z).normalize()
  const whorls = near ? o.whorls : Math.round(o.whorls * 0.45)
  let turn = rng() * TAU
  for (let k = 0; k < whorls; k++) {
    const t = o.crownStart + (1 - o.crownStart) * ((k + 0.2) / whorls)
    const rel = (t - o.crownStart) / (1 - o.crownStart)
    const count = near ? o.perWhorl : Math.max(3, Math.round(o.perWhorl * 0.62))
    turn += 2.4
    for (let j = 0; j < count; j++) {
      const skip = rng()
      const wobble = (rng() - 0.5) * 0.5
      const len = o.radius * o.shape(rel) * (0.78 + rng() * 0.44)
      const pitch = o.pitch[0] + (o.pitch[1] - o.pitch[0]) * rel + (rng() - 0.5) * 0.22
      const cell = o.cells[Math.floor(rng() * o.cells.length)]
      const lift = (rng() - 0.5) * 0.5
      if (skip < o.gaps) continue
      const a = turn + (j / count) * TAU + wobble
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch))
      const at = pointOn(line, t)
      at.y += lift * 0.5
      const size = near ? 1 : 1.28
      bough(leaves, { at, dir, up: UP, length: Math.max(0.5, len) * (near ? 1 : 1.04), width: Math.max(0.5, len) * o.width * size, droop: o.droop, cell, shade: 0.7 + 0.3 * rel, crown }, near ? 2 : 1, near)
    }
  }
  // The top: two upright cards.
  const tip = o.height * (1 - o.crownStart) * 0.11
  for (const a of [0, Math.PI / 2]) {
    const at = pointOn(line, 1)
    at.y -= tip * 0.55
    bough(leaves, { at, dir: UP.clone(), up: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), length: tip, width: tip * 0.5, droop: 0, cell: o.cells[0], shade: 1, crown }, 1, false)
  }
  if (near)
    // Dead twigs on the bare part of the trunk.
    for (let k = 0; k < o.dead; k++) {
      const a = rng() * TAU
      const at = pointOn(line, o.crownStart * (0.35 + rng() * 0.65))
      const l = 0.35 + rng() * 0.9
      const end = at.clone().add(new THREE.Vector3(Math.cos(a) * l, (rng() - 0.65) * 0.5, Math.sin(a) * l))
      tube(wood, [at, end], [0.022, 0.006], 3, 1)
    }
  return { leaves: leaves.build(), wood: wood.build() }
}

const broadleaf = (seed: number, detail: 'near' | 'mid'): TreeParts => {
  const rng = mulberry32(seed)
  const near = detail === 'near'
  const leaves = new Builder()
  const wood = new Builder()
  const H = 12.5
  const line = trunkLine(H * 0.82, 0.5, rng, near ? 6 : 3)
  tube(wood, line, line.map((_, i) => 0.21 * (1 - (i / (line.length - 1)) * 0.86)), near ? 9 : 5, 0.45, 0.4, seed)
  const middle = new THREE.Vector3(0, H * 0.62, 0)
  const crown = (p: THREE.Vector3) => p.clone().sub(middle).multiply(new THREE.Vector3(1, 0.75, 1)).normalize()
  const limbs = near ? 15 : 10
  for (let k = 0; k < limbs; k++) {
    const rel = (k + 0.5) / limbs
    const t = 0.34 + 0.64 * rel
    const a = k * 2.4 + rng() * 0.5
    const reach = 3.5 * Math.sqrt(Math.max(0.1, 1 - (rel * 1.5 - 0.62) ** 2)) * (0.8 + rng() * 0.35)
    const at = pointOn(line, t)
    const rise = 0.35 + rel * 0.55 + rng() * 0.2
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise))
    const end = at.clone().addScaledVector(dir, reach * 0.82)
    if (near) tube(wood, [at, at.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.12, 0)), end], [0.075, 0.05, 0.018], 4, 0.6)
    const cards = near ? 8 : 4
    for (let j = 0; j < cards; j++) {
      const f = 0.3 + 0.7 * ((j + 0.5) / cards)
      const spin = rng() * TAU
      const out = dir.clone().multiplyScalar(0.55).add(new THREE.Vector3(Math.cos(spin), rng() * 0.9 - 0.25, Math.sin(spin)).multiplyScalar(0.8)).normalize()
      const size = (near ? 1.75 : 2.6) * (0.8 + rng() * 0.45)
      const p = at.clone().lerp(end, f)
      const depth = Math.min(1, crownDepth(p, middle))
      bough(leaves, { at: p, dir: out, up: new THREE.Vector3(rng() - 0.5, 1, rng() - 0.5).normalize(), length: size, width: size * 0.94, droop: 0.16, cell: CELL.leaf, shade: 0.55 + 0.45 * depth, crown }, near ? 2 : 1, near && j % 2 === 0)
    }
  }
  return { leaves: leaves.build(), wood: wood.build() }
}
const crownDepth = (p: THREE.Vector3, m: THREE.Vector3) => Math.hypot(p.x / 3.2, (p.y - m.y) / 4.4, p.z / 3.2)

const CONIFERS: (Conifer & { bark: 0 | 1 })[] = [
  // Full fir with branches almost to the ground.
  {
    height: 17.5, crownStart: 0.1, radius: 3.1, shape: (t) => (1 - t) ** 0.78 * (0.86 + 0.14 * Math.min(1, t * 9)) + 0.09, whorls: 31, perWhorl: 7,
    pitch: [-0.12, 0.5], droop: 0.3, cells: [CELL.firA, CELL.firB], trunk: 0.27, width: 1.12, gaps: 0.05, dead: 0, bark: 0,
  },
  // Slim fir from the middle of the forest: bare below, narrow crown.
  {
    height: 16, crownStart: 0.36, radius: 1.95, shape: (t) => (1 - t) ** 0.72 * Math.min(1, 0.55 + t * 3) + 0.14, whorls: 23, perWhorl: 6,
    pitch: [-0.2, 0.5], droop: 0.32, cells: [CELL.firA, CELL.firB], trunk: 0.19, width: 1.15, gaps: 0.1, dead: 16, bark: 0,
  },
  // Tall pine with an open, rounded crown.
  {
    height: 19, crownStart: 0.45, radius: 3.2, shape: (t) => Math.sqrt(Math.max(0, 1 - (t * 1.16 - 0.28) ** 2)) * 0.95, whorls: 18, perWhorl: 7,
    pitch: [0.02, 0.8], droop: 0.08, cells: [CELL.pine], trunk: 0.26, width: 1.05, gaps: 0.16, dead: 9, bark: 0,
  },
]

/** One model per tree kind, in the order of `TREE`. */
export const buildTrees = (): TreeModel[] => {
  const models: TreeModel[] = CONIFERS.map((o, i) => ({
    near: conifer(o, 11 + i, 'near'),
    mid: conifer(o, 11 + i, 'mid'),
    height: o.height * 1.03,
    radius: o.radius * 1.18,
    bark: o.bark,
  }))
  models.push({ near: broadleaf(5, 'near'), mid: broadleaf(5, 'mid'), height: 13.4, radius: 4.4, bark: 1 })
  return models
}
