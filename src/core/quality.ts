export type QualityLevel = 'low' | 'medium' | 'high';

/** Values that every system must respect. The frame timer can lower the level during play. */
export interface Quality {
  level: QualityLevel;
  touch: boolean;
  pixelRatio: number;
  /** Buildings with full detail are drawn to this distance, metres. */
  detailDistance: number;
  /** Everything is hidden by haze after this distance on a clear day. */
  viewDistance: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Side of the painted ground texture for the nearest chunks. */
  groundTexture: number;
  maxPeople: number;
  maxVehicles: number;
  maxTrees: number;
  /** Radius around the player where people and vehicles exist. */
  lifeRadius: number;
  waterDetail: 0 | 1 | 2;
}

const PRESETS: Record<QualityLevel, Omit<Quality, 'level' | 'touch' | 'pixelRatio'>> = {
  low: {
    detailDistance: 450, viewDistance: 3500, shadows: false, shadowMapSize: 0, groundTexture: 512,
    maxPeople: 26, maxVehicles: 18, maxTrees: 1500, lifeRadius: 170, waterDetail: 0,
  },
  medium: {
    detailDistance: 800, viewDistance: 6000, shadows: true, shadowMapSize: 1024, groundTexture: 1024,
    maxPeople: 48, maxVehicles: 32, maxTrees: 4000, lifeRadius: 240, waterDetail: 1,
  },
  high: {
    detailDistance: 1300, viewDistance: 9000, shadows: true, shadowMapSize: 2048, groundTexture: 2048,
    maxPeople: 80, maxVehicles: 52, maxTrees: 9000, lifeRadius: 320, waterDetail: 2,
  },
};

const ORDER: QualityLevel[] = ['low', 'medium', 'high'];

export function applyLevel(quality: Quality, level: QualityLevel): void {
  Object.assign(quality, PRESETS[level], { level });
  const cap = level === 'high' ? 2 : level === 'medium' ? 1.5 : 1.25;
  quality.pixelRatio = Math.min(globalThis.devicePixelRatio || 1, cap);
}

export function lowerLevel(quality: Quality): boolean {
  const index = ORDER.indexOf(quality.level);
  if (index <= 0) return false;
  applyLevel(quality, ORDER[index - 1]!);
  return true;
}

export function detectQuality(forced: QualityLevel | null): Quality {
  const touch = matchMedia('(pointer: coarse)').matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency || 4;
  let level: QualityLevel = touch ? (memory >= 6 && cores >= 6 ? 'medium' : 'low') : memory >= 8 && cores >= 8 ? 'high' : 'medium';
  if (forced) level = forced;
  const quality = { touch } as Quality;
  applyLevel(quality, level);
  return quality;
}
