/**
 * Motor traffic network made from the road edges of the city data.
 *
 *   chain     a stretch of road between two real junctions (many short map edges joined together)
 *   link      one direction of a chain, with one track for each lane
 *   junction  one node, or a group of nodes that are so close that a car cannot stop between them
 *   connector the track from a lane through a junction to a lane of the next link
 *
 * Topology is made for the whole city at the start. Curves and conflicts are made when traffic first comes near.
 * Everything drives on the left. No rendering here.
 */
import { CONTROL, PLACE, ROAD, ROAD_FLAG, type PlaceData, type RoadData } from '../../core/city';
import { hash2 } from '../../core/rng';
import { bezier, clamp, Path, resample, roundCorners, smooth, wrapAngle, type PathPoint } from './path';

/** Junction sizes as the world paints them (src/world/build/markings.ts makes them). */
export interface Topology {
  trim: Float32Array;
  yields: Uint8Array;
  length: Float32Array;
}

export interface Ground {
  height(x: number, z: number): number;
  /** Height of a road on a bridge, at a distance from the first node of the edge. */
  road(edge: number, at: number): number;
}

interface Piece {
  edge: number;
  reversed: boolean;
  from: number;
  length: number;
}

export interface Chain {
  readonly id: number;
  readonly pieces: Piece[];
  readonly length: number;
  readonly nodeA: number;
  readonly nodeB: number;
  readonly forward: Link | null;
  readonly backward: Link | null;
  /** Rows of parked cars on the left and right side, seen from A to B. */
  readonly parkLeft: boolean;
  readonly parkRight: boolean;
  /** Both directions share one lane between the parked cars. */
  readonly single: boolean;
  /** Part of a junction: too short to stop on. */
  inner: boolean;
}

/** A place where people cross the road. Both directions of a road share it, and the people use it too. */
export interface Crossing {
  readonly id: number;
  readonly kind: 'zebra' | 'signal';
  readonly x: number;
  readonly z: number;
  readonly edge: number;
  readonly at: number;
  readonly controls: number[];
  /** Signal group of the junction that this crossing belongs to, or -1 when it works alone. */
  group: number;
  /** People who want to cross, and people who are on the road now. */
  waiting: number;
  walking: number;
  /** Seconds since the first person pressed the button. */
  asked: number;
  light: 'red' | 'redAmber' | 'green' | 'amber' | 'flashAmber';
  people: 'stop' | 'go' | 'flashGo';
}

export interface Stop {
  /** Front bumper position on the track. */
  s: number;
  kind: 'signal' | 'crossing' | 'zebra';
  control: number;
  group: number;
  crossing: Crossing | null;
}

export interface BusStop {
  s: number;
  place: number;
}

export class Link {
  readonly tracks: (Track | undefined)[] = [];
  stops: Stop[] = [];
  busStops: BusStop[] = [];
  /** Links that can follow this one. */
  exits: Link[] = [];
  /** No way on from here. */
  dead = false;
  /** A main road that ends here only because the data ends: it goes on in the streets of the next area. */
  gate = false;
  /** Buses and lorries stay on links with this mark: main roads that lead to more main roads. */
  major = false;
  /** Start and end of the lanes, as distance along the chain in the direction of travel. */
  start = 0;
  end = 0;
  yields = false;
  /** See Network.mouth(). -1 = not measured yet. */
  mouth = -1;
  signalled = false;
  junctionIn = -1;
  junctionOut = -1;

  constructor(
    readonly id: number, readonly chain: Chain, readonly along: boolean, readonly lanes: number, readonly other: number,
    /** m/s */
    readonly speed: number, readonly cls: number,
    /** Vehicles in a day in this direction. */
    readonly flow: number, readonly roundabout: boolean, readonly busOnly: boolean, readonly name: number,
  ) {}

  get reverse(): Link | null {
    return this.along ? this.chain.backward : this.chain.forward;
  }
  get length(): number {
    return this.end - this.start;
  }
}

export interface Conflict {
  other: Track;
  /** The part of this track that is too close to the other one. */
  from: number;
  to: number;
  /** End of that part when one of the two vehicles is wide. */
  wideTo: number;
  /** The same ends, measured on the other track. */
  otherTo: number;
  otherWideTo: number;
  /** False when only wide vehicles touch. */
  narrow: boolean;
  /** Both start in the same lane: the one behind simply follows. */
  diverge: boolean;
}

export interface TrackUser {
  s: number;
  length: number;
}

/** One lane of a link, or a connector through a junction. */
export class Track {
  /** Connectors from this lane. Empty until the junction is built. */
  next: Track[] = [];
  readonly conflicts: Conflict[] = [];
  /** Vehicles with some part on this track. "base" added to the vehicle's own s gives the front position here. */
  readonly users: { v: TrackUser; base: number }[] = [];
  /** A vehicle that must wait stops this far before the end. */
  hold = 0;
  /** Left negative, right positive, radians. Connectors only. */
  turn = 0;
  /** Bends of a lane that need less than its usual speed: place, speed, place, speed ... */
  bends: readonly number[] = NO_BENDS;
  /** A way of some metres that changes direction, where a long vehicle needs a part of the lane beside it. */
  turns = false;
  /** Connectors that begin beside this one, in the other lanes of the same road. Lanes find theirs in the link. */
  beside: readonly Track[] = [];
  readonly length: number;

  constructor(
    readonly id: number, readonly path: Path, readonly link: Link | null, readonly lane: number, public speed: number,
    readonly from: Track | null = null, readonly to: Track | null = null, readonly junction: Junction | null = null,
  ) {
    this.length = path.length;
  }
}

