/**
 * The tracks as things: ballast on an even bed, walls where the line is high, and near the camera real rails and the
 * conductor rail. One picture-square of about a kilometre is one or two draw calls, and only the near squares are drawn.
 */
import { Group, Mesh, Sphere, Vector3 } from 'three';
import type { GameContext } from '../core/contracts';
import type { Solid } from '../world/query';
import { MARK } from '../world/build/markings';
import { SolidBuffer } from '../world/build/solid-buffer';
import { markingMaterial, solidMaterial } from '../world/materials';
import { markingGeometry, solidGeometry } from '../world/render/meshes';
import type { Lines } from './line';

const SQUARE = 1000;
/** Half width of the bed at the top, and its depth below the rail head. */
const HALF = 1.72, DEEP = 0.17;
const BALLAST = 0x5e564c, BRICK = 0x7b5a4a, COPING = 0x9b958a, STEEL = 0x8b7f76, POWER = 0x6a5a4e;
/** Rails across the line: distance from its middle, and height of the top above the rail head. The third one is the conductor rail. */
const RAILS = [[-0.75, 0], [0.75, 0], [1.17, 0.07]] as const;
/** The feet of the gull are wider than a rail, metres to each side of its middle. */
const FOOT = 0.1;
/** West of this place the tracks lie on the harbour pier, between platforms. */
const PIER = 175;
/** Metres: the squares are drawn to FAR, the rails in them to NEAR. */
const FAR = { high: 2600, medium: 1700, low: 1100 }, NEAR = 420;

interface Section { x: number; y: number; z: number; nx: number; nz: number; ground: number; deck: boolean; s: number }

/** The end of the stones at one side of a stretch: distance from the middle, and the fall to there at its start and at its end. */
interface Edge { at: number; a: number; b: number }

interface Square {
  x: number; z: number;
  runs: Section[][];
  group: Group;
  rails: Mesh | null;
  work: Generator<void, Mesh> | null;
}

export class Bed {
  readonly group = new Group();
  private readonly squares: Square[] = [];
  private readonly solid = solidMaterial();
  private readonly paint = markingMaterial();
  /** Rails are drawn around the camera: not at the low level, which has painted ones. */
  private steel = false;

  constructor(private readonly lines: Lines, private readonly inRoad: (x: number, z: number) => boolean) {
    this.group.name = 'railway';
  }

