/**
 * Road paint as thin strips that lie on the ground. The strip carries metres across and along the line, and the
 * shader draws the pattern (dashes, zebra bars, double lines), so the paint is sharp at every distance.
 */
import { boxOf } from './box';
import { inCrossing } from './railway';
import { CONTROL, GROUND, PLACE, ROAD, ROAD_FLAG, type PlaceData, type RoadData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { isMotor } from './city-index';
import type { Area } from './prepare';

/** Patterns of the marking shader (render/markings.ts uses the same numbers). */
export const MARK = {
  dash: 0, solid: 1, doubleYellow: 2, zebra: 3, giveWay: 4, stop: 5, studs: 6, busBox: 7, pitch: 8, longDash: 9, rail: 10, cycle: 11, bay: 12, zigzag: 13,
} as const;

export interface MarkingMesh {
  position: Float32Array;
  /** Metres across (from the middle) and along the strip, half width, pattern. */
  mark: Float32Array;
  index: Uint32Array;
  /** See boxOf(). */
  box: number[];
}

export interface RoadTopology {
  /** For each edge end (2 * edge + 0 for a, + 1 for b): how far the junction reaches into the edge, metres. */
  trim: Float32Array;
  /** 1 when this end gives way to a bigger road. */
  yields: Uint8Array;
  /** The other edge end where exactly two roads meet: one street in two pieces. Otherwise -1. */
  joint: Int32Array;
  length: Float32Array;
}

const RANK = (roads: RoadData, e: number): number =>
  roads.flags[e]! & ROAD_FLAG.roundabout ? 0 : roads.cls[e] === ROAD.livingStreet ? 5.5 : roads.cls[e]!;

/** Junction sizes and right of way, from the class and the direction of the roads that meet. */
export function roadTopology(roads: RoadData): RoadTopology {
  const { start, xs, zs } = roads.lines;
  const length = new Float32Array(roads.count);
  const trim = new Float32Array(roads.count * 2);
  const yields = new Uint8Array(roads.count * 2);
  const joint = new Int32Array(roads.count * 2).fill(-1);
  const ends = new Map<number, number[]>();
  for (let e = 0; e < roads.count; e++) {
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) length[e]! += Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    if (!isMotor(roads.cls[e]!)) continue;
    for (const [side, node] of [roads.a[e]!, roads.b[e]!].entries()) {
      const list = ends.get(node);
      if (list) list.push(e * 2 + side);
      else ends.set(node, [e * 2 + side]);
    }
  }
  /** Unit vector from the junction into the edge. */
  const away = (end: number): [number, number] => {
    const e = end >> 1;
    const k = end & 1 ? start[e + 1]! - 1 : start[e]!;
    const m = end & 1 ? k - 1 : k + 1;
    const dx = xs[m]! - xs[k]!, dz = zs[m]! - zs[k]!;
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  for (const list of ends.values()) {
    if (list.length === 2) [joint[list[0]!], joint[list[1]!]] = [list[1]!, list[0]!];
    if (list.length < 3) continue;
    for (const end of list) {
      const e = end >> 1;
      const [dx, dz] = away(end);
      const rank = RANK(roads, e);
      let reach = 0;
      let bigger = 0;
      for (const other of list) {
        if (other === end) continue;
        const o = other >> 1;
        const [ox, oz] = away(other);
        const cross = Math.abs(dx * oz - dz * ox);
        // A road that goes straight on does not cut this one.
        if (cross < 0.35 && dx * ox + dz * oz < 0) continue;
        reach = Math.max(reach, roads.width[o]! / 2 / Math.max(0.5, cross));
        if (RANK(roads, o) < rank) bigger++;
      }
      // Equal roads at a T: the one that stops gives way.
      if (!bigger && list.length === 3) {
        const straight = list.some((other) => {
          if (other === end) return false;
          const [ox, oz] = away(other);
          return dx * ox + dz * oz < -0.86;
        });
        if (!straight) bigger = 1;
      }
      trim[end] = reach;
      yields[end] = bigger ? 1 : 0;
    }
  }
  return { trim, yields, joint, length };
}

/** A place on this edge where people cross. */
export interface CrossingHere {
  control: number;
  zebra: boolean;
  /** Metres from the start of the edge. */
  at: number;
  /** The road before the crossing (towards a) and behind it (towards b) belongs to this edge. */
  before: boolean;
  behind: boolean;
  /** This edge draws the things that stand in the middle. */
  middle: boolean;
  /** At traffic lights, where the zigzag lines are left out. */
  lights: boolean;
}

/** Nearer to the end of an edge than this, a crossing lies on the end, metres. */
const ON_END = 1.2;

/**
 * The crossings on an edge. Most of them lie exactly where the map cuts a street into two pieces. Both pieces know such
 * a crossing: each draws its own side, and the first one the middle. At the node of a junction there is no room for it.
 */
export function crossingsOn(e: number, controls: ReadonlyMap<number, readonly number[]>, roads: RoadData, topology: RoadTopology): CrossingHere[] {
  const out: CrossingHere[] = [];
  const length = topology.length[e]!;
  const { type, at } = roads.controls;
  const lights = (edge: number) => (controls.get(edge) ?? []).some((c) => type[c] === CONTROL.signal);
  for (const c of controls.get(e) ?? []) {
    if (type[c] !== CONTROL.zebra && type[c] !== CONTROL.crossingSignal) continue;
    const zebra = type[c] === CONTROL.zebra;
    const start = at[c]! <= ON_END, end = at[c]! >= length - ON_END;
    if (!start && !end) {
      out.push({ control: c, zebra, at: at[c]!, before: true, behind: true, middle: true, lights: lights(e) });
      continue;
    }
    const other = topology.joint[e * 2 + (start ? 0 : 1)]!;
    if (other < 0 || (start && end)) continue;
    out.push({ control: c, zebra, at: start ? 0 : length, before: end, behind: start, middle: e < other >> 1, lights: lights(e) || lights(other >> 1) });
  }
  return out;
}

/** What is left of a line when some parts of it are taken away. */
export function remains(from: number, to: number, taken: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (b <= at || a >= to) continue;
    if (a > at) out.push([at, a]);
    at = b;
  }
  if (at < to) out.push([at, to]);
  return out;
}