export class Junction {
  readonly entries: Link[] = [];
  readonly outs: Link[] = [];
  readonly inner: Chain[] = [];
  connectors: Track[] | null = null;
  /** Vehicles that have the right to be inside. */
  readonly holders: { v: TrackUser; track: Track }[] = [];
  group = -1;
  x = 0;
  z = 0;
  constructor(readonly id: number, readonly nodes: number[]) {}
}

const MPH = 0.44704;
const NO_BENDS: readonly number[] = [];
/** Parked cars stand partly on the pavement, as they do in the narrow terraces of the city. */
export const PARK = { depth: 1.5, centre: 0.55, clear: 15 } as const;
const isUsable = (roads: RoadData, e: number): boolean =>
  (roads.cls[e]! <= ROAD.residential || roads.cls[e] === ROAD.livingStreet) && !(roads.flags[e]! & (ROAD_FLAG.noMotor | ROAD_FLAG.tunnel));

const point: PathPoint = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };

export class Network {
  readonly chains: Chain[] = [];
  readonly links: Link[] = [];
  readonly junctions: Junction[] = [];
  readonly crossings: Crossing[] = [];
  /** Crossing of each control, or -1. */
  readonly crossingOf: Int32Array;
  /** Junction signals: group number to the headings of the traffic at each control. */
  readonly groups = new Map<number, { control: number; heading: number; x: number; z: number; edge: number }[]>();
  private readonly chainOf: Int32Array;
  private trackCount = 0;
  ready = false;

  /** "beyond" tells which places belong to the next area. */
  constructor(readonly roads: RoadData, readonly topology: Topology, private readonly places: PlaceData, private readonly ground: Ground, private readonly beyond: (x: number, z: number) => boolean = () => false) {
    this.chainOf = new Int32Array(roads.count).fill(-1);
    this.crossingOf = new Int32Array(roads.controls.edge.length).fill(-1);
  }

  /** Makes the topology in small steps, so the game can spread the work over many frames. */
  *prepare(): Generator<void> {
    yield* this.makeChains();
    yield* this.makeJunctions();
    yield* this.makeStops();
    yield* this.makeExits();
    yield* this.makeBusStops();
    this.ready = true;
  }

  // ---------------------------------------------------------------- topology

  private *makeChains(): Generator<void> {
    const { roads, topology } = this;
    const ends = new Map<number, number[]>();
    for (let e = 0; e < roads.count; e++) {
      if (!isUsable(roads, e)) continue;
      for (const [side, node] of [roads.a[e]!, roads.b[e]!].entries()) {
        const list = ends.get(node);
        if (list) list.push(e * 2 + side);
        else ends.set(node, [e * 2 + side]);
      }
      if ((e & 1023) === 0) yield;
    }
    const kind = (e: number) => (roads.flags[e]! & ROAD_FLAG.roundabout ? 1 : 0) | (roads.flags[e]! & ROAD_FLAG.busOnly ? 2 : 0);
    /** Lanes that run away from the given end of an edge. */
    const away = (end: number) => (end & 1 ? roads.lanesB[end >> 1]! : roads.lanesF[end >> 1]!);
    const towards = (end: number) => (end & 1 ? roads.lanesF[end >> 1]! : roads.lanesB[end >> 1]!);
    const joint = (node: number): boolean => {
      const list = ends.get(node)!;
      if (list.length !== 2) return false;
      const [p, q] = list as [number, number];
      return p >> 1 !== q >> 1 && away(p) === towards(q) && towards(p) === away(q) && kind(p >> 1) === kind(q >> 1);
    };
    const done = new Uint8Array(roads.count);
    const walk = (first: number) => {
      const pieces: Piece[] = [];
      let end = first;
      let length = 0;
      for (;;) {
        const e = end >> 1;
        done[e] = 1;
        pieces.push({ edge: e, reversed: (end & 1) === 1, from: length, length: topology.length[e]! });
        length += topology.length[e]!;
        const node = end & 1 ? roads.a[e]! : roads.b[e]!;
        if (!joint(node)) break;
        const next = ends.get(node)!.find((o) => o >> 1 !== e)!;
        if (done[next >> 1]) break;
        end = next;
      }
      this.addChain(pieces, length);
    };
    let n = 0;
    for (const [node, list] of ends) {
      if (!joint(node)) for (const end of list) if (!done[end >> 1]) walk(end);
      if ((++n & 255) === 0) yield;
    }
    // Rings without any junction.
    for (const list of ends.values()) for (const end of list) if (!done[end >> 1]) walk(end);
  }

