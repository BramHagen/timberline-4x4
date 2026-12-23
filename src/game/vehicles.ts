export interface Paint {
  name: string
  color: string
  /** Polished metal instead of lacquer. */
  metal?: boolean
  /** You get it for gold on every route with this car. */
  prize?: boolean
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
  /** How many gold medals it takes to get this car. */
  golds?: number
}

const GOLD: Paint = { name: 'Gold', color: '#ffbf45', metal: true, prize: true }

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
      GOLD,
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
      GOLD,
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
      GOLD,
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
      GOLD,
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