  /** Builds everything in small steps. */
  *build(ctx: GameContext): Generator<void> {
    const { world } = ctx;
    const map = new Map<string, Square>();
    const all: Section[][] = [];
    for (const piece of this.lines.pieces) {
      // Every second point is enough for the bed: 10 m.
      const run: Section[] = [];
      const n = Math.max(1, Math.round((piece.count - 1) / 2));
      for (let i = 0; i <= n; i++) {
        const k = Math.round(((piece.count - 1) * i) / n), o = k * 3, p = piece.p;
        const a = Math.max(0, k - 1) * 3, b = Math.min(piece.count - 1, k + 1) * 3;
        const dx = p[b]! - p[a]!, dz = p[b + 2]! - p[a + 2]!, l = Math.hypot(dx, dz) || 1;
        const [x, y, z] = [p[o]!, p[o + 1]!, p[o + 2]!];
        if (x > 6390) continue;
        // The painted line of the map is no ground: these stones cover it.
        const ground = world.groundHeight(x, z), below = world.surface(x, z, y + 0.6), top = below.y - (below.line ?? 0);
        run.push({ x, y, z, nx: -dz / l, nz: dx / l, ground: Math.max(ground, top), deck: top > ground + 1.5, s: (piece.length * k) / (piece.count - 1) });
      }
      if (run.length > 1) all.push(run);
      yield;
    }
    for (const run of all) {
      let part: Section[] = [], key = '';
      const close = () => {
        if (part.length < 2) return;
        let q = map.get(key);
        if (!q) {
          const [i, j] = key.split(',').map(Number) as [number, number];
          map.set(key, (q = { x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, runs: [], group: new Group(), rails: null, work: null }));
        }
        q.runs.push(part);
      };
      for (const s of run) {
        const k = `${Math.floor(s.x / SQUARE)},${Math.floor(s.z / SQUARE)}`;
        if (key && k !== key) {
          part.push(s);
          close();
          part = [];
        }
        key = k;
        part.push(s);
      }
      close();
    }
    yield;
    const beside = yield* this.neighbours(all);
    for (const q of map.values()) {
      const out = new SolidBuffer();
      const position: number[] = [], mark: number[] = [], index: number[] = [];
      for (const run of q.runs) {
        this.body(out, run, beside, (world as { addSolid?(s: Solid): void }).addSolid?.bind(world));
        const base = position.length / 3;
        run.forEach((c, i) => {
          for (const side of [-1, 1]) {
            position.push(c.x + c.nx * 1.6 * side, c.y - DEEP + 0.02, c.z + c.nz * 1.6 * side);
            mark.push(1.6 * side, c.s, 1.6, MARK.rail);
          }
          const hole = i > 0 && this.inRoad((c.x + run[i - 1]!.x) / 2, (c.z + run[i - 1]!.z) / 2);
          if (i && !hole) index.push(base + i * 2 - 2, base + i * 2 - 1, base + i * 2 + 1, base + i * 2 - 2, base + i * 2 + 1, base + i * 2);
        });
        yield;
      }
      const around = (y0: number, y1: number) => new Sphere(new Vector3(q.x, (y0 + y1) / 2, q.z), SQUARE * 0.75 + (y1 - y0));
      const mesh = out.build();
      const body = new Mesh(solidGeometry(mesh, around(mesh.yMin, mesh.yMax)), this.solid);
      body.receiveShadow = true;
      const ballast = new Mesh(markingGeometry({ position: Float32Array.from(position), mark: Float32Array.from(mark), index: Uint32Array.from(index) }, around(mesh.yMin, mesh.yMax)), this.paint);
      ballast.receiveShadow = true;
      ballast.renderOrder = 1;
      q.group.add(body, ballast);
      q.group.visible = false;
      this.group.add(q.group);
      this.squares.push(q);
      yield;
    }
  }

