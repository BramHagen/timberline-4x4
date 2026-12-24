export interface Paint {
  name: string
  color: string
  /** Lacquer by default. */
  finish?: 'metal' | 'matt' | 'camo' | 'platinum' | 'diamond'
  /** What you win it for, with this car: a Hard route without a scratch, finishing the Extreme routes, or this medal or better on every route. */
  prize?: 'clean' | 'extreme' | 'gold' | 'platinum' | 'diamond'
}

export interface VehicleSpec {
  id: string
  name: string
  kind: string
  blurb: string
  /** Kilograms. */
  mass: number
  /** Peak engine power in kilowatts. */
  power: number
  /** Top speed of each forward gear in km/h, at the rev limit. */
  gears: number[]
  redline: number
  cylinders: number
  wheelRadius: number
  wheelWidth: number
  /** Distance between the left and right wheels. */
  track: number
  /** Axle positions, measured from the middle of the car. */
  frontAxle: number
  rearAxle: number
  /** Suspension: bounce frequency in Hz, damping ratio and travel in metres. */
  springHz: number
  damping: number
  travel: number
  antiRoll: number
  /** Tyre grip on dry dirt. */
  grip: number
  /** Largest steering angle in radians and how fast the wheels turn (rad/s). */
  steerAngle: number
  steerRate: number
  /** Braking, in g. */
  brakes: number
  /** Air drag, N per (m/s)². */
  drag: number
  /** How much of a beating it takes. 1 is average. */
  toughness: number
  comHeight: number
  /** Body box: half width, bottom, waist height, roof height, front and rear end. */
  body: { halfWidth: number; bottom: number; waist: number; roof: number; front: number; rear: number; cabinFront: number; cabinRear: number }
  paints: Paint[]
  /** The roof has the colour of the body, but this much darker. */
  roofShade?: number
  /** How many gold medals it takes to get this car. */
  golds?: number
  /** You get it for a medal on every Extreme route, and only then the menu shows it. */
  secret?: boolean
}

