/**
 * The birds of the two harbours: curlews and oystercatchers on the mud and on the shingle, brent geese in winter, terns that fish in summer. They
 * settle round the gull, only on the side of Hayling Island, and move up the shore when the tide comes. No rendering here.
 *
 * The harbours hold large numbers of them: https://www.conservancy.co.uk/nature-recovery/birds/ and
 * https://www.langstoneharbour.org.uk/wildlife. How many stand round the gull is a picture and not a count.
 */
import { inHayling } from '../../core/areas';
import { GROUND } from '../../core/city';
import { Rng } from '../../core/rng';
import { wrapAngle } from '../sim/path';
import { Critter, type Habit, type Season, type Watcher } from '../sim/wildlife';
import type { Sea } from './seals';

export type Wader = 'goose' | 'curlew' | 'oystercatcher';
/** Speeds and wing beats: wing beats as in C. J. Pennycuick, "Wingbeat frequency of birds in steady cruising flight", Journal of Experimental Biology 199, 1996. */
export const HABITS: Record<Wader, Habit> = {
  goose: { beat: 4, speed: 14, walk: 0.3, shy: 9 },
  curlew: { beat: 4.2, speed: 13, walk: 0.5, shy: 15 },
  oystercatcher: { beat: 6.2, speed: 13, walk: 0.55, shy: 7 },
};
/** Months with each of them, 0 = January. Curlews breed on moors in the north, so few stay in early summer. */
const SHARE: Record<Wader | 'tern', readonly number[]> = {
  goose: [1, 1, 0.8, 0, 0, 0, 0, 0, 0, 0.9, 1, 1],
  curlew: [1, 1, 1, 0.6, 0.3, 0.4, 1, 1, 1, 1, 1, 1],
  oystercatcher: [1, 1, 1, 1, 0.8, 0.8, 0.9, 1, 1, 1, 1, 1],
  tern: [0, 0, 0, 0.5, 1, 1, 1, 0.8, 0, 0, 0, 0],
};
export const present = (kind: Wader | 'tern', month: number): boolean => SHARE[kind][month]! > 0;

/** Ground where each of them stands. */
const GOOD: Record<Wader, readonly number[]> = {
  goose: [GROUND.mud, GROUND.saltmarsh, GROUND.field, GROUND.pitch, GROUND.grass],
  curlew: [GROUND.mud, GROUND.saltmarsh],
  oystercatcher: [GROUND.mud, GROUND.shingle, GROUND.sand, GROUND.sea],
};
/** North of this line the sand banks lie in the harbours, where all of them feed. South of it is the beach. */
const HARBOURS = 500;
const GROUPS: Record<Wader, { readonly most: number; readonly size: readonly [number, number]; readonly spread: number }> = {
  goose: { most: 2, size: [14, 26], spread: 9 },
  curlew: { most: 3, size: [1, 4], spread: 13 },
  oystercatcher: { most: 3, size: [3, 11], spread: 7 },
};
const KINDS: readonly Wader[] = ['goose', 'curlew', 'oystercatcher'];
/** Birds farther away than this leave the game, metres. */
const REACH = 260;

export interface Beach extends Sea {
  groundType(x: number, z: number): number;
  /** Nothing stands here. */
  free(x: number, z: number): boolean;
}

export interface Group {
  readonly kind: Wader;
  x: number;
  z: number;
  readonly birds: Critter[];
  calm: number;
}
export type TernMode = 'search' | 'hover' | 'dive' | 'rise';
export class Tern extends Critter {
  mode: TernMode = 'search';
  aimX = 0;
  aimZ = 0;
  high = 6;
  for = 0;
  vy = 0;
}

export class Waders {
  readonly groups: Group[] = [];
  readonly terns: Tern[] = [];
  onSplash: ((x: number, z: number, size: number) => void) | null = null;
  private readonly rng: Rng;
  private clock = 0;
  private look = 0;
  private key = 1;
  constructor(private readonly land: Beach, seed: number) {
    this.rng = new Rng(seed * 911 + 41);
  }

  clear(): void {
    this.groups.length = this.terns.length = 0;
  }

  /** Dry ground of the right sort. */
  fits(kind: Wader, x: number, z: number): boolean {
    const { land } = this;
    const type = land.groundType(x, z);
    return (GOOD[kind].includes(type) || (type === GROUND.sand && z < HARBOURS)) && this.dry(x, z) && land.free(x, z);
  }
  private dry(x: number, z: number): boolean {
    return !this.land.isWater(x, z) && this.land.groundHeight(x, z) > this.land.tide() + 0.04;
  }

  /** A loud cry. */
  scare(x: number, z: number, radius: number): void {
    for (const g of this.groups) if (g.calm <= 0 && Math.hypot(g.x - x, g.z - z) < radius + GROUPS[g.kind].spread) this.rise(g, x, z);
  }