/** The zigzag lines end here, metres from the crossing. Nobody parks nearer than that (src/life/sim/parking.ts). */
const ZIGZAG_END = 13;
/** From the middle of a crossing to the line where the traffic waits, metres. */
const WAIT = { zebra: 2.6, signal: 3 } as const;

type Height = (x: number, z: number) => number;

class Strips {
  readonly position: number[] = [];
  readonly mark: number[] = [];
  readonly index: number[] = [];
  /** The pattern of the next strips is drawn in this size. */
  size = 1;

  constructor(private readonly height: Height) {}

  /** Strip along a line, moved sideways by "offset" (right of the direction of travel is positive). */
  along(line: ArrayLike<number>, from: number, to: number, offset: number, half: number, kind: number, phase = 0, height = this.height): void {
    if (to - from < 0.4) return;
    let passed = 0;
    let started = false;
    let last = -1;
    const n = line.length / 2;
    for (let i = 0; i + 1 < n; i++) {
      const ax = line[i * 2]!, az = line[i * 2 + 1]!;
      const bx = line[i * 2 + 2]!, bz = line[i * 2 + 3]!;
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-3) continue;
      const s0 = Math.max(from, passed), s1 = Math.min(to, passed + l);
      if (s1 > s0) {
        const tx = (bx - ax) / l, tz = (bz - az) / l;
        const steps = Math.max(1, Math.ceil((s1 - s0) / 4));
        for (let k = started ? 1 : 0; k <= steps; k++) {
          const s = s0 + ((s1 - s0) * k) / steps;
          // At a bend, use the middle direction so the two parts share their points.
          let [nx, nz] = [-tz, tx];
          if (k === steps && passed + l < to && i + 2 < n) [nx, nz] = bend(line, i, nx, nz);
          const x = ax + tx * (s - passed), z = az + tz * (s - passed);
          const p = this.pair(x + nx * (offset - half), z + nz * (offset - half), x + nx * (offset + half), z + nz * (offset + half), half, s - from + phase, kind, height);
          if (last >= 0) this.index.push(last, last + 1, p + 1, last, p + 1, p);
          last = p;
        }
        started = true;
      }
      passed += l;
      if (passed >= to) break;
    }
  }

  /** Straight strip from a to b. */
  line(ax: number, az: number, bx: number, bz: number, half: number, kind: number, phase = 0, height = this.height): void {
    this.along([ax, az, bx, bz], 0, Math.hypot(bx - ax, bz - az), 0, half, kind, phase, height);
  }

  private pair(lx: number, lz: number, rx: number, rz: number, half: number, s: number, kind: number, height: Height): number {
    const k = this.position.length / 3;
    this.position.push(lx, height(lx, lz) + 0.02, lz, rx, height(rx, rz) + 0.02, rz);
    const wide = half / this.size, long = s / this.size;
    this.mark.push(-wide, long, wide, kind, wide, long, wide, kind);
    return k;
  }
}