  private addChain(pieces: Piece[], length: number): void {
    const { roads } = this;
    const id = this.chains.length;
    const main = pieces.reduce((best, p) => (p.length > best.length ? p : best));
    const e = main.edge;
    const first = pieces[0]!, last = pieces[pieces.length - 1]!;
    const nodeA = first.reversed ? roads.b[first.edge]! : roads.a[first.edge]!;
    const nodeB = last.reversed ? roads.a[last.edge]! : roads.b[last.edge]!;
    const flags = roads.flags[e]!;
    const lanesA = main.reversed ? roads.lanesB[e]! : roads.lanesF[e]!;
    const lanesB = main.reversed ? roads.lanesF[e]! : roads.lanesB[e]!;
    const cls = roads.cls[e]!;
    const width = Math.min(...pieces.map((p) => roads.width[p.edge]!));
    const park = this.parking(e, cls, width, lanesA, lanesB, flags, length, id);
    const chain = { id, pieces, length, nodeA, nodeB, forward: null as Link | null, backward: null as Link | null, inner: false, ...park };
    const both = lanesA > 0 && lanesB > 0;
    // Streets without a count still have some traffic.
    const flow = Math.max(roads.flow[e]! * 100, cls <= ROAD.tertiary ? 3000 : 500) / (both ? 2 : 1);
    const speed = clamp(roads.speed[e] || 20, 15, 70) * MPH;
    const make = (along: boolean, lanes: number, other: number) => {
      const link = new Link(this.links.length, chain, along, lanes, other, speed, cls, flow, (flags & ROAD_FLAG.roundabout) !== 0, (flags & ROAD_FLAG.busOnly) !== 0, roads.name[e]!);
      this.links.push(link);
      return link;
    };
    if (lanesA) chain.forward = make(true, lanesA, lanesB);
    if (lanesB) chain.backward = make(false, lanesB, lanesA);
    this.chains.push(chain);
    for (const p of pieces) this.chainOf[p.edge] = id;
  }

  /** Decides on which sides of a street cars are parked, from the width and a stable random value. */
  private parking(e: number, cls: number, width: number, lanesA: number, lanesB: number, flags: number, length: number, id: number): { parkLeft: boolean; parkRight: boolean; single: boolean } {
    const none = { parkLeft: false, parkRight: false, single: false };
    if (length < 36 || flags & (ROAD_FLAG.bridge | ROAD_FLAG.ramp | ROAD_FLAG.roundabout | ROAD_FLAG.busOnly)) return none;
    const { roads } = this;
    const r = hash2(roads.name[e]! || e, 31), side = hash2(id, 7) < 0.5;
    const lanes = lanesA + lanesB;
    if (cls === ROAD.residential || cls === ROAD.livingStreet) {
      const free = width - PARK.depth * 2;
      if (lanes === 1) return free >= 2.5 ? { parkLeft: true, parkRight: true, single: false } : width >= 4.4 ? { parkLeft: side, parkRight: !side, single: false } : none;
      if (lanes > 2) return none;
      if (free >= 4.6) return { parkLeft: true, parkRight: true, single: false };
      if (free >= 2.5 && r < 0.78) return { parkLeft: true, parkRight: true, single: true };
      return width >= 5.6 && r < 0.96 ? { parkLeft: side, parkRight: !side, single: false } : none;
    }
    // Main streets: only where the world paints no double yellow lines (the same rule as in markings.ts).
    if (cls >= ROAD.primary && lanes <= 2 && width >= 6.9 && hash2(roads.name[e]! || e, 5) >= 0.72) return { parkLeft: side, parkRight: !side, single: false };
    return none;
  }

  private *makeJunctions(): Generator<void> {
    const { roads, chains } = this;
    const root = new Map<number, number>();
    const find = (n: number): number => {
      let r = n;
      while (root.has(r) && root.get(r) !== r) r = root.get(r)!;
      root.set(n, r);
      return r;
    };
    const union = (a: number, b: number) => void root.set(find(a), find(b));
    yield;
    // How far each chain end must stay away from the others at its node.
    const atNode = new Map<number, { chain: Chain; end: 0 | 1; dx: number; dz: number; width: number }[]>();
    for (const c of chains) {
      for (const end of [0, 1] as const) {
        const [dx, dz] = this.direction(c, end);
        const piece = end ? c.pieces[c.pieces.length - 1]! : c.pieces[0]!;
        const item = { chain: c, end, dx, dz, width: roads.width[piece.edge]! };
        const node = end ? c.nodeB : c.nodeA;
        const list = atNode.get(node);
        if (list) list.push(item);
        else atNode.set(node, [item]);
      }
      if ((c.id & 255) === 0) yield;
    }
    yield;
    const setback = new Float32Array(chains.length * 2);
    let n = 0;
    for (const list of atNode.values()) {
      for (const p of list) {
        const piece = p.end ? p.chain.pieces[p.chain.pieces.length - 1]! : p.chain.pieces[0]!;
        const side = (p.end === 1) !== piece.reversed ? 1 : 0;
        let trim = this.topology.trim[piece.edge * 2 + side]!;
        for (const q of list) {
          if (q === p) continue;
          const dot = p.dx * q.dx + p.dz * q.dz;
          if (dot < 0.55) continue;
          // Two roads at a small angle: stay back until there is room for both.
          const half = Math.sqrt(Math.max(0.0025, (1 - dot) / 2));
          trim = Math.max(trim, Math.min(26, (p.width / 2 + q.width / 2) / (2 * half)));
        }
        setback[p.chain.id * 2 + p.end] = list.length < 2 ? 0 : Math.max(trim, 2.4);
      }
      if ((++n & 511) === 0) yield;
    }
    yield;
    // Two signals of one junction with only a short road between them work as one junction.
    const served = new Map<number, number>();
    const { controls } = roads;
    for (let c = 0; c < controls.edge.length; c++) {
      if (controls.type[c] !== CONTROL.signal || !controls.group[c]) continue;
      const chain = chains[this.chainOf[controls.edge[c]!]!];
      if (!chain) continue;
      const piece = chain.pieces.find((p) => p.edge === controls.edge[c])!;
      const toB = controls.dir[c]! > 0 !== piece.reversed;
      const at = piece.from + (piece.reversed ? piece.length - controls.at[c]! : controls.at[c]!);
      if ((toB ? chain.length - at : at) < 45) served.set(toB ? chain.nodeB : chain.nodeA, controls.group[c]!);
    }
    yield;
    for (const c of chains) {
      if ((c.id & 1023) === 0) yield;
      const free = c.length - setback[c.id * 2]! - setback[c.id * 2 + 1]!;
      const group = served.get(c.nodeA);
      const joined = group !== undefined && group === served.get(c.nodeB) && c.length < 34;
      if (c.nodeA !== c.nodeB && (free < 7.5 || joined)) {
        c.inner = true;
        union(c.nodeA, c.nodeB);
      }
    }
    yield;
    const byRoot = new Map<number, Junction>();
    const junctionAt = (node: number): Junction => {
      const r = find(node);
      let j = byRoot.get(r);
      if (!j) {
        j = new Junction(this.junctions.length, []);
        byRoot.set(r, j);
        this.junctions.push(j);
      }
      return j;
    };
    for (const node of atNode.keys()) {
      const j = junctionAt(node);
      j.nodes.push(node);
      j.x += roads.nodeX[node]!;
      j.z += roads.nodeZ[node]!;
      const group = served.get(node);
      if (group !== undefined) j.group = group;
      if ((++n & 511) === 0) yield;
    }
    for (const j of this.junctions) {
      j.x /= j.nodes.length;
      j.z /= j.nodes.length;
    }
    yield;
    for (const c of chains) {
      if ((c.id & 511) === 0) yield;
      const a = junctionAt(c.nodeA), b = junctionAt(c.nodeB);
      if (c.inner) {
        a.inner.push(c);
        continue;
      }
      const sa = Math.min(setback[c.id * 2]!, c.length * 0.4), sb = Math.min(setback[c.id * 2 + 1]!, c.length * 0.4);
      for (const link of [c.forward, c.backward]) {
        if (!link) continue;
        const [from, to, s0, s1] = link.along ? [a, b, sa, sb] : [b, a, sb, sa];
        link.start = s0 ? s0 + 0.8 : 0;
        link.end = c.length - (s1 ? s1 + 1.4 : 0);
        link.junctionIn = from.id;
        link.junctionOut = to.id;
        const last = link.along ? c.pieces[c.pieces.length - 1]! : c.pieces[0]!;
        link.yields = this.topology.yields[last.edge * 2 + (last.reversed === link.along ? 0 : 1)] === 1;
        to.entries.push(link);
        from.outs.push(link);
      }
    }
  }

