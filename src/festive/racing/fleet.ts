/**
 * The dinghies and how they race. Each boat sails for itself: it tacks up against the wind and gybes down with it, keeps the
 * marks on its left, gives way, and never leaves the deep water. The day is a function of its clock: after a jump the fleet
 * starts again at a quiet moment a few minutes earlier and sails fast to the present. No drawing here.
 */
import { hash2 } from '../../core/rng';
import { LAUNCH, type Racing } from '../island';
import { BUOYS, Water } from './water';
import { COMMITTEE, Course, FINISH, LINE, PEN, type Mark } from './course';

/** Boats in Race Week and in a club race. In 2026 about 270 boats raced on the first day (https://www.yachtsandyachting.com/news/298847); the lower levels draw a part of them. */
export const BOATS = { week: { low: 70, medium: 150, high: 270 }, club: { low: 9, medium: 12, high: 14 } } as const;

/** Length and width of a dinghy, metres. */
export const LENGTH = 4.2, BEAM = 1.7;
/** Two boats never come nearer than this, from middle to middle. */
const APART = 4.6;
/** The mark is a ball of 1.5 m, and the committee boat is 9 m long. */
const ROUND_MARK = 3.6, ROUND_COMMITTEE = 7.6, ROUND_BUOY = 4.5;
/** Nobody can sail nearer to the wind than this, and straight before the wind is slow. Radians from the wind. */
export const CLOSE = (45 * Math.PI) / 180, BROAD = (148 * Math.PI) / 180;
/** One step of the race, seconds, and one step on the way to the present. */
export const STEP = 0.1;
const FAST = 0.4;
/** Seconds between the starts of two fleets, and before the start: when they go to the line, and when they sail for it. */
const BETWEEN = 150, CALL = 110, GO = 5;
/** The quiet moment before each race, when everybody waits behind the line. */
const QUIET = 190;
/** Nobody races longer than this, seconds. */
const LIMIT = 30 * 60;
/** Steps behind the present at which the fleet is hidden until it is there. */
const TURN = 0.55;

export type Mode = 'ashore' | 'out' | 'pen' | 'line' | 'race' | 'home';

export interface Boat {
  id: number;
  fleet: number;
  mode: Mode;
  x: number; z: number;
  /** Heading, radians clockwise from north, and m/s. */
  yaw: number; speed: number;
  /** One step before, for the drawing between two steps. */
  lastX: number; lastZ: number; lastYaw: number;
  /** Side of the boom: 1 = the boat points to the right of the wind, and its sails are out to the right. */
  side: 1 | -1;
  /** 0 windward, 1 leeward, 2 windward, 3 finish. */
  leg: number;
  /** The boat is beside the mark and turns. */
  turning: boolean;
  /** 0 on land, 1 on the water: how much of the boat is there. */
  here: number;
  /** 0 = the sails are full, 1 = they flap. */
  loose: number;
  /** This race is done for the boat. */
  done: boolean;
  /** Seconds since the last tack or gybe. */
  since: number;
  /** The way it turns now. Once the bow is in the wind it goes on to the other side. */
  swing: 1 | -1;
  /** How far to the left and to the right of the mark it goes before it turns, 0 to 1. */
  left: number; right: number;
  /** Own speed, and a number of its own for everything else. */
  skill: number; luck: number;
  /** Where it waits. */
  u: number; v: number;
  /** The boat is on the short way between the beach and the deep water. */
  shore: boolean;
  /** Where the boat wants to point, and a share of its full speed. */
  aim: number; pull: number;
}

export interface Wind { /** Where it comes from, radians clockwise from north. */ from: number; /** m/s. */ force: number }

