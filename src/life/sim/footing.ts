/** Finds the surface that feet stand on: the ground, a bridge, a pier or a pontoon. No rendering here. */
import { ROAD_FLAG, type RoadData } from '../../core/city';
import type { SurfaceHit } from '../../core/contracts';
import { insideRing } from '../../world/build/polygon';
import type { Footing } from './people';

/** The part of the world that this needs. */
export interface Floor {
  groundHeight(x: number, z: number): number;
  roadHeight(edge: number, at: number): number;
  isWater(x: number, z: number): boolean;
  surface(x: number, z: number, maxY?: number): SurfaceHit;
}

const GROUND = 1, BRIDGE = 2, DECK = 3, NONE = 4;
/** Highest pier or quay, metres above the datum. */
const HIGHEST = 9.5;

export class CityFooting implements Footing {
  private readonly kind: Uint8Array;
  private level = NaN;
  private closed: readonly (readonly number[])[] = [];

  constructor(private readonly roads: RoadData, private readonly world: Floor) {
    this.kind = new Uint8Array(roads.count);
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
    let kind = GROUND;
    for (let k = start[edge]!; k + 1 < start[edge + 1]!; k++) {
      const dx = xs[k + 1]! - xs[k]!, dz = zs[k + 1]! - zs[k]!;
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 6));
      for (let i = 0; i <= n; i++) {
        const x = xs[k]! + (dx * i) / n, z = zs[k]! + (dz * i) / n;
        for (const ring of this.closed) if (insideRing(ring, x, z)) return NONE;
        if (!world.isWater(x, z)) continue;
        if (world.surface(x, z, HIGHEST).kind === 'water') return NONE;
        kind = DECK;
      }
    }
    return kind;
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
    if (kind === DECK) return world.surface(x, z, Math.min(HIGHEST, y + 1.6)).y;
    return world.groundHeight(x, z);
  }

  free(x: number, z: number): boolean {
    const { world } = this;
    return !world.isWater(x, z) && world.surface(x, z).y - world.groundHeight(x, z) < 0.5;
  }
}
