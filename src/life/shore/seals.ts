/**
 * Seals on the mud around low water. Each one has its own line from deep water up the bank, lies near the edge of the water, and
 * goes down with the edge when the tide falls. A gull that comes low makes them lift their heads. One that comes too close sends them into
 * the water. At high water a few heads look out near the place. No rendering here.
 */
import { Rng } from '../../core/rng';
import { wrapAngle } from '../sim/path';
import { ashore, pupsAmong, sealsOn, type SealKind, type SealSite } from './almanac';

/** The part of the world that the animals and boards here need. */
export interface Sea {
  groundHeight(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
  /** Level of the calm sea, metres above datum. */
  tide(): number;
  /** Height of the waves above it. */
  wave(x: number, z: number): number;
}
export interface Gull {
  x: number; y: number; z: number;
  /** Horizontal speed, m/s. */
  speed: number;
  sits: boolean;
}

/**
 * The places. In Langstone Harbour it is the edge of Sword Sands, as in the older reports (https://glaucus.org.uk/Seals_Langstone.htm).
 * Nobody publishes the bank in Chichester Harbour, to keep the seals quiet, so this one is ours: mud on a side creek, 450 m from the main channel.
 */
export const PLACES: Record<SealSite, { readonly x: number; readonly z: number; readonly reach: number }> = {
  langstone: { x: 6455, z: -1640, reach: 62 },
  chichester: { x: 11900, z: -1750, reach: 58 },
};
/** What people are asked to do: 100 m away, and not longer than ten minutes (Solent Seal Code of Conduct). The gull is no human. */
export const SEAL_DISTANCE = 100;

/** Above this height nobody on the mud takes notice of a gull, metres. Nearer than LOOK they lift their heads, nearer than FLEE they go. */
const LOOK = 34, LOOK_UP = 20;
export const FLEE = 9;
/** The mud must be this much higher than the water, metres. */
const DRY = 0.05;
/** A seal floats with this much water under the middle of its body, and swims from this depth on. */
const AFLOAT = 0.24, DEEP = 0.75;
const LONGEST = 72;
/** Lines up the bank for the seals of a good day. The bank in Langstone Harbour has few good ones, and a longer search would only keep the seals waiting. */
const ENOUGH: Record<SealSite, number> = { chichester: 52, langstone: 16 };

/** A way from the water up the bank, one height for each metre. */
export interface Track {
  readonly x: number;
  readonly z: number;
  /** Direction up the bank. */
  readonly dx: number;
  readonly dz: number;
  readonly h: readonly number[];
  /** The highest ground so far at each metre: behind a small dip the water comes back first. */
  readonly top: readonly number[];
}

/** A line from a place in deep water, or null when there is no good bank in this direction. */
export function track(sea: Pick<Sea, 'groundHeight'>, x: number, z: number, way: number): Track | null {
  const first = sea.groundHeight(x, z);
  // Deep at every low water, and not so deep that the bank is far away.
  if (first > -1.95 || first < -3.2) return null;
  const dx = Math.sin(way), dz = -Math.cos(way), h: number[] = [], top: number[] = [];
  let best = -Infinity;
  for (let d = 0; d <= LONGEST; d++) {
    const y = sea.groundHeight(x + dx * d, z + dz * d);
    if (y < best - 0.3) break;
    best = Math.max(best, y);
    h.push(y);
    top.push(best);
    if (y > 0.5) break;
  }
  return best > -0.12 ? { x, z, dx, dz, h, top } : null;
}
/** The first metre of a line where the ground stays dry, or -1. */
export function dryFrom(t: Track, level: number): number {
  for (let i = 0; i < t.top.length; i++) if (t.top[i]! > level + DRY && t.h[i]! > level + DRY) return i;
  return -1;
}

const heightAt = (t: Track, at: number): number => {
  const i = Math.min(t.h.length - 2, Math.max(0, Math.floor(at)));
  return t.h[i]! + (t.h[i + 1]! - t.h[i]!) * Math.min(1, Math.max(0, at - i));
};

export type SealMode = 'mud' | 'crawl' | 'swim' | 'under' | 'away';

export class Seal {
  x = 0; y = 0; z = 0;
  /** Heading of the nose, nose up, and how far both ends of the body are lifted (radians). */
  yaw = 0; pitch = 0; bend = 0;
  /** 1 = the head is up and looks. */
  look = 0;
  /** Phase of the wriggle on land. */
  wriggle = 0;
  mode: SealMode = 'away';
  shown = 0;
  /** Metres up its line. */
  at = 0;
  /** Crawls to this place. Less than 0: into the water. */
  to = 0;
  panic = false;
  /** Seconds until it has courage again. */
  shy = 0;
  wait = 0;
  /** Seconds until the head moves, and until a fright from the next seal arrives. */
  startle = -1;
  readonly seed: number;
  /** Its place among the others: the first ones come early and go late. */
  readonly order: number;
  /** Metres between it and the edge of the water, and the side to which it lies. */
  readonly room: number;
  readonly turn: number;
  readonly size: number;
  /** It stays near the place at high water. */
  readonly lingers: boolean;
  /** Place beside its line, for a pup beside its mother. */
  side = 0;
  centreX = 0; centreZ = 0;
  constructor(readonly key: number, readonly kind: SealKind, readonly site: SealSite, readonly line: Track, rng: Rng, readonly mother: Seal | null = null) {
    this.seed = rng.next();
    this.order = mother ? Math.min(0.96, mother.order + 0.02) : rng.next() * 0.96;
    this.room = mother ? mother.room + 0.7 : 1.3 + rng.next() * (kind === 'grey' ? 3 : 5.5);
    this.turn = rng.chance(0.62) ? Math.PI + rng.range(-0.8, 0.8) : rng.range(-2, 2);
    this.size = mother ? rng.range(0.54, 0.62) : kind === 'harbour' ? rng.range(0.88, 1.13) : rng.range(0.9, 1.2);
    this.lingers = !mother && rng.chance(0.3);
    this.side = mother ? 0.95 : 0;
  }
  get pup(): boolean {
    return this.mother !== null;
  }
  get ashore(): boolean {
    return this.mode === 'mud' || this.mode === 'crawl';
  }
}

/** One moment for all of them. */
export interface SealTime {
  /** 0 = January. */
  month: number;
  day: number;
  /** Hours from the nearest low water, or null when a test holds the tide: then only the height of the water counts. */
  hours: number | null;
}

/** All seals of one place. */
export class SealGroup {
  readonly all: Seal[] = [];
  readonly place;
  onSplash: ((x: number, z: number, size: number) => void) | null = null;
  private readonly tracks: Track[] = [];
  private tries = 0;
  private day = NaN;
  private fresh = true;
  private nextLook = 0;
  private share = 0;
  private level = NaN;