export const turn = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** Speed of a dinghy at an angle from the wind, m/s. Measured boats of this size sail about half as fast as a wind of 5 m/s; the curve is an estimate. */
export function pace(angle: number, force: number): number {
  const a = Math.abs(angle), full = Math.min(4.6, 0.55 + 0.45 * force);
  const share = a < 0.6 ? 0.1 : a < CLOSE ? 0.1 + ((a - 0.6) / (CLOSE - 0.6)) * 0.72 : a < 1.7 ? 0.82 + ((a - CLOSE) / (1.7 - CLOSE)) * 0.23 : a < BROAD ? 1.05 : 1.05 - ((a - BROAD) / (Math.PI - BROAD)) * 0.28;
  return full * share;
}

/** Squares to find the neighbours of a boat. */
const SQUARE = 16, ACROSS = 100, WEST = 11_700, NORTH = -150;
const square = (x: number, z: number): number => clamp(Math.floor((z - NORTH) / SQUARE), 0, ACROSS - 1) * ACROSS + clamp(Math.floor((x - WEST) / SQUARE), 0, ACROSS - 1);

export class Fleet {
  readonly boats: Boat[] = [];
  course: Course;
  /** Seconds since the first start of the day. */
  t = NaN;
  /** Level of the sea, metres above datum. It decides where the edge of the beach is. */
  sea = 0;
  /** The weather lets them race. */
  fair = true;
  readonly wind: Wind = { from: 0, force: 5 };
  /** The day that is sailed, or 0. */
  private day = 0;
  private starts: readonly number[] = [0];
  /** Number of the race that runs or comes next. */
  private race = -1;
  /** Fleets that start one after the other, and the seconds between two starts. */
  readonly groups: number;
  readonly between = BETWEEN;
  private out: Float32Array;
  private readonly back: Float32Array;
  private beach: { x: number; z: number; deepX: number }[] = [];
  private beachAt = NaN;
  private readonly first = new Int32Array(ACROSS * ACROSS);
  private readonly next: Int32Array;
  private readonly to = { x: 0, z: 0 };

  constructor(private readonly water: Water, count: number, wind: Wind) {
    // Fleets of about 30 boats, as in a real regatta with classes, but never more than can start before the next race.
    this.groups = Math.max(1, Math.min(6, Math.round(count / 30)));
    this.next = new Int32Array(count);
    Object.assign(this.wind, wind);
    for (let id = 0; id < count; id++) {
      this.boats.push({
        id, fleet: id % this.groups, mode: 'ashore', x: 0, z: 0, yaw: 0, speed: 0, lastX: 0, lastZ: 0, lastYaw: 0, side: 1, leg: 0, turning: false, here: 0, loose: 1, done: true,
        since: 0, swing: 1, left: 0.5, right: 0.5, skill: 0.92 + 0.13 * hash2(id, 3), luck: hash2(id, 7), u: 0, v: 0, shore: false, aim: 0, pull: 0,
      });
    }
    this.course = new Course(wind.from, wind.force);
    this.out = water.wayTo(this.course.x(-90, -30), this.course.z(-90, -30));
    this.back = water.wayTo(HOME.x, HOME.z);
    this.settle();
  }

  /** Gives each boat its place in the water behind the line: one fleet beside the other, and the first one next to the line. */
  private settle(): void {
    const wide = WIDTH, gap = Math.min(16, Math.sqrt((wide * (PEN[0] - PEN[1])) / this.boats.length) * 0.97), columns = Math.floor(wide / gap);
    for (const b of this.boats) {
      const n = b.fleet * Math.ceil(this.boats.length / this.groups) + Math.floor(b.id / this.groups);
      b.u = PEN[0] - Math.floor(n / columns) * gap - hash2(b.id, 11) * 3;
      b.v = -95 + ((n % columns) + 0.5) * gap;
    }
  }

  private lay(): void {
    this.course = new Course(this.wind.from, this.wind.force);
    this.out = this.water.wayTo(this.course.x(-90, -30), this.course.z(-90, -30));
  }

  /** The gun of a fleet in a race. */
  private gun(fleet: number, race: number): number {
    return this.starts[race]! + fleet * BETWEEN;
  }
  private leaves(b: Boat): number {
    return -LAUNCH + 60 + (b.id / this.boats.length) * (LAUNCH - 900);
  }

