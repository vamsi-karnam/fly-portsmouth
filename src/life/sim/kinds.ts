/** Vehicle types: sizes in metres, behaviour, and how often they appear. No rendering here. */
import type { Carrier } from '../../core/contracts';

export type VehicleKind =
  | 'hatch' | 'saloon' | 'suv' | 'estate' | 'taxi' | 'van' | 'ambulance' | 'lorry' | 'artic' | 'bus' | 'doubledecker'
  | 'motorcycle' | 'bicycle' | 'escooter' | 'ebike';

export interface KindInfo {
  length: number;
  width: number;
  height: number;
  /** From the front bumper to the front axle, and between the axles. */
  overhang: number;
  wheelbase: number;
  /** Strongest normal acceleration, m/s2. */
  pull: number;
  /** Limit from the vehicle itself, m/s. */
  top: number;
  /** Too wide to meet another vehicle in a tight junction. */
  wide: boolean;
  /** Two-wheelers keep to the left edge of the lane. */
  slim: boolean;
  carrier: Carrier['kind'] | null;
  /** Roof for the bird: height, half width, half length, middle behind the front bumper. */
  roof: [y: number, halfX: number, halfZ: number, back: number] | null;
  /** The part behind the hitch of an articulated lorry. */
  trailer?: { length: number; hitch: number; axle: number };
}

const car = (length: number, width: number, height: number, wheelbase: number, roofLength: number, back: number): KindInfo => ({
  length, width, height, overhang: 0.82, wheelbase, pull: 1.7, top: 40, wide: false, slim: false, carrier: 'car', roof: [height, width * 0.36, roofLength / 2, back],
});

export const KINDS: Record<VehicleKind, KindInfo> = {
  hatch: car(4.0, 1.76, 1.47, 2.55, 1.75, 2.35),
  saloon: car(4.65, 1.82, 1.44, 2.78, 1.45, 2.5),
  suv: car(4.5, 1.88, 1.68, 2.68, 2.1, 2.65),
  estate: car(4.68, 1.82, 1.48, 2.78, 2.3, 2.95),
  taxi: car(4.65, 1.82, 1.44, 2.78, 1.45, 2.5),
  van: { length: 5.4, width: 2.0, height: 2.35, overhang: 0.95, wheelbase: 3.3, pull: 1.4, top: 32, wide: false, slim: false, carrier: 'van', roof: [2.37, 0.82, 1.7, 3.5] },
  ambulance: { length: 6.4, width: 2.1, height: 2.75, overhang: 0.95, wheelbase: 3.7, pull: 1.8, top: 34, wide: true, slim: false, carrier: 'van', roof: [2.775, 0.85, 1.9, 4.3] },
  lorry: { length: 8.2, width: 2.42, height: 3.5, overhang: 1.3, wheelbase: 4.7, pull: 0.95, top: 25, wide: true, slim: false, carrier: 'lorry', roof: [3.525, 1.1, 2.8, 5.1] },
  artic: { length: 6.0, width: 2.48, height: 3.7, overhang: 1.35, wheelbase: 3.7, pull: 0.7, top: 25, wide: true, slim: false, carrier: 'lorry', roof: [3.975, 1.12, 5.6, 9.4], trailer: { length: 12.6, hitch: 3.2, axle: 8.4 } },
  bus: { length: 11.4, width: 2.5, height: 3.05, overhang: 2.6, wheelbase: 5.8, pull: 1.0, top: 24, wide: true, slim: false, carrier: 'bus', roof: [3.075, 1.12, 5.0, 5.7] },
  doubledecker: { length: 10.9, width: 2.5, height: 4.3, overhang: 2.6, wheelbase: 5.5, pull: 0.95, top: 22, wide: true, slim: false, carrier: 'bus', roof: [4.325, 1.12, 4.8, 5.5] },
  motorcycle: { length: 2.1, width: 0.78, height: 1.6, overhang: 0.32, wheelbase: 1.42, pull: 2.6, top: 40, wide: false, slim: false, carrier: null, roof: null },
  bicycle: { length: 1.78, width: 0.56, height: 1.75, overhang: 0.34, wheelbase: 1.06, pull: 0.9, top: 6.4, wide: false, slim: true, carrier: null, roof: null },
  escooter: { length: 1.2, width: 0.5, height: 1.85, overhang: 0.12, wheelbase: 0.9, pull: 1.0, top: 5.6, wide: false, slim: true, carrier: null, roof: null },
  ebike: { length: 1.78, width: 0.58, height: 1.75, overhang: 0.34, wheelbase: 1.08, pull: 1.0, top: 6.9, wide: false, slim: true, carrier: null, roof: null },
};

/** Whole length on the road, with the trailer. */
export const fullLength = (k: KindInfo): number => (k.trailer ? k.trailer.hitch + k.trailer.length + 0.6 : k.length);

/**
 * Shares on main roads from the DfT 2025 counts in Portsmouth: cars 80.0 %, vans 14.8 %, lorries 2.9 %, buses 0.7 %,
 * motorcycles 0.8 %, cycles 0.8 %. The buses come from their timetables: see routes.ts. The counts say little about side streets and the sea front, where more people cycle.
 */
export const MAIN_MIX: [VehicleKind, number][] = [
  ['hatch', 34], ['suv', 24], ['saloon', 10], ['estate', 8.5], ['taxi', 3.5], ['van', 14.6], ['ambulance', 0.2], ['lorry', 2.2], ['artic', 0.7],
  ['motorcycle', 0.8], ['bicycle', 0.8], ['escooter', 0.4], ['ebike', 0.3],
];
export const SIDE_MIX: [VehicleKind, number][] = [
  ['hatch', 37], ['suv', 22], ['saloon', 9], ['estate', 8], ['taxi', 3], ['van', 13], ['motorcycle', 1], ['bicycle', 4], ['escooter', 1.8], ['ebike', 1.2],
];

/** Paint colours of cars in the UK, with shares: grey, black, white, blue and red lead the list. */
export const PAINTS: [number, number][] = [
  [0x6d7276, 17], [0x8f9497, 10], [0x17191c, 20], [0xe9eae8, 17], [0x24456f, 9], [0x3f6fa3, 6], [0xa11f22, 7], [0xc9cccd, 7], [0x2f4a3a, 3], [0xb9b29c, 1.5], [0xd98a26, 1.5], [0x5a2f34, 1],
];
