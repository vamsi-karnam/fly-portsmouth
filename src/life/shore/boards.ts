/**
 * Windsurfers off West Beachlands. On good mornings and afternoons one, two or three of them sail across the wind and back, turn with the wind behind
 * them (a gybe), sometimes fall, lie in the water, and get up again with the help of the wind. They come home when the weather turns bad.
 * The gull can stand on the tail of a board, and stays there through every turn. No rendering here.
 */
import type { Vector3 } from 'three';
import type { Carrier } from '../../core/contracts';
import { Rng } from '../../core/rng';
import { wrapAngle } from '../sim/path';
import { fair, outings, type Outing, type Weather } from './almanac';
import type { Sea } from './seals';

/** West end of the car park on the seafront: they carry their boards down the beach here. https://www.windsurf.co.uk/hayling-island-west-town-beach-guide */
const LAUNCH = { x: 7500, from: 1180, to: 1560 } as const;
/** Water where they sail: deep enough, away from the swimmers at the beach and from the bar. Found on the map of this game. */
export const AREA = { x0: 7150, x1: 8950, z0: 1265, z1: 2010, x: 7950, z: 1600 } as const;
/** A freeride board: 2.5 m long and 0.65 m wide. */
export const BOARD = { length: 2.5, width: 0.65, deck: 0.1, mast: 4.4 } as const;
/** The gull stands on the tail, behind the feet of the sailor, and looks past him over the sea: height, half width and half length of this place, and how far it is behind the middle. */
export const TAIL = { up: 0.11, x: 0.2, z: 0.3, back: 0.94 } as const;
/** A gull in flight that wants to land finds the board within this distance, metres. */
const CATCH = 1.15;
/** They never sail nearer to the wind than this. Straight into it a sail only flaps. Radians. */
export const CLOSEST = 0.84;
/** Depth that the fin needs, and depth where one can stand beside the board, metres. */
const FIN = 0.75, STANDS = 1.15;
/** They simulate only when the gull is this near. */
export const FAR = 1900;
/** A sailor looks at a gull within this distance, metres, and goes no faster than this meanwhile, m/s. */
const CURIOUS = 22, EASY = 4.4;
/** Share of the gybes that end in the water. A fall on a straight way comes after about this many seconds. Never with a guest on board. */
const WET_GYBE = 0.14, TUMBLE = 260;

export type Phase = 'ready' | 'start' | 'sail' | 'gybe' | 'fall' | 'float' | 'lift' | 'home' | 'landed';

/** Compass direction that the wind comes from, as a yaw in radians. */
export const intoWind = (w: { x: number; z: number }): number => Math.atan2(-w.x, w.z);

/** Speed of a board in m/s, by the wind in m/s and the angle between the course and the place where the wind comes from. A model: slow with the hull in the water, fast when it planes. */
export function pace(wind: number, angle: number): number {
  const a = Math.abs(angle);
  if (a < 0.6) return 0;
  // Best across the wind and a little away from it, less close to the wind, and slow straight before it.
  const shape = a < 1.9 ? 0.5 + 0.5 * Math.sin(Math.min(1, (a - 0.6) / 1.1) * (Math.PI / 2)) : 1 - 0.45 * ((a - 1.9) / (Math.PI - 1.9)) ** 1.4;
  const planes = Math.min(1, Math.max(0, (wind - 5) / 2.5)), slow = Math.min(3.6, wind * 0.72), fast = Math.min(10.2, wind * 1.05 + 0.6);
  return (slow + (fast - slow) * planes * planes * (3 - 2 * planes)) * shape;
}

const answer = { yaw: 0, speed: 0 };

