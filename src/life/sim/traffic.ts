/**
 * Moving vehicles around the player. Car following is the Intelligent Driver Model (Treiber, Hennecke, Helbing, 2000).
 * A vehicle needs a permit to enter a junction, and it gets one only when nobody else is in its way. So vehicles never
 * drive through each other, and who waits follows the rules of the road: signals, give way lines, the roundabout,
 * oncoming traffic before a turn to the right.
 *
 * Deterministic: fixed steps, seeded, no rendering, no clock of its own.
 */
import { Rng } from '../../core/rng';
import { cycleLevel, trafficLevel, type Conditions } from './demand';
import { fullLength, KINDS, MAIN_MIX, PAINTS, SIDE_MIX, type KindInfo, type VehicleKind } from './kinds';
import { Junction, Network, Track, type Link, type Stop } from './network';
import { ALONE, type Part } from './part';
import { clamp, wrapAngle, type PathPoint } from './path';
import { busRate, findRoutes, isBusDay, type Route } from './routes';
import { SignalSystem } from './signals';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up is positive. */
  pitch: number;
}

/** A person on the carriageway. The people system keeps the list. */
export interface Walker {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

/** What the player can see. Vehicles come and go only where nobody looks. */
export interface Viewer {
  x: number;
  z: number;
  /** True when a thing at this place could be seen well. */
  sees(x: number, z: number): boolean;
}

interface On {
  track: Track;
  record: { v: Vehicle; base: number };
}

export class Vehicle {
  s = 0;
  v = 0;
  a = 0;
  track!: Track;
  /** Next tracks: connector, lane, connector ... */
  readonly route: Track[] = [];
  /** All tracks with a part of this vehicle, newest first. */
  readonly on: On[] = [];
  readonly permits: { junction: Junction; record: { v: Vehicle; track: Track } }[] = [];
  /** Shift from the middle of the lane, metres, right is positive. */
  side = 0;
  sideWish = 0;
  readonly pose: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  readonly last: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  /** Trailer of an articulated lorry. */
  readonly tail: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  readonly tailLast: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  /** 0 to 1. */
  shown = 0;
  leaving = false;
  /** -1 left, 0 none, 1 right, 2 both. */
  indicator: -1 | 0 | 1 | 2 = 0;
  braking = false;
  steer = 0;
  /** Metres that the wheels have rolled. */
  rolled = 0;
  /** Seconds without movement, and seconds at the mouth of a junction. */
  still = 0;
  waited = 0;
  /** Another vehicle had the right of way at the last question. */
  refused = false;
  /** Why it stands: for the tests and the resolver. */
  why: 'free' | 'leader' | 'signal' | 'crossing' | 'junction' | 'person' | 'stop' = 'free';
  /** Route of a bus, its place in the round, and the last place that is planned. */
  line: Route | null = null;
  leg = 0;
  planned = 0;
  astray = false;
  busStop = -1;
  dwell = 0;
  /** Somebody comes the other way close by. */
  meets = false;
  /** The bird rides here: extra braking and a swerve that the ride script sets. */
  force = 0;
  swerve = 0;
  held = false;
  readonly length: number;
  readonly info: KindInfo;

  constructor(
    readonly id: number, readonly kind: VehicleKind, readonly paint: number, readonly driver: number,
    /** Speed compared with the limit, time gap to the vehicle in front. */
    readonly eager: number, readonly gapTime: number,
  ) {
    this.info = KINDS[kind];
    this.length = fullLength(this.info);
  }

  get speed(): number {
    return this.v;
  }
}

const COMFORT = 2.2;
const STAND = 1.9;
/** A bus or lorry cannot follow a bend with a radius of six metres: it would sweep over both sides of the corner. */
const TIGHT = 3.8;
const SAMPLE = 25;
const point: PathPoint = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
const axle: PathPoint = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
/** Second result of leadsInBend. */
let beside = 0;

export class Traffic {
  readonly vehicles: Vehicle[] = [];
  readonly signals: SignalSystem;
  walkers: readonly Walker[] = [];
  /** Vehicles that should exist now. */
  wanted = 0;
  /** Share of vehicles that stand in a queue, smoothed. A full street gets no new traffic. */
  private jam = 0;
  onHorn: ((v: Vehicle) => void) | null = null;
  onGone: ((v: Vehicle) => void) | null = null;
  /** A bus has stopped, and it goes on. */
  onBus: ((v: Vehicle, place: number, open: boolean) => void) | null = null;
  private readonly rng: Rng;
  private turn = 0;
  private ids: number;
  private readonly cells = new Map<number, number[]>();
  private sampleLink = new Uint16Array(0);
  private sampleAt = new Float32Array(0);
  private sampleX = new Float32Array(0);
  private sampleZ = new Float32Array(0);
  /** Samples near the player, with the running sum of their traffic. */
  private readonly near: number[] = [];
  private readonly sums: number[] = [];
  private nearX = Infinity;
  private nearZ = Infinity;
  private nearR = 0;
  private spawnIn = 0;
  private busIn = 0;
  /** Buses that should drive near the player now. */
  busesWanted = 0;
  /** A bus is of use to the player when it comes as near as this. Far from all routes one in the distance is good too. */
  private busReach = 0;
  /** Parts of the bus routes near the player: route and place in its round. */
  private readonly served: { route: Route; at: number; length: number }[] = [];
  private readonly waitingJunctions: Junction[] = [];
  /** Where the list above was made. */
  private builtX = Infinity;
  private builtZ = Infinity;
  ready = false;

  constructor(readonly net: Network, seed: number, private readonly part: Part = ALONE) {
    this.ids = part.first + 1;
    this.rng = new Rng(seed * 7919 + 17);
    this.signals = new SignalSystem(net);
  }

  /** Places where vehicles can appear, on a grid. Runs in small steps. */
  *prepare(): Generator<void> {
    yield* findRoutes(this.net, this.part.routes);
    const link: number[] = [], at: number[] = [], xs: number[] = [], zs: number[] = [];
    const { lines } = this.net.roads;
    for (const l of this.net.links) {
      if ((l.id & 255) === 0) yield;
      if (l.dead || l.junctionOut < 0 || l.busOnly) continue;
      const n = Math.max(1, Math.round(l.length / SAMPLE));
      for (let k = 0; k < n; k++) {
        const s = ((k + 0.5) * l.length) / n;
        const along = l.along ? l.start + s : l.chain.length - l.start - s;
        const piece = this.net.piece(l.chain, along);
        let left = piece.reversed ? piece.length - (along - piece.from) : along - piece.from;
        let p = lines.start[piece.edge]!;
        const end = lines.start[piece.edge + 1]! - 1;
        let d = Math.hypot(lines.xs[p + 1]! - lines.xs[p]!, lines.zs[p + 1]! - lines.zs[p]!);
        while (p < end - 1 && left > d) {
          left -= d;
          p++;
          d = Math.hypot(lines.xs[p + 1]! - lines.xs[p]!, lines.zs[p + 1]! - lines.zs[p]!);
        }
        const t = clamp(left / (d || 1), 0, 1);
        const x = lines.xs[p]! + (lines.xs[p + 1]! - lines.xs[p]!) * t, z = lines.zs[p]! + (lines.zs[p + 1]! - lines.zs[p]!) * t;
        const key = cellOf(x, z);
        const list = this.cells.get(key);
        if (list) list.push(link.length);
        else this.cells.set(key, [link.length]);
        link.push(l.id); at.push(s); xs.push(x); zs.push(z);
      }
    }
    this.sampleLink = Uint16Array.from(link);
    this.sampleAt = Float32Array.from(at);
    this.sampleX = Float32Array.from(xs);
    this.sampleZ = Float32Array.from(zs);
    this.ready = true;
  }

