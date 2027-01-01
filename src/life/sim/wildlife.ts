/**
 * Other birds: pigeons on the pavements, gulls on roofs and lamps and in the air, starlings at the piers at dusk,
 * cormorants on posts, brent geese in winter, the swans of Canoe Lake, and the hawk that the council sends to the most
 * wanted gull. No rendering here.
 */
import { GROUND } from '../../core/city';
import type { SurfaceHit } from '../../core/contracts';
import { Rng } from '../../core/rng';
import { wrapAngle } from './path';

export type Species = 'pigeon' | 'gull' | 'goose' | 'swan' | 'cormorant';
export interface Habit {
  /** Wing beats per second, speed in the air and on the ground, and the distance where it flies away from a gull. */
  beat: number;
  speed: number;
  walk: number;
  shy: number;
}
const HABITS: Record<Species, Habit> = {
  pigeon: { beat: 7.5, speed: 11, walk: 0.42, shy: 5.5 },
  gull: { beat: 3.1, speed: 11, walk: 0.35, shy: 3.6 },
  goose: { beat: 4, speed: 13, walk: 0.3, shy: 9 },
  swan: { beat: 2, speed: 9, walk: 0.35, shy: 0 },
  cormorant: { beat: 5, speed: 13, walk: 0, shy: 0 },
};

/** The part of the world that this needs. */
export interface Land {
  groundHeight(x: number, z: number): number;
  groundType(x: number, z: number): number;
  waterLevel(x: number, z: number): number;
  surface(x: number, z: number, maxY?: number): SurfaceHit;
  /** Dry, not in a building. */
  free(x: number, z: number): boolean;
  /** Top of a street lamp near a place. */
  lamp(x: number, z: number, reach: number, out: { x: number; y: number; z: number }): boolean;
}
export interface Watcher {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** m/s, and height above what is below. */
  speed: number;
  above: number;
  sits: boolean;
}
export interface Season {
  daylight: number;
  hours: number;
  /** 0 = January. */
  month: number;
  windX: number;
  windZ: number;
  tide: number;
  rain: number;
}

export class Critter {
  x = 0; y = 0; z = 0;
  yaw = 0; pitch = 0; roll = 0;
  /** Angles of the wings at the shoulder and at the wrist. */
  wing = 0; tip = 0;
  air = false;
  /** Pecks at the ground, 0 to 1. */
  peck = 0;
  shown = 1;
  /** Flies away for good. */
  leaves = false;
  act = 0;
  walking = 0;
  wait = 0;
  readonly seed: number;
  // The flight from one place to the next.
  private fx = 0; private fy = 0; private fz = 0;
  private tx = 0; private ty = 0; private tz = 0;
  private t = 0; private time = 1; private arch = 0; private bend = 0;
  constructor(readonly key: number, readonly species: Species, rng: Rng, private readonly habit: Habit = HABITS[species]) {
    this.seed = rng.next();
  }

  goTo(x: number, y: number, z: number, delay: number, arch: number, bend: number): void {
    this.fx = this.x; this.fy = this.y; this.fz = this.z;
    this.tx = x; this.ty = y; this.tz = z;
    this.t = -delay;
    this.time = Math.max(0.4, Math.hypot(x - this.x, z - this.z) / this.habit.speed + 0.35);
    this.arch = arch;
    this.bend = bend;
    this.air = true;
  }