/** Mitre normal at the joint after segment i. */
function bend(line: ArrayLike<number>, i: number, nx: number, nz: number): [number, number] {
  const dx = line[i * 2 + 4]! - line[i * 2 + 2]!, dz = line[i * 2 + 5]! - line[i * 2 + 3]!;
  const l = Math.hypot(dx, dz) || 1;
  const mx = nx - dz / l, mz = nz + dx / l;
  const dot = (mx * nx + mz * nz) / 2;
  if (dot < 0.3) return [nx, nz];
  return [mx / (2 * dot), mz / (2 * dot)];
}

/** The painted ballast of a railway line lies this much above the ground or the deck, metres. The gull stands on it (query.ts). */
export const TRACK_UP = 0.16;
/** Half of its width. */
export const TRACK_HALF = 1.6;
/** A line that is narrower than this in the map has a small gauge: the seafront railway of Hayling Island. Metres. */
const SMALL = 2;
/** Its gauge of 0.61 m as a part of the painted one. The sleepers and the stones get smaller with it. */
export const SMALL_GAUGE = 0.44;
/** Its rails lie in the shingle and the grass, almost without a bed. */
export const SMALL_UP = 0.06;
/** Size of the painted bed of a railway line, as a part of the one of the main line, and its height. */
export const trackSize = (width: number): number => (width < SMALL ? SMALL_GAUGE : 1);
export const trackUp = (width: number): number => (width < SMALL ? SMALL_UP : TRACK_UP);

export interface MarkingSources {
  roads: RoadData;
  topology: RoadTopology;
  places: PlaceData;
  areas: readonly Area[];
  /** Terrain height, and bridge height for a road point. */
  height: Height;
  deckHeight(edge: number): Height | null;
}

/** The parts of a railway line that do not lie in the road of the level crossing. */
function outside(line: readonly number[], length: number): [number, number][] {
  const out: [number, number][] = [];
  let from = 0, s = 0, inside = false;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i]!, az = line[i + 1]!, bx = line[i + 2]!, bz = line[i + 3]!, l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 2));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, now = inCrossing(ax + (bx - ax) * t, az + (bz - az) * t), at = s + (l * k) / n;
      if (now && !inside) out.push([from, at]);
      if (!now && inside) from = at;
      inside = now;
    }
    s += l;
  }
  if (!inside) out.push([from, length]);
  return out;
}