  /** Is there another track close to a side of this point? Then no wall or parapet stands there. */
  private *neighbours(all: readonly Section[][]): Generator<void, (x: number, z: number) => boolean> {
    const cells = new Set<number>();
    const id = (x: number, z: number) => (Math.round(x / 2) + 8192) * 16384 + Math.round(z / 2) + 8192;
    for (const run of all) {
      for (let i = 0; i + 1 < run.length; i++) {
        const a = run[i]!, b = run[i + 1]!, n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5);
        for (let k = 0; k < n; k++) cells.add(id(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n));
      }
      yield;
    }
    return (x, z) => cells.has(id(x, z));
  }

  private body(out: SolidBuffer, run: readonly Section[], beside: (x: number, z: number) => boolean, addSolid?: (s: Solid) => void): void {
    out.at(0, 0, 0);
    const near = (c: Section, side: number) => [2.8, 3.8, 4.8, 5.8, 7].some((d) => beside(c.x + c.nx * d * side, c.z + c.nz * d * side));
    const corner = (c: Section, off: number, y: number): [number, number, number] => [c.x + c.nx * off, y, c.z + c.nz * off];
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i]!, b = run[i + 1]!;
      if (this.inRoad((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
      const high = Math.max(a.y - a.ground, b.y - b.ground);
      const wall = high > 1.6;
      const ya = a.y - DEEP, yb = b.y - DEEP;
      const half = wall ? 2.3 : HALF;
      out.paint(BALLAST, 0, 0.95).quad(corner(a, -half, ya), corner(a, half, ya), corner(b, half, yb), corner(b, -half, yb));
      // For each side: where the stones end, and how far they fall to there, at both ends.
      const ends: Edge[] = [];
      for (const side of [-1, 1]) {
        // A low bed has a slope of loose stone, a high one a brick wall down to the ground.
        // The beds of two tracks side by side meet in the middle.
        const joined = !wall && [3.2, 3.6].some((d) => beside(a.x + a.nx * d * side, a.z + a.nz * d * side)) && [3.2, 3.6].some((d) => beside(b.x + b.nx * d * side, b.z + b.nz * d * side));
        if (joined) {
          const [p, q] = [corner(a, half * side, ya), corner(b, half * side, yb)], [r, t] = [corner(a, 1.95 * side, ya - 0.05), corner(b, 1.95 * side, yb - 0.05)];
          out.paint(BALLAST, 0, 0.92);
          if (side > 0) out.quad(p, r, t, q);
          else out.quad(r, p, q, t);
          ends.push({ at: 1.95, a: 0.05, b: 0.05 });
          continue;
        }
        const spread = wall ? 0 : 0.5 + Math.max(0, high - 0.3) * 1.3;
        const la = Math.min(a.ground, ya) - 0.15, lb = Math.min(b.ground, yb) - 0.15;
        const at = half * side, foot = (half + spread) * side;
        ends.push({ at: half + spread, a: ya - la, b: yb - lb });
        const four = [corner(a, foot, la), corner(b, foot, lb), corner(b, at, yb), corner(a, at, ya)] as const;
        out.paint(wall ? BRICK : BALLAST, 0, wall ? 0.95 : 0.85);
        if (side > 0) out.quad(four[1], four[0], four[3], four[2]);
        else out.quad(...four);
        if ((wall || (a.deck || b.deck) && a.x > PIER) && !near(a, side) && !near(b, side)) this.parapet(out, a, b, ya, yb, side, wall, addSolid);
      }
      if (!addSolid) continue;
      const heightAt = this.standing(a, b, ya, yb, half, ends as [Edge, Edge]);
      const top = Math.max(ya, yb);
      const ring = (left: number, right: number) => {
        const p = [corner(a, -left, 0), corner(a, right, 0), corner(b, right, 0), corner(b, -left, 0)];
        return { xs: p.map((v) => v[0]), zs: p.map((v) => v[2]) };
      };
      if (high > 0.75) addSolid({ ...ring(half, half), bottom: Math.min(a.deck ? ya - 1.2 : a.ground, b.deck ? yb - 1.2 : b.ground) - 0.5, top, heightAt, label: 'Railway' });
      // The stones of a low bed and all slopes: the gull stands on them, and people can step over them.
      if (!wall) addSolid({ ...ring(ends[0]!.at, ends[1]!.at), bottom: Math.min(a.ground, b.ground) - 0.5, top, heightAt, underfoot: true, kind: 'ground' });
    }
  }

  /** The height of the drawn track at a position between two sections: stones, rails and slopes. */
  private standing(a: Section, b: Section, ya: number, yb: number, half: number, ends: readonly [Edge, Edge]): (x: number, z: number) => number {
    const ex = b.x - a.x, ez = b.z - a.z, long = ex * ex + ez * ez || 1;
    return (x, z) => {
      const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / long));
      const off = (x - a.x - ex * t) * (a.nx + (b.nx - a.nx) * t) + (z - a.z - ez * t) * (a.nz + (b.nz - a.nz) * t);
      const y = ya + (yb - ya) * t, over = Math.abs(off) - half;
      if (over > 0) {
        const end = ends[off < 0 ? 0 : 1];
        return y - (end.a + (end.b - end.a) * t) * Math.min(1, over / (end.at - half || 1));
      }
      if (this.steel) for (const [at, up] of RAILS) if (Math.abs(off - at) < FOOT) return y + DEEP + up;
      return y;
    };
  }

  private parapet(out: SolidBuffer, a: Section, b: Section, ya: number, yb: number, side: number, wall: boolean, addSolid?: (s: Solid) => void): void {
    const [i, o] = [2.12 * side, 2.42 * side];
    const p = (c: Section, off: number, y: number) => [c.x + c.nx * off, y, c.z + c.nz * off];
    const h = 1.15;
    const face = (off: number) => {
      const q = [p(a, off, ya - 0.3), p(b, off, yb - 0.3), p(b, off, yb + h), p(a, off, ya + h)] as const;
      if ((off - (i + o) / 2) * side > 0 === side > 0) out.quad(q[1], q[0], q[3], q[2]);
      else out.quad(...q);
    };
    out.paint(wall ? BRICK : 0x5c6a70);
    face(i);
    face(o);
    out.paint(COPING).quad(p(a, i - 0.05 * side, ya + h), p(a, o + 0.05 * side, ya + h), p(b, o + 0.05 * side, yb + h), p(b, i - 0.05 * side, yb + h));
    const ring = [p(a, i - 0.05 * side, 0), p(a, o + 0.05 * side, 0), p(b, o + 0.05 * side, 0), p(b, i - 0.05 * side, 0)];
    const ex = b.x - a.x, ez = b.z - a.z, long = ex * ex + ez * ez || 1;
    addSolid?.({
      xs: ring.map((v) => v[0]!), zs: ring.map((v) => v[2]!), bottom: Math.min(ya, yb) - 0.3, top: Math.max(ya, yb) + h, underfoot: true,
      heightAt: (x, z) => ya + h + (yb - ya) * Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / long)),
    });
  }

  /** Two rails and the conductor rail for the squares around the camera. */
  private *rails(q: Square): Generator<void, Mesh> {
    const out = new SolidBuffer();
    out.at(0, 0, 0);
    for (const run of q.runs) {
      for (let i = 0; i + 1 < run.length; i++) {
        const a = run[i]!, b = run[i + 1]!;
        const strip = (off: number, half: number, top: number, low: number) => {
          const p = (c: Section, o: number, y: number) => [c.x + c.nx * o, c.y + y, c.z + c.nz * o];
          out.quad(p(a, off - half, top), p(a, off + half, top), p(b, off + half, top), p(b, off - half, top));
          out.quad(p(b, off + half, low), p(b, off + half, top), p(a, off + half, top), p(a, off + half, low));
          out.quad(p(a, off - half, low), p(a, off - half, top), p(b, off - half, top), p(b, off - half, low));
        };
        out.paint(STEEL);
        strip(-0.75, 0.035, 0, -DEEP);
        strip(0.75, 0.035, 0, -DEEP);
        if (this.inRoad(a.x, a.z) || this.inRoad(b.x, b.z)) continue;
        out.paint(POWER);
        strip(1.17, 0.05, 0.07, -0.03);
      }
      yield;
    }
    const mesh = out.build();
    const rails = new Mesh(solidGeometry(mesh, new Sphere(new Vector3(q.x, (mesh.yMin + mesh.yMax) / 2, q.z), SQUARE * 0.75)), this.solid);
    rails.receiveShadow = true;
    return rails;
  }

  /** Shows the squares near the camera. Makes rails for one square at a time. */
  update(x: number, z: number, level: keyof typeof FAR): void {
    const far = FAR[level];
    this.steel = level !== 'low';
    let busy = false;
    for (const q of this.squares) {
      const d = Math.hypot(Math.max(0, Math.abs(x - q.x) - SQUARE / 2), Math.max(0, Math.abs(z - q.z) - SQUARE / 2));
      q.group.visible = d < far;
      const wanted = d < NEAR && level !== 'low';
      if (wanted && !q.rails && !busy) {
        busy = true;
        q.work ??= this.rails(q);
        const step = q.work.next();
        if (step.done) {
          q.rails = step.value;
          q.work = null;
          q.group.add(q.rails);
        }
      }
      if (q.rails) q.rails.visible = wanted;
    }
  }
}