  /** Unit vector from the end of a chain into the chain, a few metres long so that small kinks do not count. */
  private direction(c: Chain, end: 0 | 1): [number, number] {
    const line = this.centre(c, end === 0);
    let i = 1;
    let passed = 0;
    while (i < line.length / 2 - 1 && (passed += Math.hypot(line[i * 2]! - line[i * 2 - 2]!, line[i * 2 + 1]! - line[i * 2 - 1]!)) < 7) i++;
    const dx = line[i * 2]! - line[0]!, dz = line[i * 2 + 1]! - line[1]!;
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }

  /** Middle line of a chain as x, z pairs, in one of the two directions. */
  private centre(c: Chain, along: boolean): number[] {
    const { start, xs, zs } = this.roads.lines;
    const out: number[] = [];
    for (let n = 0; n < c.pieces.length; n++) {
      const p = c.pieces[along ? n : c.pieces.length - 1 - n]!;
      const back = p.reversed === along;
      const from = start[p.edge]!, to = start[p.edge + 1]!;
      for (let i = n ? 1 : 0; i < to - from; i++) {
        const k = back ? to - 1 - i : from + i;
        out.push(xs[k]!, zs[k]!);
      }
    }
    return out;
  }

  private *makeStops(): Generator<void> {
    const { controls } = this.roads;
    const near = new Map<number, Crossing[]>();
    const cell = (x: number, z: number) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
    for (let c = 0; c < controls.edge.length; c++) {
      if ((c & 255) === 255) yield;
      const type = controls.type[c]!;
      const edge = controls.edge[c]!;
      const at = clamp(controls.at[c]!, 0, this.topology.length[edge]!);
      const p = this.edgePoint(edge, at);
      if (type === CONTROL.signal && controls.group[c]) {
        const dir = controls.dir[c]! || 1;
        const item = { control: c, heading: Math.atan2(p.tx * dir, -p.tz * dir), x: p.x, z: p.z, edge };
        const list = this.groups.get(controls.group[c]!);
        if (list) list.push(item);
        else this.groups.set(controls.group[c]!, [item]);
      }
      if (type !== CONTROL.zebra && type !== CONTROL.crossingSignal) continue;
      // The same crossing is stored on both edges when it lies on a node.
      const kind = type === CONTROL.zebra ? 'zebra' : 'signal';
      let found: Crossing | undefined;
      for (let gx = -1; gx <= 1 && !found; gx++) {
        for (let gz = -1; gz <= 1 && !found; gz++) {
          found = near.get(cell(p.x + gx * 8, p.z + gz * 8))?.find((o) => o.kind === kind && Math.hypot(o.x - p.x, o.z - p.z) < 3.5);
        }
      }
      if (!found) {
        found = { id: this.crossings.length, kind, x: p.x, z: p.z, edge, at, controls: [], group: -1, waiting: 0, walking: 0, asked: 0, light: 'green', people: 'stop' };
        this.crossings.push(found);
        const key = cell(p.x, p.z);
        const list = near.get(key);
        if (list) list.push(found);
        else near.set(key, [found]);
      }
      found.controls.push(c);
      this.crossingOf[c] = found.id;
    }

    yield;
    const byEdge = new Map<number, number[]>();
    for (let c = 0; c < controls.edge.length; c++) {
      const list = byEdge.get(controls.edge[c]!);
      if (list) list.push(c);
      else byEdge.set(controls.edge[c]!, [c]);
    }
    for (const chain of this.chains) {
      if ((chain.id & 255) === 0) yield;
      for (const link of [chain.forward, chain.backward]) {
        if (!link || chain.inner) continue;
        for (const p of chain.pieces) {
          for (const c of byEdge.get(p.edge) ?? []) {
            const type = controls.type[c]!;
            const against = p.reversed === link.along;
            const dir = controls.dir[c]! * (against ? -1 : 1);
            if (dir < 0) continue;
            const along = p.from + (p.reversed ? p.length - controls.at[c]! : controls.at[c]!);
            const at = link.along ? along : chain.length - along;
            const crossing = this.crossingOf[c]! >= 0 ? this.crossings[this.crossingOf[c]!]! : null;
            if (type === CONTROL.signal) {
              if (!controls.group[c]) continue;
              const s = Math.min(at - 0.5, link.end);
              if (link.end - s > 60) continue;
              link.signalled = true;
              link.stops.push({ s: s - link.start, kind: 'signal', control: c, group: controls.group[c]!, crossing: null });
            } else if (crossing) {
              const s = Math.min(at - (type === CONTROL.zebra ? 3.2 : 3.6), link.end);
              if (s < link.start + 0.5 || link.stops.some((o) => o.crossing === crossing)) continue;
              const group = this.junctions[link.junctionOut]!.group;
              const back = this.junctions[link.junctionIn]!.group;
              if (type === CONTROL.crossingSignal && link.end - at < 24 && group >= 0) crossing.group = group;
              else if (type === CONTROL.crossingSignal && at - link.start < 24 && back >= 0) crossing.group = back;
              link.stops.push({ s: s - link.start, kind: type === CONTROL.zebra ? 'zebra' : 'crossing', control: c, group: -1, crossing });
            }
          }
        }
        link.stops.sort((p, q) => p.s - q.s);
        // The map often has two signals of one junction a few metres apart. They change together, so there is one line for
        // both: otherwise a driver who is too close for the first line would stop at the second one, across the first.
        link.stops = link.stops.filter((b) => b.kind !== 'signal' || !link.stops.some((a) => a.kind === 'signal' && a.group === b.group && (a.s < b.s || (a.s === b.s && a.control < b.control)) && b.s - a.s < 12));
      }
    }
  }

