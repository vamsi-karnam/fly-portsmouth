/** On its feet or on the water: where the gull gets to with the next step. No rendering here. */
import { Vector3 } from 'three';
import type { Carrier, GameContext, SurfaceHit, SurfaceKind } from '../core/contracts';

/** Speeds in m/s: a brisk walk, a run with the burst key, backwards, and the same on the water. */
export const WALK = 1.2, RUN = 2.6, BACK = 0.7, PADDLE = 0.8, RUSH = 1.6;
/** Feet climb a step of this height: a kerb, a stair, a rail. They go down a little more. Metres. */
export const RISE = 0.36, FALL = 0.5;
/** Out of the water the bird climbs only onto a beach, a slip or the lowest step. */
const ASHORE = 0.3;
/** The body is a ball of this size, and the bill is so far in front of its middle. It passes above everything that feet can climb. */
const BODY = 0.2, BILL = 0.12;
/** Nobody walks up a bank that rises by more than this over the next bit of ground, metres. */
const BANK = 0.45, NEXT = 0.3;
/** Distance to the edge of the city where the walk ends, metres. */
const BORDER = 45;

/** wall = no way, edge = a deep fall, water = into the water, else a place for the feet. */
export type Step = 'free' | 'wall' | 'edge' | 'water' | 'border';

type Around = Pick<GameContext, 'world' | 'life'>;

export class Feet {
  /** After step(): the new place, the height of the surface there and what it is. */
  x = 0;
  y = 0;
  z = 0;
  kind: SurfaceKind = 'ground';
  label: string | undefined;
  carrier: Carrier | null = null;

  private readonly probe = new Vector3();
  private readonly normal = new Vector3();
  /** Metres of walking until the next look at the edge of the city. */
  private room = 0;

  /** `border` gives the distance to the edge of the city, with the extra room over the sea. */
  constructor(private readonly around: Around, private readonly border: (x: number, z: number) => number) {}

  /** The bird is at another place now. */
  reset(): void {
    this.room = 0;
  }

  /** The highest surface that the feet can reach from a height, with the roofs of vehicles and the decks of boats. */
  private under(x: number, z: number, foot: number): SurfaceHit {
    const moving = this.around.life.surfaces.surfaceAt(x, z, foot + RISE);
    const fixed = this.around.world.surface(x, z, foot + RISE);
    return moving && moving.y > fixed.y ? moving : fixed;
  }

  /** One step of `way` metres in the direction dx, dz, with the feet at the height `foot`. Slides along walls. */
  step(from: { x: number; z: number }, foot: number, dx: number, dz: number, way: number): Step {
    const { world } = this.around;
    this.slide(from, dx, dz, way, foot + RISE + BODY + 0.02);
    if (this.isVehicle(from, dx, dz, foot)) return 'wall';
    if (!this.inside(from, way)) return 'border';
    const { y, kind, label, carrier } = this.under(this.x, this.z, foot);
    this.y = y;
    this.kind = kind;
    this.label = label;
    this.carrier = carrier ?? null;
    // The ground itself has no upper limit: a steep bank is higher than the feet can go.
    if (y - foot > RISE) return 'wall';
    if (kind === 'ground' && world.groundHeight(this.x + dx * NEXT, this.z + dz * NEXT) - foot > BANK) return 'wall';
    if (foot - y > FALL) return 'edge';
    return kind === 'water' ? 'water' : 'free';
  }

  /** The same for a bird that floats. "free" = on dry land now, with the feet on it. */
  swim(from: { x: number; z: number }, level: number, dx: number, dz: number, way: number): Step {
    this.slide(from, dx, dz, way, level + BODY + 0.05);
    if (!this.inside(from, way)) return 'border';
    const { y, kind, label } = this.around.world.surface(this.x, this.z, level + ASHORE);
    this.y = y;
    this.kind = kind;
    this.label = label;
    this.carrier = null;
    if (kind === 'water') return 'water';
    return y - level > ASHORE ? 'wall' : 'free';
  }

  /** A place to hop down to in front of an edge: close below, dry or wet, with room for the body. */
  below(from: { x: number; z: number }, foot: number, dx: number, dz: number, ahead: number, deep: number): boolean {
    const { world, life } = this.around;
    const x = from.x + dx * ahead, z = from.z + dz * ahead;
    const { y, kind } = world.surface(x, z, foot);
    if (foot - y > deep || life.surfaces.touches?.(x, z, y, 0.15)) return false;
    // Nothing may stand on the way there, such as a rail along the edge.
    if (world.collide(this.probe.set((from.x + x) / 2, foot + BODY + 0.1, (from.z + z) / 2), BODY * 0.75, this.normal)) return false;
    return kind === 'water' || !world.collide(this.probe.set(x, y + 0.5, z), 0.25, this.normal);
  }

  /** Moves the body and pushes it out of walls. A push is never much longer than the step, so the bird does not jump. */
  private slide(from: { x: number; z: number }, dx: number, dz: number, way: number, height: number): void {
    const { probe, normal } = this, { world, life } = this.around;
    const x = from.x + dx * way, z = from.z + dz * way;
    const px = x + dx * BILL, pz = z + dz * BILL;
    probe.set(px, height, pz);
    world.collide(probe, BODY, normal);
    life.surfaces.collide?.(probe, BODY, normal);
    const ox = probe.x - px, oz = probe.z - pz, k = Math.min(1, (way * 3) / (Math.hypot(ox, oz) || 1));
    this.x = x + ox * k;
    this.z = z + oz * k;
  }

  /** Cars are too low for the ball above. A bird that stands in the shape of one already may leave it. */
  private isVehicle(from: { x: number; z: number }, dx: number, dz: number, foot: number): boolean {
    const { touches } = this.around.life.surfaces;
    return touches !== undefined && touches(this.x + dx * BILL, this.z + dz * BILL, foot, 0.1) && !touches(from.x, from.z, foot, 0);
  }

  /** False at the edge of the city. The way back is always open. */
  private inside(from: { x: number; z: number }, way: number): boolean {
    this.room -= way;
    if (this.room > 0) return true;
    const distance = this.border(this.x, this.z);
    this.room = Math.max(0, distance - BORDER);
    return distance > BORDER || distance >= this.border(from.x, from.z);
  }
}