export function markings(edges: readonly number[], controls: ReadonlyMap<number, number[]>, placeList: readonly number[], areaList: readonly Area[], s: MarkingSources): MarkingMesh {
  const out = new Strips(s.height);
  const { roads, topology } = s;
  const { start, xs, zs } = roads.lines;
  for (const e of edges) {
    const cls = roads.cls[e]!;
    const flags = roads.flags[e]!;
    if (flags & ROAD_FLAG.tunnel) continue;
    const line: number[] = [];
    for (let k = start[e]!; k < start[e + 1]!; k++) line.push(xs[k]!, zs[k]!);
    const length = topology.length[e]!;
    const height = s.deckHeight(e) ?? s.height;
    if (cls === ROAD.rail) {
      // The ballast lies on top of the ground. This also keeps the wide strip free of the humps of the terrain below it.
      // At a level crossing the rails lie in the road (src/rail).
      const size = trackSize(roads.width[e]!), up = trackUp(roads.width[e]!);
      out.size = size;
      for (const [a, b] of outside(line, length)) out.along(line, a, b, 0, TRACK_HALF * size, MARK.rail, 0, (x, z) => height(x, z) + up);
      out.size = 1;
      continue;
    }
    if (!isMotor(cls)) continue;
    const width = roads.width[e]!;
    const half = width / 2;
    const oneway = (flags & ROAD_FLAG.oneway) !== 0;
    const lanes = Math.max(1, roads.lanesF[e]!) + roads.lanesB[e]!;
    const ta = topology.trim[e * 2]!, tb = topology.trim[e * 2 + 1]!;
    const main = cls <= ROAD.tertiary;
    const from = ta ? ta + 1.6 : 0;
    const to = length - (tb ? tb + 1.6 : 0);
    const yieldA = topology.yields[e * 2]! && ta > 0;
    const yieldB = topology.yields[e * 2 + 1]! && tb > 0;

    // At a crossing the zigzag lines take the place of the middle line and of the yellow ones.
    const crossings = crossingsOn(e, controls, roads, topology);
    const middle = !oneway && lanes > 2 && roads.lanesB[e]! > 0 ? -half + (width * roads.lanesF[e]!) / lanes : 0;
    const taken: [number, number][] = [];
    for (const c of crossings) {
      const wait = c.zebra ? WAIT.zebra : WAIT.signal;
      for (const way of [c.before && -1, c.behind && 1]) {
        if (!way) continue;
        const room = way < 0 ? c.at - (ta ? ta + 2.2 : 0) : length - (tb ? tb + 2.2 : 0) - c.at;
        const far = Math.min(room, ZIGZAG_END), zigzag = !c.lights && far - wait > 4;
        const [a, b] = way < 0 ? [c.at - far, c.at - wait - 0.4] : [c.at + wait + 0.4, c.at + far];
        const reach = zigzag ? far : Math.min(room, wait);
        taken.push(way < 0 ? [c.at - reach, c.at] : [c.at, c.at + reach]);
        if (!zigzag) continue;
        for (const offset of oneway ? [0.45 - half, half - 0.45] : [0.45 - half, middle, half - 0.45]) out.along(line, a, b, offset, 0.24, MARK.zigzag, 0, height);
      }
    }
    /** A line along the street with gaps at the crossings. Its dashes go on as if there were no gap. */
    const street = (a: number, b: number, offset: number, halfWidth: number, kind: number) => {
      for (const [p, q] of remains(a, b, taken)) out.along(line, p, q, offset, halfWidth, kind, p - a, height);
    };

    // Middle and lane lines.
    if (main && !oneway && width > 5) {
      street(yieldA ? from : 0, yieldB ? to : length, middle, 0.06, lanes > 2 || length < 40 ? MARK.longDash : MARK.dash);
    } else if (cls === ROAD.residential && !oneway && width > 4.8) {
      // Side streets have a short warning line at the mouth only.
      if (yieldA) out.along(line, from, Math.min(to, from + 9), 0, 0.05, MARK.longDash, 0, height);
      if (yieldB) out.along(line, Math.max(from, to - 9), to, 0, 0.05, MARK.longDash, 0, height);
    }
    if (lanes > 1 && (oneway || lanes > 2)) {
      for (let k = 1; k < lanes; k++) {
        if (!oneway && k === roads.lanesF[e]) continue;
        out.along(line, from, to, (width * k) / lanes - half, 0.05, MARK.dash, 0, height);
      }
    }
    if (flags & ROAD_FLAG.cycleLane && width > 6) {
      for (const side of [1, -1]) out.along(line, from, to, side * (half - 1.5), 0.05, MARK.cycle, 0, height);
    }

    // Double yellow lines: along many main roads, and at the corners of side streets.
    if (cls !== ROAD.service && cls !== ROAD.motorway && !(flags & ROAD_FLAG.bridge)) {
      const all = main && hash2(roads.name[e]! || e, 5) < 0.72;
      for (const side of [1, -1]) {
        const at = side * (half - 0.32);
        const a = ta ? ta + 2.2 : 0, b = length - (tb ? tb + 2.2 : 0);
        if (all) street(a, b, at, 0.16, MARK.doubleYellow);
        else {
          if (ta) street(a, Math.min(b, a + 9), at, 0.16, MARK.doubleYellow);
          if (tb) street(Math.max(a, b - 9), b, at, 0.16, MARK.doubleYellow);
        }
      }
    }

    // Give way lines across the lane that arrives. Traffic drives on the left.
    const across = (at: number, direction: number, kind: number, halfDepth: number, full = false) => {
      const p = pointAt(line, at);
      const [nx, nz] = [-p.tz, p.tx];
      // Travel from a to b keeps to the left, which is the negative side.
      const near = 0.1, far = half - 0.15;
      const [s0, s1] = full || oneway ? [-far, far] : direction > 0 ? [-far, -near] : [near, far];
      out.line(p.x + nx * s0, p.z + nz * s0, p.x + nx * s1, p.z + nz * s1, halfDepth, kind, 0, height);
    };
    if (yieldA && !(oneway && !roads.lanesB[e]) && length > 8) across(ta + 0.7, -1, MARK.giveWay, 0.35);
    if (yieldB && length > 8) across(length - tb - 0.7, 1, MARK.giveWay, 0.35);

    for (const { zebra, at, before, behind, middle: whole } of crossings) {
      const wait = zebra ? WAIT.zebra : WAIT.signal;
      if (zebra && whole) {
        const p = pointAt(line, at);
        out.line(p.x - p.tz * -half, p.z + p.tx * -half, p.x - p.tz * half, p.z + p.tx * half, 1.5, MARK.zebra, 0, height);
      }
      for (const way of [before && -1, behind && 1]) {
        if (!way) continue;
        const room = way < 0 ? at : length - at;
        if (!zebra && room > 1.6) across(at + 1.4 * way, 1, MARK.studs, 0.1, true);
        // Only the traffic that arrives has a line to wait at.
        if (room > wait + 0.6 && !(oneway && way > 0)) across(at + wait * way, -way, zebra ? MARK.giveWay : MARK.stop, zebra ? 0.2 : 0.15);
      }
    }
    for (const c of controls.get(e) ?? []) {
      const type = roads.controls.type[c]!;
      const at = roads.controls.at[c]!;
      const dir = roads.controls.dir[c]!;
      if (type === CONTROL.signal || type === CONTROL.stop) {
        // A signal on the junction node stands at the end of the edge: move the line back out of the junction.
        const b = Math.min(at, length - tb - 1.6), a = Math.max(at, ta + 1.6);
        if (dir >= 0 && at > length * 0.4 && b > 3) across(b, 1, MARK.stop, 0.15);
        if (dir <= 0 && !oneway && at < length * 0.6 && a < length - 3) across(a, -1, MARK.stop, 0.15);
      }
    }
  }

  for (const i of placeList) {
    if (s.places.type[i] !== PLACE.busStop && s.places.type[i] !== PLACE.busShelter) continue;
    busBox(out, edges, s, s.places.x[i]!, s.places.z[i]!);
  }
  for (const a of areaList) {
    if (a.type === GROUND.pitch) pitch(out, a);
    else if (a.type === GROUND.asphalt) parkingBays(out, a);
  }
  return { position: new Float32Array(out.position), mark: new Float32Array(out.mark), index: new Uint32Array(out.index), box: boxOf(out.position) };
}