  /** Point and direction on the middle line of an edge. */
  edgePoint(edge: number, at: number): { x: number; z: number; tx: number; tz: number } {
    const { start, xs, zs } = this.roads.lines;
    let k = start[edge]!;
    const last = start[edge + 1]! - 1;
    let left = at;
    let l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    while (k < last - 1 && left > l) {
      left -= l;
      k++;
      l = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
    }
    const tx = (xs[k + 1]! - xs[k]!) / (l || 1), tz = (zs[k + 1]! - zs[k]!) / (l || 1);
    return { x: xs[k]! + tx * Math.min(left, l), z: zs[k]! + tz * Math.min(left, l), tx, tz };
  }

  private *makeExits(): Generator<void> {
    for (const link of this.links) {
      if (link.junctionOut < 0) continue;
      link.exits = this.waysOut(link).map((w) => w.link);
      if (!link.exits.length) {
        const line = this.centre(link.chain, link.along);
        link.gate = link.cls <= ROAD.tertiary && this.beyond(line[line.length - 2]!, line[line.length - 1]!);
        link.dead = !link.gate;
      }
      if ((link.id & 127) === 0) yield;
    }
    // A street that leads only to dead ends is a dead end too.
    for (let changed = true; changed; ) {
      yield;
      changed = false;
      for (const link of this.links) {
        if (link.dead || link.gate || link.junctionOut < 0) continue;
        if (link.exits.every((x) => x.dead || x.busOnly)) link.dead = changed = true;
      }
    }
    for (const link of this.links) link.major = link.junctionOut >= 0 && !link.dead && link.cls >= ROAD.primary && link.cls <= ROAD.tertiary && !link.chain.single;
    for (let changed = true; changed; ) {
      yield;
      changed = false;
      for (const link of this.links) {
        if (!link.major || link.gate || link.exits.some((x) => x.major)) continue;
        link.major = false;
        changed = true;
      }
    }
  }

  /** Links that can be reached through the junction at the end of a link, with the inner chains on the way. */
  private waysOut(link: Link): { link: Link; via: { chain: Chain; along: boolean }[] }[] {
    const j = this.junctions[link.junctionOut]!;
    const node = link.along ? link.chain.nodeB : link.chain.nodeA;
    const out: { link: Link; via: { chain: Chain; along: boolean }[] }[] = [];
    const seen = new Set([node]);
    let front: { node: number; via: { chain: Chain; along: boolean }[]; run: number }[] = [{ node, via: [], run: 0 }];
    while (front.length) {
      front.sort((a, b) => a.run - b.run);
      const { node: n, via, run } = front.shift()!;
      for (const o of j.outs) if ((o.along ? o.chain.nodeA : o.chain.nodeB) === n && o.chain !== link.chain) out.push({ link: o, via });
      for (const c of j.inner) {
        for (const along of [true, false]) {
          if (!(along ? c.forward : c.backward) || (along ? c.nodeA : c.nodeB) !== n) continue;
          const next = along ? c.nodeB : c.nodeA;
          if (seen.has(next)) continue;
          seen.add(next);
          front.push({ node: next, via: [...via, { chain: c, along }], run: run + c.length });
        }
      }
    }
    return out;
  }

