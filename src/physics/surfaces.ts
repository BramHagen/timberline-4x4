import type { Weather } from '../world/routes'

export type Surface = 'trail' | 'forest' | 'water' | 'wood' | 'air'

export type Ground = Record<Surface, { grip: number; drag: number }>

/** Grip and rolling drag (in g) for each surface, per kind of weather. */
export const SURFACES: Record<Weather, Ground> = {
  dry: {
    trail: { grip: 0.94, drag: 0.02 },
    forest: { grip: 0.78, drag: 0.055 },
    water: { grip: 0.7, drag: 0.07 },
    wood: { grip: 0.88, drag: 0.015 },
    air: { grip: 0, drag: 0 },
  },
  rain: {
    trail: { grip: 0.76, drag: 0.028 },
    forest: { grip: 0.66, drag: 0.07 },
    water: { grip: 0.66, drag: 0.07 },
    wood: { grip: 0.66, drag: 0.015 },
    air: { grip: 0, drag: 0 },
  },
  snow: {
    trail: { grip: 0.6, drag: 0.03 },
    forest: { grip: 0.54, drag: 0.095 },
    water: { grip: 0.62, drag: 0.07 },
    wood: { grip: 0.56, drag: 0.02 },
    air: { grip: 0, drag: 0 },
  },
}
