/**
 * The level crossing at Cosham, High Street: full barriers, amber and red lamps, and the traffic that waits. It closes for
 * a train by the same clock that moves the trains.
 */
import type { GameContext } from '../core/contracts';
import { ROAD } from '../core/city';
import { Network, type Crossing as Signal, type Link } from '../life/sim/network';
import type { LampGlow } from '../life/draw/glow';
import type { Batch } from '../life/draw/batch';
import type { Lines } from './line';
import { CROSSING } from '../world/build/railway';
import { ARM, POST } from './trains';
import { stateOf, trainsAt, type State } from './timetable';

/** Seconds from the amber lamps to the train. The real full barriers are down for longer before a train comes. */
const LEAD = 42;
/** Amber, then red, then the arms start down; and the time that an arm needs. Seconds. */
const AMBER = 3, WAIT = 7, DOWN = 7, UP = 6;
/** Where vehicles stop, and where the arms stand: metres from the nearest rail line. */
const LINE = 6.6, ARMS = 4.6;
const SEEN = 700;

/** Flashes of the red lamps in a second. The real ones flash about 80 times a minute. */
const RATE = 1.3;

interface Post { x: number; y: number; z: number; yaw: number; reach: number }

/** True when a train is on the crossing now or comes within the lead time. */
export function closedAt(clock: number, on: ReadonlyMap<string, number>): boolean {
  const s: State = { front: 0, v: 0, a: 0, call: -1, doors: 0, there: 1 };
  for (const train of trainsAt(clock)) {
    const x = on.get(train.run.route.name);
    if (x === undefined) continue;
    if (stateOf(train, clock, s).front - train.run.length > x + 6) continue;
    if (stateOf(train, clock + LEAD, s).front > x - 6) return true;
  }
  return false;
}

/** Where each running line meets the road, metres from its start. */
export function meeting(lines: Lines): Map<string, number> {
  const out = new Map<string, number>(), p = { x: 0, y: 0, z: 0 };
  for (const [name, route] of lines.routes) {
    const s = route.nearest(...CROSSING);
    route.at(s, p);
    if (Math.hypot(p.x - CROSSING[0], p.z - CROSSING[1]) < 12) out.set(name, s);
  }
  return out;
}

export class LevelCrossing {
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  get drawn(): boolean {
    return this.slots.length > 0;
  }
  /** 0 open to 1 closed. */
  private arm = 0;
  private closing = 0;
  private closed = false;
  private last = NaN;
  private look = 0;
  private flash = 0;
  private readonly on: Map<string, number>;
  private readonly posts: Post[] = [];
  private readonly slots: number[] = [];
  private readonly signal: Signal;
  private readonly held = new WeakSet<Link>();
  private net: Network | null = null;
  /** The road that goes over the tracks. */
  private edge = -1;
  /** True while the red lamps are on. */
  get red(): boolean {
    return this.closed && this.closing > AMBER;
  }