  private *makeBusStops(): Generator<void> {
    const { places } = this;
    const cells = new Map<number, number[]>();
    const key = (x: number, z: number) => (Math.floor(x / 60) + 2048) * 4096 + Math.floor(z / 60) + 2048;
    for (let i = 0; i < places.count; i++) {
      if (places.type[i] !== PLACE.busStop && places.type[i] !== PLACE.busShelter) continue;
      const k = key(places.x[i]!, places.z[i]!);
      const list = cells.get(k);
      if (list) list.push(i);
      else cells.set(k, [i]);
    }
    yield;
    const best = new Map<number, { d: number; link: Link; s: number }>();
    for (const link of this.links) {
      if ((link.id & 127) === 0) yield;
      if (link.dead || link.junctionOut < 0 || link.cls > ROAD.residential || link.length < 24) continue;
      const line = this.centre(link.chain, link.along);
      let passed = 0;
      for (let i = 0; i + 3 < line.length; i += 2) {
        const ax = line[i]!, az = line[i + 1]!, ex = line[i + 2]! - ax, ez = line[i + 3]! - az;
        const l = Math.hypot(ex, ez);
        if (l < 0.1) continue;
        for (let gx = -1; gx <= 1; gx++) {
          for (let gz = -1; gz <= 1; gz++) {
            for (const p of cells.get(key(ax + ex / 2 + gx * 60, az + ez / 2 + gz * 60)) ?? []) {
              const px = places.x[p]! - ax, pz = places.z[p]! - az;
              const t = clamp((px * ex + pz * ez) / l, 0, l);
              // The stop must be on the left side of the travel direction.
              if (ex * pz - ez * px > 0) continue;
              const d = Math.hypot(px - (ex / l) * t, pz - (ez / l) * t);
              const s = passed + t - link.start;
              if (d > 11 || s < 14 || s > link.length - 9) continue;
              const old = best.get(p);
              if (!old || d < old.d) best.set(p, { d, link, s });
            }
          }
        }
        passed += l;
      }
    }
    for (const [place, { link, s }] of best) {
      // Stops at a crossing or at another stop would block it.
      if (link.stops.some((o) => Math.abs(o.s - s) < 12) || link.busStops.some((o) => Math.abs(o.s - s) < 20)) continue;
      link.busStops.push({ s: s + 3, place });
    }
    for (const link of this.links) link.busStops.sort((a, b) => a.s - b.s);
  }

  // ---------------------------------------------------------------- curves

  /** Distance of a lane from the middle line, to the left of the travel direction. */
  private offset(link: Link, lane: number, at: number, width: number): number {
    const { chain } = link;
    const n = link.lanes + link.other;
    const plain = width / 2 - (width * (lane + 0.5)) / n;
    const left = link.along ? chain.parkLeft : chain.parkRight, right = link.along ? chain.parkRight : chain.parkLeft;
    if (!left && !right) return plain;
    const from = width / 2 - (left ? PARK.depth : 0), to = -width / 2 + (right ? PARK.depth : 0);
    const squeezed = chain.single ? (from + to) / 2 : from - ((from - to) * (lane + 0.5)) / n;
    return plain + (squeezed - plain) * smooth(8.5, PARK.clear - 0.5, Math.min(at, chain.length - at));
  }

  /** Track of one lane. Made at the first call. */
  lane(link: Link, lane: number): Track {
    const known = link.tracks[lane];
    if (known) return known;
    const { chain } = link;
    // With one lane there is some width to use for a wide turn. With two, the inner lane is at the kerb already.
    const stray = link.lanes + link.other > 1 ? 1 : 0.6 + this.roads.width[chain.pieces[0]!.edge]! / 4;
    const centre = roundCorners(this.centre(chain, link.along), 3, 7, stray);
    const path = resample(centre, 2);
    // Corner cutting makes the line a little shorter, so map the positions.
    const scale = path.length / chain.length;
    const count = Math.max(2, Math.ceil(link.length / 2) + 1);
    const line: number[] = [];
    let width = -1;
    for (let i = 0; i < count; i++) {
      const at = link.start + (link.length * i) / (count - 1);
      const p = path.at(at * scale, point);
      const target = this.roads.width[this.piece(chain, link.along ? at : chain.length - at).edge]!;
      width = width < 0 ? target : width + clamp(target - width, -0.35, 0.35);
      const o = this.offset(link, lane, at, width);
      line.push(p.x + p.tz * o, p.z - p.tx * o);
    }
    const track = new Track(this.trackCount++, resample(line, 2), link, lane, link.speed);
    const { ys, xs, zs, count: n } = track.path;
    for (let i = 0; i < n; i++) {
      const at = link.start + (link.length * i) / (n - 1);
      ys[i] = this.heightAt(chain, link.along ? at : chain.length - at, xs[i]!, zs[i]!);
    }
    track.bends = bends(track.path, link.speed);
    track.turns = track.length < 30 && Math.abs(wrapAngle(this.endHeading(track, true) - this.endHeading(track, false))) > 0.2;
    return (link.tracks[lane] = track);
  }

  /**
   * In a street with room for one vehicle: the last metres of a lane where somebody can wait and another one can still
   * come in beside.
   */
  mouth(link: Link): number {
    if (link.mouth >= 0) return link.mouth;
    const back = link.reverse!, out = this.lane(link, 0), into = this.lane(back, 0);
    let d = 0;
    for (; d < 9; d += 0.5) {
      const p = out.path.at(Math.max(0, out.length - d), point), { x, z } = p, q = into.path.at(Math.min(d, into.length), point);
      if (Math.hypot(q.x - x, q.z - z) < 2.35) break;
    }
    return (link.mouth = out.length < 48 ? 0 : Math.max(0, d - 0.5));
  }