  /** True while the fleet is on its way to the present. Nothing may be drawn then. */
  get late(): boolean {
    return this.behind > TURN;
  }
  private behind = Infinity;

  /**
   * Brings the fleet to this moment of the day. Works for "ms" milliseconds at the most when it has to catch up; 0 is no
   * limit. Returns the share of a step that is open, for the drawing.
   */
  sail(now: Racing, wind: Wind, ms: number): number {
    const jump = now.day !== this.day || !(Math.abs(now.t - this.t) < 20 || (this.late && now.t > this.t && now.t - this.t < 3600));
    if (jump) this.restart(now, wind);
    const end = ms ? performance.now() + ms : Infinity;
    while (now.t - this.t >= STEP) {
      const step = now.t - this.t > 2 ? FAST : STEP;
      this.step(step, wind);
      if (now.t - this.t > TURN && performance.now() > end) break;
    }
    this.behind = now.t - this.t;
    return clamp(this.behind / STEP, 0, 1);
  }

  private restart({ day, t, starts }: Racing, wind: Wind): void {
    this.day = day;
    this.starts = starts;
    Object.assign(this.wind, wind);
    this.race = -1;
    for (let i = 0; i < starts.length; i++) if (t >= starts[i]! - QUIET) this.race = i;
    this.lay();
    const wait = this.race >= 0;
    this.t = wait ? starts[this.race]! - QUIET : -LAUNCH;
    for (const b of this.boats) {
      Object.assign(b, { mode: wait ? 'pen' : 'ashore', here: wait ? 1 : 0, speed: 0, leg: 0, turning: false, done: !wait, since: 0, side: b.luck > 0.5 ? 1 : -1, loose: 1, shore: false, swing: 1, left: 0.5, right: 0.5, aim: 0, pull: 0 });
      b.x = this.course.x(b.u, b.v);
      b.z = this.course.z(b.u, b.v);
      b.yaw = this.wind.from + b.side * 1.5;
    }
    this.behind = Infinity;
  }

  private step(dt: number, wind: Wind): void {
    this.t += dt;
    const { t } = this;
    // The race goes on in a wind that turns, but not in jumps.
    this.wind.from = turn(this.wind.from + clamp(turn(wind.from - this.wind.from), -0.004 * dt, 0.004 * dt));
    this.wind.force += clamp(wind.force - this.wind.force, -0.1 * dt, 0.1 * dt);
    if (this.race + 1 < this.starts.length && t >= this.starts[this.race + 1]! - QUIET) {
      this.race++;
      if (Math.abs(turn(this.wind.from - this.course.from)) > 0.14 || this.race === 0) this.lay();
      for (const b of this.boats) {
        b.done = false;
        if (b.mode === 'race' || b.mode === 'line') b.mode = 'pen';
      }
    }
    if (!(Math.abs(this.sea - this.beachAt) < 0.1)) {
      this.beachAt = this.sea;
      this.beach = this.water.landings(this.beachAt);
    }
    this.first.fill(-1);
    for (const b of this.boats) {
      b.lastX = b.x;
      b.lastZ = b.z;
      b.lastYaw = b.yaw;
      if (b.mode === 'ashore') continue;
      const s = square(b.x, b.z);
      this.next[b.id] = this.first[s]!;
      this.first[s] = b.id;
    }
    for (const b of this.boats) this.decide(b, dt);
    for (const b of this.boats) if (b.mode !== 'ashore') this.giveWay(b);
    for (const b of this.boats) if (b.mode !== 'ashore') this.move(b, dt);
    for (let i = 0; i < 3; i++) this.keepApart();
  }

  // ---------------------------------------------------------------- what each boat wants

