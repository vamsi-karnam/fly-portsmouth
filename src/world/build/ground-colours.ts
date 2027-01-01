/** Base colours of the ground classes (sRGB). The ground shader adds grain, wear, wetness and season. */
import { GROUND } from '../../core/city';
import { hash2 } from '../../core/rng';

const TABLE: Record<number, number> = {
  [GROUND.sea]: 0x7d725c, [GROUND.urban]: 0x757470, [GROUND.grass]: 0x6b8344, [GROUND.pitch]: 0x628a42, [GROUND.garden]: 0x7c8159,
  [GROUND.shingle]: 0xb99c74, [GROUND.sand]: 0xcfbd92, [GROUND.mud]: 0x6f6553, [GROUND.lake]: 0x4d5a4c, [GROUND.asphalt]: 0x606164,
  [GROUND.paved]: 0x99948b, [GROUND.yard]: 0x6f6e6a, [GROUND.wood]: 0x4f5d35, [GROUND.cemetery]: 0x6f8449, [GROUND.allotment]: 0x7b7a4d,
  [GROUND.rail]: 0x74695e, [GROUND.playground]: 0x9a6f58, [GROUND.dock]: 0x59605c, [GROUND.saltmarsh]: 0x7d8050, [GROUND.promenade]: 0xa79c8b,
  [GROUND.field]: 0x83824e,
};

/** 0 = hard surface, 1 = grass, soil or sand. Drives the kind of grain in the shader. */
export const NATURAL: Record<number, number> = {
  [GROUND.sea]: 0.7, [GROUND.urban]: 0.12, [GROUND.grass]: 1, [GROUND.pitch]: 1, [GROUND.garden]: 0.8, [GROUND.shingle]: 0.55, [GROUND.sand]: 0.45,
  [GROUND.mud]: 0.65, [GROUND.lake]: 0.7, [GROUND.asphalt]: 0, [GROUND.paved]: 0, [GROUND.yard]: 0.1, [GROUND.wood]: 0.95, [GROUND.cemetery]: 1,
  [GROUND.allotment]: 0.9, [GROUND.rail]: 0.55, [GROUND.playground]: 0.2, [GROUND.dock]: 0.3, [GROUND.saltmarsh]: 0.9, [GROUND.promenade]: 0, [GROUND.field]: 0.95,
};

const cache = new Map<number, [number, number, number]>();
const split = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

export function groundColour(type: number): [number, number, number] {
  let c = cache.get(type);
  if (!c) cache.set(type, (c = split(TABLE[type] ?? TABLE[GROUND.urban]!)));
  return c;
}

/** Young corn, grass for hay, stubble, and ploughed soil. The map tells only that there is a field, so the choice is a guess. */
const CROPS = [0x74833f, 0x7f8c4b, 0x6d8042, 0x9b8c58, 0x7f6f54] as const;

/** Colour of an area. Each field has its own crop. */
export function areaColour(a: { type: number; x0: number; z0: number }): [number, number, number] {
  return a.type === GROUND.field ? split(CROPS[Math.floor(hash2(Math.round(a.x0), Math.round(a.z0)) * CROPS.length)]!) : groundColour(a.type);
}

/** Roads in the overview picture: carriageways, and paved walking streets. */
export const roadTone = (motor: boolean): [number, number, number] => (motor ? [104, 104, 106] : [160, 153, 142]);
