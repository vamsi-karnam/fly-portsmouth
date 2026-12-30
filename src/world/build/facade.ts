/** How a wall is divided: houses, floors and the drawing style. The same numbers go to the shader and the geometry. */
import { BUILDING, BUILDING_FLAG, ROOF } from '../../core/city';

/** Drawing styles of the facade shader (render/facade-glsl.ts uses the same numbers). */
export const STYLE = {
  tile: 0, slate: 1, flatRoof: 2, metalRoof: 3, blind: 4, house: 5, shop: 6, flats: 7, tower: 8, office: 9,
  industrial: 10, church: 11, civic: 12, garage: 13, carPark: 14, trim: 15, bay: 16, dormer: 17, canopy: 18, awning: 19,
} as const;

/** Bits of the option byte. */
export const WALL = { front: 1, shopfront: 2, bay: 4, rear: 8, pitched: 16, corner: 32, terrace: 64 } as const;

/** Wall finish, taken from the wall colour index. */
export const FINISH = { brick: 0, render: 1, stone: 2, metal: 3, glass: 4, board: 5, concrete: 6 } as const;

const FINISH_OF_COLOUR = [0, 0, 0, 0, 1, 1, 2, 6, 3, 4, 3, 2, 1, 1, 3, 5] as const;
export const finishOf = (wallColour: number): number => FINISH_OF_COLOUR[wallColour] ?? 0;

const FLOOR_HEIGHT: Partial<Record<number, number>> = {
  [BUILDING.terrace]: 2.75, [BUILDING.semi]: 2.7, [BUILDING.detached]: 2.7, [BUILDING.flats]: 2.8, [BUILDING.tower]: 2.8,
  [BUILDING.shop]: 3.2, [BUILDING.office]: 3.5, [BUILDING.school]: 3.5, [BUILDING.hospital]: 3.6, [BUILDING.civic]: 3.8,
  [BUILDING.hotel]: 3.1, [BUILDING.university]: 3.6, [BUILDING.pub]: 3.1, [BUILDING.carPark]: 3.0, [BUILDING.station]: 4.2,
  [BUILDING.military]: 3.4,
};

export const isHouse = (type: number, flags = 0): boolean =>
  !(flags & BUILDING_FLAG.shopfront) && (type === BUILDING.terrace || type === BUILDING.semi || type === BUILDING.detached);

/** Height of the low wall along the edge of a flat roof. */
export function edgeWall(b: { roof: number; type: number; flags: number; eaves: number; area: number }): number {
  if (b.roof !== ROOF.flat || b.flags & BUILDING_FLAG.outline || b.type === BUILDING.outline || b.type === BUILDING.canopy) return 0;
  return b.area < 45 ? 0.12 : b.eaves > 7 ? 0.8 : 0.45;
}

export function styleOf(type: number, flags: number, eaves: number, area: number): number {
  if (flags & BUILDING_FLAG.shopfront) return STYLE.shop;
  switch (type) {
    case BUILDING.terrace: case BUILDING.semi: case BUILDING.detached: return STYLE.house;
    case BUILDING.flats: case BUILDING.hotel: return eaves > 24 ? STYLE.tower : STYLE.flats;
    case BUILDING.tower: return STYLE.tower;
    case BUILDING.shop: return area > 1800 ? STYLE.industrial : STYLE.shop;
    case BUILDING.pub: return STYLE.house;
    case BUILDING.office: return STYLE.office;
    case BUILDING.industrial: case BUILDING.warehouse: case BUILDING.stadium: return STYLE.industrial;
    case BUILDING.church: return STYLE.church;
    case BUILDING.school: case BUILDING.hospital: case BUILDING.civic: case BUILDING.university: case BUILDING.station:
    case BUILDING.military: return STYLE.civic;
    case BUILDING.garage: case BUILDING.shed: return STYLE.garage;
    case BUILDING.carPark: return STYLE.carPark;
    case BUILDING.canopy: return STYLE.canopy;
    case BUILDING.fort: case BUILDING.pier: return STYLE.blind;
    default: return area > 900 ? STYLE.civic : eaves > 12 ? STYLE.flats : area < 35 ? STYLE.garage : STYLE.house;
  }
}

/** Width of one repeated unit (a house, a shop, a window bay) for each style. */
const UNIT: Partial<Record<number, number>> = {
  [STYLE.house]: 5, [STYLE.shop]: 5.4, [STYLE.flats]: 3.1, [STYLE.tower]: 3.2, [STYLE.office]: 1.5, [STYLE.industrial]: 7,
  [STYLE.church]: 3.6, [STYLE.civic]: 2.9, [STYLE.garage]: 2.9, [STYLE.carPark]: 5,
};

export interface Division {
  units: number;
  floors: number;
}

/**
 * Whole units only, so no window is ever cut by a corner. Long terraces give houses of about 4.5 to 5.5 m. A wall
 * that is too narrow for one window gets 0 units and stays plain.
 */
export function divideFacade(style: number, type: number, width: number, height: number): Division {
  const unit = UNIT[style] ?? 4;
  const smallest = style === STYLE.office ? 1 : style === STYLE.house ? 2.1 : 1.7;
  let units = width < smallest ? 0 : Math.max(1, Math.round(width / unit));
  // One house is one unit, also when it is wide. Two halves of a pair start at 10.5 m.
  if (style === STYLE.house && width < (type === BUILDING.detached ? 14 : type === BUILDING.semi ? 10.5 : 7.4)) units = Math.min(units, 1);
  const floorHeight = FLOOR_HEIGHT[type] ?? (style === STYLE.house ? 2.75 : 3.2);
  let floors = Math.max(1, Math.round(height / floorHeight));
  if (style === STYLE.shop) floors = Math.max(1, 1 + Math.round((height - 3.6) / 2.9));
  if (style === STYLE.garage || style === STYLE.church) floors = 1;
  if (style === STYLE.industrial) floors = Math.max(1, Math.round(height / 6));
  return { units: Math.min(255, units), floors: Math.min(255, floors) };
}

export const roofStyle = (roof: number, colour: number, area: number): number => {
  if (roof === ROOF.flat) return STYLE.flatRoof;
  if (colour === 7 || colour === 6 || colour === 5 || (area > 1200 && colour > 4)) return STYLE.metalRoof;
  if (colour === 8) return STYLE.metalRoof;
  return colour <= 1 ? STYLE.slate : STYLE.tile;
};

const DOOR_SIDE = 1.55;
/** Middle and width of the ground floor window of a house front, for a door on the left. The shader uses the same rule. */
export function houseWindow(unitWidth: number): { x: number; width: number } {
  const free = unitWidth - DOOR_SIDE - 0.3;
  return { x: DOOR_SIDE + free / 2, width: Math.min(1.9, free - 0.3) };
}

/** Column of a block of flats that has balconies. The shader uses the same rule. */
export const hasBalcony = (column: number, seed: number): boolean => (column + seed) % 3 === 1;
