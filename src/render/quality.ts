export type QualityName = 'low' | 'medium' | 'high'

export interface Quality {
  /** Render resolution compared to the screen, before automatic scaling. */
  scale: number
  maxPixelRatio: number
  msaa: number
  shadowSize: number
  shadowRadius: number
  grass: number
  grassRadius: number
  /** Distances in metres where trees switch to a simpler version. */
  treeNear: number
  treeMid: number
  treeFar: number
  plantFar: number
  /** Drops or flakes in the air at the hardest rain or snow. */
  fall: number
  rays: boolean
  bloom: boolean
}

export const QUALITY: Record<QualityName, Quality> = {
  low: {
    scale: 0.7, maxPixelRatio: 1, msaa: 0, shadowSize: 1024, shadowRadius: 38, grass: 7000, grassRadius: 26,
    treeNear: 14, treeMid: 44, treeFar: 260, plantFar: 34, fall: 2400, rays: false, bloom: true,
  },
  medium: {
    scale: 0.85, maxPixelRatio: 1, msaa: 2, shadowSize: 2048, shadowRadius: 52, grass: 16000, grassRadius: 36,
    treeNear: 22, treeMid: 66, treeFar: 360, plantFar: 48, fall: 5200, rays: true, bloom: true,
  },
  high: {
    scale: 1, maxPixelRatio: 1.5, msaa: 4, shadowSize: 4096, shadowRadius: 75, grass: 34000, grassRadius: 48,
    treeNear: 34, treeMid: 100, treeFar: 480, plantFar: 72, fall: 9000, rays: true, bloom: true,
  },
}
