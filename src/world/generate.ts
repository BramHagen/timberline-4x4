import type { RouteConfig } from './routes'
import { generateWild } from './wild'
import { generateTrailWorld, type World } from './worldgen'

export const generateWorld = (cfg: RouteConfig, onProgress?: (p: number) => void): World => (cfg.wild ? generateWild : generateTrailWorld)(cfg, onProgress)