  constructor(readonly site: SealSite, private readonly sea: Sea, private readonly seed: number) {
    this.place = PLACES[site];
  }

  clear(): void {
    this.all.length = 0;
    this.day = NaN;
    this.fresh = true;
  }

  /** Looks for more lines up the bank. A few at a time, because each one asks for many heights. True when there are enough. */
  survey(most = 24): boolean {
    const { place, tracks, sea } = this;
    for (let i = 0; i < most && this.tries < 6000 && tracks.length < ENOUGH[this.site]; i++) {
      const k = this.tries++, a = k * 2.39996, r = Math.sqrt((k % 617) / 617) * place.reach;
      const t = track(sea, place.x + Math.cos(a) * r, place.z + Math.sin(a) * r, k * 1.71);
      if (t && !tracks.some((o) => this.near(o, t))) tracks.push(t);
    }
    return this.tries >= 6000 || tracks.length >= ENOUGH[this.site];
  }
  /** Two lines are too close when two seals on them could lie on each other. */
  private near(a: Track, b: Track): boolean {
    const i = a.h.findIndex((y) => y > -0.9), j = b.h.findIndex((y) => y > -0.9);
    return Math.hypot(a.x + a.dx * i - b.x - b.dx * j, a.z + a.dz * i - b.z - b.dz * j) < 2.3 || Math.hypot(a.x + a.dx * (i + 6) - b.x - b.dx * (j + 6), a.z + a.dz * (i + 6) - b.z - b.dz * (j + 6)) < 2.3;
  }

  /** Who is here today. */
  private gather(t: SealTime): void {
    const { site, seed, tracks, all } = this, rng = new Rng(t.day * 7919 + seed * 31 + (site === 'langstone' ? 5 : 0));
    all.length = 0;
    const harbour = sealsOn(site, 'harbour', t.month, t.day, seed), grey = sealsOn(site, 'grey', t.month, t.day, seed), pups = pupsAmong(site, t.month, harbour);
    // The lines in another order each day.
    const order = tracks.map((line) => ({ line, k: rng.next() })).sort((a, b) => a.k - b.k).map((o) => o.line);
    let key = (site === 'langstone' ? 1000 : 0) + 1;
    for (let i = 0; i < harbour - pups && order.length; i++) {
      const s = new Seal(key++, 'harbour', site, order.pop()!, rng);
      all.push(s);
      if (i < pups) all.push(new Seal(key++, 'harbour', site, s.line, rng, s));
    }
    for (let i = 0; i < grey && order.length; i++) all.push(new Seal(key++, 'grey', site, order.pop()!, rng));
  }

