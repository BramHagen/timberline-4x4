export type Weather = 'dry' | 'rain' | 'snow'
export const WEATHERS: [Weather, string][] = [['dry', 'Dry'], ['rain', 'Rain'], ['snow', 'Snow']]

export interface SkyConfig {
  /** File name in /sky, without extension. */
  id: string
  /** Direct light of the sun or moon. */
  sunColor: [number, number, number]
  sunIntensity: number
  ambient: number
  fogColor: [number, number, number]
  fogSun: [number, number, number]
  fogDensity: number
  /** Extra ground mist in the low parts of the valley. */
  mist: number
  exposure: number
  /** 0 = headlights off at the start, 1 = you need them. */
  night: number
  /** Lowest sun elevation in degrees used for the shadows. */
  minElevation: number
  /** How bright the sky picture is, 1 by default. */
  level?: number
  /** True when clouds hide the sun: no bright disc and no sun rays. */
  overcast?: boolean
}

export interface RouteConfig {
  id: string
  name: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  blurb: string
  weather: Weather
  /** How hard it rains or snows, 0 to 1. */
  fall: number
  /** How much snow lies on the ground and the trees, 0 to 1. */
  snow: number
  /** How hard the wind blows. 1 is a normal breeze. */
  wind: number
  /** Length of the trail. A test compares it with the real one. */
  km: number
  seed: number
  controls: number
  trailWidth: number
  /** Height of the hills in metres. */
  relief: number
  /** Steepest climb the trail may make, as a ratio. */
  maxGrade: number
  /** How far the trail swings from side to side, in metres. */
  meander: number
  /** Distance between swings, in metres. */
  meanderLength: number
  /** Where the river widens into a lake. */
  lakeX: number
  clockwise: boolean
  treeDensity: number
  rockDensity: number
  /** Strength of bumps on the trail. */
  roughness: number
  /** 0 = dry trail, 1 = puddles and mud everywhere. */
  wetness: number
  /** Share of broadleaf trees. */
  broadleaf: number
  autumn: number
  sky: SkyConfig
  /** Finish times in seconds for gold, silver and bronze. */
  medals: [number, number, number]
}

