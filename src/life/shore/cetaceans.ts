/**
 * Harbour porpoises and bottlenose dolphins near the mouths of the two harbours. A group swims up and down a deep channel and comes to the
 * surface for breath: the porpoise in a short, low roll, the dolphin in a longer arc, and sometimes it jumps. No rendering here.
 */
import { Rng } from '../../core/rng';
import { wrapAngle } from '../sim/path';
import { visits, type Visit, type Waters, type WhaleKind } from './almanac';
import type { Sea } from './seals';

/** Deep water on the map of this game, from the harbour to the open sea. */
const WAY: Record<Waters, readonly (readonly [x: number, z: number])[]> = {
  langstone: [[5660, 200], [5680, 700], [5720, 1300], [5850, 1950]],
  chichester: [[12050, 300], [12250, 600], [12300, 1100], [12280, 1650], [11950, 2120]],
  bay: [[7250, 1980], [8300, 1740], [9700, 2000], [10950, 2180]],
};

/**
 * Measures and habits. A porpoise is 1.3 to 1.7 m long, a bottlenose dolphin of British waters up to 4 m (Sea Watch Foundation,
 * https://www.seawatchfoundation.org.uk). Both take a few breaths, then dive. The dives are shorter here than in real life, where a porpoise
 * can stay below for five minutes: else you would only look at water.
 */
interface Habit {
  readonly length: number;
  /** m/s. */
  readonly speed: number;
  /** One roll at the surface, seconds, and seconds between two. */
  readonly roll: number;
  readonly pause: number;
  readonly breaths: readonly [number, number];
  readonly dive: readonly [number, number];
  /** Height of the middle of the body at the top of a roll, and how deep it is at both ends of it, metres. */
  readonly top: number;
  readonly arc: number;
  readonly jumps: number;
}
export const HABIT: Record<WhaleKind, Habit> = {
  porpoise: { length: 1.55, speed: 1.5, roll: 1.9, pause: 7, breaths: [3, 4], dive: [38, 65], top: -0.06, arc: 0.75, jumps: 0 },
  dolphin: { length: 2.9, speed: 2.6, roll: 2.3, pause: 8, breaths: [3, 5], dive: [18, 34], top: 0.08, arc: 1.25, jumps: 0.13 },
};
/** Speed upwards and forwards at the start of a jump, m/s. It begins 0.9 m below the surface. */
const LEAP = { up: 6.6, on: 5.2, from: 0.9 } as const;
const G = 9.81;
/** They keep to this depth, and take no breath where it is less than the second one, metres. */
const SHALLOW = 3, LEAST = 2.4;

export class Whale {
  x = 0; y = 0; z = 0;
  yaw = 0; pitch = 0; lean = 0;
  /** Both ends down (negative) or up. */
  bend = 0;
  /** At or above the surface now. */
  up = false;
  leaps = false;
  /** Seconds since the start of this roll, and until the next one. */
  t = 0;
  next = 0;
  left = 0;
  /** Place in the group: along the way and to the right. */
  ahead: number;
  readonly side: number;
  readonly size: number;
  wet = false;
  constructor(readonly kind: WhaleKind, readonly id: number, rng: Rng, n: number) {
    this.ahead = n ? -n * rng.range(1.5, 3) : 0;
    this.side = n ? (n % 2 ? 1 : -1) * rng.range(1.8, 2.6) * Math.ceil(n / 2) : 0;
    this.size = n === 1 && kind === 'dolphin' ? 0.66 : rng.range(0.9, 1.08);
  }
}

export class Pod {
  x: number;
  z: number;
  yaw = 0;
  readonly whales: Whale[] = [];
  readonly habit: Habit;
  private at: number;
  private way: 1 | -1;
  private sway = 0;
  /** Seconds until the next set of breaths. */
  rest: number;
  /** Seconds of its way that it still has to catch up, because nobody was here. A part in each frame. */
  behind = 0;
  private readonly rng: Rng;
  constructor(readonly visit: Visit, private readonly sea: Sea) {
    const rng = (this.rng = new Rng(visit.seed + 3)), line = WAY[visit.waters];
    this.habit = HABIT[visit.kind];
    this.way = rng.chance(0.5) ? 1 : -1;
    this.at = Math.floor(rng.next() * line.length);
    [this.x, this.z] = line[this.at]!;
    this.step();
    this.yaw = this.towards();
    for (let i = 0; i < visit.number; i++) this.whales.push(new Whale(visit.kind, visit.seed * 10 + i, rng, i));
    this.rest = rng.range(2, 14);
  }

  private step(): void {
    const line = WAY[this.visit.waters];
    if (!line[this.at + this.way]) this.way = this.way > 0 ? -1 : 1;
    this.at += this.way;
  }
  private towards(): number {
    const [x, z] = WAY[this.visit.waters][this.at]!;
    return Math.atan2(x - this.x, this.z - z);
  }

  /** Swims on. Also used with large steps to find the place in the middle of a visit. */
  swim(dt: number): void {
    const [x, z] = WAY[this.visit.waters][this.at]!;
    if (Math.hypot(x - this.x, z - this.z) < 70) this.step();
    this.sway += dt * 0.05;
    const off = wrapAngle(this.towards() + Math.sin(this.sway + this.visit.seed) * 0.5 - this.yaw);
    this.yaw = wrapAngle(this.yaw + Math.max(-0.2, Math.min(0.2, off)) * Math.min(1, dt));
    const nx = this.x + Math.sin(this.yaw) * this.habit.speed * dt, nz = this.z - Math.cos(this.yaw) * this.habit.speed * dt;
    if (this.sea.tide() - this.sea.groundHeight(nx + Math.sin(this.yaw) * 14, nz - Math.cos(this.yaw) * 14) < SHALLOW) this.yaw = wrapAngle(this.yaw + wrapAngle(this.towards() - this.yaw) * Math.min(1, dt * 0.8));
    this.x = nx;
    this.z = nz;
  }

