/**
 * The water of the races: where it is deep enough in Chichester Harbour at every tide, how far the next shallow is, and the
 * way from the beach to the start. All of it comes from the ground of the world. No drawing here.
 */
import type { WorldQuery } from '../../core/contracts';

type Ground = Pick<WorldQuery, 'groundHeight'>;

const X0 = 11_700, Z0 = -150, CELL = 10, N = 150;
/** The ground of the race area lies below this, metres above datum: more than a metre under the centreboard at the lowest tide of the year. */
export const DEEP = -3.5;
/** A dinghy with its board up floats in this depth, metres. */
export const AFLOAT = 0.45;

/** Where the boats come from: the beach of the sailing club on the east side of Sandy Point. */
const BEACH = { x: 12_160, from: 870, to: 1150, step: 14 } as const;

export class Water {
  /** Metres to the next shallow water, or 0. */
  private readonly clear = new Float32Array(N * N);
  private readonly world: Ground;

  private constructor(world: Ground) {
    this.world = world;
  }

  /** Looks at the ground, a few rows in each step. */
  static *survey(world: Ground): Generator<void, Water> {
    const water = new Water(world), { clear } = water;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) clear[j * N + i] = i && j && i < N - 1 && j < N - 1 && world.groundHeight(X0 + i * CELL, Z0 + j * CELL) < DEEP ? 1e6 : 0;
      if (j % 6 === 5) yield;
    }
    water.spread(clear);
    return water;
  }

  /** Each cell gets the shortest way to a cell with 0, over eight neighbours. "cost" makes some cells slower, Infinity closes them. */
  private spread(d: Float32Array, cost: ((cell: number) => number) | null = null): void {
    const near = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]] as const;
    for (let round = 0; round < (cost ? 6 : 1); round++) for (const s of [1, -1]) {
      for (let n = 0; n < N * N; n++) {
        const c = s > 0 ? n : N * N - 1 - n, i = c % N, j = (c - i) / N, k = cost ? cost(c) : 1;
        if (k === Infinity) continue;
        for (const [di, dj, w] of near) {
          const a = i + di * s, b = j + dj * s;
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const way = d[b * N + a]! + w * CELL * k;
          if (way < d[c]!) d[c] = way;
        }
      }
    }
  }

  private read(field: Float32Array, x: number, z: number): number {
    const u = Math.min(N - 1.001, Math.max(0, (x - X0) / CELL)), v = Math.min(N - 1.001, Math.max(0, (z - Z0) / CELL));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, c = j * N + i;
    return (field[c]! * (1 - a) + field[c + 1]! * a) * (1 - b) + (field[c + N]! * (1 - a) + field[c + N + 1]! * a) * b;
  }

  /** Metres of deep water round a place. */
  room(x: number, z: number): number {
    return this.read(this.clear, x, z);
  }

  /** Direction to deeper water, as a unit vector. */
  away(x: number, z: number, out: { x: number; z: number }): void {
    const dx = this.room(x + 12, z) - this.room(x - 12, z), dz = this.room(x, z + 12) - this.room(x, z - 12), l = Math.hypot(dx, dz) || 1;
    out.x = dx / l;
    out.z = dz / l;
  }

  /** The way to a place from everywhere in the deep water. */
  wayTo(x: number, z: number): Float32Array {
    const d = new Float32Array(N * N).fill(1e6);
    d[Math.round((z - Z0) / CELL) * N + Math.round((x - X0) / CELL)] = 0;
    // The middle of the channel is better than its edge.
    this.spread(d, (c) => (this.clear[c]! < 15 ? Infinity : this.clear[c]! < 45 ? 2 : 1));
    return d;
  }

  /** A point some cells further on this way. */
  follow(way: Float32Array, x: number, z: number, cells: number, out: { x: number; z: number }): void {
    let i = Math.min(N - 2, Math.max(1, Math.round((x - X0) / CELL))), j = Math.min(N - 2, Math.max(1, Math.round((z - Z0) / CELL)));
    for (let n = 0; n < cells; n++) {
      let best = way[j * N + i]!, bi = i, bj = j;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const d = way[(j + b) * N + i + a];
        if (d !== undefined && d < best) [best, bi, bj] = [d, i + a, j + b];
      }
      if (bi === i && bj === j) break;
      [i, j] = [bi, bj];
    }
    out.x = X0 + i * CELL;
    out.z = Z0 + j * CELL;
  }

  /** Places at the edge of the beach where a dinghy just floats at this level of the sea, each with the deep water in front of it. */
  landings(sea: number): { x: number; z: number; deepX: number }[] {
    const out: { x: number; z: number; deepX: number }[] = [];
    for (let z = BEACH.from; z <= BEACH.to; z += BEACH.step) {
      let deepX: number = BEACH.x;
      while (this.room(deepX, z) < 20 && deepX < BEACH.x + 200) deepX += 5;
      if (this.room(deepX, z) < 20) continue;
      let x = deepX;
      while (x > deepX - 200 && this.world.groundHeight(x - 2, z) < sea - AFLOAT) x -= 2;
      out.push({ x, z, deepX });
    }
    return out;
  }
}

/** The channel buoys in the race area, as the map has them. Boats keep off. */
export const BUOYS: readonly (readonly [x: number, z: number])[] = [
  [12_058, 343], [12_214.1, 558], [12_475.8, 664.4], [12_617.5, 509.8], [12_396.6, 858.6], [12_861.7, 411.7], [11_870.5, -90.3],
];