export const ROUTES: RouteConfig[] = [
  {
    id: 'morning-loop',
    name: 'Morning loop',
    difficulty: 'Easy',
    blurb: 'A wide dirt track, gentle hills and low morning sun. Start here.',
    weather: 'dry',
    fall: 0,
    snow: 0,
    wind: 1,
    km: 2.2,
    seed: 4107,
    controls: 10,
    trailWidth: 6.2,
    relief: 34,
    maxGrade: 0.13,
    meander: 50,
    meanderLength: 200,
    lakeX: 246,
    clockwise: false,
    treeDensity: 0.62,
    rockDensity: 0.5,
    roughness: 0.55,
    wetness: 0.35,
    broadleaf: 0.3,
    autumn: 0.25,
    sky: {
      id: 'late-afternoon',
      sunColor: [1.0, 0.82, 0.58],
      sunIntensity: 5.2,
      ambient: 0.85,
      fogColor: [0.55, 0.62, 0.66],
      fogSun: [1.0, 0.74, 0.46],
      fogDensity: 0.0032,
      mist: 0.4,
      exposure: 1.08,
      night: 0,
      minElevation: 24,
    },
    medals: [142, 185, 270],
  },
  {
    id: 'ridge-run',
    name: 'Ridge run',
    difficulty: 'Medium',
    blurb: 'Steeper climbs and tighter bends under a clear midday sky.',
    weather: 'dry',
    fall: 0,
    snow: 0,
    wind: 1,
    km: 2.4,
    seed: 90210,
    controls: 12,
    trailWidth: 5.2,
    relief: 58,
    maxGrade: 0.2,
    meander: 62,
    meanderLength: 165,
    lakeX: -60,
    clockwise: true,
    treeDensity: 0.74,
    rockDensity: 0.9,
    roughness: 0.85,
    wetness: 0.15,
    broadleaf: 0.12,
    autumn: 0.1,
    sky: {
      id: 'midday',
      sunColor: [1.0, 0.95, 0.86],
      sunIntensity: 5.6,
      ambient: 1.0,
      fogColor: [0.56, 0.68, 0.8],
      fogSun: [0.95, 0.9, 0.78],
      fogDensity: 0.0026,
      mist: 0.15,
      exposure: 1.0,
      night: 0,
      minElevation: 38,
    },
    medals: [178, 235, 330],
  },
  {
    id: 'last-light',
    name: 'Last light',
    difficulty: 'Hard',
    blurb: 'A narrow, muddy trail between close trees at dusk. Bring headlights.',
    weather: 'dry',
    fall: 0,
    snow: 0,
    wind: 1,
    km: 2.3,
    seed: 7331,
    controls: 14,
    trailWidth: 4.4,
    relief: 66,
    maxGrade: 0.23,
    meander: 58,
    meanderLength: 135,
    lakeX: -236,
    clockwise: false,
    treeDensity: 0.86,
    rockDensity: 1.15,
    roughness: 1.1,
    wetness: 0.85,
    broadleaf: 0.18,
    autumn: 0.55,
    sky: {
      id: 'dusk',
      sunColor: [1.0, 0.62, 0.42],
      sunIntensity: 1.7,
      ambient: 0.55,
      fogColor: [0.2, 0.23, 0.33],
      fogSun: [0.85, 0.42, 0.3],
      fogDensity: 0.0062,
      mist: 0.9,
      exposure: 1.3,
      night: 1,
      minElevation: 17,
    },
    medals: [190, 255, 360],
  },
  {
    id: 'drizzle-loop',
    name: 'Drizzle loop',
    difficulty: 'Easy',
    blurb: 'Light rain on a wide track. The ground is slippery, so brake a little earlier.',
    weather: 'rain',
    fall: 0.35,
    snow: 0,
    wind: 1.1,
    km: 2.4,
    seed: 5189,
    controls: 10,
    trailWidth: 6.2,
    relief: 36,
    maxGrade: 0.13,
    meander: 52,
    meanderLength: 195,
    lakeX: 120,
    clockwise: true,
    treeDensity: 0.64,
    rockDensity: 0.55,
    roughness: 0.6,
    wetness: 0.8,
    broadleaf: 0.42,
    autumn: 0.35,
    sky: {
      id: 'rainclouds',
      sunColor: [0.86, 0.92, 1.0],
      sunIntensity: 1.1,
      ambient: 1.15,
      fogColor: [0.46, 0.51, 0.55],
      fogSun: [0.52, 0.57, 0.6],
      fogDensity: 0.0046,
      mist: 0.7,
      exposure: 1.02,
      night: 0,
      minElevation: 48,
      overcast: true,
    },
    medals: [167, 218, 315],
  },
  {
    id: 'muddy-hollow',
    name: 'Muddy hollow',
    difficulty: 'Medium',
    blurb: 'Steady rain, deep mud and mist between the hills. Easy on the gas uphill.',
    weather: 'rain',
    fall: 0.7,
    snow: 0,
    wind: 1.5,
    km: 2.4,
    seed: 6238,
    controls: 12,
    trailWidth: 5.2,
    relief: 54,
    maxGrade: 0.18,
    meander: 60,
    meanderLength: 160,
    lakeX: -120,
    clockwise: false,
    treeDensity: 0.78,
    rockDensity: 0.85,
    roughness: 0.95,
    wetness: 0.95,
    broadleaf: 0.3,
    autumn: 0.6,
    sky: {
      id: 'rainclouds',
      sunColor: [0.8, 0.88, 1.0],
      sunIntensity: 0.8,
      ambient: 0.95,
      fogColor: [0.38, 0.43, 0.46],
      fogSun: [0.42, 0.47, 0.5],
      fogDensity: 0.0075,
      mist: 1.3,
      exposure: 1.18,
      night: 0,
      minElevation: 48,
      level: 0.8,
      overcast: true,
    },
    medals: [191, 252, 355],
  },
  {
    id: 'night-rain',
    name: 'Night rain',
    difficulty: 'Hard',
    blurb: 'Pouring rain in the dark. You see as far as your headlights, and no further.',
    weather: 'rain',
    fall: 1,
    snow: 0,
    wind: 2,
    km: 2.5,
    seed: 7404,
    controls: 14,
    trailWidth: 4.4,
    relief: 62,
    maxGrade: 0.21,
    meander: 57,
    meanderLength: 138,
    lakeX: 236,
    clockwise: true,
    treeDensity: 0.86,
    rockDensity: 1.1,
    roughness: 1.1,
    wetness: 1,
    broadleaf: 0.16,
    autumn: 0.4,
    sky: {
      id: 'rainclouds',
      sunColor: [0.62, 0.74, 1.0],
      sunIntensity: 0.35,
      ambient: 0.75,
      fogColor: [0.1, 0.125, 0.155],
      fogSun: [0.12, 0.145, 0.175],
      fogDensity: 0.0085,
      mist: 0.9,
      exposure: 1.65,
      night: 1,
      minElevation: 40,
      level: 0.2,
      overcast: true,
    },
    medals: [216, 288, 405],
  },
  {
    id: 'first-snow',
    name: 'First snow',
    difficulty: 'Easy',
    blurb: 'Big soft flakes on a wide, gentle track. Steer early, the car slides on.',
    weather: 'snow',
    fall: 0.4,
    snow: 0.7,
    wind: 0.6,
    km: 2.3,
    seed: 8258,
    controls: 10,
    trailWidth: 6.2,
    relief: 34,
    maxGrade: 0.12,
    meander: 50,
    meanderLength: 205,
    lakeX: -200,
    clockwise: false,
    treeDensity: 0.62,
    rockDensity: 0.5,
    roughness: 0.5,
    wetness: 0.1,
    broadleaf: 0,
    autumn: 0.6,
    sky: {
      id: 'snowclouds',
      sunColor: [1.0, 0.95, 0.88],
      sunIntensity: 1.7,
      ambient: 0.85,
      fogColor: [0.66, 0.7, 0.75],
      fogSun: [0.8, 0.79, 0.77],
      fogDensity: 0.0042,
      mist: 0.4,
      exposure: 1.04,
      night: 0,
      minElevation: 30,
      overcast: true,
    },
    medals: [170, 221, 322],
  },
  {
    id: 'white-ridge',
    name: 'White ridge',
    difficulty: 'Medium',
    blurb: 'Deep snow, blue sky and steep climbs. Keep your speed up, or you slide back.',
    weather: 'snow',
    fall: 0.12,
    snow: 1,
    wind: 0.8,
    km: 2.5,
    seed: 9190,
    controls: 12,
    trailWidth: 5.2,
    relief: 58,
    maxGrade: 0.17,
    meander: 60,
    meanderLength: 165,
    lakeX: 60,
    clockwise: true,
    treeDensity: 0.74,
    rockDensity: 0.8,
    roughness: 0.8,
    wetness: 0.05,
    broadleaf: 0,
    autumn: 0.7,
    sky: {
      id: 'midday',
      sunColor: [1.0, 0.94, 0.85],
      sunIntensity: 4.2,
      ambient: 0.95,
      fogColor: [0.6, 0.71, 0.84],
      fogSun: [0.95, 0.9, 0.8],
      fogDensity: 0.0026,
      mist: 0.25,
      exposure: 0.8,
      night: 0,
      minElevation: 32,
    },
    medals: [218, 288, 404],
  },
  {
    id: 'blizzard',
    name: 'Blizzard',
    difficulty: 'Hard',
    blurb: 'A narrow trail in a snowstorm at nightfall. Follow the arrow when the trail disappears.',
    weather: 'snow',
    fall: 1,
    snow: 1,
    wind: 2.6,
    km: 2.5,
    seed: 1405,
    controls: 14,
    trailWidth: 4.6,
    relief: 60,
    maxGrade: 0.18,
    meander: 56,
    meanderLength: 140,
    lakeX: -236,
    clockwise: false,
    treeDensity: 0.84,
    rockDensity: 1,
    roughness: 0.95,
    wetness: 0.05,
    broadleaf: 0,
    autumn: 0.7,
    sky: {
      id: 'snowclouds',
      sunColor: [0.72, 0.82, 1.0],
      sunIntensity: 0.4,
      ambient: 0.5,
      fogColor: [0.24, 0.285, 0.35],
      fogSun: [0.27, 0.31, 0.37],
      fogDensity: 0.013,
      mist: 0.8,
      exposure: 1.15,
      night: 1,
      minElevation: 35,
      level: 0.3,
      overcast: true,
    },
    medals: [236, 315, 445],
  },
]