export function pointAt(line: ArrayLike<number>, at: number): { x: number; z: number; tx: number; tz: number } {
  let passed = 0;
  const n = line.length / 2;
  for (let i = 0; i + 1 < n; i++) {
    const dx = line[i * 2 + 2]! - line[i * 2]!, dz = line[i * 2 + 3]! - line[i * 2 + 1]!;
    const l = Math.hypot(dx, dz);
    if (l > 1e-3 && (passed + l >= at || i + 2 === n)) {
      const t = Math.max(0, Math.min(l, at - passed)) / l;
      return { x: line[i * 2]! + dx * t, z: line[i * 2 + 1]! + dz * t, tx: dx / l, tz: dz / l };
    }
    passed += l;
  }
  return { x: line[0]!, z: line[1]!, tx: 1, tz: 0 };
}

/** Yellow cage at a bus stop, on the nearest road side. */
function busBox(out: Strips, edges: readonly number[], s: MarkingSources, x: number, z: number): void {
  const { start, xs, zs } = s.roads.lines;
  let best = 14;
  let found: [number, number, number, number, number, number] | null = null;
  for (const e of edges) {
    if (!isMotor(s.roads.cls[e]!) || s.roads.cls[e] === ROAD.service) continue;
    for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
      const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!;
      const l = Math.hypot(ex, ez);
      if (l < 6) continue;
      const t = Math.min(1, Math.max(0, ((x - xs[k]!) * ex + (z - zs[k]!) * ez) / (l * l)));
      const d = Math.hypot(x - xs[k]! - ex * t, z - zs[k]! - ez * t);
      if (d < best) {
        best = d;
        const side = ex * (z - zs[k]!) - ez * (x - xs[k]!) > 0 ? 1 : -1;
        const from = Math.max(2, Math.min(l - 3, t * l - 7)), to = Math.min(l - 1, from + 14);
        found = [xs[k]! + (ex / l) * from, zs[k]! + (ez / l) * from, xs[k]! + (ex / l) * to, zs[k]! + (ez / l) * to, side, s.roads.width[e]! / 2];
      }
    }
  }
  if (!found) return;
  const [ax, az, bx, bz, side, half] = found;
  const l = Math.hypot(bx - ax, bz - az);
  if (l < 5) return;
  const nx = (-(bz - az) / l) * side, nz = ((bx - ax) / l) * side;
  const inner = half - 2.6, outer = half - 0.2;
  out.line(ax + nx * inner, az + nz * inner, bx + nx * inner, bz + nz * inner, 0.08, MARK.busBox);
  out.line(ax + nx * inner, az + nz * inner, ax + nx * outer, az + nz * outer, 0.08, MARK.busBox);
  out.line(bx + nx * inner, bz + nz * inner, bx + nx * outer, bz + nz * outer, 0.08, MARK.busBox);
}