  private decide(b: Boat, dt: number): void {
    const { t, course, race } = this;
    b.since += dt;
    const last = this.starts.length - 1;
    const over = !this.fair || (race === last && b.done && b.mode !== 'ashore') || (race === last && t > this.starts[last]! + LIMIT + 300);
    if (b.mode === 'ashore') {
      if (!over && !(race === last && b.done && t > this.starts[last]!) && t > this.leaves(b) && t < this.starts[last]! - QUIET && this.beach.length && this.free(b)) this.launch(b);
      return;
    }
    if (over && b.mode !== 'home') {
      b.mode = 'home';
      b.shore = false;
    }
    b.pull = 1;
    b.loose = Math.max(0, b.loose - dt * 0.8);
    switch (b.mode) {
      case 'out': {
        b.here = Math.min(1, b.here + dt / 3);
        if (b.shore) {
          const spot = this.beach[b.id % this.beach.length]!;
          b.aim = Math.PI / 2;
          b.pull = 0.4;
          if (b.x >= spot.deepX) b.shore = false;
          return;
        }
        this.water.follow(this.out, b.x, b.z, 7, this.to);
        this.sailTo(b, this.to.x, this.to.z);
        if (course.u(b.x, b.z) < -30 && Math.abs(course.v(b.x, b.z)) < 110 && course.u(b.x, b.z) > PEN[1]) b.mode = 'pen';
        return;
      }
      case 'pen': {
        const gun = race >= 0 ? this.gun(b.fleet, race) : Infinity;
        if (!b.done && t > gun - CALL && t < gun - 40 && this.fair) {
          b.mode = 'line';
          b.turning = false;
          return;
        }
        // Up and down near its place, half the boats each way, with the sails half empty.
        const way = Math.floor(t / 24 + b.luck * 2) & 1 ? 9 : -9;
        const x = course.x(b.u, b.v + way), z = course.z(b.u, b.v + way), far = Math.hypot(x - b.x, z - b.z);
        // Round the end of the line, not through a start.
        if (course.u(b.x, b.z) > -30 && course.v(b.x, b.z) < 20 && b.done) this.sailTo(b, course.x(-60, 35), course.z(-60, 35));
        else this.sailTo(b, x, z);
        b.pull = far > 40 ? 0.9 : clamp(far / 40, 0.12, 0.5);
        if (far <= 40) b.loose = Math.min(0.6, b.loose + dt * 1.2);
        return;
      }
      case 'line': {
        const gun = this.gun(b.fleet, race), n = Math.floor(b.id / this.groups), inRow = 15, row = Math.floor(n / inRow);
        const gap = (LINE[1] - LINE[0]) / inRow, v = LINE[0] + ((n % inRow) + 0.5) * gap + (row & 1 ? gap / 2 - 1 : 0), u = -9 - row * 7.5;
        const x = course.x(u, v), z = course.z(u, v), far = Math.hypot(x - b.x, z - b.z);
        if (t > gun) {
          Object.assign(b, { mode: 'race', leg: 0, turning: false });
          this.choose(b, dt);
          return;
        }
        // A boat that has its place keeps it, also when somebody pushes it a little.
        b.turning = far < (b.turning ? 13 : 5);
        if (t > gun - GO || b.turning) {
          // Everybody waits with the wind from the right, and then sails for the line.
          b.aim = this.wind.from - CLOSE;
          b.pull = t > gun - GO ? 1 : 0.05;
          if (t <= gun - GO) b.loose = Math.min(1, b.loose + dt * 2.4);
        } else {
          this.sailTo(b, x, z);
          b.pull = clamp(far / 25, 0.2, 1);
        }
        return;
      }
      case 'race': return this.choose(b, dt);
      case 'home': {
        if (b.shore) {
          const spot = this.beach[b.id % Math.max(1, this.beach.length)];
          b.aim = spot ? Math.atan2(spot.x - b.x, b.z - spot.z) : b.yaw;
          b.pull = 0.4;
          if (!spot || Math.hypot(spot.x - b.x, spot.z - b.z) < 7 || b.here < 1) b.here -= dt / 3;
          if (b.here <= 0) b.mode = 'ashore';
          return;
        }
        // The last metres go with the board up and a paddle, straight to the beach.
        const spot = this.beach[b.id % Math.max(1, this.beach.length)];
        if (spot && Math.abs(spot.z - b.z) < 45 && b.x < spot.deepX + 45) b.shore = true;
        else if (spot && Math.hypot(HOME.x - b.x, HOME.z - b.z) < 150) this.sailTo(b, spot.deepX + 30, spot.z);
        else {
          this.water.follow(this.back, b.x, b.z, 7, this.to);
          this.sailTo(b, this.to.x, this.to.z);
        }
      }
    }
  }

