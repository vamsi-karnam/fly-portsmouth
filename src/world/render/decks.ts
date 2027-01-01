/** Piers on piles and floating pontoons, from the ground areas "pier" and "pontoon". One mesh for each square of the city. */
import { Group, Mesh, type Material } from 'three';
import { inHayling } from '../../core/areas';
import { GROUND, type GroundData } from '../../core/city';
import { ringOf, triangulate, type Ring } from '../build/polygon';
import { SolidBuffer } from '../build/solid-buffer';
import type { CityQuery } from '../query';
import { bounds, solidGeometry } from './meshes';

/** Height of a pontoon deck over the water, metres. */
const FREEBOARD = 0.55;
/** Deck of a pier that touches no land nearby, metres above datum. */
const PIER_LEVEL = 3.7;
/** Side of one mesh, metres. */
const SQUARE = 2000;
/** The tide never falls to this level, metres above datum. A pontoon over a deeper bed always floats. */
const LOWEST_TIDE = -2.6;
/** Places where a hand-made landmark brings its own pier or pontoon: x, z, radius. */
const TAKEN: readonly (readonly [number, number, number])[] = [[-127, -96, 34], [-605, 161, 40], [2255, 1975, 110], [480, 1150, 120]];

export class Decks {
  readonly group = new Group();
  /** Pontoons, each with the lowest water level that it follows. */
  private readonly floating: { mesh: Mesh; rest: number }[] = [];
  /** Decks in the squares of Hayling Island. */
  private readonly guests: Mesh[] = [];

  /** "owns" keeps the decks in the squares of one area. Those that another area takes over later are meshes of their own. */
  constructor(ground: GroundData, world: CityQuery, material: Material, owns: (x: number, z: number) => boolean = () => true) {
    this.group.name = 'decks';
    const fixed = new Map<string, SolidBuffer>();
    const loose = new Map<string, SolidBuffer>();
    const square = (set: Map<string, SolidBuffer>, x: number, z: number, rest = 0): SolidBuffer => {
      const key = `${Math.floor(x / SQUARE)}_${Math.floor(z / SQUARE)}_${rest}_${inHayling(x, z) ? 1 : 0}`;
      let out = set.get(key);
      if (!out) set.set(key, (out = new SolidBuffer()));
      return out;
    };
    const { start, xs, zs } = ground.rings;
    for (let i = 0; i < ground.type.length; i++) {
      const type = ground.type[i];
      if ((type !== GROUND.pier && type !== GROUND.pontoon) || ground.ring[i]) continue;
      const outline = ringOf(xs, zs, start[i]!, start[i + 1]!);
      if (outline.length < 6) continue;
      const ring = blunt(outline);
      const n = ring.length / 2;
      let mx = 0, mz = 0;
      for (let k = 0; k < n; k++) {
        mx += ring[k * 2]! / n;
        mz += ring[k * 2 + 1]! / n;
      }
      if (!owns(mx, mz) || TAKEN.some(([x, z, r]) => Math.hypot(mx - x, mz - z) < r)) continue;
      const sx = ring.filter((_, k) => !(k & 1)), sz = ring.filter((_, k) => k & 1);
      if (type === GROUND.pontoon) {
        const rest = restLevel(ring, world);
        slab(square(loose, mx, mz, rest), ring, FREEBOARD, FREEBOARD + 0.5, 0x8d8474, 0x5c5f60);
        // The top follows the tide, so it is read at each query.
        const level = (): number => Math.max(world.seaLevel, rest);
        world.addSolid({ xs: sx, zs: sz, kind: 'ground', get bottom() { return level() - 0.5; }, get top() { return level() + FREEBOARD; } });
        continue;
      }
      const level = pierLevel(ring, world);
      const out = square(fixed, mx, mz);
      slab(out, ring, level, 0.45, 0x9a8f7e, 0x6f675a);
      piles(out, ring, level - 0.4, world);
      world.addSolid({ xs: sx, zs: sz, kind: 'ground', bottom: level - 0.5, top: level });
    }
    const add = (set: Map<string, SolidBuffer>, name: string, each?: (mesh: Mesh, rest: number) => void): void => {
      for (const [key, out] of set) {
        if (!out.count) continue;
        const [i, j, rest, hayling] = key.split('_').map(Number) as [number, number, number, number];
        const built = out.build();
        // A deck belongs to the square of its middle, so it can reach over the border.
        const mesh = new Mesh(solidGeometry(built, bounds(i * SQUARE, j * SQUARE, SQUARE, built.yMin, built.yMax, 150)), material);
        mesh.receiveShadow = mesh.castShadow = true;
        mesh.renderOrder = 3;
        mesh.name = `${name} ${key}`;
        this.group.add(mesh);
        if (hayling) this.guests.push(mesh);
        each?.(mesh, rest);
      }
    };
    add(fixed, 'piers');
    add(loose, 'pontoons', (mesh, rest) => this.floating.push({ mesh, rest }));
  }