  /** Position on a lane track for a distance from the start of the link. */
  static on(track: Track, s: number): number {
    return s * (track.length / track.link!.length);
  }

  piece(chain: Chain, at: number): Piece {
    const { pieces } = chain;
    let i = 0;
    while (i < pieces.length - 1 && at > pieces[i]!.from + pieces[i]!.length) i++;
    return pieces[i]!;
  }

  heightAt(chain: Chain, at: number, x: number, z: number): number {
    const p = this.piece(chain, at);
    if (!(this.roads.flags[p.edge]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp))) return this.ground.height(x, z);
    const on = clamp(at - p.from, 0, p.length);
    return this.ground.road(p.edge, p.reversed ? p.length - on : on);
  }

  /** Makes the connectors of a junction and finds where they cut each other. */
  build(j: Junction): Track[] {
    if (j.connectors) return j.connectors;
    const all: Track[] = (j.connectors = []);
    for (const link of j.entries) {
      const ways = this.waysOut(link).filter((w) => !w.link.dead);
      if (!ways.length) continue;
      const entry = this.lane(link, 0);
      const heading = this.endHeading(entry, true);
      const turns = ways.map((w) => ({ ...w, turn: wrapAngle(this.endHeading(this.lane(w.link, 0), false) - heading) })).sort((a, b) => a.turn - b.turn);
      const straight = turns.reduce((best, t) => (Math.abs(t.turn) < Math.abs(best.turn) ? t : best));
      for (let lane = 0; lane < link.lanes; lane++) {
        const from = this.lane(link, lane);
        for (const [k, t] of turns.entries()) {
          const nI = link.lanes, nO = t.link.lanes;
          if (nI > 1 && turns.length > 1) {
            const isStraight = t === straight && Math.abs(t.turn) < 0.6;
            if (!isStraight) {
              // Turns to the left use the left lane, turns to the right the right lane.
              const leftSide = k < turns.indexOf(straight) || (t === straight && t.turn < 0);
              if (leftSide ? lane > 0 : lane < nI - 1) continue;
            }
          }
          const targets: number[] = [];
          if (t.turn < -0.6) targets.push(Math.min(lane, nO - 1));
          else if (t.turn > 0.6) targets.push(Math.max(0, nO - (nI - lane)));
          else if (nO > nI && lane === nI - 1) for (let o = lane; o < nO; o++) targets.push(o);
          else targets.push(Math.min(lane, nO - 1));
          for (const o of targets) {
            const c = this.connector(j, from, this.lane(t.link, o), t.via, t.turn);
            // A way that comes back beside itself has no room for two vehicles that follow each other.
            if (t === straight || !folds(c.path)) all.push(c);
          }
        }
        // Every lane must lead somewhere.
        if (!all.some((c) => c.from === from)) all.push(this.connector(j, from, this.lane(straight.link, Math.min(lane, straight.link.lanes - 1)), straight.via, straight.turn));
        from.next = all.filter((c) => c.from === from);
      }
    }
    for (const c of all) c.beside = all.filter((o) => o.from !== c.from && o.from!.link === c.from!.link);
    this.findConflicts(all);
    return all;
  }

  private endHeading(t: Track, atEnd: boolean): number {
    const p = t.path.at(atEnd ? t.length - 0.5 : 0.5, point);
    return Math.atan2(p.tx, -p.tz);
  }

  private connector(j: Junction, from: Track, to: Track, via: { chain: Chain; along: boolean }[], turn: number): Track {
    const a = { ...from.path.at(from.length, point) }, b = { ...to.path.at(0, point) };
    let line: number[];
    if (!via.length) {
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      line = bezier(a.x, a.z, a.tx, a.tz, b.x, b.z, b.tx, b.tz, d * (Math.abs(turn) > 0.8 ? 0.52 : 0.36));
    } else {
      const raw = [a.x, a.z, a.x + a.tx * 1.5, a.z + a.tz * 1.5];
      for (const { chain, along } of via) {
        const link = (along ? chain.forward : chain.backward)!;
        const path = resample(this.centre(chain, along), 2);
        const lane = turn > 0.6 ? Math.max(0, link.lanes - 1 - (from.link!.lanes - 1 - from.lane)) : Math.min(from.lane, link.lanes - 1);
        const inset = Math.min(4.5, chain.length * 0.38);
        const steps = Math.max(1, Math.round((chain.length - inset * 2) / 4));
        for (let i = 0; i <= steps; i++) {
          const at = chain.length < 9 ? chain.length / 2 : inset + ((chain.length - inset * 2) * i) / steps;
          const p = path.at(at, point);
          const width = this.roads.width[this.piece(chain, along ? at : chain.length - at).edge]!;
          const o = width / 2 - (width * (lane + 0.5)) / (link.lanes + link.other);
          raw.push(p.x + p.tz * o, p.z - p.tx * o);
          if (chain.length < 9) break;
        }
      }
      raw.push(b.x - b.tx * 1.5, b.z - b.tz * 1.5, b.x, b.z);
      line = roundCorners(raw, 4, 9);
    }
    const path = resample(line, 0.8);
    const deck = via.some((v) => v.chain.pieces.some((p) => this.roads.flags[p.edge]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp))) || this.onBridge(from.link!) || this.onBridge(to.link!);
    for (let i = 0; i < path.count; i++) {
      path.ys[i] = deck ? a.y + ((b.y - a.y) * i) / (path.count - 1) : this.ground.height(path.xs[i]!, path.zs[i]!);
    }
    const c = new Track(this.trackCount++, path, null, from.lane, Math.min(bendSpeed(path), Math.max(from.link!.speed, to.link!.speed)), from, to, j);
    c.turn = turn;
    c.turns = Math.abs(turn) > 0.2;
    return c;
  }

  private onBridge(link: Link): boolean {
    return link.chain.pieces.some((p) => (this.roads.flags[p.edge]! & (ROAD_FLAG.bridge | ROAD_FLAG.ramp)) !== 0);
  }

  private findConflicts(all: Track[]): void {
    for (let i = 0; i < all.length; i++) {
      for (let k = i + 1; k < all.length; k++) {
        const a = all[i]!, b = all[k]!;
        if (!overlap(a.path, b.path)) continue;
        const [n0, n1, m0, m1, w0, w1, v0, v1] = span;
        const diverge = a.from === b.from;
        const narrow = n1 >= 0;
        a.conflicts.push({ other: b, to: narrow ? n1 : w1, wideTo: w1, otherTo: narrow ? m1 : v1, otherWideTo: v1, from: narrow ? n0 : w0, narrow, diverge });
        b.conflicts.push({ other: a, to: narrow ? m1 : v1, wideTo: v1, otherTo: narrow ? n1 : w1, otherWideTo: w1, from: narrow ? m0 : v0, narrow, diverge });
      }
    }
    // A waiting car must stand clear of the ways of the others.
    const lanes = new Set(all.map((c) => c.from!));
    for (const lane of lanes) {
      for (const c of all) {
        if (c.from === lane) continue;
        for (let back = lane.hold; back < Math.min(9, lane.length - 6); back += 0.5) {
          const p = lane.path.at(lane.length - back, point);
          let free = true;
          for (let i = 0; i < c.path.count && free; i++) free = Math.hypot(c.path.xs[i]! - p.x, c.path.zs[i]! - p.z) > 2.15;
          lane.hold = back;
          if (free) break;
        }
      }
    }
  }
}