  /** A loud cry near by. */
  call(x: number, z: number): void {
    for (const s of this.all) if (s.ashore && Math.hypot(s.x - x, s.z - z) < 45) s.wait = Math.min(s.wait, -2.5 - s.seed * 2);
  }

  update(dt: number, gull: Gull, t: SealTime): void {
    if (this.day !== t.day) {
      if (!this.survey()) return;
      this.day = t.day;
      this.gather(t);
      this.fresh = true;
    }
    const level = this.sea.tide();
    // A clock that runs, or a test that changes the tide: everybody finds a new place at once.
    if (Math.abs(level - this.level) > 0.12) this.fresh = true;
    this.level = level;
    this.nextLook -= dt;
    if (this.nextLook <= 0 || this.fresh) {
      this.nextLook = 0.5;
      this.share = t.hours === null ? Number(level < 0.1) : ashore(t.hours);
      for (const s of this.all) this.decide(s, level);
      if (this.fresh) for (const s of this.all) this.settle(s, level);
      this.fresh = false;
    }
    for (const s of this.all) this.live(s, dt, gull, level);
  }

  private wants(s: Seal, level: number): number {
    if (s.shy > 0 || this.share <= s.order) return -1;
    const edge = dryFrom(s.line, level);
    if (edge < 0) return -1;
    const last = s.line.h.length - 1.5, at = Math.min(edge + s.room, last);
    if (at < edge + 0.4) return -1;
    if (s.mode === 'mud') return at;
    if (!s.side) {
      // Not in a puddle.
      for (let up = at; up <= Math.min(last, at + 3); up += 0.5) if (heightAt(s.line, up) > level + 0.03) return up;
      return edge + 0.4;
    }
    // A pup lies beside its mother on the side that is dry, or a little further up.
    const { line } = s, dry = (up: number, side: number) => this.sea.groundHeight(line.x + line.dx * up - line.dz * side, line.z + line.dz * up + line.dx * side) > level + 0.03;
    for (let up = at; up <= last; up += 0.5) {
      if (dry(up, s.side)) return up;
      if (dry(up, -s.side)) {
        s.side = -s.side;
        return up;
      }
    }
    return -1;
  }

  /** Where it should be now. Twice a second is enough. */
  private decide(s: Seal, level: number): void {
    const goal = this.wants(s, level);
    if (s.mode === 'mud') {
      const edge = dryFrom(s.line, level);
      // Up when the feet get wet, down when the water has gone far away.
      if (goal < 0) this.crawl(s, -1, false);
      else if (s.at < edge + 0.5 || s.at > edge + s.room + 6) this.crawl(s, goal, false);
    } else if (s.mode === 'crawl' && s.to >= 0 && goal < 0) s.to = -1;
    else if ((s.mode === 'swim' || s.mode === 'away') && goal >= 0 && s.wait <= 0) {
      // It comes out of the water at the foot of its line.
      if (s.mode === 'away' || Math.hypot(s.x - s.line.x, s.z - s.line.z) < 7) {
        s.at = this.afloat(s, level);
        s.mode = 'crawl';
        s.to = goal;
        s.panic = false;
      }
    }
  }
  private crawl(s: Seal, to: number, panic: boolean): void {
    s.mode = 'crawl';
    s.to = to;
    s.panic = panic;
  }
  /** The last metre of its line where it still swims. */
  private afloat(s: Seal, level: number): number {
    let i = 0;
    while (i + 1 < s.line.h.length && level - s.line.h[i + 1]! > DEEP) i++;
    return i;
  }

  /** At once to the right place, when nobody has seen the way there. */
  private settle(s: Seal, level: number): void {
    const goal = this.wants(s, level);
    s.startle = -1;
    if (goal >= 0) {
      s.mode = 'mud';
      s.at = goal;
      s.wait = s.seed * 20;
      s.look = 0;
      this.put(s, level);
      s.yaw = this.lies(s);
    } else this.enter(s, level, true);
    s.shown = s.mode === 'away' ? 0 : 1;
  }
  private lies(s: Seal): number {
    return Math.atan2(s.line.dx, -s.line.dz) + s.turn;
  }