  /** Returns true when it has landed. */
  fly(dt: number, clock: number): boolean {
    this.t += dt;
    if (this.t < 0) return false;
    const u = Math.min(1, this.t / this.time);
    const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
    const dx = this.tx - this.fx, dz = this.tz - this.fz, d = Math.hypot(dx, dz) || 1;
    const side = Math.sin(u * Math.PI) * this.bend;
    const x = this.fx + dx * e - (dz / d) * side, z = this.fz + dz * e + (dx / d) * side;
    const y = this.fy + (this.ty - this.fy) * e + 4 * this.arch * u * (1 - u);
    const mx = x - this.x, mz = z - this.z, my = y - this.y, m = Math.hypot(mx, mz);
    if (m > 1e-4 && dt > 0) {
      const to = Math.atan2(mx, -mz), by = wrapAngle(to - this.yaw);
      this.yaw += by * Math.min(1, dt * 9);
      this.roll += (Math.max(-0.7, Math.min(0.7, by * 2)) - this.roll) * Math.min(1, dt * 5);
      this.pitch += (Math.max(-0.6, Math.min(0.7, Math.atan2(my, m))) - this.pitch) * Math.min(1, dt * 8);
    }
    this.x = x; this.y = y; this.z = z;
    // Works hard at the start, glides before the end.
    this.flap(clock, u > 0.82 ? 0.45 : 1);
    if (u < 1) return false;
    this.air = false;
    this.pitch = this.roll = 0;
    return true;
  }

  flap(clock: number, power: number): void {
    const a = clock * this.habit.beat * Math.PI * 2 + this.seed * 40;
    this.wing = Math.sin(a) * 0.75 * power + 0.12;
    this.tip = -Math.sin(a - 0.8) * 0.5 * power - 0.1;
  }
}

/** Birds that stay together on the ground or on the water. */
interface Flock {
  species: Species;
  x: number; z: number;
  spread: number;
  birds: Critter[];
  /** Seconds until they can be frightened again. */
  calm: number;
  water: boolean;
  /** Always there: the swans. */
  resident: boolean;
}
/** Gulls that circle. */
interface Ring {
  x: number; z: number; y: number;
  birds: { c: Critter; r: number; a: number; h: number; w: number; glide: number }[];
  left: number;
  /** Follows a fishing boat. */
  boat: { readonly pose: { x: number; y: number; z: number; yaw: number } } | null;
}

const CANOE_LAKE = { x: 2492, z: 1662 } as const;
/** Places with brent geese from October to March: Southsea Common, Canoe Lake, Farlington Marshes, Milton Common. */
const GEESE: readonly [number, number][] = [[760, 1340], [840, 1100], [840, 1460], [2560, 1710], [4820, -4700], [4620, -4740], [4470, -280]];
const PIERS: readonly [number, number, number][] = [[2245, 1930, 6], [470, 1190, 5]];

export class Wildlife {
  readonly flocks: Flock[] = [];
  readonly perched: Critter[] = [];
  readonly rings: Ring[] = [];
  readonly drying: Critter[] = [];
  /** The murmuration: how many there are now, 0 to 1, and its place. */
  readonly starlings = { shown: 0, x: 0, y: 0, z: 0, time: 0 };
  readonly hawk = { active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, wing: 0, tip: 0, shown: 0, rest: 0, diving: false };
  /** The way that the gull flies. */
  private aheadX = 0;
  private aheadZ = -1;
  /** The hawk hits the gull: direction of the push. */
  onStrike: ((x: number, y: number, z: number) => void) | null = null;
  /** Place of somebody on foot near the gull: pigeons go where people are. */
  company: ((x: number, z: number, radius: number, visit: (p: { x: number; z: number }, distance: number) => void) => void) | null = null;
  private readonly rng: Rng;
  private key = 1;
  private clock = 0;
  private look = 0;
  private readonly spot = { x: 0, y: 0, z: 0 };

  constructor(private readonly land: Land, seed: number, private readonly posts: readonly { x: number; y: number; z: number }[]) {
    this.rng = new Rng(seed * 131 + 77);
  }

  clear(): void {
    this.flocks.length = this.perched.length = this.rings.length = this.drying.length = 0;
    this.starlings.shown = 0;
  }