  /** Nobody is at the place where the boat comes into the water. */
  private free(b: Boat): boolean {
    const spot = this.beach[b.id % this.beach.length]!;
    return !this.boats.some((o) => o.mode !== 'ashore' && Math.hypot(o.x - spot.x, o.z - spot.z) < 9);
  }
  private launch(b: Boat): void {
    const spot = this.beach[b.id % this.beach.length]!;
    Object.assign(b, { mode: 'out', x: spot.x, z: spot.z, lastX: spot.x, lastZ: spot.z, yaw: Math.PI / 2, lastYaw: Math.PI / 2, speed: 0, here: 0, shore: true, loose: 1 });
  }

  /** The way round the course. */
  private choose(b: Boat, dt: number): void {
    const { course, t, race } = this, u = course.u(b.x, b.z), v = course.v(b.x, b.z);
    const wide = 7 + b.luck * 8;
    if (b.leg && !b.turning) {
      // Others can push a boat back over the line that it has just crossed beside the mark. Then it has not been round it.
      const last = b.leg === 2 ? course.leeward : course.windward, way = b.leg === 2 ? -1 : 1;
      if ((u - last.u) * way > 0 && (v - last.v) * way > 0) {
        b.leg--;
        b.turning = true;
      }
    }
    if (b.leg === 3) {
      if (u < 0 && ((v > FINISH[0] - 2 && v < FINISH[1]) || u < -14) || t > this.gun(b.fleet, race) + LIMIT) {
        b.mode = 'pen';
        b.done = true;
        return;
      }
      const at = FINISH[0] + 9 + b.luck * (FINISH[1] - FINISH[0] - 18);
      return this.sailTo(b, course.x(-5, at), course.z(-5, at), dt);
    }
    // Round both marks with the mark on the left: first past it on one side, then across behind it.
    const mark: Mark = b.leg === 1 ? course.leeward : course.windward, s = b.leg === 1 ? -1 : 1;
    const du = (u - mark.u) * s, dv = (v - mark.v) * s;
    if (!b.turning && dv > 2 && du > -0.5) b.turning = true;
    // Pushed over to the wrong side: round the mark once more.
    else if (b.turning && dv < 0 && du <= 0) b.turning = false;
    else if (b.turning && dv < -1 && du > 0) {
      b.turning = false;
      b.leg++;
      this.fresh(b);
      return this.choose(b, dt);
    }
    const gu = mark.u + s * (b.turning ? 8 + b.luck * 3 : 1.5), gv = mark.v + s * (b.turning ? -9 : wide);
    this.sailTo(b, course.x(gu, gv), course.z(gu, gv), dt);
  }

  /** New plans for the next turn. */
  private fresh(b: Boat): void {
    const n = b.id * 7 + b.leg, k = Math.floor(this.t);
    b.left = 0.1 + 0.65 * hash2(n, k);
    b.right = 0.15 + 0.8 * hash2(n, k + 1);
  }