  /** In the water now: some stay near the place, the others go to feed. */
  private enter(s: Seal, level: number, settled: boolean): void {
    const out = this.afloat(s, level), { line } = s;
    s.at = out;
    s.centreX = line.x + line.dx * Math.min(out, 4) + Math.sin(s.seed * 40) * 9;
    s.centreZ = line.z + line.dz * Math.min(out, 4) + Math.cos(s.seed * 40) * 9;
    if (this.depth(s.centreX, s.centreZ, level) < 1) {
      s.centreX = line.x;
      s.centreZ = line.z;
    }
    if (settled) {
      s.x = s.centreX;
      s.z = s.centreZ;
    }
    s.mode = s.lingers || s.shy > 0 ? 'under' : 'away';
    s.wait = settled ? s.seed * 12 : 3 + s.seed * 9;
  }
  private depth(x: number, z: number, level: number): number {
    return this.sea.isWater(x, z) ? level - this.sea.groundHeight(x, z) : 0;
  }

  private put(s: Seal, level: number): void {
    const { line } = s, i = Math.min(line.h.length - 2, Math.max(0, Math.floor(s.at))), f = Math.min(1, Math.max(0, s.at - i));
    s.x = line.x + line.dx * s.at - line.dz * s.side;
    s.z = line.z + line.dz * s.at + line.dx * s.side;
    const ground = s.side ? this.sea.groundHeight(s.x, s.z) : line.h[i]! + (line.h[i + 1]! - line.h[i]!) * f;
    s.y = Math.max(ground, level - AFLOAT);
    const rise = (line.h[i + 1]! - line.h[i]!) * Math.cos(s.yaw - Math.atan2(line.dx, -line.dz));
    s.pitch = ground > level - AFLOAT ? Math.atan(rise) : 0;
  }

  /** True when the gull is so close that this seal wants to be away from it. */
  private tooClose(s: Seal, g: Gull): boolean {
    const d = Math.hypot(s.x - g.x, s.z - g.z, (s.y - g.y) * 1.1);
    // A gull that stands still is only a gull.
    return d < (g.sits || g.speed < 2 ? 3.2 : FLEE) * (0.8 + 0.4 * s.seed);
  }

  private live(s: Seal, dt: number, g: Gull, level: number): void {
    s.shy = Math.max(0, s.shy - dt);
    s.wait -= dt;
    const flat = Math.hypot(s.x - g.x, s.z - g.z), low = g.y - s.y;
    if (s.ashore) {
      s.shown = Math.min(1, s.shown + dt * 1.5);
      const sees = flat < LOOK * (0.75 + 0.5 * s.seed) && low < LOOK_UP;
      if (s.startle > 0 && (s.startle -= dt) <= 0) this.flee(s);
      else if (!(s.mode === 'crawl' && s.to < 0) && (this.tooClose(s, g) || (s.mother?.panic && s.mother.to < 0 && s.mother.mode === 'crawl'))) this.flee(s);
      if (s.mode === 'mud') {
        // Now and then one looks round, or only lifts both ends for a while: the banana pose of a harbour seal.
        if (s.wait < -6) s.wait = 9 + s.seed * 30;
        const up = sees || s.wait < 0 ? 1 : 0;
        s.look += (up - s.look) * Math.min(1, dt * (1.6 + s.seed * 2.4));
        const pose = s.kind === 'harbour' ? 0.1 + 0.24 * Math.max(0, Math.sin(s.seed * 50 + s.wait * 0.05)) : 0.03;
        s.bend += (pose + 0.1 * s.look - s.bend) * Math.min(1, dt * 1.5);
        return;
      }
      this.creep(s, dt, level);
      return;
    }
    this.swim(s, dt, g, level, flat);
  }

  /** Into the water, and the next ones follow. */
  private flee(s: Seal): void {
    if (s.mode === 'crawl' && s.to < 0 && s.panic) return;
    this.crawl(s, -1, true);
    s.startle = -1;
    s.shy = 150 + s.seed * 140;
    for (const o of this.all) {
      if (o === s || !o.ashore || o.panic || o.startle > 0 || o.seed > 0.72) continue;
      const d = Math.hypot(o.x - s.x, o.z - s.z);
      if (d < 8) o.startle = 0.25 + d * 0.16 + o.seed * 0.5;
    }
  }