  /** Hayling Island brings its own decks. */
  cede(): void {
    for (const mesh of this.guests.splice(0)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }

  update(tide: number): void {
    for (const { mesh, rest } of this.floating) mesh.position.y = Math.max(tide, rest);
  }
}

/**
 * The water level at which a pontoon comes to rest on the mud, in steps of half a metre so that few meshes are necessary.
 * Its moored boats and small jetties rest at about the same height (see berths.ts).
 */
export function restLevel(ring: Ring, world: Pick<CityQuery, 'groundHeight'>): number {
  const beds: number[] = [];
  for (let k = 0; k < ring.length; k += 2) {
    const h = world.groundHeight(ring[k]!, ring[k + 1]!);
    // The shore end of a pontoon can touch the quay.
    if (h < 1) beds.push(h);
  }
  if (!beds.length) return LOWEST_TIDE;
  beds.sort((a, b) => a - b);
  const rest = Math.ceil((beds[beds.length >> 1]! + 0.1) * 2) / 2;
  return rest <= LOWEST_TIDE ? LOWEST_TIDE : Math.min(rest, 0.5);
}

/** The deck joins the quay: the middle height of the land that its edge touches. */
function pierLevel(ring: Ring, world: CityQuery): number {
  const levels: number[] = [];
  for (let k = 0; k < ring.length; k += 2) {
    for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]] as const) {
      const h = world.groundHeight(ring[k]! + dx, ring[k + 1]! + dz);
      if (h > 2) levels.push(h);
    }
  }
  if (!levels.length) return PIER_LEVEL;
  levels.sort((a, b) => a - b);
  return Math.min(6.5, levels[levels.length >> 1]! + 0.06);
}

/**
 * The simplified outlines have lost one corner of many narrow decks, so these end in a needle.
 * Each needle gets a square end again.
 */
export function blunt(p: Ring, width = 1.7): Ring {
  const n = p.length / 2;
  const out: Ring = [];
  for (let k = 0; k < n; k++) {
    const a = (k + n - 1) % n, c = (k + 1) % n;
    const x = p[k * 2]!, z = p[k * 2 + 1]!;
    let ux = p[a * 2]! - x, uz = p[a * 2 + 1]! - z, vx = p[c * 2]! - x, vz = p[c * 2 + 1]! - z;
    const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1;
    ux /= lu; uz /= lu; vx /= lv; vz /= lv;
    // Outside corners only: the ring has the inner side on the left, so the turn is negative with z to the south.
    const outside = ux * vz - uz * vx > 0;
    if (!outside || ux * vx + uz * vz < 0.9 || Math.min(lu, lv) < 4) {
      out.push(x, z);
      continue;
    }
    const sx = ux + vx, sz = uz + vz, l = Math.hypot(sx, sz) || 1;
    const px = (-sz / l) * width * 0.5, pz = (sx / l) * width * 0.5;
    const side = px * ux + pz * uz > 0 ? 1 : -1;
    out.push(x + px * side, z + pz * side, x - px * side, z - pz * side);
  }
  return out;
}

/** Flat plate with sides. The ring runs counter-clockwise when seen from above (negative area with z to the south). */
function slab(out: SolidBuffer, ring: Ring, top: number, depth: number, colour: number, side: number): void {
  out.at(0, 0, 0).paint(colour);
  const first = out.count;
  const n = ring.length / 2;
  for (let k = 0; k < n; k++) out.vertex(ring[k * 2]!, top, ring[k * 2 + 1]!, 0, 1, 0);
  const t = triangulate(ring);
  for (let k = 0; k < t.length; k += 3) out.triangle(first + t[k]!, first + t[k + 1]!, first + t[k + 2]!);
  out.paint(side);
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n;
    const ax = ring[k * 2]!, az = ring[k * 2 + 1]!, bx = ring[q * 2]!, bz = ring[q * 2 + 1]!;
    out.quad([ax, top - depth, az], [bx, top - depth, bz], [bx, top, bz], [ax, top, az]);
  }
}

function piles(out: SolidBuffer, ring: Ring, top: number, world: CityQuery): void {
  const n = ring.length / 2;
  out.paint(0x4d4a42);
  let left = 3;
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n;
    const ax = ring[k * 2]!, az = ring[k * 2 + 1]!, bx = ring[q * 2]!, bz = ring[q * 2 + 1]!;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    // A little inside the edge. The inner side is on the left of the edge.
    const ix = ((bz - az) / l) * 0.4, iz = (-(bx - ax) / l) * 0.4;
    for (; left < l; left += 6) {
      const x = ax + ((bx - ax) * left) / l + ix, z = az + ((bz - az) * left) / l + iz;
      const bed = world.groundHeight(x, z);
      if (bed < 1.5) out.at(x, 0, z).tube(0, 0, Math.max(bed - 0.5, -6), top, 0.22, 0.2, 5, false);
    }
    left -= l;
  }
  out.at(0, 0, 0);
}