  // ---------------------------------------------------------------- one step

  step(dt: number): void {
    const { vehicles, signals } = this;
    signals.update(dt);
    this.turn = (this.turn + 1) % 6;
    for (let i = this.turn; i < vehicles.length; i += 6) this.lookOut(vehicles[i]!);
    for (const v of vehicles) this.plan(v);
    for (const v of vehicles) v.a = this.drive(v, dt);
    for (const v of vehicles) this.move(v, dt);
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i]!;
      if (v.leaving && v.shown <= 0 && !v.held) this.remove(i);
    }
  }

  /** In a narrow street or a tight bend drivers keep more to the left while somebody passes the other way. */
  private lookOut(v: Vehicle): void {
    v.meets = false;
    if (v.info.slim) return;
    const { x, z, yaw } = v.pose;
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    for (const u of this.vehicles) {
      const dx = u.pose.x - x, dz = u.pose.z - z;
      if (dx > 24 || dx < -24 || dz > 24 || dz < -24 || u === v || u.info.slim) continue;
      const ahead = dx * fx + dz * fz, across = -dx * fz + dz * fx;
      if (ahead < -v.length || across < -2 || across > 3.4 || fx * Math.sin(u.pose.yaw) - fz * Math.cos(u.pose.yaw) > -0.2) continue;
      v.meets = true;
      return;
    }
  }

  /** Extends the route so that it reaches further than the vehicle needs to stop. */
  private plan(v: Vehicle): void {
    const reach = 34 + (v.v * v.v) / 3;
    let ahead = v.track.length - v.s;
    for (const t of v.route) ahead += t.length;
    let tail = v.route.length ? v.route[v.route.length - 1]! : v.track;
    // The route always ends in a lane, never inside a junction.
    while (ahead < reach || !tail.link) {
      const next = tail.link ? this.choose(v, tail, null) : tail.to;
      if (!next) break;
      v.route.push(next);
      ahead += next.length;
      tail = next;
    }
  }

  /** True for a lane that only leads into corners that are too sharp for a bus or lorry. */
  private isTight(lane: Track): boolean {
    if (!lane.next.length) this.net.build(this.net.junctions[lane.link!.junctionOut]!);
    return lane.next.length > 0 && lane.next.every((c) => c.speed < TIGHT);
  }

  /** How many of the next streets of a round can be reached from a lane, at most "most". */
  private leads(lane: Track, round: readonly number[], at: number, most: number): number {
    if (!most) return 0;
    if (!lane.next.length) this.net.build(this.net.junctions[lane.link!.junctionOut]!);
    let best = 0;
    for (const c of lane.next) if (best < most && c.to!.link!.id === round[(at + 1) % round.length]) best = Math.max(best, 1 + this.leads(c.to!, round, at + 1, most - 1));
    return best;
  }

  /** The way of a bus from a lane to the next street of its route. */
  private follow(v: Vehicle, lane: Track): Track | null {
    const { round } = v.line!, i = placeIn(round, lane === v.track ? v.leg : v.planned, lane.link!), n = round.length;
    // In the wrong lane it takes the way of all others, and comes back to its route at the next street that it knows.
    if (i < 0) return null;
    const ways = lane.next.filter((c) => c.to!.link!.id === round[(i + 1) % n]);
    v.planned = (i + 1) % n;
    // The lane that leads on to the streets after the next one.
    if (ways.length > 1) return this.best(ways.map((c) => c.to!), round, v.planned, (k) => ways[k]!) ?? ways[0]!;
    return ways[0] ?? null;
  }

  /** The first of some lanes that leads furthest along a round, or null when all of them leave it. */
  private best<T>(lanes: readonly Track[], round: readonly number[], at: number, out: (k: number) => T): T | null {
    let far = 0, found = -1;
    for (const [k, lane] of lanes.entries()) {
      const leads = this.leads(lane, round, at, 3);
      if (leads <= far) continue;
      far = leads;
      found = k;
    }
    return found < 0 ? null : out(found);
  }

  /** A bus moves to the lane that its route needs, or to the pavement for a stop, when there is room beside it. */
  private change(v: Vehicle): void {
    const { track } = v, { link } = track;
    if (!v.line || !link || link.lanes < 2 || v.on.length > 1 || v.permits.length || v.v < 2.5 || Math.abs(v.side) > 0.6 || v.s < v.length + 14 || track.length - v.s < 34) return;
    const { round } = v.line, all = Array.from({ length: link.lanes }, (_, k) => this.net.lane(link, k)), to = this.best(all, round, v.leg, (k) => all[k]!);
    if (!to || to === track || round[v.leg] !== link.id) return;
    const s = (v.s * to.length) / track.length;
    for (const r of to.users as { v: Vehicle; base: number }[]) {
      const front = r.v.s + r.base;
      if (front - r.v.length < s + 7 && front > s - v.length - 6 - r.v.v * 1.6) return;
    }
    // The tail is in the old lane for a moment.
    for (const r of track.users as { v: Vehicle; base: number }[]) if (r.v !== v && r.v.s + r.base < v.s && r.v.s + r.base > v.s - v.length - 5 - r.v.v * 1.2) return;
    const old = v.on.pop()!;
    old.track.users.splice(old.track.users.indexOf(old.record), 1);
    v.side += (track.lane - to.lane) * this.laneWidth(link);
    v.track = to;
    v.s = s;
    v.route.length = 0;
    this.put(v, to, 0);
    this.plan(v);
  }

  private choose(v: Vehicle, lane: Track, avoid: Link | null): Track | null {
    const link = lane.link!;
    if (!lane.next.length) this.net.build(this.net.junctions[link.junctionOut]!);
    const way = v.line && this.follow(v, lane);
    if (way) return way;
    const major = v.info.wide && v.kind !== 'ambulance';
    let sum = 0;
    const weigh = (c: Track): number => {
      const to = c.to!.link!;
      if (to.dead || to === avoid || (to.busOnly && v.info.carrier !== 'bus') || (major && !to.major && link.major)) return 0;
      if (v.info.wide && (c.speed < TIGHT || this.isTight(c.to!))) return 0;
      const straight = Math.abs(c.turn) < 0.6 ? 1.5 : 1;
      // Lanes that are full are less attractive.
      return Math.sqrt(to.flow) * straight * (to.cls > 4 && link.cls <= 4 ? 0.55 : 1) / (1 + c.to!.users.length * 0.4);
    };
    for (const c of lane.next) sum += weigh(c);
    if (sum <= 0) return lane.next.reduce<Track | null>((best, c) => (c.to!.link!.dead || c.to!.link === avoid || (best && Math.abs(best.turn) <= Math.abs(c.turn)) ? best : c), null) ?? lane.next[0] ?? null;
    let r = this.rng.next() * sum;
    for (const c of lane.next) {
      r -= weigh(c);
      if (r <= 0 && weigh(c) > 0) return c;
    }
    return lane.next.find((c) => weigh(c) > 0) ?? null;
  }

  // ---------------------------------------------------------------- driving

  private drive(v: Vehicle, dt: number): number {
    const { info } = v;
    let least = Infinity;
    let why = 'free' as Vehicle['why'];
    let wish = Math.min(info.top, (v.track.link ? v.track.link.speed : v.track.speed) * v.eager);
    if (!v.track.link) wish = Math.min(wish, v.track.speed);
    const stopping = (v.v * v.v) / (2 * COMFORT);
    const horizon = 26 + stopping * 1.5;
    const s0 = info.slim ? 1 : STAND;
    const soft = 2 * Math.sqrt(info.pull * COMFORT);
    /** Each thing ahead asks for some braking; the strongest request counts. */
    const obstacle = (distance: number, speed: number, reason: Vehicle['why']) => {
      // Lines are no vehicles: stop half a metre before them.
      const g = Math.max(0.05, reason === 'leader' ? distance : distance + s0 - 0.5);
      const target = s0 + Math.max(0, v.v * v.gapTime + (v.v * (v.v - speed)) / soft);
      let a = info.pull * (1 - (target / g) ** 2);
      // The model is soft for things that appear late. Never plan to stop behind them.
      if (v.v > speed) {
        const need = (v.v * v.v - speed * speed) / (2 * Math.max(0.05, reason === 'leader' ? g - s0 * 0.45 : distance));
        if (need > 2.6) a = Math.min(a, -need * 1.08);
      }
      if (a < least) {
        least = a;
        why = reason;
      }
    };

    v.sideWish = info.slim ? this.kerbSide(v) : 0;
    v.indicator = 0;
    let offset = -v.s;
    let atMouth = false;
    for (let i = -1; i < v.route.length && offset < horizon; i++) {
      const track = i < 0 ? v.track : v.route[i]!;
      const own = i < 0;
      for (const record of track.users as { v: Vehicle; base: number }[]) {
        const u = record.v;
        if (u === v) continue;
        const front = u.s + record.base;
        if (own && (front < v.s || (front === v.s && u.id > v.id))) continue;
        const g = offset + front - u.length;
        if (this.passes(v, u, track, g)) continue;
        obstacle(g, u.v, 'leader');
      }
      if (track.link) {
        const link = track.link;
        for (const stop of link.stops) {
          const g = offset + Network.on(track, stop.s);
          if (g < -0.4 || g > horizon) continue;
          if (stop.kind === 'signal' && g < 45) this.signals.ask(stop.control);
          if (this.mustStop(v, stop, g)) obstacle(g, 0, stop.kind === 'signal' ? 'signal' : 'crossing');
        }
        if (own) this.serveBus(v, link, track, offset, obstacle, dt);
        const next = v.route[i + 1];
        if (next) {
          const end = offset + track.length - track.hold;
          if (end < 48 && Math.abs(next.turn) > 0.6) v.indicator = next.turn < 0 ? -1 : 1;
          if (!this.permitted(v, next)) {
            if (end < stopping + 5 + v.v * 0.5) {
              if (own && end < 6) atMouth = true;
              if (!this.enter(v, next, end, track)) obstacle(Math.max(end, 0.05), 0, 'junction');
            }
          }
        } else if (link.dead || !track.next.length) obstacle(offset + track.length, 0, 'stop');
      } else {
        if (Math.abs(track.turn) > 0.6) v.indicator = track.turn < 0 ? -1 : 1;
        for (const c of track.conflicts) {
          if (!c.diverge) continue;
          for (const record of c.other.users as { v: Vehicle; base: number }[]) {
            const u = record.v;
            if (u === v) continue;
            const front = u.s + record.base, rear = front - u.length;
            // A cycle keeps to the side, so it needs more room before the ways are clear of each other. The same goes for
            // a bus or lorry, and a trailer cuts the corner on top of that.
            const clear = v.info.slim || v.info.wide || u.info.wide ? c.otherWideTo + (v.info.trailer || u.info.trailer ? 2.5 : 0) : c.otherTo;
            if ((own && front <= v.s) || rear > clear) continue;
            obstacle(offset + rear, u.v, 'leader');
          }
        }
      }
      // Slow down in time for the bend, and keep that speed until the middle of the vehicle is past it.
      for (let b = 0; b < track.bends.length; b += 2) {
        const d = offset + track.bends[b]!, limit = track.bends[b + 1]! * Math.min(1.1, v.eager);
        if (d > -info.length / 2 && limit < wish) wish = Math.min(wish, Math.sqrt(limit * limit + 2 * 1.7 * Math.max(0, d)));
      }
      if (!own) {
        const limit = Math.min(info.top, track.link ? track.link.speed * v.eager : track.speed);
        if (limit < v.v || limit < wish) wish = Math.min(wish, Math.sqrt(limit * limit + 2 * 1.7 * Math.max(0, offset)));
      }
      offset += track.length;
    }
    if (!info.slim) {
      if (v.side > 0.25) this.stayBeside(v);
      const lead = this.leadsInBend(v);
      if (lead) {
        if (beside > 0) obstacle(beside, lead.v, 'leader');
        else wish = Math.min(wish, Math.max(1.5, lead.v * 0.75));
      }
    }
    v.waited = atMouth && v.v < 1.5 ? v.waited + dt : v.v > 2.5 ? 0 : v.waited;
    const person = this.personAhead(v, stopping + 7);
    if (person < Infinity) obstacle(person, 0, 'person');
    if (info.slim && v.track.link && v.v > 1) v.sideWish += Math.sin(v.rolled * 0.35 + v.id) * 0.06;
    // Not beside a cycle or at a bus stop: there the place in the lane is taken already.
    if (v.meets && v.sideWish === 0) v.sideWish = -this.spare(v);
    v.sideWish += v.swerve;

    v.why = least < 0.3 ? why : 'free';
    let a = v.v < wish ? info.pull * (1 - (v.v / Math.max(wish, 0.5)) ** 4) : -Math.min(3.2, (v.v - wish) * 1.6);
    if (least < Infinity) a = Math.min(a, least);
    if (v.force) a = Math.min(a, v.force);
    a = Math.max(a, -9);
    // Comfort: the push of the pedals changes smoothly, except in an emergency.
    return a < -4 ? a : clamp(a, v.a - 9 * dt, v.a + 4.5 * dt);
  }

  /** Sideways place of a cycle: near the left kerb, in the middle of a narrow street. */
  private kerbSide(v: Vehicle): number {
    const lane = v.track.link ?? v.track.to?.link ?? v.track.from?.link;
    if (!lane) return 0;
    const width = this.laneWidth(lane);
    return -Math.max(0, width / 2 - 0.75);
  }

  /** How far a vehicle can move to the left in its lane. Parked cars are a hard limit, a kerb is not. */
  private spare(v: Vehicle): number {
    const { link } = v.track;
    if (link && (link.along ? link.chain.parkLeft : link.chain.parkRight)) return clamp((this.laneWidth(link) - v.info.width) / 2, 0, 0.35);
    return v.info.wide ? 0.15 : 0.35;
  }

  private laneWidth(link: Link): number {
    const { chain } = link;
    const w = this.net.roads.width[chain.pieces[0]!.edge]!;
    if (chain.single) return 2.6;
    return (w - (chain.parkLeft ? 1.5 : 0) - (chain.parkRight ? 1.5 : 0)) / (link.lanes + link.other);
  }

  /** A motor vehicle can pass a cycle when the lane is wide enough for both. */
  private passes(v: Vehicle, u: Vehicle, track: Track, gap: number): boolean {
    // A cycle does not brake for the car that passes it.
    if (v.info.slim && !u.info.slim) return u.side - v.side > (v.info.width + u.info.width) / 2 + 0.1;
    if (!u.info.slim || v.info.slim || v.info.wide) return false;
    const apart = (v.info.width + u.info.width) / 2 + 0.45;
    const front = gap + u.length;
    if (!track.link) {
      // Side by side into a junction: stay side by side, nobody can stop here.
      if (gap > 1 || Math.abs(v.side - u.side) < apart - 0.35) return false;
      v.sideWish = Math.max(v.sideWish, u.side + apart + 0.12);
      return true;
    }
    const width = this.laneWidth(track.link);
    if (width < 3.1) return false;
    if (gap > 24 || front < -0.5) return Math.abs(v.side - u.side) > apart && gap < 24;
    // Only when the whole vehicle is past the cycle before the end of the road: otherwise stay behind.
    const end = track.length - (v.track === track ? v.s : 0), pace = Math.max(v.v, track.link.speed * v.eager * 0.8);
    if (gap > 1 && end < 4 + (pace * (front + v.length + 2)) / Math.max(0.5, pace - u.v)) return false;
    v.sideWish = Math.max(v.sideWish, u.side + apart + 0.12);
    return Math.abs(v.side - u.side) >= apart - 0.05;
  }

  /** Keeps the distance to a cycle until the whole vehicle is past it. */
  private stayBeside(v: Vehicle): void {
    for (const o of v.on) {
      const mine = v.s + o.record.base;
      for (const r of o.track.users as { v: Vehicle; base: number }[]) {
        const u = r.v;
        const front = u.s + r.base;
        if (!u.info.slim || front > mine || front < mine - v.length - 1.2) continue;
        // In a turn the tail swings out.
        v.sideWish = Math.max(v.sideWish, u.side + (v.info.width + u.info.width) / 2 + (v.track.turns ? 0.85 : 0.57));
      }
    }
  }

  /**
   * A bus or lorry in a bend uses some of the next lane. Of two vehicles side by side the one behind drops back before the
   * bend. This gives the one in front, and "beside" is the distance to its rear.
   */
  private leadsInBend(v: Vehicle): Vehicle | null {
    let bend = false;
    let offset = -v.s;
    for (let i = -1; i < v.route.length && offset < 25 && !bend; i++) {
      const track = i < 0 ? v.track : v.route[i]!;
      bend = track.turns;
      for (let b = 0; b < track.bends.length && !bend; b += 2) bend = offset + track.bends[b]! > -v.length && offset + track.bends[b]! < 25;
      offset += track.length;
    }
    if (!bend) return null;
    let lead: Vehicle | null = null;
    beside = Infinity;
    offset = -v.s;
    for (let i = -1; i < v.route.length && offset < 25; i++) {
      const track = i < 0 ? v.track : v.route[i]!;
      for (const other of track.link ? track.link.tracks : track.beside) {
        if (!other || other === track) continue;
        for (const r of other.users as { v: Vehicle; base: number }[]) {
          const u = r.v;
          if (u.info.slim || !(u.info.wide || v.info.wide)) continue;
          // A car is away from a line before a bus is, so it goes first when they stand side by side.
          const front = offset + u.s + r.base, first = front - (u.info.wide ? 3 : 0) + (v.info.wide ? 3 : 0);
          if (first < 0 || (first === 0 && u.id > v.id) || front - u.length > Math.min(12, beside)) continue;
          beside = front - u.length;
          lead = u;
        }
      }
      offset += track.length;
    }
    return lead;
  }

  private mustStop(v: Vehicle, stop: Stop, gap: number): boolean {
    const easy = (v.v * v.v) / (2 * Math.max(0.1, gap)) < 2.9;
    const x = stop.crossing;
    if (stop.kind === 'zebra' || (x && x.light === 'flashAmber')) return x!.walking > 0 ? gap > -0.2 : x!.waiting > 0 && easy && gap > 0;
    const light = x ? x.light : this.signals.light[stop.control]!;
    if (light === 'green') return false;
    // At amber stop, unless the line is too close.
    return light === 'amber' ? easy || (v.v < 3 && gap > 0) : gap > -0.35;
  }

  private permitted(v: Vehicle, connector: Track): boolean {
    for (const p of v.permits) if (p.record.track === connector) return true;
    return false;
  }

  /** True when a red light stands before the end of this lane. */
  private isHeld(link: Link, track: Track, front: number): boolean {
    for (const stop of link.stops) {
      if (Network.on(track, stop.s) < front - 0.4) continue;
      const light = stop.crossing ? (stop.crossing.kind === 'signal' ? stop.crossing.light : 'green') : this.signals.light[stop.control]!;
      if (light === 'red' || light === 'redAmber') return true;
    }
    return false;
  }

  private rank(c: Track): number {
    const link = c.from!.link!;
    const right = c.turn > 0.6 ? 0.5 : 0;
    return (link.signalled ? 2 : link.yields ? 0 : 2) - right;
  }

  /** Asks for the right to use a connector. */
  private enter(v: Vehicle, c: Track, end: number, lane: Track): boolean {
    const j = c.junction!;
    const link = lane.link!;
    const front = lane.length - lane.hold - end;
    if (this.isHeld(link, lane, front)) return false;
    v.refused = false;
    // The one in front goes first.
    for (const r of lane.users as { v: Vehicle; base: number }[]) if (r.v !== v && r.v.s + r.base > front + 0.01 && !this.permittedFrom(r.v, lane)) return false;
    for (const h of j.holders as { v: Vehicle; track: Track }[]) {
      if (h.v === v || h.track === c) continue;
      // The trailers of two long lorries sweep over each other's lane in a bend, so they never turn side by side.
      if (v.info.trailer && h.v.info.trailer) return !(v.refused = true);
      const wide = v.info.wide || h.v.info.wide;
      const record = h.v.on.find((o) => o.track === h.track);
      const rear = record ? h.v.s + record.record.base - h.v.length : -Infinity;
      if (wide && c.turns && rear < h.track.length - 1 && c.beside.includes(h.track)) return !(v.refused = true);
      const k = c.conflicts.find((o) => o.other === h.track);
      if (!k || k.diverge || (!k.narrow && !wide)) continue;
      // The tail of a long one swings out behind the bend.
      if (rear < (wide ? k.otherWideTo + 2.4 : k.otherTo + 0.6)) return !(v.refused = true);
    }
    // Do not stop inside the junction: the other side must have room.
    const exit = c.to!;
    let room = exit.length + 30;
    for (const r of exit.users as { v: Vehicle; base: number }[]) {
      if (r.v === v) continue;
      room = Math.min(room, r.v.s + r.base - r.v.length + r.v.v * 1.6);
    }
    if (room < v.length + STAND) return false;
    if (exit.link!.chain.single && this.oncoming(exit.link!, v)) {
      if (v.waited > 5 && v.track === lane) this.reroute(v, c.to!.link!);
      return false;
    }
    const mine = this.rank(c);
    const speed = Math.max(v.v, 3.2);
    for (const k of c.conflicts) {
      if (k.diverge || (!k.narrow && !v.info.wide)) continue;
      const o = k.other;
      const from = o.from!;
      const theirs = this.rank(o);
      // Somebody has waited too long at the other mouth: let that one go first, as polite drivers do.
      for (const r of from.users as { v: Vehicle; base: number }[]) {
        const u = r.v;
        if (u.track === from && u.refused && u.waited > (theirs < mine ? 16 : 5) && u.waited > v.waited + 2 && u.route[0] === o && !this.isHeld(from.link!, from, u.s)) return false;
      }
      if (v.waited < 26 && theirs > mine) {
        for (const r of from.users as { v: Vehicle; base: number }[]) {
          const u = r.v;
          if (u === v || u.v < 0.4 || !(u.track === from ? u.route[0] === o : u.route.includes(o))) continue;
          const at = u.s + r.base;
          if (at > from.length || this.isHeld(from.link!, from, at)) continue;
          const arrives = (from.length - at + k.otherTo * 0.3) / Math.max(u.v, 2.5);
          const clear = (Math.max(0, end) + k.to + v.length) / speed;
          if (arrives < clear + (v.waited > 13 ? 0.2 : 1.4)) return !(v.refused = true);
        }
      }
    }
    const record = { v, track: c };
    j.holders.push(record);
    v.permits.push({ junction: j, record });
    return true;
  }

  private permittedFrom(u: Vehicle, lane: Track): boolean {
    if (u.track !== lane) return true;
    const next = u.route[0];
    return next !== undefined && this.permitted(u, next);
  }

  /** Somebody comes the other way in a street with room for one. */
  private oncoming(link: Link, v: Vehicle): boolean {
    const back = link.reverse;
    if (!back) return false;
    for (const t of back.tracks) if (t) for (const r of t.users as { v: Vehicle; base: number }[]) if (r.v !== v && r.v.s + r.base - r.v.length < t.length - this.net.mouth(back)) return true;
    const far = this.net.junctions[back.junctionIn]!;
    return far.holders.some((h) => h.track.to!.link === back && h.v !== v);
  }

  /** Takes another way when the first choice stays blocked. */
  private reroute(v: Vehicle, avoid: Link): void {
    if (v.line) return;
    const other = this.choose(v, v.track, avoid);
    if (!other || other.to!.link === avoid) return;
    v.route.length = 0;
    v.route.push(other, other.to!);
    v.waited = 0;
  }

  private serveBus(v: Vehicle, link: Link, track: Track, offset: number, obstacle: (g: number, s: number, why: Vehicle['why']) => void, dt: number): void {
    // Only in the lane beside the pavement: nobody gets off in the middle of the road.
    if (v.info.carrier !== 'bus' || !link.busStops.length || track.lane > 0) return;
    for (const b of link.busStops) {
      if (b.place === v.busStop && v.dwell <= 0) continue;
      const g = offset + Network.on(track, b.s);
      if (g < -1.5 || g > 60) continue;
      if (v.busStop !== b.place && g < 2.6 && v.v < 0.3) {
        v.busStop = b.place;
        v.dwell = 9 + this.rng.next() * 8;
        this.onBus?.(v, b.place, true);
      }
      if (v.busStop === b.place) {
        v.dwell -= dt;
        if (v.dwell <= 0) this.onBus?.(v, b.place, false);
        v.indicator = v.dwell < 2.5 ? 1 : -1;
      } else if (g < 35) v.indicator = -1;
      v.sideWish = -0.35;
      obstacle(Math.max(0.3, g), 0, 'stop');
      return;
    }
  }

  /** Free distance to a person on the way of this vehicle, or Infinity. */
  private personAhead(v: Vehicle, reach: number): number {
    let best = Infinity;
    const half = v.info.width / 2 + 0.55;
    for (const w of this.walkers) {
      const dx = w.x - v.pose.x, dz = w.z - v.pose.z;
      if (dx * dx + dz * dz > (reach + v.info.length) ** 2) continue;
      // Straight ahead first, then along the bend.
      for (let d = 0.4; d < reach; d += 1.1) {
        this.along(v, d, axle);
        const px = w.x - axle.x, pz = w.z - axle.z;
        const ahead = px * axle.tx + pz * axle.tz;
        if (Math.abs(ahead) > 0.9) continue;
        const across = -px * axle.tz + pz * axle.tx - v.side;
        // People who walk away from the lane are no reason to stop for long.
        const leaves = (-w.vx * axle.tz + w.vz * axle.tx) * Math.sign(across);
        const beside = Math.abs(across), arrives = d / Math.max(v.v, 2);
        if (beside < half - (leaves > 0.4 ? 0.35 : 0)) best = Math.min(best, d - 0.6);
        // Somebody who walks towards the lane and would be on it when the vehicle comes.
        else if (leaves < -0.5 && (beside - half) / -leaves < arrives + 0.4 && (beside + half) / -leaves > arrives - 0.6) best = Math.min(best, d - 0.6);
        break;
      }
    }
    return best;
  }

  /** Point on the way ahead of the front bumper. */
  private along(v: Vehicle, d: number, out: PathPoint): PathPoint {
    let s = v.s + d;
    let track = v.track;
    for (let i = 0; s > track.length && i < v.route.length; i++) {
      s -= track.length;
      track = v.route[i]!;
    }
    return track.path.at(s, out);
  }

  // ---------------------------------------------------------------- movement

  private move(v: Vehicle, dt: number): void {
    const before = v.v;
    v.v = Math.max(0, v.v + v.a * dt);
    const ds = ((before + v.v) / 2) * dt;
    v.s += ds;
    v.rolled += ds;
    v.still = v.v < 0.15 ? v.still + dt : 0;
    v.braking = v.a < -0.7 || (v.v < 0.2 && v.a <= 0.05);
    const shift = clamp(v.sideWish - v.side, -1, 1) * Math.min(1.4, 0.15 + v.v * 0.18) * dt * 1.4;
    v.side += shift;
    v.shown = clamp(v.shown + (v.leaving ? -dt : dt) / 0.9, 0, 1);
    while (v.s > v.track.length && v.route.length) {
      if (v.track.link && !this.permitted(v, v.route[0]!)) {
        // Nobody rolls into a junction without a permit.
        v.s = v.track.length;
        v.v = 0;
        break;
      }
      const passed = v.track.length;
      v.s -= passed;
      for (const o of v.on) o.record.base += passed;
      v.track = v.route.shift()!;
      this.put(v, v.track, 0);
      if (v.track.link) {
        v.busStop = -1;
        if (v.line) {
          const at = placeIn(v.line.round, (v.leg + 1) % v.line.round.length, v.track.link);
          v.astray = at < 0;
          if (at >= 0) v.leg = at;
        }
      }
    }
    this.change(v);
    this.release(v);
    this.place(v);
  }

  private put(v: Vehicle, track: Track, base: number): void {
    const record = { v, base };
    track.users.push(record);
    v.on.unshift({ track, record });
  }

  /** Gives back the tracks and permits behind the vehicle. */
  private release(v: Vehicle): void {
    while (v.on.length > 1) {
      const o = v.on[v.on.length - 1]!;
      if (v.s + o.record.base - v.length < o.track.length) break;
      const list = o.track.users;
      list.splice(list.indexOf(o.record), 1);
      v.on.pop();
    }
    for (let i = v.permits.length - 1; i >= 0; i--) {
      const { junction, record } = v.permits[i]!;
      if (v.track === record.track || v.route.includes(record.track) || v.on.some((o) => o.track === record.track)) continue;
      junction.holders.splice(junction.holders.indexOf(record), 1);
      v.permits.splice(i, 1);
    }
  }

  /** Point at a distance behind the front bumper. */
  private behind(v: Vehicle, d: number, out: PathPoint): PathPoint {
    for (const o of v.on) {
      const s = v.s + o.record.base - d;
      if (s >= 0) return o.track.path.at(s, out);
    }
    const o = v.on[v.on.length - 1]!;
    return o.track.path.at(v.s + o.record.base - d, out);
  }

  private place(v: Vehicle): void {
    Object.assign(v.last, v.pose);
    const { info } = v;
    this.body(v, v.pose, info.overhang, info.wheelbase, info.length / 2);
    v.steer = clamp(wrapAngle(Math.atan2(point.tx, -point.tz) - v.pose.yaw) * 1.6, -0.6, 0.6);
    if (info.trailer) {
      Object.assign(v.tailLast, v.tail);
      const t = info.trailer;
      this.body(v, v.tail, t.hitch + 0.9, t.axle, t.hitch + t.length / 2);
    }
  }

  /** Both axles stay on the lane; the body is the line between them. */
  private body(v: Vehicle, pose: Pose, front: number, wheelbase: number, middle: number): void {
    this.behind(v, front + wheelbase, axle);
    this.behind(v, front, point);
    const dx = point.x - axle.x, dz = point.z - axle.z;
    const l = Math.hypot(dx, dz) || 1;
    const tx = dx / l, tz = dz / l;
    const k = middle - front;
    pose.x = point.x - tx * k - tz * v.side;
    pose.z = point.z - tz * k + tx * v.side;
    pose.y = point.y + ((axle.y - point.y) * k) / wheelbase;
    pose.yaw = Math.atan2(tx, -tz);
    pose.pitch = Math.atan2(point.y - axle.y, l);
  }

  // ---------------------------------------------------------------- coming and going

  /**
   * Keeps the number of vehicles right for the place and the time. Call it once for each step.
   * "limit" is the largest number of vehicles, "fresh" fills the streets at once, also in view.
   */
  /** "fresh" = most new vehicles in this call at any place, also in sight: after a jump of the player. Returns true when there are enough. */
  populate(viewer: Viewer, radius: number, limit: number, c: Conditions, dt: number, fresh = 0): boolean {
    if (!this.ready) return false;
    if (Math.hypot(viewer.x - this.nearX, viewer.z - this.nearZ) > SAMPLE || radius !== this.nearR) this.gather(viewer.x, viewer.z, radius);
    const level = trafficLevel(c.hours, c.weekday);
    const busiest = (this.sums[this.sums.length - 1] ?? 0) * 0.08 / 3600;
    // The count at the busiest hour comes from the traffic counts, with some help for the quiet streets.
    const most = Math.min(limit, busiest * 1.2 + (this.near.length ? 3 : 0));
    let jam = 0, buses = 0;
    for (const v of this.vehicles) if (v.still > 4 && v.why !== 'signal' && v.dwell <= 0) jam++;
    this.jam += (jam / Math.max(12, this.vehicles.length) - this.jam) * Math.min(1, dt * 0.2);
    this.wanted = Math.round(most * Math.pow(level, 0.8) * (1 - Math.min(0.55, Math.max(0, this.jam - 0.12) * 1.8)) + (level > 0.02 && this.near.length ? 0.6 : 0));

    let count = 0;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.pose.x - viewer.x, v.pose.z - viewer.z);
      const lost = v.still > 60 && v.why !== 'signal' && v.why !== 'stop';
      const over = v.track.link?.dead || (v.track.link?.gate && v.track.length - v.s < 60) || !this.part.owns(v.pose.x, v.pose.z);
      if (!v.held && !v.leaving && (d > radius * 1.18 + 15 || ((over || lost) && !viewer.sees(v.pose.x, v.pose.z)) || v.still > 85)) v.leaving = true;
      if (v.info.carrier === 'bus' && !v.held && !v.leaving && !viewer.sees(v.pose.x, v.pose.z)) {
        // A bus that has passed makes room for the next one.
        if (v.astray || (d > this.busReach && !this.comes(v, viewer, this.busReach + 15))) v.leaving = true;
      }
      if (v.leaving) continue;
      count++;
      if (v.info.carrier === 'bus') buses++;
    }
    if (count > this.wanted * 1.2 + 2) {
      // Fewer at nightfall: the ones that nobody sees go first.
      const v = this.vehicles[this.rng.int(this.vehicles.length)]!;
      if (!v.held && !viewer.sees(v.pose.x, v.pose.z)) v.leaving = true;
    }
    this.spawnIn -= dt;
    this.busesWanted = this.timetable(c.hours, c.weekday);
    if (buses < this.busesWanted && (fresh || (this.busIn -= dt) <= 0)) {
      this.busIn = 0.5;
      if (this.spawnBus(viewer, radius, c, fresh > 0)) count++;
    }
    if (fresh) {
      const enough = Math.min(this.wanted, count + fresh);
      let i = 0;
      for (; i < enough * 6 && count < enough; i++) if (this.spawn(viewer, radius, c, true)) count++;
      // A street that is already full takes no more.
      return count >= this.wanted || count < enough;
    }
    if (count < this.wanted && this.spawnIn <= 0) {
      this.spawnIn = this.spawn(viewer, radius, c, false) ? 0.25 : 0.1;
    }
    return true;
  }

  private gather(x: number, z: number, radius: number): void {
    this.nearX = x;
    this.nearZ = z;
    this.nearR = radius;
    this.near.length = this.sums.length = 0;
    let sum = 0;
    const r2 = radius * radius;
    for (let cx = Math.floor((x - radius) / 100); cx <= Math.floor((x + radius) / 100); cx++) {
      for (let cz = Math.floor((z - radius) / 100); cz <= Math.floor((z + radius) / 100); cz++) {
        for (const i of this.cells.get(cellOf(cx * 100, cz * 100)) ?? []) {
          if ((this.sampleX[i]! - x) ** 2 + (this.sampleZ[i]! - z) ** 2 > r2 || !this.part.owns(this.sampleX[i]!, this.sampleZ[i]!)) continue;
          const link = this.net.links[this.sampleLink[i]!]!;
          this.near.push(i);
          sum += (link.flow * (link.length / Math.max(1, Math.round(link.length / SAMPLE)))) / (link.speed * 0.7);
          this.sums.push(sum);
        }
      }
    }
    this.served.length = 0;
    const links = new Set(this.near.map((i) => this.sampleLink[i]!));
    for (const route of this.part.routes) route.round.forEach((id, at) => void (links.has(id) && this.served.push({ route, at, length: this.net.links[id]!.length })));
    const close = Math.max(radius * 0.6, Math.min(170, radius));
    this.busReach = this.served.some(({ route, at }) => Math.hypot(route.xs[at]! - x, route.zs[at]! - z) < close) ? close : radius;
  }

  /**
   * How many buses drive here at this hour. The timetable gives the number that is on the way between two moments; the
   * game has twice as many, because a player stays for minutes and not for hours. By day one is always near a bus road.
   */
  private timetable(hours: number, weekday: number): number {
    let sum = 0;
    // 5 m/s with all stops.
    for (const s of this.served) sum += (busRate(s.route, hours, weekday) * s.length) / (5 * 60);
    const day = isBusDay(hours);
    return Math.min(day ? 4 : 2, Math.max(this.served.length > 3 && hours > 6 && hours < 22 ? 1 : 0, Math.round(sum * (day ? 2 : 1.2))));
  }

  /** True when one of the next streets of a bus is near the player. */
  private comes({ line, leg }: Vehicle, { x, z }: Viewer, reach: number): boolean {
    for (let i = 1; line && i < 14; i++) {
      const k = (leg + i) % line.round.length;
      if (Math.hypot(line.xs[k]! - x, line.zs[k]! - z) < reach) return true;
    }
    return false;
  }

  /** Puts a bus on its route, where it comes to the player soon. */
  private spawnBus(viewer: Viewer, radius: number, c: Conditions, anywhere: boolean): boolean {
    const { rng, served } = this;
    const tries: { route: Route; at: number; way: number }[] = [];
    for (let k = 0; k < 24; k++) {
      const { route, at } = rng.pick(served), { xs, zs, round } = route, x = xs[at]!, z = zs[at]!;
      if (rng.next() > busRate(route, c.hours, c.weekday) * 10 || (!anywhere && (viewer.sees(x, z) || Math.hypot(x - viewer.x, z - viewer.z) < radius * 0.3))) continue;
      let way = 0, near = Infinity, best = 0;
      for (let i = 0; i < 14; i++) {
        const q = (at + i) % round.length, d = Math.hypot(xs[q]! - viewer.x, zs[q]! - viewer.z);
        if (d < near - 5) {
          near = d;
          best = way;
        }
        way += this.net.links[round[q]!]!.length;
      }
      if (near < this.busReach) tries.push({ route, at, way: best + near * 3 + rng.next() * 60 });
    }
    tries.sort((a, b) => a.way - b.way);
    for (const { route, at } of tries.slice(0, 6)) {
      const link = this.net.links[route.round[at]!]!;
      if (this.spawnOn(link, link.length * rng.range(0.2, 0.8), c, route.decks === 2 ? 'doubledecker' : 'bus', { route, at })) return true;
    }
    return false;
  }

  private spawn(viewer: Viewer, radius: number, c: Conditions, anywhere: boolean): boolean {
    const { rng, net } = this;
    const total = this.sums[this.sums.length - 1];
    if (!total) return false;
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = rng.next() * total;
      let lo = 0, hi = this.sums.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.sums[mid]! < r) lo = mid + 1;
        else hi = mid;
      }
      const i = this.near[lo]!;
      const x = this.sampleX[i]!, z = this.sampleZ[i]!;
      if (!anywhere && (viewer.sees(x, z) || Math.hypot(x - viewer.x, z - viewer.z) < radius * 0.3)) continue;
      const link = net.links[this.sampleLink[i]!]!;
      if (this.spawnOn(link, this.sampleAt[i]!, c)) return true;
    }
    return false;
  }

  /** Puts one vehicle on a link when there is room. Tests can choose the kind. */
  spawnOn(link: Link, at: number, c: Conditions | null, forced?: VehicleKind, bus?: { route: Route; at: number }): Vehicle | null {
    const { rng, net } = this;
    let lane = rng.int(link.lanes);
    if (bus) {
      // The lane beside the pavement, or the next one that leads further along the route.
      const good = this.best(Array.from({ length: link.lanes }, (_, k) => net.lane(link, k)), bus.route.round, bus.at, (k) => k);
      if (good === null) return null;
      lane = good;
    }
    const track = net.lane(link, lane);
    const s = Network.on(track, at);
    // Do not appear at a stop line, on a crossing or inside other vehicles.
    for (const stop of link.stops) if (Math.abs(stop.s - at) < 16) return null;
    if (track.length < 26 || track.length - s < 14) return null;
    // Somebody on the way to this lane already has the permit for the junction after it.
    if (net.junctions[link.junctionOut]!.holders.some((h) => h.track.from === track)) return null;
    let kind = forced;
    if (!kind) {
      const mix = link.cls <= 4 ? MAIN_MIX : SIDE_MIX;
      const cycles = c ? cycleLevel(c) * (link.cls <= 1 ? 0 : 1) : 1;
      const night = c && (c.hours < 5.5 || c.hours > 23.5);
      const weigh = (k: VehicleKind, w: number) => (KINDS[k].slim ? w * cycles : KINDS[k].wide && k !== 'ambulance' && !link.major ? 0 : k === 'taxi' && night ? w * 5 : w);
      let sum = 0;
      for (const [k, w] of mix) sum += weigh(k, w);
      let r = rng.next() * sum;
      for (const [k, w] of mix) {
        r -= weigh(k, w);
        if (r <= 0) {
          kind = k;
          break;
        }
      }
      kind ??= 'hatch';
      if (KINDS[kind].wide && this.isTight(track)) kind = 'van';
    }
    const length = fullLength(KINDS[kind]);
    if (s < length + 1 && link.length < length + 24) return null;
    const front = Math.max(s, length + 1);
    if (front > track.length - 8) return null;
    for (const r of track.users as { v: Vehicle; base: number }[]) {
      const f = r.v.s + r.base;
      if (f - r.v.length < front + 9 + r.v.v * 0.4 && f > front - length - 9 - r.v.v * 1.6) return null;
    }
    if (link.chain.single && this.oncoming(link, null as never)) return null;
    // Nor over or close in front of somebody who crosses the road.
    track.path.at(front, axle);
    for (const w of this.walkers) if (Math.hypot(w.x - axle.x, w.z - axle.z) < length + 9) return null;
    let paint = 0;
    let pick = rng.next() * 100;
    for (const [colour, share] of PAINTS) {
      pick -= share;
      paint = colour;
      if (pick <= 0) break;
    }
    const v = new Vehicle(this.ids++, kind, paint, rng.int(1 << 16), rng.range(0.86, 1.03), rng.range(0.95, 1.5));
    v.track = track;
    v.s = front;
    if (bus) {
      v.line = bus.route;
      v.leg = v.planned = bus.at;
    }
    this.put(v, track, 0);
    v.v = Math.min(KINDS[kind].top, link.speed) * 0.75 * Math.min(1, (track.length - front) / 60 + 0.2);
    // Slow enough for the vehicle in front.
    for (const r of track.users as { v: Vehicle; base: number }[]) {
      const gap = r.v.s + r.base - r.v.length - front;
      if (r.v !== v && gap > 0) v.v = Math.min(v.v, Math.sqrt(Math.max(0, r.v.v ** 2 + 4 * (gap - 4))));
    }
    if (v.info.slim) v.side = this.kerbSide(v);
    this.plan(v);
    this.place(v);
    Object.assign(v.last, v.pose);
    Object.assign(v.tailLast, v.tail);
    this.vehicles.push(v);
    return v;
  }

  /**
   * Takes over a vehicle that comes from the streets of another area, at the place where it is: some roads are in both.
   * Returns the same vehicle with a new number, or null while it is not on such a road or has no room there.
   */
  adopt(u: Vehicle): Vehicle | null {
    if (!this.ready || u.line || u.leaving || !u.track.link) return null;
    const { net } = this, front = u.track.path.at(u.s, point), { x, z, tx, tz } = front;
    let track: Track | null = null, s = 0, least = 1;
    const seen = new Set<number>();
    for (const [dx, dz] of [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]] as const) for (const i of this.cells.get(cellOf(x + dx, z + dz)) ?? []) {
      const link = net.links[this.sampleLink[i]!]!;
      if (seen.has(link.id) || Math.hypot(this.sampleX[i]! - x, this.sampleZ[i]! - z) > SAMPLE * 1.5) continue;
      seen.add(link.id);
      for (let k = 0; k < link.lanes; k++) {
        const lane = net.lane(link, k), { xs, zs, step, count } = lane.path;
        for (let n = 0; n + 1 < count; n++) {
          const ex = xs[n + 1]! - xs[n]!, ez = zs[n + 1]! - zs[n]!, l = Math.hypot(ex, ez) || 1, t = clamp(((x - xs[n]!) * ex + (z - zs[n]!) * ez) / (l * l), 0, 1);
          const off = Math.hypot(xs[n]! + ex * t - x, zs[n]! + ez * t - z);
          if (off >= least || (ex * tx + ez * tz) / l < 0.94) continue;
          least = off;
          track = lane;
          s = (n + t) * step;
        }
      }
    }
    if (!track || s < u.length + 1 || track.length - s < 14) return null;
    for (const r of track.users as { v: Vehicle; base: number }[]) {
      const f = r.v.s + r.base;
      if (f - r.v.length < s + 1.5 + Math.max(0, u.v - r.v.v) && f > s - u.length - 1.5 - Math.max(0, r.v.v - u.v)) return null;
    }
    const v = new Vehicle(this.ids++, u.kind, u.paint, u.driver, u.eager, u.gapTime);
    v.track = track;
    v.s = s;
    this.put(v, track, 0);
    for (const k of ['v', 'a', 'side', 'sideWish', 'shown', 'rolled', 'still', 'steer', 'force', 'swerve', 'held', 'braking'] as const) (v as Record<typeof k, unknown>)[k] = u[k];
    this.place(v);
    // The lanes of the two areas must be the same ones here. At another street beside it the vehicle would jump.
    if (Math.hypot(v.pose.x - u.pose.x, v.pose.z - u.pose.z) > 0.4 || Math.abs(wrapAngle(v.pose.yaw - u.pose.yaw)) > 0.06) {
      track.users.splice(track.users.indexOf(v.on[0]!.record), 1);
      return null;
    }
    this.plan(v);
    Object.assign(v.last, u.last);
    Object.assign(v.tailLast, u.tailLast);
    this.vehicles.push(v);
    return v;
  }

  remove(index: number): void {
    const v = this.vehicles[index]!;
    for (const o of v.on) o.track.users.splice(o.track.users.indexOf(o.record), 1);
    for (const p of v.permits) p.junction.holders.splice(p.junction.holders.indexOf(p.record), 1);
    this.vehicles[index] = this.vehicles[this.vehicles.length - 1]!;
    this.vehicles.pop();
    this.onGone?.(v);
  }

  clear(): void {
    while (this.vehicles.length) this.remove(this.vehicles.length - 1);
  }

  /** Builds junctions near the player before somebody needs them: one in each call. */
  prebuild(x: number, z: number): void {
    if (!this.waitingJunctions.length && Math.hypot(x - this.builtX, z - this.builtZ) > 30) {
      this.builtX = x;
      this.builtZ = z;
      for (const j of this.net.junctions) if (!j.connectors && j.entries.length && (j.x - x) ** 2 + (j.z - z) ** 2 < 450 ** 2) this.waitingJunctions.push(j);
    }
    const j = this.waitingJunctions.pop();
    if (j && !j.connectors) this.net.build(j);
  }
}

/** Place of a link in the round of a bus, from a place on. -1 = it is not a part of it. */
function placeIn(round: readonly number[], from: number, link: Link): number {
  if (round[from] === link.id) return from;
  const next = round.indexOf(link.id, from);
  return next < 0 ? round.indexOf(link.id) : next;
}

const cellOf = (x: number, z: number): number => (Math.floor(x / 100) + 2048) * 4096 + Math.floor(z / 100) + 2048;
