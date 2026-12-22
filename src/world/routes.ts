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
}

export interface RouteConfig {
  id: string
  name: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  blurb: string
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
      exposure: 1.15,
      night: 1,
      minElevation: 17,
    },
    medals: [190, 255, 360],
  },
]