  /** "share" is the size of the crowd that the computer can draw, 0 to 1. */
  update(dt: number, w: Watcher, s: Season, share: number, level: number, fishers: readonly { pose: { x: number; y: number; z: number; yaw: number } }[]): void {
    this.clock += dt;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.2;
      this.settle(w, s, share, fishers);
    }
    for (const f of this.flocks) this.flock(f, dt, w, s);
    for (let i = this.perched.length - 1; i >= 0; i--) {
      const c = this.perched[i]!;
      if (c.air) {
        if (c.fly(dt, this.clock) && c.leaves) this.perched.splice(i, 1);
        continue;
      }
      c.act -= dt;
      if (c.act < 0) {
        c.act = this.rng.range(2, 7);
        c.yaw += this.rng.range(-0.8, 0.8);
      }
      const d = Math.hypot(c.x - w.x, c.z - w.z);
      if (d < HABITS.gull.shy && Math.abs(c.y - w.y) < 3) this.flee(c, w);
      else if (d > 190) this.perched.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) if (!this.circle(this.rings[i]!, dt, w, s)) this.rings.splice(i, 1);
    this.murmur(dt, w, s);
    this.hunt(dt, w, s, level);
  }

  /** A loud cry or a dive: everything near flies up. */
  scare(x: number, z: number, radius: number): void {
    for (const f of this.flocks) if (!f.resident && f.calm <= 0 && Math.hypot(f.x - x, f.z - z) < radius + f.spread) this.scatter(f, x, z);
  }

  // ---------------------------------------------------------------- who is here

  private settle(w: Watcher, s: Season, share: number, fishers: readonly { pose: { x: number; y: number; z: number; yaw: number } }[]): void {
    const { rng, land, flocks } = this;
    for (let i = flocks.length - 1; i >= 0; i--) {
      const f = flocks[i]!, d = Math.hypot(f.x - w.x, f.z - w.z);
      if (d > (f.resident || f.species === 'goose' ? 330 : 135) || (s.daylight < 0.08 && !f.resident && f.birds.every((c) => !c.air) && d > 25)) flocks.splice(i, 1);
    }
    const count = (k: Species) => flocks.reduce((n, f) => n + Number(f.species === k), 0);
    const low = w.above < 70;
    if (s.daylight > 0.15 && low && s.rain < 4) {
      if (count('pigeon') < Math.round(3 * share)) this.pigeons(w, share);
      if (count('gull') < Math.round(2 * share)) this.beach(w, share);
      if ((s.month >= 9 || s.month <= 2) && count('goose') < 2) {
        for (const [x, z] of GEESE) {
          if (Math.hypot(x - w.x, z - w.z) > 280 || flocks.some((f) => Math.hypot(f.x - x, f.z - z) < 60)) continue;
          this.gather('goose', x, z, Math.round(22 * share), 9, false);
          break;
        }
      }
    }
    if (!flocks.some((f) => f.resident) && Math.hypot(w.x - CANOE_LAKE.x, w.z - CANOE_LAKE.z) < 280 && land.waterLevel(CANOE_LAKE.x, CANOE_LAKE.z) > -50) {
      this.gather('swan', CANOE_LAKE.x, CANOE_LAKE.z, s.month >= 9 || s.month <= 2 ? 14 : 6, 34, true);
    }
    // Gulls on roofs and lamps. A few tries in each round are enough.
    for (let i = 0; i < 2 && this.perched.length < Math.round((s.daylight > 0.2 ? 15 : 9) * share); i++) this.roost(w, s);
    const flying = s.daylight > 0.25 ? Math.round(2 * share + 0.4) : 0;
    if (this.rings.length < flying && s.rain < 6) this.wheel(w, share, fishers);
    if (this.drying.length === 0 && s.daylight > 0.1) {
      for (const p of this.posts) {
        if (Math.hypot(p.x - w.x, p.z - w.z) > 260) continue;
        const c = new Critter(this.key++, 'cormorant', rng);
        c.x = p.x;
        c.y = p.y;
        c.z = p.z;
        c.yaw = Math.atan2(s.windX, -s.windZ) + rng.range(-0.6, 0.6);
        this.drying.push(c);
      }
    } else if (this.drying.length && (s.daylight < 0.06 || this.drying.every((c) => Math.hypot(c.x - w.x, c.z - w.z) > 320))) this.drying.length = 0;
  }

  private pigeons(w: Watcher, share: number): void {
    const { rng, land } = this;
    let x = NaN, z = NaN, n = 0;
    // Pigeons go where people are, but not under their feet.
    this.company?.(w.x, w.z, 75, (p, d) => {
      if (d < 16 || rng.next() * ++n > 1) return;
      x = p.x + rng.range(-7, 7);
      z = p.z + rng.range(-7, 7);
    });
    if (!Number.isFinite(x)) return;
    const type = land.groundType(x, z);
    if (type !== GROUND.paved && type !== GROUND.promenade && type !== GROUND.grass && type !== GROUND.playground && type !== GROUND.pier) return;
    if (this.flocks.some((f) => Math.hypot(f.x - x, f.z - z) < 24)) return;
    this.gather('pigeon', x, z, Math.round(rng.range(5, 13) * Math.max(0.6, share)), 2.6, false);
  }

  /** Wild gulls that stand on the beach, on the promenade or in a car park, or swim near the shore. */
  private beach(w: Watcher, share: number): void {
    const { rng, land } = this;
    const a = rng.range(0, 6.28), d = rng.range(25, 95), x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d;
    const type = land.groundType(x, z), level = land.waterLevel(x, z);
    const swims = level > -50 && type !== GROUND.lake;
    if (!swims && type !== GROUND.shingle && type !== GROUND.sand && type !== GROUND.mud && type !== GROUND.grass && !(type === GROUND.promenade && rng.chance(0.5))) return;
    if (!swims && !land.free(x, z)) return;
    this.gather('gull', x, z, Math.max(2, Math.round(rng.range(2, 7) * share)), swims ? 7 : 5, swims);
  }

  private gather(species: Species, x: number, z: number, n: number, spread: number, water: boolean): void {
    const { rng } = this;
    const f: Flock = { species, x, z, spread, birds: [], calm: 1, water, resident: species === 'swan' };
    for (let i = 0; i < n * 3 && f.birds.length < n; i++) {
      const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * spread, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!this.fits(px, pz, water) || f.birds.some((o) => Math.hypot(o.x - px, o.z - pz) < 0.35)) continue;
      const c = new Critter(this.key++, species, rng);
      c.x = px;
      c.z = pz;
      c.y = this.level(px, pz, water);
      c.yaw = rng.range(0, 6.28);
      c.act = rng.range(0, 3);
      f.birds.push(c);
    }
    if (f.birds.length > 1) this.flocks.push(f);
  }

  private fits(x: number, z: number, water: boolean): boolean {
    const wet = this.land.waterLevel(x, z);
    // Not on a road, where the traffic would go through them.
    return water ? wet > -50 && (wet - this.land.groundHeight(x, z) > 0.12 || this.land.groundType(x, z) === GROUND.lake) : this.land.free(x, z) && this.land.groundType(x, z) !== GROUND.asphalt;
  }
  private level(x: number, z: number, water: boolean): number {
    return water ? this.land.waterLevel(x, z) : this.land.groundHeight(x, z);
  }

  private roost(w: Watcher, s: Season): void {
    const { rng, land, spot } = this;
    const a = rng.range(0, 6.28), d = 14 + Math.sqrt(rng.next()) * 105, x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d;
    if (rng.chance(0.4)) {
      if (!land.lamp(x, z, 14, spot)) return;
    } else {
      const hit = land.surface(x, z);
      if (hit.kind !== 'roof' || hit.y < land.groundHeight(x, z) + 4) return;
      spot.x = x;
      spot.y = hit.y;
      spot.z = z;
    }
    if (this.perched.some((c) => Math.hypot(c.x - spot.x, c.z - spot.z) < 1.2) || Math.hypot(spot.x - w.x, spot.z - w.z) < 8) return;
    const c = new Critter(this.key++, 'gull', rng);
    c.x = spot.x;
    c.y = spot.y;
    c.z = spot.z;
    // The beak points into the wind.
    c.yaw = Math.atan2(-s.windX, s.windZ) + rng.range(-0.7, 0.7);
    c.act = rng.range(1, 6);
    this.perched.push(c);
  }

  private wheel(w: Watcher, share: number, fishers: readonly { pose: { x: number; y: number; z: number; yaw: number } }[]): void {
    const { rng } = this;
    // A fishing boat that comes home always has company.
    const boat = fishers.find((b) => Math.hypot(b.pose.x - w.x, b.pose.z - w.z) < 420 && !this.rings.some((r) => r.boat === b)) ?? null;
    const a = rng.range(0, 6.28), d = rng.range(60, 130);
    const x = boat ? boat.pose.x : w.x + Math.cos(a) * d, z = boat ? boat.pose.z : w.z + Math.sin(a) * d;
    const floor = Math.max(this.land.groundHeight(x, z), this.land.waterLevel(x, z), this.land.surface(x, z).y);
    const ring: Ring = { x, z, y: floor + (boat ? 7 : rng.range(16, 34)), birds: [], left: rng.range(40, 90), boat };
    const n = Math.round((boat ? 9 : rng.range(3, 6)) * Math.max(0.5, share)), way = rng.chance(0.5) ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const c = new Critter(this.key++, 'gull', rng);
      c.air = true;
      c.shown = 0;
      ring.birds.push({ c, r: boat ? rng.range(5, 13) : rng.range(11, 26), a: rng.range(0, 6.28), h: rng.range(-3.5, 4), w: way * (boat && rng.chance(0.4) ? -1 : 1), glide: rng.range(0, 9) });
    }
    this.rings.push(ring);
  }

  // ---------------------------------------------------------------- what they do

  private flock(f: Flock, dt: number, w: Watcher, s: Season): void {
    const { rng } = this;
    f.calm -= dt;
    const habit = HABITS[f.species], high = w.y - this.level(f.x, f.z, f.water);
    if (habit.shy && f.calm <= 0 && Math.hypot(f.x - w.x, f.z - w.z) < f.spread + habit.shy && high < habit.shy) {
      // A gull that stands still is only another bird.
      const near = f.birds.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < (w.speed > 3 ? habit.shy : 1.3));
      if (near && (w.speed > 3 || !w.sits)) this.scatter(f, w.x, w.z);
    }
    for (const c of f.birds) {
      if (c.air) {
        c.fly(dt, this.clock);
        continue;
      }
      if (f.water) c.y = this.level(c.x, c.z, true);
      c.act -= dt;
      if (c.walking > 0) {
        c.walking -= dt;
        const x = c.x + Math.sin(c.yaw) * habit.walk * dt, z = c.z - Math.cos(c.yaw) * habit.walk * dt;
        if (Math.hypot(x - f.x, z - f.z) > f.spread * 1.25) c.yaw += wrapAngle(Math.atan2(f.x - c.x, c.z - f.z) - c.yaw) * Math.min(1, dt * 2.5);
        else if (c.act < -0.4 && !this.fits(x, z, f.water)) {
          c.act = 0;
          c.yaw += 2;
        }
        c.x = x;
        c.z = z;
        if (!f.water) c.y = this.level(x, z, false);
        // Pigeons nod with each step.
        c.peck = f.species === 'pigeon' ? 0.12 + 0.12 * Math.sin(this.clock * 13 + c.seed * 9) : 0;
      } else {
        const feeds = !f.water && (f.species === 'goose' ? c.seed < 0.8 : f.species === 'pigeon' ? c.seed < 0.7 : false);
        const down = feeds && Math.sin(this.clock * (f.species === 'goose' ? 0.9 : 2.3) + c.seed * 30) > 0.1 ? 1 : 0;
        c.peck += (down * (f.species === 'pigeon' ? 0.75 + 0.25 * Math.sin(this.clock * 17 + c.seed * 9) : 1) - c.peck) * Math.min(1, dt * 7);
        if (c.act < 0) {
          c.act = rng.range(1.2, 5) * (f.water ? 2 : 1);
          c.walking = f.water ? c.act : rng.range(0.4, 1.8);
          c.yaw += rng.range(-1.3, 1.3);
        }
      }
    }
    // Somebody walks through: only the nearest birds jump aside.
    if (f.species !== 'pigeon' || !this.company) return;
    this.company(f.x, f.z, f.spread + 1.5, (p) => {
      for (const c of f.birds) {
        if (c.air || Math.abs(c.x - p.x) > 0.8 || Math.abs(c.z - p.z) > 0.8) continue;
        const a = Math.atan2(c.x - p.x, -(c.z - p.z)) + rng.range(-0.7, 0.7), d = rng.range(1.2, 2.6);
        const x = c.x + Math.sin(a) * d, z = c.z - Math.cos(a) * d;
        if (this.land.free(x, z)) c.goTo(x, this.level(x, z, false), z, 0, 0.35, 0);
      }
    });
    void s;
  }

  private scatter(f: Flock, x: number, z: number): void {
    const { rng } = this;
    f.calm = 7;
    const geese = f.species === 'goose', away = Math.atan2(f.x - x, -(f.z - z));
    for (let k = 0; k < 14; k++) {
      const a = away + rng.range(-1, 1) * (0.7 + k * 0.2), d = geese ? rng.range(45, 80) : rng.range(17, 34);
      const nx = f.x + Math.sin(a) * d, nz = f.z - Math.cos(a) * d;
      const type = this.land.groundType(nx, nz);
      if (!this.fits(nx, nz, f.water) || type === GROUND.urban || type === GROUND.asphalt || (geese && type !== GROUND.grass && type !== GROUND.pitch && type !== GROUND.saltmarsh)) continue;
      const bend = rng.range(-9, 9) * (geese ? 2.5 : 1);
      for (const c of f.birds) {
        let tx = nx, tz = nz;
        for (let i = 0; i < 6; i++) {
          const b = rng.range(0, 6.28), r = Math.sqrt(rng.next()) * f.spread;
          if (!this.fits(nx + Math.cos(b) * r, nz + Math.sin(b) * r, f.water)) continue;
          tx = nx + Math.cos(b) * r;
          tz = nz + Math.sin(b) * r;
          break;
        }
        const near = Math.hypot(c.x - x, c.z - z);
        c.goTo(tx, this.level(tx, tz, f.water), tz, Math.min(0.9, near * 0.045) + rng.next() * 0.15, rng.range(3.5, 6.5) * (geese ? 2.2 : 1), bend + rng.range(-2.5, 2.5));
        c.peck = 0;
      }
      f.x = nx;
      f.z = nz;
      return;
    }
  }

  private flee(c: Critter, w: Watcher): void {
    const a = Math.atan2(c.x - w.x, -(c.z - w.z)) + this.rng.range(-0.6, 0.6), d = 95;
    c.leaves = true;
    c.goTo(c.x + Math.sin(a) * d, c.y + 22, c.z - Math.cos(a) * d, 0, 2, this.rng.range(-14, 14));
  }

  private circle(r: Ring, dt: number, w: Watcher, s: Season): boolean {
    r.left -= dt;
    if (r.boat) {
      const p = r.boat.pose;
      r.x += (p.x - Math.sin(p.yaw) * 9 - r.x) * Math.min(1, dt);
      r.z += (p.z + Math.cos(p.yaw) * 9 - r.z) * Math.min(1, dt);
      r.y += (s.tide + 7 - r.y) * Math.min(1, dt);
      r.left = Math.hypot(p.x - w.x, p.z - w.z) < 480 ? 5 : 0;
    } else {
      r.x += s.windX * 0.12 * dt;
      r.z += s.windZ * 0.12 * dt;
      if (Math.hypot(r.x - w.x, r.z - w.z) > 230) r.left = Math.min(r.left, 1);
    }
    if (s.daylight < 0.15) r.left = Math.min(r.left, 1.5);
    const going = r.left < 1.5;
    let any = false;
    for (const b of r.birds) {
      const { c } = b;
      b.a += (b.w * 8.2 * dt) / b.r;
      const x = r.x + Math.cos(b.a) * b.r, z = r.z + Math.sin(b.a) * b.r * 0.8;
      const y = r.y + b.h + Math.sin(this.clock * 0.31 + b.glide) * 2.2;
      if (dt > 0) {
        c.yaw = Math.atan2(-Math.sin(b.a) * b.w, -Math.cos(b.a) * 0.8 * b.w);
        c.pitch = Math.max(-0.3, Math.min(0.3, (y - c.y) / Math.max(0.05, 9 * dt))) * Number(c.shown > 0.1);
      }
      c.x = x;
      c.y = y;
      c.z = z;
      c.roll = b.w * 0.32;
      // Mostly gliding, with a few strokes now and then.
      b.glide -= dt;
      if (b.glide < -1.3) b.glide = 2 + c.seed * 6 + this.rng.next() * 3;
      if (b.glide < 0) c.flap(this.clock, 0.65);
      else {
        c.wing += (0.16 - c.wing) * Math.min(1, dt * 6);
        c.tip += (-0.2 - c.tip) * Math.min(1, dt * 6);
      }
      c.shown = Math.max(0, Math.min(1, c.shown + (going ? -dt : dt) * 0.8));
      any ||= c.shown > 0;
    }
    return any || !going;
  }

  private murmur(dt: number, w: Watcher, s: Season): void {
    const m = this.starlings;
    const evening = s.hours > 12 && (s.month >= 9 || s.month <= 2) && s.daylight > 0.06 && s.daylight < 0.72 && s.rain < 2;
    let near: readonly [number, number, number] | null = null;
    for (const p of PIERS) if (Math.hypot(p[0] - w.x, p[1] - w.z) < 650) near = p;
    const on = evening && near ? 1 : 0;
    if (near && m.shown === 0) {
      m.x = near[0];
      m.z = near[1];
    }
    m.shown = Math.max(0, Math.min(1, m.shown + (on ? dt * 0.4 : -dt * 0.3)));
    if (!m.shown || !near) return;
    m.time += dt;
    const t = m.time;
    m.x = near[0] + Math.sin(t * 0.21) * 42 + Math.sin(t * 0.13 + 1) * 24;
    m.z = near[1] + Math.cos(t * 0.17) * 40;
    m.y = s.tide + near[2] + 21 + Math.sin(t * 0.34) * 9;
  }

  /** Place of one starling: the cloud stretches, folds and turns inside out. */
  starling(i: number, n: number, out: { x: number; y: number; z: number; yaw: number; roll: number }): void {
    const m = this.starlings, t = m.time;
    cloud(i, n, t + 0.06, ahead);
    cloud(i, n, t, out);
    const dx = ahead.x - out.x, dz = ahead.z - out.z;
    out.yaw = Math.atan2(dx, -dz);
    out.roll = Math.sin(t * 1.3 + i) * 0.4;
    out.x += m.x;
    out.y += m.y;
    out.z += m.z;
  }

  /** The trained hawk comes at level 5. It never hurts the gull, but it pushes it out of the way. */
  private hunt(dt: number, w: Watcher, s: Season, level: number): void {
    const h = this.hawk;
    if (w.speed > 1) {
      this.aheadX = w.vx / w.speed;
      this.aheadZ = w.vz / w.speed;
    }
    if (!h.active) {
      if (level < 5 || s.daylight < 0.1 || h.shown > 0) return this.fadeHawk(dt);
      h.active = true;
      h.x = w.x + this.aheadX * 48;
      h.y = w.y + 17;
      h.z = w.z + this.aheadZ * 48;
      h.vx = h.vy = h.vz = 0;
      h.rest = 2.5;
    }
    if (level < 4) h.active = false;
    h.shown = Math.min(1, h.shown + dt * 2);
    h.rest -= dt;
    const dx = w.x - h.x, dy = w.y - h.y, dz = w.z - h.z, d = Math.hypot(dx, dy, dz) || 1;
    let gx: number, gy: number, gz: number, speed: number;
    // The player must see where the push comes from: it dives from the front only.
    const front = -(dx * this.aheadX + dz * this.aheadZ);
    if (h.rest > 0 || w.sits || (h.diving ? front < -1 : front < 24 || front < d * 0.85)) {
      h.diving = false;
      // Between two attacks it circles above, and in front of a gull that flies.
      const a = this.clock * 0.9, far = w.sits ? 0 : 30, r = w.sits ? 17 : 8;
      gx = w.x + this.aheadX * far + Math.cos(a) * r - h.x;
      gy = w.y + (w.sits ? 11 : 8) - h.y;
      gz = w.z + this.aheadZ * far + Math.sin(a) * r - h.z;
      speed = w.sits ? 13 : Math.max(17, w.speed + 9);
    } else {
      h.diving = true;
      const lead = Math.min(1.2, d / 26);
      gx = dx + w.vx * lead;
      gy = dy + w.vy * lead;
      gz = dz + w.vz * lead;
      speed = Math.max(17, w.speed + 6);
      if (d < 1.5) {
        this.onStrike?.(dx / d, dy / d, dz / d);
        h.rest = 6;
      }
    }
    const g = Math.hypot(gx, gy, gz) || 1, turn = Math.min(1, dt * (h.rest > 0 ? 1.6 : 3.2));
    h.vx += ((gx / g) * speed - h.vx) * turn;
    h.vy += ((gy / g) * speed - h.vy) * turn;
    h.vz += ((gz / g) * speed - h.vz) * turn;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.z += h.vz * dt;
    const floor = this.land.surface(h.x, h.z, h.y + 1.5).y + 0.6;
    if (h.y < floor) h.y = floor;
    this.pose(dt);
  }
  private fadeHawk(dt: number): void {
    const h = this.hawk;
    if (h.shown <= 0) return;
    h.shown = Math.max(0, h.shown - dt * 0.4);
    h.y += 7 * dt;
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    this.pose(dt);
  }
  private pose(dt: number): void {
    const h = this.hawk;
    const flat = Math.hypot(h.vx, h.vz), to = Math.atan2(h.vx, -h.vz), by = wrapAngle(to - h.yaw);
    h.yaw = to;
    if (dt > 0) h.roll += (Math.max(-1, Math.min(1, (by / dt) * 0.4)) - h.roll) * Math.min(1, dt * 5);
    h.pitch = Math.atan2(h.vy, flat || 1);
    const dive = h.vy < -5 ? 1 : 0, a = this.clock * 5.2 * 6.28;
    h.wing = dive ? 0.5 : Math.sin(a) * 0.6 + 0.1;
    h.tip = dive ? -1.3 : -Math.sin(a - 0.8) * 0.4;
  }
}
const ahead = { x: 0, y: 0, z: 0 };

/** Bird i of n in the cloud at a time: an even ball that is stretched and bent by slow waves. */
function cloud(i: number, n: number, time: number, o: { x: number; y: number; z: number }): void {
  const a = i * 2.39996 + time * 0.85, h = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - h * h) * (0.55 + 0.45 * Math.sin(i * 12.99));
  const x = Math.cos(a) * r, y = h * (0.6 + 0.4 * Math.sin(i * 4.1)), z = Math.sin(a) * r;
  const wide = 17 + 8 * Math.sin(time * 0.47), flat = 6 + 3 * Math.sin(time * 0.61 + 2), long = 15 + 8 * Math.cos(time * 0.39);
  o.x = x * wide + Math.sin(time * 0.9 + z * 2.2) * 6;
  o.y = y * flat + Math.sin(time * 0.7 + x * 2.6) * 4;
  o.z = z * long + Math.cos(time * 0.8 + x * 1.9) * 6;
}
