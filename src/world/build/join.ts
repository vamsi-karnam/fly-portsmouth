/**
 * Pictures that cover both areas of the game. The water and the light of the street lamps use one picture each, so there is
 * no line in the sea between Portsmouth and Hayling Island. Each place comes from the area that owns its square.
 */
import { inHayling } from '../../core/areas';
import { LAMP_STRIDE, lampByte, lampPool, type LampList } from './prepare';
import { stampLight, type Grid } from './raster';

/** Distance to the coast and height of the sea bed of one area, on its terrain grid. */
export interface SeaPart {
  x0: number;
  z0: number;
  step: number;
  nx: number;
  nz: number;
  coast: Float32Array;
  bed: Float32Array;
}

export interface JoinArgs {
  /** Portsmouth and Hayling Island. Their grids have the same step and fit together. */
  sea: readonly [SeaPart, SeaPart];
  lamps: readonly [LampList, LampList];
  /** Frame of the picture with the lamps. */
  grid: Grid;
}

export interface Joined {
  mask: { data: Uint8Array; x0: number; z0: number; step: number; nx: number; nz: number };
  /** One byte for each pixel: the light on the ground, as in the fourth channel of paintOverview(). */
  lamps: Uint8Array;
}

const byte = (v: number) => Math.max(0, Math.min(255, v));
const OPEN = byte(128 - 64 * 2);

/** Two bytes for each terrain point, for the water shader: distance to the coast (0.5 m steps) and height of the sea bed. */
export function seaMask(coast: Float32Array, bed: Float32Array): Uint8Array {
  const out = new Uint8Array(coast.length * 2);
  for (let k = 0; k < coast.length; k++) {
    out[k * 2] = byte(128 + coast[k]! * 2);
    out[k * 2 + 1] = byte(128 + bed[k]! * 16);
  }
  return out;
}

/** The lamps in the squares of one area. */
export function lampsOf(list: LampList, hayling: boolean): LampList {
  const keep: number[] = [];
  for (let i = 0; i < list.count; i++) if (inHayling(list.data[i * LAMP_STRIDE]!, list.data[i * LAMP_STRIDE + 2]!) === hayling) keep.push(i);
  const data = new Float32Array(keep.length * LAMP_STRIDE);
  keep.forEach((from, to) => data.set(list.data.subarray(from * LAMP_STRIDE, (from + 1) * LAMP_STRIDE), to * LAMP_STRIDE));
  return { count: keep.length, data, kind: Uint8Array.from(keep, (i) => list.kind[i]!) };
}

/** Rows of the lamp picture that are made at a time, so the worker needs little memory. */
const BAND = 256;

export function join({ sea, lamps, grid }: JoinArgs): Joined {
  const [a, b] = sea;
  const { step } = a;
  const x0 = Math.min(a.x0, b.x0), z0 = Math.min(a.z0, b.z0);
  const nx = Math.round((Math.max(a.x0 + a.nx * step, b.x0 + b.nx * step) - x0) / step);
  const nz = Math.round((Math.max(a.z0 + a.nz * step, b.z0 + b.nz * step) - z0) / step);
  const mask = new Uint8Array(nx * nz * 2);
  for (let j = 0, k = 0; j < nz; j++) {
    const z = z0 + j * step;
    for (let i = 0; i < nx; i++, k += 2) {
      const x = x0 + i * step;
      const part = inHayling(x, z) ? b : a;
      const c = Math.round((x - part.x0) / step), r = Math.round((z - part.z0) / step);
      // Outside both maps there is the open Solent.
      if (c < 0 || r < 0 || c >= part.nx || r >= part.nz) {
        mask[k] = OPEN;
        continue;
      }
      const at = r * part.nx + c;
      mask[k] = byte(128 + part.coast[at]! * 2);
      mask[k + 1] = byte(128 + part.bed[at]! * 16);
    }
  }
  const light = new Uint8Array(grid.w * grid.h);
  for (let from = 0; from < grid.h; from += BAND) {
    const band: Grid = { ...grid, z0: grid.z0 + from * grid.mpp, h: Math.min(BAND, grid.h - from) };
    const field = new Float32Array(band.w * band.h);
    for (const [n, list] of lamps.entries()) {
      for (let i = 0; i < list.count; i++) {
        const x = list.data[i * LAMP_STRIDE]!, z = list.data[i * LAMP_STRIDE + 2]!;
        if (inHayling(x, z) === (n === 1)) stampLight(field, band, x, z, ...lampPool(list.kind[i]!, grid.mpp));
      }
    }
    for (let k = 0; k < field.length; k++) if (field[k]) light[from * grid.w + k] = lampByte(field[k]!);
  }
  return { mask: { data: mask, x0, z0, step, nx, nz }, lamps: light };
}