  /** Points the boat to a place: straight, or in tacks when the place lies in the wind, or in gybes straight before it. */
  private sailTo(b: Boat, x: number, z: number, racing = 0): void {
    const { wind } = this, dx = x - b.x, dz = z - b.z, far = Math.hypot(dx, dz), to = turn(Math.atan2(dx, -dz) - wind.from);
    const up = Math.abs(to) < CLOSE, down = Math.abs(to) > BROAD && far > 45 && racing > 0;
    if (!up && !down) {
      b.aim = wind.from + to;
      // Right before the wind the boom stays where it is, and beside a mark nobody turns through the wind for nothing.
      return;
    }
    const angle = up ? CLOSE : BROAD, along = Math.abs(far * Math.cos(to)), right = -far * Math.sin(to), steep = Math.abs(Math.tan(angle));
    let side: 1 | -1 = turn(b.yaw - wind.from) >= 0 ? 1 : -1;
    const limit = Math.min(95, along * steep);
    if (b.since > 8) {
      // "right" is how far the boat is to the right of the place. On the left side it turns early, so the last way to a windward mark has the wind from the right.
      const turns = side > 0 ? right > limit * (up && racing && along < 90 ? 1 : b.right) + 1 : -right > limit * (racing ? b.left : 0.8) + 1;
      const ahead = wind.from + side * angle, other = wind.from - side * angle;
      const room = this.water.room(b.x + Math.sin(ahead) * 32, b.z - Math.cos(ahead) * 32);
      const shallow = room < 24 && this.water.room(b.x + Math.sin(other) * 32, b.z - Math.cos(other) * 32) > room;
      if (turns || shallow) {
        side = side > 0 ? -1 : 1;
        b.since = 0;
        this.fresh(b);
      }
    }
    b.aim = wind.from + side * angle;
  }

  // ---------------------------------------------------------------- keeping clear