  /** "stays" = false: they take no more breath here, and are gone. */
  update(dt: number, stays: boolean, splash: ((x: number, z: number, size: number) => void) | null): void {
    const { habit, rng } = this;
    if (this.behind > 0) {
      for (let i = 0; i < 60 && this.behind > 0; i++, this.behind -= 2) this.swim(2);
      return;
    }
    this.swim(dt);
    this.rest -= dt;
    if (this.rest <= 0 && stays) {
      const breaths = Math.round(rng.range(habit.breaths[0], habit.breaths[1]));
      for (const w of this.whales) {
        w.left = breaths;
        w.next = rng.next() * (this.visit.kind === 'dolphin' ? 2.6 : 1.2);
      }
      this.rest = breaths * (habit.roll + habit.pause) + rng.range(habit.dive[0], habit.dive[1]);
    }
    for (const w of this.whales) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      if (!w.up) {
        if (!w.left || (!stays && w.left)) {
          w.left = stays ? w.left : 0;
          if (!w.left) {
            this.hide(w, s, c);
            continue;
          }
        }
        // One that jumped is ahead of the others, and waits for them below.
        w.ahead += ((w.id % 10) * -2.2 - w.ahead) * Math.min(1, dt * 0.15);
        w.next -= dt;
        this.hide(w, s, c);
        if (w.next > 0) continue;
        // Not over a bank.
        if (this.sea.tide() - this.sea.groundHeight(w.x + s * 3, w.z - c * 3) < LEAST) {
          w.next = 1.5;
          continue;
        }
        w.up = true;
        w.t = 0;
        w.wet = false;
        w.leaps = rng.chance(habit.jumps) && this.sea.tide() - this.sea.groundHeight(w.x, w.z) > 4;
        w.lean = w.leaps ? rng.range(-0.5, 0.5) : 0;
        w.left--;
      }
      w.t += dt;
      const time = w.leaps ? (2 * LEAP.up) / G : habit.roll, u = Math.min(1, w.t / time);
      if (w.leaps) w.ahead += (LEAP.on - habit.speed) * dt;
      w.x = this.x + s * w.ahead + c * w.side;
      w.z = this.z - c * w.ahead + s * w.side;
      w.yaw = this.yaw;
      const level = this.sea.tide() + this.sea.wave(w.x, w.z), k = 2 * u - 1;
      if (w.leaps) {
        const v = LEAP.up - G * w.t;
        w.y = level - LEAP.from + LEAP.up * w.t - (G / 2) * w.t * w.t;
        w.pitch = Math.atan2(v, LEAP.on) * 0.92;
        w.bend = -0.22 * (1 - k * k) - 0.08;
        // Out with a hiss and in with a splash.
        if (!w.wet && u > 0.16) {
          w.wet = true;
          splash?.(w.x, w.z, 0.9);
        }
      } else {
        w.y = level + (habit.top - habit.arc * k * k) * w.size;
        // The head comes first and goes down first, and the back follows over the top like a wheel.
        w.pitch = -k * 0.62;
        w.bend = -0.34 * (1 - Math.abs(k) ** 3);
        if (!w.wet && u > 0.3) {
          w.wet = true;
          splash?.(w.x + s * habit.length * 0.35, w.z - c * habit.length * 0.35, 0.45);
        }
      }
      if (u >= 1) {
        w.up = false;
        if (w.leaps) splash?.(w.x, w.z, 1.5);
        w.next = habit.pause * rng.range(0.7, 1.3);
      }
    }
  }
  private hide(w: Whale, s: number, c: number): void {
    w.x = this.x + s * w.ahead + c * w.side;
    w.z = this.z - c * w.ahead + s * w.side;
    w.y = -9;
    w.yaw = this.yaw;
  }
}

/** Everything that swims by. */
export class Whales {
  readonly pods: Pod[] = [];
  onSplash: ((x: number, z: number, size: number) => void) | null = null;
  private hour = NaN;
  private here: readonly Visit[] = [];
  constructor(private readonly sea: Sea, private readonly seed: number) {}

  clear(): void {
    this.pods.length = 0;
    this.hour = NaN;
  }

  /** A group that is there now. With a time in the middle of its visit it is already far along its way. */
  come(visit: Visit, ms = visit.from): Pod {
    const pod = new Pod(visit, this.sea);
    pod.behind = Math.max(0, Math.min(1800, (ms - visit.from) / 1000));
    this.pods.push(pod);
    return pod;
  }

  /** "ok": the sea is calm and it is day. */
  update(dt: number, ms: number, ok: boolean): void {
    const hour = Math.floor(ms / 3_600_000);
    if (hour !== this.hour) {
      this.hour = hour;
      this.here = visits(ms, this.seed);
    }
    for (const v of this.here) if (ok && ms >= v.from && ms < v.to && !this.pods.some((p) => p.visit === v)) this.come(v, ms);
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i]!, stays = ok && ms >= p.visit.from - 1000 && ms < p.visit.to;
      p.update(dt, stays, this.onSplash);
      if (!stays && p.whales.every((w) => !w.up)) this.pods.splice(i, 1);
    }
  }
}
