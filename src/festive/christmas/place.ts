/** What a place with decorations is, and small helpers for all of them. */
import type { Group } from 'three';
import type { GameContext } from '../../core/contracts';
import type { P2 } from '../../landmarks/kit';
import type { Decor, Tag } from './decor';

/** The meshes of one version of a place. */
export interface Built {
  group: Group;
  tags: { tag: Tag; group: Group }[];
  /** Parts with a pivot of their own, by name. */
  turners: Map<string, Group>;
}

/** A solid of the world with its real heights. The world keeps the same object, so a change here moves it. */
export interface Held {
  solid: { xs: number[]; zs: number[]; bottom: number; top: number; label?: string };
  bottom: number; top: number;
}

export interface Place {
  id: string;
  /** Origin in the game frame. The builder works in metres from here, with heights above the datum. */
  x: number; z: number;
  /** Rough radius, metres. */
  size: number;
  /** The place floats: heights are above the water, and the bulbs have an image in it. */
  water?: true;
  /** Hours when the huts are open. */
  hours?: readonly [opens: number, closes: number];
  /** Outline that no footway may cross, as x, z of the game frame. */
  shut?: readonly number[];
  /** The far version has all parts in one mesh. In the near version each part is a mesh of its own, so no step is long. */
  parts: readonly ((b: Decor) => void)[];
  /** Moves parts. near is null until the full shape exists. */
  move?(far: Built, near: Built | null, dt: number, ctx: GameContext, solids: readonly Held[]): void;
}

/** Runs fn on the ground at a point, looking along yaw (degrees). */
export function stand(b: Decor, x: number, z: number, yaw: number, fn: () => void, up = 0): void {
  b.at(x, b.floor(x, z) + up, z, yaw, fn);
}

/** A straight street: s metres along it from its start, n metres to the right. */
export interface Street { at(s: number, n: number): P2; yaw: number; long: number }

export function street(a: P2, b: P2): Street {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  return { at: (s, n) => [a[0] + dx * s - dz * n, a[1] + dz * s + dx * n], yaw: (Math.atan2(dx, -dz) * 180) / Math.PI, long };
}

/** The same line in the frame of a place. */
export const from = (o: { x: number; z: number }, ...points: P2[]): P2[] => points.map(([x, z]) => [x - o.x, z - o.z]);