/** Every car can win these. The chosen paint is saved as a number, so new ones go at the end. The menu has its own order. */
const PRIZES: Paint[] = [
  { name: 'Gold', color: '#ffbf45', finish: 'metal', prize: 'gold' },
  { name: 'Matt black', color: '#1b1c1d', finish: 'matt', prize: 'clean' },
  { name: 'Camouflage', color: '#6b6a45', finish: 'camo', prize: 'extreme' },
  { name: 'Platinum', color: '#a8c8f0', finish: 'platinum', prize: 'platinum' },
  { name: 'Diamond', color: '#eef6ff', finish: 'diamond', prize: 'diamond' },
]

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'warden',
    name: 'Warden',
    kind: 'Classic 4x4',
    blurb: 'Boxy, light and happy on rough ground. The best one to learn with.',
    mass: 1850,
    power: 112,
    gears: [27, 46, 70, 98, 122],
    redline: 4600,
    cylinders: 4,
    wheelRadius: 0.41,
    wheelWidth: 0.26,
    track: 1.52,
    frontAxle: 1.28,
    rearAxle: -1.28,
    springHz: 1.65,
    damping: 0.42,
    travel: 0.34,
    antiRoll: 0.35,
    grip: 1.02,
    steerAngle: 0.62,
    steerRate: 2.6,
    brakes: 0.85,
    drag: 1.25,
    toughness: 1.0,
    comHeight: 0.62,
    body: { halfWidth: 0.88, bottom: 0.46, waist: 1.18, roof: 1.98, front: 1.95, rear: -2.02, cabinFront: 0.62, cabinRear: -1.95 },
    paints: [
      { name: 'Moss', color: '#4c5a3c' },
      { name: 'Sand', color: '#b39b70' },
      { name: 'Lake blue', color: '#3b5f78' },
      { name: 'Rescue red', color: '#8e2a20' },
      ...PRIZES,
    ],
  },
  {
    id: 'meridian',
    name: 'Meridian',
    kind: 'Modern SUV',
    blurb: 'Fast and sharp through bends, but its body panels hate trees.',
    mass: 2150,
    power: 220,
    gears: [38, 62, 90, 122, 158],
    redline: 6200,
    cylinders: 6,
    wheelRadius: 0.4,
    wheelWidth: 0.28,
    track: 1.66,
    frontAxle: 1.44,
    rearAxle: -1.44,
    springHz: 1.95,
    damping: 0.52,
    travel: 0.26,
    antiRoll: 0.6,
    grip: 1.16,
    steerAngle: 0.58,
    steerRate: 3.2,
    brakes: 1.0,
    drag: 0.85,
    toughness: 0.72,
    comHeight: 0.6,
    body: { halfWidth: 0.97, bottom: 0.38, waist: 1.16, roof: 1.8, front: 2.35, rear: -2.35, cabinFront: 0.75, cabinRear: -2.2 },
    paints: [
      { name: 'Granite', color: '#565c61' },
      { name: 'Pearl', color: '#d9d8d2' },
      { name: 'Pine', color: '#1f3d33' },
      { name: 'Copper', color: '#8a4a26' },
      ...PRIZES,
    ],
  },
  {
    id: 'drover',
    name: 'Drover',
    kind: 'Pickup',
    blurb: 'Heavy and built like a tractor. Shrugs off hits, slow to turn.',
    mass: 2480,
    power: 158,
    gears: [29, 50, 76, 106, 134],
    redline: 4200,
    cylinders: 8,
    wheelRadius: 0.43,
    wheelWidth: 0.29,
    track: 1.64,
    frontAxle: 1.68,
    rearAxle: -1.6,
    springHz: 1.55,
    damping: 0.44,
    travel: 0.33,
    antiRoll: 0.42,
    grip: 0.96,
    steerAngle: 0.56,
    steerRate: 2.2,
    brakes: 0.8,
    drag: 1.2,
    toughness: 1.5,
    comHeight: 0.66,
    body: { halfWidth: 0.95, bottom: 0.48, waist: 1.2, roof: 1.92, front: 2.6, rear: -2.68, cabinFront: 1.05, cabinRear: -0.95 },
    paints: [
      { name: 'Rust orange', color: '#9c4a1c' },
      { name: 'Bone', color: '#cfc7b4' },
      { name: 'Slate', color: '#37444d' },
      { name: 'Bottle green', color: '#24402b' },
      ...PRIZES,
    ],
  },
  {
    id: 'kestrel',
    name: 'Kestrel',
    kind: 'Rally buggy',
    blurb: 'Light, quick and at home in the air. Only tubes around you, so avoid trees.',
    golds: 6,
    mass: 1320,
    power: 150,
    gears: [34, 57, 83, 113, 143],
    redline: 5600,
    cylinders: 4,
    wheelRadius: 0.42,
    wheelWidth: 0.29,
    track: 1.72,
    frontAxle: 1.42,
    rearAxle: -1.3,
    springHz: 1.7,
    damping: 0.46,
    travel: 0.38,
    antiRoll: 0.45,
    grip: 1.17,
    steerAngle: 0.6,
    steerRate: 3.4,
    brakes: 0.95,
    drag: 1.0,
    toughness: 0.6,
    comHeight: 0.56,
    body: { halfWidth: 0.97, bottom: 0.46, waist: 1.12, roof: 1.92, front: 2.12, rear: -1.98, cabinFront: 0.7, cabinRear: -1.3 },
    paints: [
      { name: 'Signal orange', color: '#c4591a' },
      { name: 'Glacier', color: '#7fa3ad' },
      { name: 'Chalk', color: '#d6d3c8' },
      { name: 'Night blue', color: '#1d2b4a' },
      ...PRIZES,
    ],
  },
  {
    id: 'original',
    name: 'Original',
    kind: 'The first one',
    blurb: 'Two boxes and four wheels, straight out of the game that came before this one.',
    secret: true,
    mass: 1080,
    power: 95,
    gears: [32, 54, 79, 108, 137],
    redline: 5200,
    cylinders: 4,
    wheelRadius: 0.42,
    wheelWidth: 0.26,
    track: 2.17,
    frontAxle: 1.24,
    rearAxle: -1.24,
    springHz: 1.75,
    damping: 0.5,
    travel: 0.32,
    antiRoll: 0.4,
    grip: 1.06,
    steerAngle: 0.6,
    steerRate: 3.0,
    brakes: 0.9,
    drag: 1.15,
    toughness: 1.3,
    comHeight: 0.6,
    // As wide as its wheels, like it was over there.
    body: { halfWidth: 1.16, bottom: 0.56, waist: 0.9, roof: 1.2, front: 1.86, rear: -1.86, cabinFront: 1.24, cabinRear: -1.24 },
    roofShade: 0.6,
    paints: [
      { name: 'Red', color: '#e01a12' },
      { name: 'Grass green', color: '#228b22' },
      { name: 'Trunk brown', color: '#8b4513' },
      { name: 'Target yellow', color: '#f0d000' },
      ...PRIZES,
    ],
  },
]

/** Bars in the vehicle picker, 0 to 1. `tests/vehicles.test.ts` checks them against the driving physics. */
export interface VehicleStats {
  speed: number
  acceleration: number
  handling: number
  offroad: number
  toughness: number
}

const range = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0.08, (v - lo) / (hi - lo)))

export const statsOf = (v: VehicleSpec): VehicleStats => ({
  speed: range(v.gears[v.gears.length - 1], 90, 165),
  acceleration: range((v.power * 1000) / v.mass, 35, 110),
  handling: range(v.grip * (v.steerRate / 2.6) * (2.9 / (v.frontAxle - v.rearAxle)) ** 0.5, 0.6, 1.5),
  offroad: range(v.body.bottom + v.travel * 0.9 + (v.wheelRadius - 0.4), 0.52, 0.82),
  toughness: range(v.toughness * (v.mass / 2000) ** 0.3, 0.3, 1.7),
})