  /** The boat behind, and the boat with the wind from the left, give way. */
  private giveWay(b: Boat): void {
    const vx = Math.sin(b.yaw), vz = -Math.cos(b.yaw), h = turn(b.yaw - this.wind.from), home = square(b.x, b.z);
    let most = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const s = home + j * ACROSS + i;
      for (let n = s >= 0 && s < ACROSS * ACROSS ? this.first[s]! : -1; n >= 0; n = this.next[n]!) {
        const o = this.boats[n]!;
        if (o === b) continue;
        const px = o.x - b.x, pz = o.z - b.z, d = Math.hypot(px, pz);
        if (d > 15) continue;
        const wx = Math.sin(o.yaw) * o.speed - vx * b.speed, wz = -Math.cos(o.yaw) * o.speed - vz * b.speed, w2 = wx * wx + wz * wz;
        const when = w2 > 0.01 ? clamp(-(px * wx + pz * wz) / w2, 0, 4) : 0;
        if (Math.hypot(px + wx * when, pz + wz * when) > 6.2) continue;
        const ahead = px * vx + pz * vz, across = pz * vx - px * vz;
        const theirs = turn(o.yaw - this.wind.from), mine = o.mode !== b.mode && (o.mode === 'race' || b.mode === 'race') ? o.mode === 'race' : h > 0 !== theirs > 0 ? h > 0 : ahead > 0.5;
        if (!mine || ahead < -1) continue;
        const k = (1 - d / 15) * (1 - when / 6);
        if (k > most) {
          most = k;
          // Away from the other boat, and behind its stern when it crosses.
          b.aim = b.yaw + clamp(turn(b.aim - b.yaw), -0.3, 0.3) + (across >= 0 ? -1 : 1) * k * 0.9;
        }
        if (ahead > 0 && d < 8.5 && Math.abs(across) < 3) b.pull = Math.min(b.pull, 0.45);
      }
    }
  }

  private move(b: Boat, dt: number): void {
    const { wind, water } = this;
    if (!b.shore && water.room(b.x + Math.sin(b.yaw) * 20, b.z - Math.cos(b.yaw) * 20) < 16) {
      water.away(b.x, b.z, this.to);
      b.aim = turn(b.aim + clamp(turn(Math.atan2(this.to.x, -this.to.z) - b.aim), -1, 1));
    }
    // Whatever the plan is, no boat stays with its nose in the wind. A tack goes through it with a swing.
    const h = turn(b.yaw - wind.from);
    let a = turn(b.aim - wind.from);
    if (!b.shore && Math.abs(a) < CLOSE) a = (h >= 0 ? 1 : -1) * CLOSE;
    let want = turn(a - h);
    // From one side to the other: through the wind on a beat, and through the stern on the way down.
    if (h > 0 !== a > 0) {
      const over = Math.abs(h) + Math.abs(a) < Math.PI;
      want = (h > 0 ? -1 : 1) * (over ? Math.abs(h) + Math.abs(a) : Math.abs(want));
      if (!over) want = turn(a - h);
    }
    if (!b.shore && Math.abs(h) < CLOSE * 0.9) want = b.swing;
    else b.swing = want >= 0 ? 1 : -1;
    const rate = (0.28 + 0.42 * Math.min(1, b.speed / 1.5)) * (Math.abs(h) < CLOSE * 0.96 ? 1.25 : 1);
    b.yaw = turn(b.yaw + clamp(want * 1.6, -rate, rate) * dt);
    const now = turn(b.yaw - wind.from), full = b.shore ? 1.3 : pace(now, wind.force) * b.skill * b.pull;
    b.speed += (full - b.speed) * (1 - Math.exp(-dt * (full > b.speed ? 0.45 : Math.abs(now) < CLOSE ? 0.22 : 0.7)));
    // Right before the wind the sail may stay on either side, so it stays where it is.
    if (Math.abs(now) < Math.PI - 0.22) b.side = now >= 0 ? 1 : -1;
    b.x += Math.sin(b.yaw) * b.speed * dt;
    b.z -= Math.cos(b.yaw) * b.speed * dt;
    this.hold(b);
  }

  /** What no boat may do: cross the line before the start, touch a mark, or leave the deep water. */
  private hold(b: Boat): void {
    const { course, water, to } = this;
    if (b.mode === 'line') {
      const over = course.u(b.x, b.z) + 2.6;
      if (over > 0) {
        b.x -= Math.sin(course.from) * over;
        b.z += Math.cos(course.from) * over;
      }
    }
    for (const m of course.marks) push(b, m.x, m.z, ROUND_MARK);
    push(b, COMMITTEE.x, COMMITTEE.z, ROUND_COMMITTEE);
    for (const [x, z] of BUOYS) push(b, x, z, ROUND_BUOY);
    if (b.shore) return;
    for (let i = 0; i < 3; i++) {
      const room = water.room(b.x, b.z);
      if (room >= 11) break;
      water.away(b.x, b.z, to);
      b.x += to.x * (11.5 - room);
      b.z += to.z * (11.5 - room);
    }
  }

  /** The last word: two boats that are too near move apart, each by half. */
  private keepApart(): void {
    for (const b of this.boats) {
      if (b.mode === 'ashore') continue;
      const home = square(b.x, b.z);
      let moved = false;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const s = home + j * ACROSS + i;
        for (let n = s >= 0 && s < ACROSS * ACROSS ? this.first[s]! : -1; n >= 0; n = this.next[n]!) {
          if (n <= b.id) continue;
          const o = this.boats[n]!, dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz);
          if (d >= APART) continue;
          const k = (APART - d) / 2 / (d || 1), ex = d ? dx * k : APART / 2, ez = dz * k;
          b.x -= ex;
          b.z -= ez;
          o.x += ex;
          o.z += ez;
          this.hold(o);
          moved = true;
        }
      }
      if (moved) this.hold(b);
    }
  }
}

/** Width of the water behind the line, metres. */
const WIDTH = 150;
/** The water in front of the beach. */
const HOME = { x: 12_190, z: 1000 } as const;

/** Moves a boat out of a circle. */
function push(b: Boat, x: number, z: number, r: number): void {
  const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz);
  if (d >= r) return;
  b.x = x + (d ? dx / d : 1) * r;
  b.z = z + (d ? dz / d : 0) * r;
}
