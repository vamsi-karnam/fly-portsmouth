/** Finds the surface that feet stand on: the ground, a bridge, a pier or a pontoon. No rendering here. */
import { ROAD, ROAD_FLAG, type RoadData } from '../../core/city';
import type { SurfaceHit } from '../../core/contracts';
import { insideRing } from '../../world/build/polygon';
import type { Footing } from './people';
import { Walls, type Outlines } from './walls';

/** The part of the world that this needs. */
export interface Floor extends Outlines {
  groundHeight(x: number, z: number): number;
  roadHeight(edge: number, at: number): number;
  isWater(x: number, z: number): boolean;
  surface(x: number, z: number, maxY?: number): SurfaceHit;
}

const GROUND = 1, BRIDGE = 2, DECK = 3, NONE = 4;
/** Highest pier or quay, metres above the datum. */
const HIGHEST = 9.5;
/** Steps, ramps and stages up to this height are a part of the way, metres. */
const LOW = 0.9;
/** Decks of landmarks that a way leads to, and old sea walls with a walk on top. */
const DECKS = /etty|anding|pontoon/, WALKS = /Walls|Battery/;
/** Nobody goes nearer to the middle of a railway track. Squares to look for tracks. Metres. */
const TRACK = 2.2, SQUARE = 50;
const squareOf = (x: number, z: number): number => (Math.floor(x / SQUARE) + 1024) * 4096 + Math.floor(z / SQUARE) + 1024;

export class CityFooting implements Footing {
  readonly walls: Walls;
  private readonly kind: Uint8Array;
  /** Height of the deck of piers and pontoons at their lowest place: a kiosk on a pier is not its floor. */
  private readonly decks = new Map<number, number>();
  private level = NaN;
  private closed: readonly (readonly number[])[] = [];
  /** Pieces of the tracks on the ground, by squares. */
  private rails: Map<number, number[]> | null = null;

  constructor(private readonly roads: RoadData, private readonly world: Floor) {
    this.kind = new Uint8Array(roads.count);
    this.walls = new Walls(world);
  }

  /** Paths on the shore are under water at high tide, so look again when the sea has moved. */
  tide(level: number): void {
    const step = Math.round(level * 2);
    if (step === this.level) return;
    this.level = step;
    this.kind.fill(0);
  }

  /** Closes the ways that go through these outlines, each a list of x, z. A marquee can stand on a path for a season. */
  close(outlines: readonly (readonly number[])[]): void {
    this.closed = outlines;
    this.kind.fill(0);
  }

  private look(edge: number): number {
    const { roads, world } = this;
    if (roads.flags[edge]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp)) return BRIDGE;
    const { start, xs, zs } = roads.lines;
    let kind = GROUND, deck = HIGHEST, all = true;
    for (let k = start[edge]!; k + 1 < start[edge + 1]!; k++) {
      const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 6));
      for (let i = 0; i <= n; i++) {
        const x = xs[k]! + (dx * i) / n, z = zs[k]! + (dz * i) / n;
        for (const ring of this.closed) if (insideRing(ring, x, z)) return NONE;
        if (world.isWater(x, z)) {
          const hit = world.surface(x, z, HIGHEST);
          if (hit.kind === 'water') return NONE;
          deck = Math.min(deck, hit.y);
          kind = DECK;
          continue;
        }
        const ground = world.groundHeight(x, z), label = world.surface(x, z, HIGHEST).label ?? '';
        const { y, kind: under } = world.surface(x, z, DECKS.test(label) ? HIGHEST : ground + LOW);
        // The slope of a railway bed is ground too, and no deck.
        if (label && under !== 'ground' && y > ground + 0.5) {
          deck = Math.min(deck, y);
          kind = DECK;
        }
        all &&= WALKS.test(label);
      }
    }
    if (all && this.isLevel(edge)) {
      deck = HIGHEST;
      kind = DECK;
    }
    if (kind === DECK) this.decks.set(edge, deck);
    return kind;
  }

  /** True when the top of an old wall has no gap along a way. */
  private isLevel(edge: number): boolean {
    const { start, xs, zs } = this.roads.lines;
    for (let k = start[edge]!, last = NaN; k + 1 < start[edge + 1]!; k++) {
      const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!, n = Math.ceil(Math.hypot(dx, dz)) || 1;
      for (let i = 0; i <= n; i++) {
        const { y } = this.world.surface(xs[k]! + (dx * i) / n, zs[k]! + (dz * i) / n, HIGHEST);
        if (Math.abs(y - last) > 0.6) return false;
        last = y;
      }
    }
    return true;
  }
  private of(edge: number): number {
    return this.kind[edge] || (this.kind[edge] = this.look(edge));
  }

  firm(edge: number): boolean {
    return this.of(edge) !== NONE;
  }

  height(edge: number, at: number, x: number, z: number, y: number): number {
    const { world } = this;
    const kind = edge < 0 ? (world.isWater(x, z) ? DECK : GROUND) : this.of(edge);
    if (kind === BRIDGE) return world.roadHeight(edge, at);
    if (kind === DECK) return world.surface(x, z, Math.min((this.decks.get(edge) ?? HIGHEST) + 1.6, HIGHEST, y + 1.6)).y;
    return world.groundHeight(x, z);
  }

  /** False over water, inside of walls, in closed places and on railway tracks. */
  free(x: number, z: number, room = 0): boolean {
    const { world } = this;
    if (world.isWater(x, z) || this.walls.gap(x, world.groundHeight(x, z), z) < room || this.onTrack(x, z)) return false;
    for (const ring of this.closed) if (insideRing(ring, x, z)) return false;
    return true;
  }

  private onTrack(x: number, z: number): boolean {
    const { xs, zs } = this.roads.lines;
    for (const k of (this.rails ??= this.findRails()).get(squareOf(x, z)) ?? []) {
      const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!;
      const t = Math.min(1, Math.max(0, ((x - xs[k]!) * ex + (z - zs[k]!) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - xs[k]! - ex * t, z - zs[k]! - ez * t) < TRACK) return true;
    }
    return false;
  }

  private findRails(): Map<number, number[]> {
    const { cls, flags, count, lines: { start, xs, zs } } = this.roads, out = new Map<number, number[]>();
    for (let e = 0; e < count; e++) {
      if (cls[e] !== ROAD.rail || flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel)) continue;
      for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
        const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!, n = Math.ceil(Math.hypot(dx, dz) / 10) || 1;
        for (let i = 0; i <= n; i++) for (const [a, b] of [[-TRACK, -TRACK], [TRACK, -TRACK], [-TRACK, TRACK], [TRACK, TRACK]] as const) {
          const key = squareOf(xs[k]! + (dx * i) / n + a, zs[k]! + (dz * i) / n + b), list = out.get(key);
          if (!list) out.set(key, [k]);
          else if (list.at(-1) !== k) list.push(k);
        }
      }
    }
    return out;
  }
}
