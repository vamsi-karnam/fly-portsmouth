export type QualityLevel = 'low' | 'medium' | 'high';

/** Values that every system must respect. The level and the number of pixels can change during play. */
export interface Quality {
  level: QualityLevel;
  touch: boolean;
  /** Pixels of the picture for each pixel of the page. src/core/pace.ts moves it between the two limits below. */
  pixelRatio: number;
  pixelRatioLow: number;
  pixelRatioHigh: number;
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
  /** The processor is too slow for this level. Moving shadows are then drawn for every second picture. See src/core/pace.ts. */
  sparing: boolean;
  /** The level is a careful guess for this device: after a long smooth flight the game may go one level up, once. */
  mayRise: boolean;
}

const PRESETS: Record<QualityLevel, Omit<Quality, 'level' | 'touch' | 'pixelRatio' | 'pixelRatioLow' | 'pixelRatioHigh' | 'sparing' | 'mayRise'>> = {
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

/** The most pixels for each level, and the fewest: on a sharp screen, and on a normal one. */
const PIXELS: Record<QualityLevel, { high: number; low: number; lowNormal: number }> = {
  high: { high: 2, low: 1, lowNormal: 0.8 },
  medium: { high: 1.5, low: 0.9, lowNormal: 0.75 },
  low: { high: 1.25, low: 0.65, lowNormal: 0.6 },
};

export function applyLevel(quality: Quality, level: QualityLevel): void {
  Object.assign(quality, PRESETS[level], { level, pixelRatioHigh: 0, sparing: false, mayRise: false });
  fitScreen(quality);
}

/** The limits for the screen of the moment. A window can move to another screen, and a page can be made larger. All pixels when they change. */
export function fitScreen(quality: Quality): void {
  const screen = globalThis.devicePixelRatio || 1;
  const { high, low, lowNormal } = PIXELS[quality.level];
  const most = Math.min(screen, high);
  if (most === quality.pixelRatioHigh) return;
  quality.pixelRatio = quality.pixelRatioHigh = most;
  quality.pixelRatioLow = Math.min(most, screen > 1.2 ? low : lowNormal);
}

export function lowerLevel(quality: Quality): boolean {
  const index = ORDER.indexOf(quality.level);
  if (index <= 0) return false;
  applyLevel(quality, ORDER[index - 1]!);
  return true;
}

export function raiseLevel(quality: Quality): boolean {
  const index = ORDER.indexOf(quality.level);
  if (index >= ORDER.length - 1) return false;
  applyLevel(quality, ORDER[index + 1]!);
  return true;
}

/** What a browser tells about its device. */
export interface Device {
  touch: boolean;
  /** Gigabytes, rounded down to 1, 2, 4 or 8. Safari and Firefox do not tell it. */
  memory?: number;
  cores: number;
  /** Pixels of the screen for one pixel of the page, and the shorter side of the screen in pixels of the page. */
  ratio: number;
  short: number;
}

/** The level for the start. src/core/pace.ts corrects it when the pictures come too slowly. */
export function chooseLevel({ touch, memory, cores, ratio, short }: Device): { level: QualityLevel; mayRise: boolean } {
  if (!touch) return { level: (memory ?? 8) >= 8 && cores >= 8 ? 'high' : 'medium', mayRise: false };
  if (memory !== undefined) {
    if (memory >= 8 && cores >= 6) return { level: 'medium', mayRise: false };
    // A phone with 6 GB says 4. Many of them are quick enough for more, and a few are not.
    return { level: 'low', mayRise: memory >= 4 && cores >= 8 };
  }
  // Safari never tells more than 4 cores on an iPhone, so the screen has to say how new it is: three pixels for one since 2017,
  // apart from the cheaper models of the first years. Tablets are quick, and their large screen shows what is missing.
  return { level: ratio >= 2.9 || short >= 744 ? 'medium' : 'low', mayRise: false };
}

export function detectQuality(forced: QualityLevel | null): Quality {
  const touch = matchMedia('(pointer: coarse)').matches;
  const { level, mayRise } = chooseLevel({
    touch, memory: (navigator as { deviceMemory?: number }).deviceMemory, cores: navigator.hardwareConcurrency || 4,
    ratio: globalThis.devicePixelRatio || 1, short: Math.min(screen.width, screen.height),
  });
  const quality = { touch } as Quality;
  applyLevel(quality, forced ?? level);
  quality.mayRise = !forced && mayRise;
  return quality;
}