export class Surfer implements Carrier {
  readonly kind = 'boat';
  readonly half = { x: TAIL.x, z: TAIL.z };
  x = 0; y = 0; z = 0;
  yaw = 0; pitch = 0; roll = 0;
  speed = 0;
  phase: Phase = 'ready';
  /** +1: the wind comes from the right side, and the sailor stands there. -1: from the left. */
  side: 1 | -1 = 1;
  /** Where the end of the boom points, clockwise from straight behind the mast, radians. */
  boom = 0;
  /** 1 = the sail stands, 0 = it lies on the water. */
  rig = 1;
  /** How far the sailor hangs out, 0 to 1, and on which side he stands (-1 to 1 while he changes). */
  hang = 0;
  stands = 1;
  /** 1 = on the board, 0 = in the water beside it. */
  aboard = 1;
  shown = 0;
  /** Seconds in this phase. */
  t = 0;
  /** Time of its gusts. */
  clock = 0;
  /** Course that it sails now. */
  course = 0;
  /** Seconds since the gull landed here, or -1. */
  guest = -1;
  leaving = false;
  gone = false;
  /** Planes over the water: 0 to 1. */
  planing = 0;
  /** The last places, for the foam: x, z, strength. */
  readonly trail: { x: number; z: number; yaw: number; speed: number }[] = [];
  trailed = 0;
  fallsAfter: number;
  readonly rng: Rng;
  readonly look: number;
  constructor(readonly id: number, readonly plan: Outing) {
    this.rng = new Rng(plan.seed + 17);
    this.look = this.rng.next();
    this.clock = this.rng.next() * 100;
    this.fallsAfter = TUMBLE * this.rng.range(0.4, 1.7);
  }
  /** The place for the feet of the gull, on the tail of the board. */
  roof(out: Vector3): { yaw: number; speed: number } | false {
    if (this.gone || this.shown < 0.5) return false;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), flat = TAIL.back * Math.cos(this.pitch);
    out.set(this.x - sin * flat, this.y + TAIL.up - Math.sin(this.pitch) * TAIL.back, this.z + cos * flat);
    answer.yaw = this.yaw;
    answer.speed = this.speed;
    return answer;
  }
  get wet(): boolean {
    return this.phase === 'fall' || this.phase === 'float' || this.phase === 'lift';
  }
  get sails(): boolean {
    return this.phase === 'sail' || this.phase === 'gybe' || this.phase === 'home';
  }
}

export interface Clock {
  /** Days since 1970, and the local hours. */
  day: number;
  month: number;
  weekday: number;
  hours: number;
}

export class Boards {
  readonly all: Surfer[] = [];
  onSplash: ((x: number, z: number, size: number) => void) | null = null;
  /** Somebody gybes or falls. */
  onGybe: ((s: Surfer) => void) | null = null;
  /** The surfer that carries the gull now. */
  rider: Surfer | null = null;
  /** A gull that flies low: a sailor who sees it close behind lets out the sail a little, so that it can catch up. */
  visitor: { readonly x: number; readonly y: number; readonly z: number } | null = null;
  private day = NaN;
  private plans: readonly Outing[] = [];
  private next = 0;
  private fresh = true;
  private forced = false;
  /** Far from the numbers of the boats and the cars. */
  private id = 940_001;

  constructor(private readonly sea: Sea, private readonly seed: number) {}

  clear(): void {
    this.all.length = 0;
    this.fresh = true;
  }

  /** Somebody is out now whatever the weather and the hour: for pictures and tests. */
  sailNow(n: number, env: Weather, x: number = AREA.x, z: number = AREA.z): readonly Surfer[] {
    this.forced = true;
    this.all.length = 0;
    for (let i = 0; i < n; i++) {
      const s = new Surfer(this.id++, { from: 0, to: 99, seed: 31 * i + 5 });
      this.midway(s, env);
      s.x = x + i * 30;
      s.z = z + i * 24;
      this.all.push(s);
    }
    return this.all;
  }