/** Middle, axes and half sizes of the tightest box around a ring, tried along its own edges. */
export function tightBox(ring: ArrayLike<number>): { x: number; z: number; ax: number; az: number; hl: number; hw: number } {
  let best = Infinity;
  let out = { x: 0, z: 0, ax: 1, az: 0, hl: 1, hw: 1 };
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i]! - ring[j]!, dz = ring[i + 1]! - ring[j + 1]!;
    const l = Math.hypot(dx, dz);
    if (l < 1) continue;
    const ax = dx / l, az = dz / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < ring.length; k += 2) {
      const u = ring[k]! * ax + ring[k + 1]! * az, v = -ring[k]! * az + ring[k + 1]! * ax;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best) {
      best = area;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      const long = u1 - u0 >= v1 - v0;
      out = {
        x: u * ax - v * az, z: u * az + v * ax, ax: long ? ax : -az, az: long ? az : ax,
        hl: Math.max(u1 - u0, v1 - v0) / 2, hw: Math.min(u1 - u0, v1 - v0) / 2,
      };
    }
  }
  return out;
}

function ringArea(r: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return Math.abs(sum / 2);
}

/** Football pitches, tennis courts and other pitches, by size. */
function pitch(out: Strips, a: Area): void {
  const ring = a.rings[0]!;
  const b = tightBox(ring);
  if (ringArea(ring) < 0.8 * 4 * b.hl * b.hw || b.hw < 4) return;
  const large = b.hl > 22;
  const inset = large ? 2.5 : 1.2;
  const L = Math.min(b.hl - inset, 55), W = Math.min(b.hw - inset, 36);
  if (L < 3 || W < 3) return;
  const w = large ? 0.06 : 0.035;
  const px = (u: number, v: number) => b.x + b.ax * u - b.az * v;
  const pz = (u: number, v: number) => b.z + b.az * u + b.ax * v;
  const line = (u0: number, v0: number, u1: number, v1: number) => out.line(px(u0, v0), pz(u0, v0), px(u1, v1), pz(u1, v1), w, MARK.pitch);
  line(-L, -W, L, -W); line(L, -W, L, W); line(L, W, -L, W); line(-L, W, -L, -W);
  line(0, -W, 0, W);
  if (large && W > 16) {
    const circle: number[] = [];
    for (let i = 0; i <= 20; i++) circle.push(px(Math.cos((i / 10) * Math.PI) * Math.min(9.15, W * 0.35), Math.sin((i / 10) * Math.PI) * Math.min(9.15, W * 0.35)), pz(Math.cos((i / 10) * Math.PI) * Math.min(9.15, W * 0.35), Math.sin((i / 10) * Math.PI) * Math.min(9.15, W * 0.35)));
    out.along(circle, 0, 200, 0, w, MARK.pitch);
    const box = Math.min(20, W * 0.62), deep = Math.min(16.5, L * 0.32);
    for (const e of [1, -1]) {
      line(e * L, -box, e * (L - deep), -box); line(e * (L - deep), -box, e * (L - deep), box); line(e * (L - deep), box, e * L, box);
      line(e * L, -box * 0.45, e * (L - deep * 0.33), -box * 0.45); line(e * (L - deep * 0.33), -box * 0.45, e * (L - deep * 0.33), box * 0.45); line(e * (L - deep * 0.33), box * 0.45, e * L, box * 0.45);
    }
  } else if (!large) {
    line(-L * 0.54, -W * 0.75, L * 0.54, -W * 0.75); line(-L * 0.54, W * 0.75, L * 0.54, W * 0.75);
    line(-L, -W * 0.75, L, -W * 0.75); line(-L, W * 0.75, L, W * 0.75);
  }
}