/** Middle lines closer than this touch: two cars, and a car beside a bus or lorry. */
const NARROW = 2.3;
const WIDE = 3;

/** Narrow limit: from and to on the first path, from and to on the second. Then the same four for the wide limit. */
const span: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0];

/** True when a way runs back over itself, like a turn into the opposite direction in a narrow gap. */
function folds(p: Path): boolean {
  const apart = Math.ceil(9 / p.step);
  for (let i = 0; i < p.count; i += 2) for (let k = i + apart; k < p.count; k += 2) if (Math.hypot(p.xs[i]! - p.xs[k]!, p.zs[i]! - p.zs[k]!) < 2.65) return true;
  return false;
}

/** Finds the parts of two paths that are too close to each other. Returns false when they never are. */
function overlap(a: Path, b: Path): boolean {
  span[0] = span[2] = span[4] = span[6] = Infinity;
  span[1] = span[3] = span[5] = span[7] = -1;
  for (let i = 0; i < a.count; i++) {
    const x = a.xs[i]!, z = a.zs[i]!;
    for (let k = 0; k < b.count; ) {
      const d = Math.hypot(b.xs[k]! - x, b.zs[k]! - z);
      if (d > WIDE) {
        // The next points cannot be closer than this, so skip them.
        k += Math.max(1, Math.floor((d - WIDE) / b.step));
        continue;
      }
      const s = i * a.step, t = k * b.step;
      if (d <= NARROW) {
        span[0] = Math.min(span[0], s); span[1] = Math.max(span[1], s);
        span[2] = Math.min(span[2], t); span[3] = Math.max(span[3], t);
      }
      span[4] = Math.min(span[4], s); span[5] = Math.max(span[5], s);
      span[6] = Math.min(span[6], t); span[7] = Math.max(span[7], t);
      k++;
    }
  }
  return span[5] >= 0;
}

/** Radius of the bend at a point of a path. */
function radius(p: Path, i: number, span: number): number {
  const h0 = Math.atan2(p.xs[i]! - p.xs[i - span]!, p.zs[i]! - p.zs[i - span]!);
  const h1 = Math.atan2(p.xs[i + span]! - p.xs[i]!, p.zs[i + span]! - p.zs[i]!);
  const turn = Math.abs(wrapAngle(h1 - h0));
  return turn > 0.01 ? (span * p.step) / turn : Infinity;
}

/** Speed that keeps the sideways force comfortable. */
const comfortable = (radius: number): number => Math.max(3.4, Math.sqrt(2.3 * radius));

/** Points on each side that give the direction. A very short way uses all that it has. */
const spanOf = (p: Path): number => Math.max(1, Math.min(Math.round(3 / p.step), Math.floor((p.count - 1) / 2)));

export function bendSpeed(p: Path): number {
  const span = spanOf(p);
  let tightest = Infinity;
  for (let i = span; i + span < p.count; i++) tightest = Math.min(tightest, radius(p, i, span));
  return comfortable(tightest);
}

/** The bends of a lane where the usual speed is too much. */
function bends(p: Path, usual: number): readonly number[] {
  const span = spanOf(p), out: number[] = [];
  for (let i = span; i + span < p.count; i++) {
    const v = comfortable(radius(p, i, span));
    if (v < usual) out.push(i * p.step, v);
  }
  return out.length ? out : NO_BENDS;
}