  /** "near" = metres from the gull to the beach. */
  update(dt: number, env: Weather, c: Clock, near: number): void {
    this.next -= dt;
    if (!this.forced && (this.next <= 0 || this.fresh)) {
      this.next = 1;
      if (c.day !== this.day) {
        this.day = c.day;
        this.plans = outings(c.day, c.month, c.weekday, this.seed);
      }
      if (near < FAR) {
        for (const plan of this.plans) {
          if (c.hours < plan.from || c.hours > plan.to - 0.1 || this.all.some((s) => s.plan === plan) || !fair(env)) continue;
          const s = new Surfer(this.id++, plan);
          // Who comes later finds them on the water. Who waits at the beach sees them start.
          if (this.fresh || c.hours > plan.from + 0.03) this.midway(s, env);
          else this.ready(s, env);
          this.all.push(s);
        }
        this.fresh = false;
      } else {
        this.all.length = 0;
        this.fresh = true;
      }
      for (const s of this.all) {
        s.leaving = !fair(env, true) || c.hours > s.plan.to || c.hours < s.plan.from - 0.2;
        // The player has moved the clock, or it became dark.
        if (this.rider !== s && (env.daylight < 0.3 || c.hours > s.plan.to + 0.8 || c.hours < s.plan.from - 0.2)) s.gone = true;
      }
    }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const s = this.all[i]!;
      // Small steps, so that a slow computer sails the same way.
      for (let left = dt; left > 1e-6; left -= 0.05) this.sail(s, Math.min(0.05, left), env);
      if (s.gone) this.all.splice(i, 1);
    }
  }

  private depth(x: number, z: number): number {
    return this.sea.isWater(x, z) ? this.sea.tide() - this.sea.groundHeight(x, z) : 0;
  }
  /** Where the water is deep enough to start, at this tide. */
  launch(s: Surfer): { x: number; z: number } {
    const x = LAUNCH.x + ((s.plan.seed % 7) - 3) * 9;
    for (let z = LAUNCH.from; z < LAUNCH.to; z += 2) if (this.depth(x, z) > FIN + 0.05) return { x, z };
    return { x, z: LAUNCH.to };
  }

  private midway(s: Surfer, env: Weather): void {
    const { rng } = s;
    for (let i = 0; i < 20; i++) {
      s.x = rng.range(AREA.x0 + 250, AREA.x1 - 500);
      s.z = rng.range(AREA.z0 + 120, AREA.z1 - 180);
      if (this.depth(s.x, s.z) > 1.5) break;
    }
    s.side = rng.chance(0.5) ? 1 : -1;
    s.stands = s.side;
    s.phase = 'sail';
    s.yaw = s.course = intoWind(env.wind) - s.side * 1.45;
    s.speed = pace(Math.hypot(env.wind.x, env.wind.z), 1.45);
    s.boom = this.sheet(s, env);
  }
  private ready(s: Surfer, env: Weather): void {
    const at = this.launch(s), from = intoWind(env.wind);
    s.x = at.x;
    s.z = at.z;
    // Off the beach on the side that leads away from the land (the sea is in the south).
    s.side = Math.cos(from - 1.4) < Math.cos(from + 1.4) ? 1 : -1;
    s.stands = s.side;
    s.yaw = s.course = from - s.side * 1.4;
    s.phase = 'ready';
    s.rig = 0;
    s.aboard = 0;
    s.boom = this.sheet(s, env);
  }

  /** Angle of the boom for this course: pulled in near the wind, far out with the wind behind. */
  private sheet(s: Surfer, env: Weather): number {
    const a = Math.abs(wrapAngle(intoWind(env.wind) - s.yaw));
    return s.side * Math.min(1.25, Math.max(0.14, a * 0.46 - 0.25));
  }

  private phase(s: Surfer, to: Phase): void {
    s.phase = to;
    s.t = 0;
  }

  private sail(s: Surfer, dt: number, env: Weather): void {
    const { rng } = s, from = intoWind(env.wind), mean = Math.hypot(env.wind.x, env.wind.z);
    s.t += dt;
    s.clock += dt;
    // Gusts, in slow waves.
    const wind = mean * (1 + 0.1 * Math.sin(s.clock * 0.31) + 0.07 * Math.sin(s.clock * 0.83 + 2));
    const guest = this.rider === s;
    s.guest = guest ? Math.max(0, s.guest) + dt : -1;
    s.shown = Math.max(0, Math.min(1, s.shown + (s.phase === 'landed' && s.t > 14 && !guest ? -dt : dt) * 0.7));
    let want = 0, turn = 0, hang = 0.15, boom = this.sheet(s, env), rig = 1, aboard = 1;
    switch (s.phase) {
      case 'ready':
        rig = s.t > 4 ? 0.75 : 0;
        aboard = 0;
        if (s.t > 7 && s.shown >= 1) this.phase(s, 'lift');
        break;
      case 'lift':
        // The wind in the sail lifts the sailor out of the water: a water start.
        rig = Math.min(1, s.t / 1.6);
        aboard = Math.max(0, Math.min(1, (s.t - 1.5) / 1.3));
        want = s.t > 1.4 ? 1 : 0;
        hang = 0.6;
        if (s.t > 2.9) this.phase(s, 'start');
        break;
      case 'start':
        want = pace(wind, wrapAngle(from - s.yaw)) * 0.7;
        hang = 0.4;
        if (s.t > 2) this.phase(s, s.leaving ? 'home' : 'sail');
        break;
      case 'sail': {
        if (s.leaving) {
          this.phase(s, 'home');
          break;
        }
        // Too far down the wind: sail a little closer to it. Too far up: bear away.
        const wx = mean ? env.wind.x / mean : 0, wz = mean ? env.wind.z / mean : 1;
        const drift = (s.x - AREA.x) * wx + (s.z - AREA.z) * wz, angle = Math.max(1.02, Math.min(1.95, 1.5 - drift / 230));
        s.course = wrapAngle(from - s.side * angle);
        turn = wrapAngle(s.course - s.yaw);
        want = pace(wind, wrapAngle(from - s.yaw));
        hang = Math.min(1, Math.max(0.12, (wind - 4) / 6)) * (0.9 + 0.1 * Math.sin(s.clock * 1.7));
        if (this.ends(s)) this.gybe(s);
        else if (!guest && s.t > s.fallsAfter) {
          s.fallsAfter = TUMBLE * rng.range(0.5, 1.8);
          this.phase(s, 'fall');
        }
        break;
      }
      case 'gybe': {
        // Away from the wind, round with the wind behind, and up on the other side. Never through the wind.
        const off = Math.abs(wrapAngle(from - s.yaw)), k = Math.min(1, s.t / 0.8);
        turn = -s.side * 0.85 * k;
        // The sign of the turn stays when the wind is behind, because the sailor changes the side there.
        want = pace(wind, off) * 0.62 + 0.8;
        hang = 0.1;
        boom = s.side * 1.25;
        if (off > Math.PI - 0.12 && s.t > 1) {
          // The sail swings round over the nose, and the sailor steps across.
          s.side = s.side > 0 ? -1 : 1;
          s.boom = wrapAngle(s.boom);
          s.phase = s.leaving ? 'home' : 'sail';
          s.t = 0;
          s.course = wrapAngle(from - s.side * 1.6);
          if (!guest && rng.chance(WET_GYBE)) this.phase(s, 'fall');
        }
        break;
      }
      case 'fall':
        rig = 1 - Math.min(1, s.t / 0.8);
        aboard = rig;
        if (s.t - dt < 0.8 && s.t >= 0.8) {
          const r = -s.side;
          this.onSplash?.(s.x + Math.cos(s.yaw) * r * 1.6, s.z + Math.sin(s.yaw) * r * 1.6, 1.6);
        }
        if (s.t > 1.4) this.phase(s, 'float');
        break;
      case 'float':
        rig = aboard = 0;
        // With a gull on the board he looks at it for a while.
        if (s.t > 6 + 6 * s.look) this.phase(s, 'lift');
        turn = wrapAngle(from - s.side * 1.45 - s.yaw) * 0.25;
        break;
      case 'home': {
        const to = this.launch(s), far = Math.hypot(to.x - s.x, to.z - s.z), bearing = Math.atan2(to.x - s.x, s.z - to.z);
        // Angle of the beach from the wind, positive when the wind would come from the right.
        const off = wrapAngle(from - bearing);
        let course = bearing;
        if (Math.abs(off) < CLOSEST + 0.08) {
          // Not straight into the wind: zigzag.
          course = from - s.side * (CLOSEST + 0.1);
          if (off * s.side < -0.45 && s.t > 12) {
            this.gybe(s);
            break;
          }
        } else if (off * s.side < -0.1 && Math.abs(off) < Math.PI - 0.25) {
          this.gybe(s);
          break;
        }
        s.course = wrapAngle(course);
        turn = wrapAngle(s.course - s.yaw);
        // When the wind is gone they pump with the sail, or paddle.
        want = Math.min(Math.max(1.3, pace(wind, wrapAngle(from - s.yaw))), 0.7 + far * 0.12);
        hang = Math.min(0.7, Math.max(0.1, (wind - 4) / 8));
        if (far < 5 || (far < 60 && this.depth(s.x + Math.sin(s.yaw) * 3, s.z - Math.cos(s.yaw) * 3) < FIN)) this.phase(s, 'landed');
        break;
      }
      case 'landed':
        rig = s.t < 2.5 ? 1 - s.t / 3 : 0.15;
        aboard = Math.max(0, 1 - s.t / 1.5);
        if (s.t > 14 && guest) s.t = 14;
        if (s.t > 15 && s.shown <= 0) s.gone = true;
        break;
    }
    // In a turn the rate has its own sign. On a straight way the board follows its course with a soft helm.
    const rate = s.phase === 'gybe' ? turn : Math.max(-0.7, Math.min(0.7, turn * 1.3)) * Math.min(1, 0.25 + s.speed / 2.5);
    s.yaw = wrapAngle(s.yaw + rate * dt);
    const v = this.visitor, close = !guest && v !== null && v.y - s.y < 9 && Math.hypot(v.x - s.x, v.z - s.z) < CURIOUS;
    if (close && s.sails) want = Math.min(want, EASY);
    const fast = want > s.speed ? 1.3 : s.phase === 'fall' ? 4 : close ? 3 : 1.1;
    s.speed += Math.max(-fast * dt * 1.4, Math.min(fast * dt, want - s.speed));
    if (s.speed < 0.01) s.speed = 0;
    s.planing += (Math.min(1, Math.max(0, (s.speed - 4) / 2.4)) - s.planing) * Math.min(1, dt * 1.5);
    s.x += Math.sin(s.yaw) * s.speed * dt;
    s.z -= Math.cos(s.yaw) * s.speed * dt;
    if (!s.speed && s.wet) {
      // It drifts slowly with wind and waves.
      const nx = s.x + env.wind.x * 0.02 * dt, nz = s.z + env.wind.z * 0.02 * dt;
      if (this.depth(nx, nz) > STANDS) {
        s.x = nx;
        s.z = nz;
      }
    }
    s.rig += Math.max(-dt * 1.6, Math.min(dt * 1.1, rig - s.rig));
    s.aboard += Math.max(-dt * 1.6, Math.min(dt * 1.1, aboard - s.aboard));
    s.hang += (hang - s.hang) * Math.min(1, dt * 1.8);
    s.stands += Math.max(-dt * 1.5, Math.min(dt * 1.5, s.side - s.stands));
    // After a gybe the sail turns on over the nose, not back over the stern, where the sailor stands.
    let by = wrapAngle(boom - s.boom);
    if (Math.abs(boom - s.boom) > 1.6 && s.boom * boom < 0) by = s.boom > 0 ? boom + 2 * Math.PI - s.boom : boom - 2 * Math.PI - s.boom;
    s.boom += Math.max(-3.4 * dt, Math.min(3.4 * dt, by));
    if (Math.abs(s.boom) > Math.PI) s.boom = wrapAngle(s.boom);
    this.float(s, dt);
    this.track(s, dt);
  }

  private gybe(s: Surfer): void {
    this.phase(s, 'gybe');
    this.onGybe?.(s);
  }

  /** Is this the end of the run? Looks some seconds ahead. */
  private ends(s: Surfer): boolean {
    if (s.t < 5) return false;
    const d = 22 + s.speed * 3.5, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), x = s.x + sin * d, z = s.z - cos * d;
    // Only an end that lies ahead: after a gybe the board can still be behind the same line.
    if ((x < AREA.x0 && sin < 0) || (x > AREA.x1 && sin > 0) || (z < AREA.z0 && cos > 0) || (z > AREA.z1 && cos < 0)) return true;
    return this.depth(x, z) < 1.4 || this.depth(s.x + sin * d * 0.5, s.z - cos * d * 0.5) < 1.4;
  }

  /** On the waves: a board is short and light, and at speed it skips from one to the next. */
  private float(s: Surfer, dt: number): void {
    const { sea } = this, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), l = 0.95, level = sea.tide();
    const bow = sea.wave(s.x + sin * l, s.z - cos * l), stern = sea.wave(s.x - sin * l, s.z + cos * l), mid = sea.wave(s.x, s.z);
    const chop = s.planing * (0.018 * Math.sin(s.clock * 9.1) + 0.012 * Math.sin(s.clock * 14.3 + 1));
    const ground = sea.groundHeight(s.x, s.z), ease = Math.min(1, dt * 9);
    s.y = Math.max(ground + 0.12, level + (bow + stern + mid) / 3) + 0.03 + 0.05 * s.planing + chop;
    s.pitch += (Math.atan((bow - stern) / (2 * l)) * 0.8 + 0.015 + 0.035 * Math.min(1, s.speed / 4) * (1 - 0.5 * s.planing) + chop * 0.6 - s.pitch) * ease;
    // It leans to the side of the sailor, and into the turn.
    s.roll += ((s.phase === 'gybe' ? -s.side * 0.2 : s.stands * 0.05 * s.aboard * s.hang) - s.roll) * Math.min(1, dt * 4);
  }

  private track(s: Surfer, dt: number): void {
    s.trailed -= dt;
    if (s.trailed > 0) return;
    s.trailed = 0.16;
    s.trail.unshift({ x: s.x - Math.sin(s.yaw) * 0.9, z: s.z + Math.cos(s.yaw) * 0.9, yaw: s.yaw, speed: s.speed });
    if (s.trail.length > 44) s.trail.pop();
  }

  // ---------------------------------------------------------------- the gull on the board

  deckY = 0;
  /** The board with its tail at this place. "hovers": the gull is in the air and looks for a place, so the board is a little easier to hit. */
  at(x: number, z: number, maxY: number, hovers: boolean): Surfer | null {
    for (const s of this.all) {
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz > 9 || s.shown < 0.5) continue;
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), side = dx * cos + dz * sin, along = -dx * sin + dz * cos;
      const more = hovers ? CATCH : 0.06;
      if (Math.abs(side) > TAIL.x + more || Math.abs(along - TAIL.back) > TAIL.z + (hovers ? CATCH * 0.9 : 0.06)) continue;
      // Above the water beside the board the height is that of its middle line.
      const in_ = Math.max(-TAIL.x, Math.min(TAIL.x, side)), on = Math.max(TAIL.back - TAIL.z, Math.min(TAIL.back + TAIL.z, along));
      const y = s.y + TAIL.up - Math.sin(s.pitch) * on - Math.sin(s.roll) * in_;
      if (y > maxY) continue;
      // In the trough of a wave the board is lower than the calm sea, and a gull that looks for a place would take the water.
      // Once it comes down on the board, the question is asked from just above it, and the answer is the true height.
      this.deckY = hovers && maxY > y + 0.7 ? Math.max(y, this.sea.tide() + 0.05) : y;
      return s;
    }
    return null;
  }
}