/** Rows of parking bays along the long direction of a car park. */
function parkingBays(out: Strips, a: Area): void {
  const ring = a.rings[0]!;
  const area = ringArea(ring);
  if (area < 260 || area > 30000) return;
  const b = tightBox(ring);
  const px = (u: number, v: number) => b.x + b.ax * u - b.az * v;
  const pz = (u: number, v: number) => b.z + b.az * u + b.ax * v;
  // One module is bay 4.8 m, aisle 6 m, bay 4.8 m.
  const rows = Math.max(1, Math.floor((b.hw * 2 - 1) / 15.6));
  const start = -((rows * 15.6) / 2) + 2.4;
  for (let r = 0; r < rows; r++) {
    for (const v of [start + r * 15.6, start + r * 15.6 + 10.8]) {
      // Follow the row and keep the parts that lie inside the car park.
      let from = NaN;
      for (let u = -b.hl + 1.5; u <= b.hl - 1.4; u += 2.5) {
        const inside = u + 2.5 < b.hl && within(ring, px(u, v - 2.4), pz(u, v - 2.4)) && within(ring, px(u, v + 2.4), pz(u, v + 2.4)) && !a.rings.slice(1).some((h) => within(h, px(u, v), pz(u, v)));
        if (inside && Number.isNaN(from)) from = u;
        if (!inside && !Number.isNaN(from)) {
          if (u - from > 5) out.line(px(from, v), pz(from, v), px(u - 2.5, v), pz(u - 2.5, v), 2.4, MARK.bay);
          from = NaN;
        }
      }
      if (!Number.isNaN(from)) out.line(px(from, v), pz(from, v), px(b.hl - 2, v), pz(b.hl - 2, v), 2.4, MARK.bay);
    }
  }
}

function within(p: ArrayLike<number>, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const zi = p[i + 1]!, zj = p[j + 1]!;
    if (zi > z !== zj > z && x < ((p[j]! - p[i]!) * (z - zi)) / (zj - zi) + p[i]!) inside = !inside;
  }
  return inside;
}