  private creep(s: Seal, dt: number, level: number): void {
    const down = s.to < 0 || s.to < s.at, wet = level - s.line.h[Math.max(0, Math.min(s.line.h.length - 1, Math.round(s.at)))]! > 0.12;
    const v = (wet ? 1.7 : s.panic ? 1.5 : 0.5) * (s.pup ? 0.85 : 1);
    const head = Math.atan2(s.line.dx, -s.line.dz) + (down ? Math.PI : 0), off = wrapAngle(head - s.yaw);
    s.yaw = wrapAngle(s.yaw + Math.max(-1, Math.min(1, off * 2)) * dt * (s.panic || wet ? 3.2 : 1.3));
    const go = v * Math.max(0, Math.cos(off)) ** 2 * dt;
    s.at += down ? -go : go;
    // It moves like a caterpillar: both ends come up, then the chest goes forward. In the water it glides.
    s.wriggle += dt * (s.panic ? 11 : 5.5) * (wet ? 0 : 1);
    s.bend += ((wet ? 0 : 0.14 + 0.16 * Math.sin(s.wriggle)) - s.bend) * Math.min(1, dt * 12);
    s.look += ((wet ? 0.3 : 0.65) - s.look) * Math.min(1, dt * 4);
    this.put(s, level);
    if (s.to >= 0 && (down ? s.at <= s.to : s.at >= s.to)) {
      s.at = s.to;
      s.mode = 'mud';
      s.panic = false;
      s.wait = 4 + s.seed * 15;
    } else if (s.to < 0 && (s.at <= 0.05 || level - s.line.h[Math.floor(s.at)]! > DEEP)) {
      this.onSplash?.(s.x, s.z, s.panic ? 0.9 : 0.5);
      s.panic = false;
      this.enter(s, level, false);
    }
  }

  /** A head above the water for a while, then a dive that the seal shortens for us: in real life it takes many minutes. */
  private swim(s: Seal, dt: number, g: Gull, level: number, flat: number): void {
    if (s.mode === 'away') {
      s.shown = 0;
      return;
    }
    const near = flat < 7 && g.y - level < 5;
    if (s.mode === 'under') {
      s.shown = Math.max(0, s.shown - dt * 1.3);
      s.look = Math.max(0, s.look - dt);
      s.y = level - 0.25 - 0.9 * (1 - s.shown);
      if (s.wait > 0 || near) return;
      if (!s.lingers && s.shy <= 0) {
        s.mode = 'away';
        return;
      }
      const a = s.seed * 60 + s.wriggle, r = 3 + 11 * ((s.seed * 7.3 + s.wriggle) % 1), x = s.centreX + Math.cos(a) * r, z = s.centreZ + Math.sin(a) * r;
      s.wriggle += 1.37;
      const ok = this.depth(x, z, level) > 1 && !this.all.some((o) => o !== s && o.mode === 'swim' && Math.hypot(o.x - x, o.z - z) < 2);
      if (ok) {
        s.x = x;
        s.z = z;
      } else if (this.depth(s.x, s.z, level) < 0.8) {
        s.wait = 2;
        return;
      }
      s.mode = 'swim';
      s.wait = 14 + s.seed * 26;
      s.yaw = a * 3;
      this.onSplash?.(s.x, s.z, 0.35);
      return;
    }
    s.shown = Math.min(1, s.shown + dt * 1.6);
    s.look = Math.min(1, s.look + dt);
    s.y = level + this.sea.wave(s.x, s.z) - 0.5 * (1 - s.shown);
    // A curious one turns to the gull.
    const to = flat < 60 ? wrapAngle(Math.atan2(g.x - s.x, s.z - g.z) - s.yaw) : Math.sin(s.wait * 0.3 + s.seed * 9) * 0.4;
    s.yaw = wrapAngle(s.yaw + to * Math.min(1, dt * 0.9));
    const back = this.wants(s, level) >= 0, far = Math.hypot(s.x - s.line.x, s.z - s.line.z);
    const way = back && far > 4 ? Math.atan2(s.line.x - s.x, s.z - s.line.z) : s.yaw, v = back && far > 4 ? 0.7 : 0.08;
    const x = s.x + Math.sin(way) * v * dt, z = s.z - Math.cos(way) * v * dt;
    if (this.depth(x, z, level) > 0.8) {
      s.x = x;
      s.z = z;
    }
    if (back && far > 4) s.yaw = wrapAngle(s.yaw + wrapAngle(way - s.yaw) * Math.min(1, dt * 2));
    if (s.wait <= 0 && !back || near) {
      s.mode = 'under';
      s.wait = 18 + s.seed * 34;
      this.onSplash?.(s.x, s.z, near ? 0.8 : 0.4);
    }
  }
}