  constructor(lines: Lines, ctx: GameContext) {
    this.on = meeting(lines);
    this.signal = { id: -1, kind: 'signal', x: CROSSING[0], z: CROSSING[1], edge: -1, at: 0, controls: [], group: -1, waiting: 0, walking: 0, asked: 0, light: 'green' } as unknown as Signal;
    const [cx, cz] = CROSSING;
    // Direction of the tracks and of the road.
    const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    const route = lines.routes.get('EW')!, s = this.on.get('EW')!;
    route.at(s - 5, a);
    route.at(s + 5, b);
    const tl = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / tl, tz = (b.z - a.z) / tl;
    const { roads } = ctx.city, { start, xs, zs } = roads.lines;
    let best = Infinity, half = 4, x: number = cx, z: number = cz, ux = -tz, uz = tx;
    for (let e = 0; e < roads.count; e++) {
      const cls = roads.cls[e]!;
      if (cls < ROAD.primary || cls > ROAD.tertiary || Math.hypot(xs[start[e]!]! - cx, zs[start[e]!]! - cz) > 400) continue;
      for (let k = start[e]!; k + 1 < start[e + 1]!; k++) {
        const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!, l2 = ex * ex + ez * ez || 1;
        const t = Math.min(1, Math.max(0, ((cx - xs[k]!) * ex + (cz - zs[k]!) * ez) / l2));
        const px = xs[k]! + ex * t, pz = zs[k]! + ez * t, d = Math.hypot(px - cx, pz - cz);
        if (d >= best) continue;
        best = d;
        this.edge = e;
        [x, z, ux, uz] = [px, pz, ex / Math.sqrt(l2), ez / Math.sqrt(l2)];
        half = roads.width[e]! / 2;
      }
    }
    // Arms are parallel to the tracks. The outer rail lines lie on both sides of the middle.
    const nx = -tz, nz = tx;
    let lo = Infinity, hi = -Infinity;
    for (const [name, at] of this.on) {
      lines.routes.get(name)!.at(at, a);
      const d = (a.x - cx) * nx + (a.z - cz) * nz;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const along = ux * nx + uz * nz, reach = (half + 0.9) / Math.max(0.5, Math.abs(ux * tz - uz * tx)) ;
    const from = (x - cx) * nx + (z - cz) * nz;
    for (const side of [-1, 1]) {
      const d = ((side < 0 ? lo - ARMS : hi + ARMS) - from) / along;
      const mx = x + ux * d, mz = z + uz * d;
      for (const end of [-1, 1]) {
        const px = mx + tx * reach * end, pz = mz + tz * reach * end;
        // The arm points from its post to the middle of the road: +x of the shape.
        const dx = -tx * end, dz = -tz * end;
        this.posts.push({ x: px, y: ctx.world.groundHeight(px, pz), z: pz, yaw: Math.atan2(dz, dx), reach: reach - 0.15 });
      }
    }
    this.outline = [];
    const wide = reach + 7;
    for (const [d, e] of [[lo - 2, -1], [lo - 2, 1], [hi + 2, 1], [hi + 2, -1]] as const) this.outline.push(cx + nx * d + tx * wide * e, cz + nz * d + tz * wide * e);
    this.zone = { lo, hi, nx, nz };
  }

  /** The tracks between the arms. Nobody walks here: people take the footbridge beside the crossing. */
  readonly outline: number[];
  private readonly zone: { lo: number; hi: number; nx: number; nz: number };

  /** Tells the traffic where to wait. The streets are made some seconds after the start. */
  private join(net: Network): void {
    this.net = net;
    const { lo, hi, nx, nz } = this.zone, [cx, cz] = CROSSING;
    const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
    for (const link of net.links) {
      if (this.held.has(link) || !link.chain.pieces.some((q) => q.edge === this.edge)) continue;
      const { path } = net.lane(link, 0);
      let s = -1;
      for (let d = 0; d <= path.length; d += 0.5) {
        path.at(d, p);
        const off = (p.x - cx) * nx + (p.z - cz) * nz;
        if (Math.hypot(p.x - cx, p.z - cz) > 30) continue;
        const way = p.tx * nx + p.tz * nz;
        if (Math.abs(way) < 0.4) continue;
        const ahead = way > 0 ? lo - off : off - hi;
        if (ahead >= 0 && ahead <= LINE) {
          s = d;
          break;
        }
      }
      if (s < 0) continue;
      this.held.add(link);
      link.stops.push({ s: Math.max(0.6, s * (link.length / path.length)), kind: 'signal', control: -1, group: -1, crossing: this.signal });
      link.stops.sort((a, b) => a.s - b.s);
    }
  }

  update(clock: number, dt: number, ctx: GameContext, batch: Batch, glow: LampGlow): void {
    const jump = !(Math.abs(clock - this.last) < 20);
    const passed = jump ? 0 : Math.max(0, clock - this.last);
    this.last = clock;
    // The lanes are complete when the traffic starts.
    const { net, traffic } = ctx.life as { net?: Network | null; traffic?: object | null };
    if (net && traffic && net !== this.net) this.join(net);
    this.look -= passed;
    if (this.look <= 0 || jump) {
      this.look = 0.5;
      const closed = closedAt(clock, this.on);
      if (closed !== this.closed) this.closing = 0;
      this.closed = closed;
    }
    this.closing += passed;
    if (jump) {
      this.closing = 60;
      this.arm = this.closed ? 1 : 0;
    } else if (this.closed && this.closing > WAIT) this.arm = Math.min(1, this.arm + passed / DOWN);
    else if (!this.closed) this.arm = Math.max(0, this.arm - passed / UP);
    this.signal.light = this.closed ? (this.closing < AMBER ? 'amber' : 'red') : this.arm > 0.05 ? 'red' : 'green';
    const eye = ctx.camera.position;
    if (Math.hypot(eye.x - CROSSING[0], eye.z - CROSSING[1]) > SEEN) {
      while (this.slots.length) batch.remove(this.slots.pop()!);
      return;
    }
    if (!this.slots.length) for (const _ of this.posts) this.slots.push(batch.add(POST), batch.add(ARM));
    this.flash = (this.flash + dt * RATE) % 1;
    const still = this.calm.matches;
    const ease = this.arm * this.arm * (3 - 2 * this.arm);
    this.posts.forEach((q, i) => {
      const [post, arm] = [this.slots[i * 2]!, this.slots[i * 2 + 1]!];
      if (post < 0 || arm < 0) return;
      // The lamps look at the drivers: away from the tracks.
      const out = i < 2 ? -1 : 1, away = Math.atan2(this.zone.nx * out, -this.zone.nz * out);
      batch.place(post, q.x, q.y, q.z, away, 0, 0, 1, 1, 1);
      batch.put(post, 0, 0, 0, 0, 0);
      batch.colour(post, 1, 0xffffff, 1);
      batch.place(arm, q.x, q.y + 1.05, q.z, q.yaw, 0, (ease - 1) * 1.45, q.reach, 1, 1);
      batch.put(arm, 0, 0, 0, 0, 0);
      batch.colour(arm, 1, 0xffffff, 1);
      const amber = this.closed && this.closing < AMBER, red = this.closed ? this.closing >= AMBER : this.arm > 0.5;
      if (!amber && !red) return;
      const c = Math.cos(away), s = Math.sin(away), lamp = (x: number, y: number, r: number, g: number) => {
        const f = 0.16;
        glow.add(q.x + c * x + s * f, q.y + y, q.z + s * x - c * f, away, r, g, 0.03, 0.55);
      };
      if (amber) lamp(0.55, 1.95, 1.6, 0.8);
      else for (const n of [0, 1]) if (still || this.flash < 0.5 === (n === 0)) lamp(n ? 0.85 : 0.25, 2.37, 1.9, 0.08);
    });
  }
}