  update(dt: number, w: Watcher, s: Season, share: number): void {
    this.clock += dt;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.25;
      this.settle(w, s, share);
    }
    for (const g of this.groups) this.live(g, dt, w);
    for (let i = this.terns.length - 1; i >= 0; i--) if (!this.fish(this.terns[i]!, dt, w, s)) this.terns.splice(i, 1);
  }

  private settle(w: Watcher, s: Season, share: number): void {
    const { rng, groups, terns, land } = this;
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i]!, d = Math.hypot(g.x - w.x, g.z - w.z);
      if (d > REACH || (s.daylight < 0.08 && d > 30)) groups.splice(i, 1);
      // The tide comes: they fly to a higher place, like all of them do at high water.
      else if (g.calm <= 0 && g.birds.some((c) => !c.air && !this.dry(c.x, c.z)) && !this.rise(g, g.x, g.z)) groups.splice(i, 1);
    }
    if (s.daylight < 0.15 || w.above > 90 || s.rain > 5) return;
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, 6.283), d = rng.range(28, 190), x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d;
      if (!inHayling(x, z)) continue;
      const kind = KINDS[Math.floor(rng.next() * KINDS.length)]!, { most, size, spread } = GROUPS[kind], here = SHARE[kind][s.month]!;
      if (!here || groups.filter((g) => g.kind === kind).length >= Math.ceil(most * here * share) || !this.fits(kind, x, z) || groups.some((g) => Math.hypot(g.x - x, g.z - z) < 28)) continue;
      this.gather(kind, x, z, Math.max(1, Math.round(rng.range(size[0], size[1]) * (kind === 'curlew' ? 1 : Math.max(0.5, share)))), spread);
    }
    if (terns.length < Math.round(5 * SHARE.tern[s.month]! * share) && s.rain < 3 && Math.hypot(s.windX, s.windZ) < 14) {
      const a = rng.range(0, 6.283), d = rng.range(70, 150), x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d;
      if (!inHayling(x, z) || !land.isWater(x, z) || land.tide() - land.groundHeight(x, z) < 0.5) return;
      const t = new Tern(this.key++, 'gull', rng, { beat: 3.3, speed: 8, walk: 0, shy: 0 });
      t.x = t.aimX = x;
      t.z = t.aimZ = z;
      t.y = land.tide() + 7;
      t.yaw = a;
      t.air = true;
      t.shown = 0;
      terns.push(t);
    }
  }

  private gather(kind: Wader, x: number, z: number, n: number, spread: number): void {
    const { rng } = this, g: Group = { kind, x, z, birds: [], calm: 1 };
    for (let i = 0; i < n * 3 && g.birds.length < n; i++) {
      const a = rng.range(0, 6.283), d = Math.sqrt(rng.next()) * spread, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!this.fits(kind, px, pz) || g.birds.some((o) => Math.hypot(o.x - px, o.z - pz) < 0.5)) continue;
      const c = new Critter(this.key++, kind === 'goose' ? 'goose' : 'gull', rng, HABITS[kind]);
      c.x = px;
      c.z = pz;
      c.y = this.land.groundHeight(px, pz);
      c.yaw = rng.range(0, 6.283);
      c.act = rng.range(0, 3);
      c.shown = 0;
      g.birds.push(c);
    }
    if (g.birds.length) this.groups.push(g);
  }

  private live(g: Group, dt: number, w: Watcher): void {
    const { rng, land } = this, habit = HABITS[g.kind], { spread } = GROUPS[g.kind];
    g.calm -= dt;
    const d = Math.hypot(g.x - w.x, g.z - w.z), high = w.y - land.groundHeight(g.x, g.z);
    if (g.calm <= 0 && d < spread + habit.shy && high < habit.shy && !(w.sits || w.speed < 3)) {
      if (g.birds.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < habit.shy)) this.rise(g, w.x, w.z);
    }
    for (const c of g.birds) {
      c.shown = Math.min(1, c.shown + dt * 1.2);
      if (c.air) {
        c.fly(dt, this.clock);
        continue;
      }
      c.act -= dt;
      if (c.walking > 0) {
        c.walking -= dt;
        const x = c.x + Math.sin(c.yaw) * habit.walk * dt, z = c.z - Math.cos(c.yaw) * habit.walk * dt;
        if (Math.hypot(x - g.x, z - g.z) > spread * 1.2) c.yaw += wrapAngle(Math.atan2(g.x - c.x, c.z - g.z) - c.yaw) * Math.min(1, dt * 2.5);
        if (!this.dry(x, z)) {
          c.walking = 0;
          c.yaw += 2.2;
          continue;
        }
        c.x = x;
        c.z = z;
        c.y = land.groundHeight(x, z);
        c.peck += (0.1 - c.peck) * Math.min(1, dt * 6);
      } else {
        // A curlew pushes its long bill deep into the mud and waits. An oystercatcher hammers.
        const slow = g.kind === 'curlew' ? 0.8 : g.kind === 'goose' ? 0.9 : 1.7, down = Math.sin(this.clock * slow + c.seed * 30) > 0.25 ? 1 : 0;
        const hammer = g.kind === 'oystercatcher' ? 0.12 * Math.sin(this.clock * 15 + c.seed * 9) : 0;
        c.peck += (down * (0.9 + hammer) - c.peck) * Math.min(1, dt * 6);
        if (c.act < 0) {
          c.act = rng.range(1.5, 6);
          c.walking = rng.range(0.7, 2.6);
          c.yaw += rng.range(-1.1, 1.1);
        }
      }
    }
  }

  /** All fly up and land together on the next good place. False when there is none. */
  private rise(g: Group, x: number, z: number): boolean {
    const { rng } = this, { spread } = GROUPS[g.kind], away = Math.atan2(g.x - x, -(g.z - z));
    for (let k = 0; k < 26; k++) {
      const a = away + rng.range(-1, 1) * (0.6 + k * 0.15), d = rng.range(40, 75) + k * 4;
      const nx = g.x + Math.sin(a) * d, nz = g.z - Math.cos(a) * d;
      if (!inHayling(nx, nz) || !this.fits(g.kind, nx, nz)) continue;
      const bend = rng.range(-22, 22);
      for (const c of g.birds) {
        let tx = nx, tz = nz;
        for (let i = 0; i < 6; i++) {
          const b = rng.range(0, 6.283), r = Math.sqrt(rng.next()) * spread;
          if (!this.fits(g.kind, nx + Math.cos(b) * r, nz + Math.sin(b) * r)) continue;
          tx = nx + Math.cos(b) * r;
          tz = nz + Math.sin(b) * r;
          break;
        }
        c.goTo(tx, this.land.groundHeight(tx, tz), tz, Math.min(0.9, Math.hypot(c.x - x, c.z - z) * 0.045) + rng.next() * 0.2, rng.range(6, 12), bend + rng.range(-3, 3));
        c.peck = 0;
      }
      g.x = nx;
      g.z = nz;
      g.calm = 9;
      return true;
    }
    return false;
  }

  /** A tern flies slowly over the water with its bill down, stands in the air, and falls in head first. */
  private fish(t: Tern, dt: number, w: Watcher, s: Season): boolean {
    const { rng, land } = this, level = land.tide() + land.wave(t.x, t.z);
    const goes = s.daylight < 0.2 || Math.hypot(t.x - w.x, t.z - w.z) > 230;
    t.shown = Math.max(0, Math.min(1, t.shown + (goes ? -dt : dt) * 0.9));
    if (goes && t.shown <= 0) return false;
    if (dt <= 0) return true;
    t.for -= dt;
    if (t.mode === 'dive') {
      t.vy -= 15 * dt;
      t.y += t.vy * dt;
      t.pitch = Math.max(-1.35, t.pitch - dt * 6);
      t.wing = 0.55;
      t.tip = -1.5;
      if (t.y < level) {
        this.onSplash?.(t.x, t.z, 0.8);
        t.mode = 'rise';
        t.for = 1.6;
        t.y = level;
      }
      return true;
    }
    const hover = t.mode === 'hover', rise = t.mode === 'rise';
    const to = Math.atan2(t.aimX - t.x, t.z - t.aimZ), by = wrapAngle(to - t.yaw);
    // In the air it stands against the wind.
    const want = hover ? wrapAngle(Math.atan2(-s.windX, s.windZ) - t.yaw) : by;
    t.yaw = wrapAngle(t.yaw + Math.max(-1.5, Math.min(1.5, want * 1.6)) * dt);
    t.roll += ((hover ? 0 : Math.max(-0.6, Math.min(0.6, by * 0.8))) - t.roll) * Math.min(1, dt * 4);
    t.pitch += ((hover ? 0.35 : rise ? 0.4 : 0) - t.pitch) * Math.min(1, dt * 4);
    const v = hover ? 0 : rise ? 4 : 7.5;
    t.x += Math.sin(t.yaw) * v * dt;
    t.z -= Math.cos(t.yaw) * v * dt;
    t.y += (level + t.high + 0.5 * Math.sin(this.clock * 1.1 + t.seed * 20) - t.y) * Math.min(1, dt * (rise ? 1.4 : 0.8));
    t.flap(this.clock * (hover ? 1.7 : rise ? 1.4 : 1), hover ? 0.8 : 1);
    if (hover && t.for < 0) {
      t.mode = land.isWater(t.x, t.z) && land.tide() - land.groundHeight(t.x, t.z) > 0.5 ? 'dive' : 'search';
      t.vy = 0.8;
      t.for = 9;
    } else if (rise && t.for < 0) {
      t.mode = 'search';
      t.for = rng.range(5, 14);
    } else if (t.mode === 'search') {
      if (t.for < 0 && t.shown >= 1) {
        t.mode = 'hover';
        t.for = rng.range(1, 2.4);
      }
      if (Math.hypot(t.aimX - t.x, t.aimZ - t.z) < 14) {
        for (let i = 0; i < 6; i++) {
          const a = t.yaw + rng.range(-1.4, 1.4), d = rng.range(35, 80), x = t.x + Math.sin(a) * d, z = t.z - Math.cos(a) * d;
          if (Math.hypot(x - w.x, z - w.z) > 150 && i < 5) continue;
          if (!land.isWater(x, z) && i < 5) continue;
          t.aimX = x;
          t.aimZ = z;
          break;
        }
        t.high = rng.range(5, 8.5);
      }
    }
    return true;
  }
}
