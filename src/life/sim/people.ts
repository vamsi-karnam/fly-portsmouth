/**
 * People around the player: walkers on the pavements and people who stay at a place (spots.ts). They cross roads with
 * care: at a signal they wait for the green figure, at a zebra and in quiet streets they look first. The traffic sees
 * everybody who is on the road.
 *
 * Deterministic: fixed steps, seeded, no rendering, no clock of its own.
 */
import { Rng } from '../../core/rng';
import { TOUCH } from './bends';
import { footLevel, jogLevel, ramp, type Conditions } from './demand';
import { mealAt, type Meal } from './kitchens';
import { ALONE, dogsAllowed, type Part } from './part';
import { clamp, wrapAngle } from './path';
import { dress, isChild, Person, sportswear, taste, type Arms, type Food, type Look, type Taste } from './person';
import type { Slot, Spot, Spots, Thing } from './spots';
import type { Traffic, Vehicle, Viewer } from './traffic';
import type { Walls } from './walls';
import { CATEGORIES, SAMPLE, type Walkways } from './walkways';

/** The gull, as people see it. */
export interface Gull {
  x: number;
  y: number;
  z: number;
  /** On something that does not move: ground, wall, roof, parked car. */
  sits: boolean;
}

export interface Footing {
  /**
   * Height of the walking surface. "at" is the distance along the edge, or -1 away from the ways. "y" is the last height,
   * to find the right level on piers and bridges.
   */
  height(edge: number, at: number, x: number, z: number, y: number): number;
  /** False where the map has a way that nobody can walk on, for example over open water. */
  firm(edge: number): boolean;
  /** False over water, on a railway track, in a closed place, inside of a wall, and closer than "room" to one. */
  free(x: number, z: number, room?: number): boolean;
  readonly walls: Walls;
}

/** Food that lies on the ground. */
export interface Scrap {
  id: number;
  food: Food;
  x: number;
  y: number;
  z: number;
  left: number;
  eaten: boolean;
}

/** What the guests of a pub have in front of them. Chips go with every meal. */
const PLATES: Record<Meal, readonly Food[]> = { breakfast: ['chips', 'chips', 'sandwich', 'chips'], lunch: ['chips', 'fish and chips', 'burger', 'chips'], dinner: ['fish and chips', 'chips', 'burger', 'chips'] };
/** People for each sample of the ways at the busiest time. */
const DENSITY = 0.24;
/** The same for people who run, and the largest share of all people that they can be. */
const JOGGERS = 0.16, RUNNING = 0.2;
const SHOPS = CATEGORIES.indexOf('shops'), SHORE = CATEGORIES.indexOf('shore'), HOMES = CATEGORIES.indexOf('homes');
/** From this distance the warden walks straight to the gull, metres. */
const HUNT = 45;
/** Directions of a step away from a vehicle, radians from the straight one. */
const AWAY = [0, 0.7, -0.7, 1.25, -1.25] as const;
const STEP_AHEAD = 0.9;
const LOOKS_AT_GULL = 11;
/** Seconds against a wall until somebody turns round. */
const BUMP = 0.7;

const out = { x: 0, z: 0, leave: 0, join: 0 };

export class People {
  readonly people: Person[] = [];
  /** Everybody who is on the road now: the list for the traffic. */
  readonly onRoad: Person[] = [];
  readonly scraps: Scrap[] = [];
  wantedCount = 0;
  /** How careful people are because of the gull, 0 to 5. */
  alarm = 0;
  onGone: ((p: Person) => void) | null = null;
  /** Somebody says something. */
  onSay: ((p: Person, group: 'shoo' | 'snatched' | 'startled' | 'splat' | 'chat' | 'tourist' | 'fisher' | 'wanted') => void) | null = null;
  readonly levels = new Float32Array(CATEGORIES.length);
  private readonly rng: Rng;
  private ids: number;
  private foods: number;
  private readonly near: number[] = [];
  private readonly sums: number[] = [];
  /** The same for people who run: they like the sea front, the parks and quiet streets, and not the shops. */
  private readonly tracks: number[] = [];
  private nearX = Infinity;
  private nearZ = Infinity;
  private nearR = 0;
  private again = 0;
  private spawnIn = 0;
  private turn = 0;
  /** Distances to the gull for the warden, and the place that they belong to. */
  private trail: Map<number, number> = new Map();
  private trailX = Infinity;
  private trailZ = 0;
  private c: Conditions | null = null;
  readonly gull: Gull = { x: 0, y: 1e4, z: 0, sits: false };

  constructor(private readonly ways: Walkways, readonly spots: Spots, private readonly traffic: Traffic | null, private readonly footing: Footing, seed: number, private readonly part: Part = ALONE) {
    this.ids = this.foods = part.first + 1;
    this.rng = new Rng(seed * 6151 + 5);
    spots.onClose = (s) => {
      for (const slot of s.slots) if (slot.person) slot.person.leaving = true;
    };
  }

  // ---------------------------------------------------------------- coming and going

  /** Keeps the right number of people. "fresh" fills the streets at once, also in view. */
  /** "fresh" = most new people in this call at any place, also in sight: after a jump of the player. Returns true when there are enough. */
  populate(viewer: Viewer, radius: number, limit: number, c: Conditions, dt: number, fresh = 0): boolean {
    this.c = c;
    this.again -= dt;
    if (this.again <= 0 || Math.hypot(viewer.x - this.nearX, viewer.z - this.nearZ) > 14 || radius !== this.nearR) this.gather(viewer.x, viewer.z, radius, c);
    const total = this.sums[this.sums.length - 1] ?? 0;
    const joggers = Math.min(limit * RUNNING, (this.tracks[this.tracks.length - 1] ?? 0) * JOGGERS);
    const walkers = Math.min(limit * 0.68 - joggers, total * DENSITY + (total > 0.5 ? 1 : 0));
    let stay = 0, sunny = 0;
    for (const s of this.spots.open.values()) {
      stay += s.want;
      // Nobody walks to a wide beach along a path: people come by car and lie down. And the guests of a country pub sit at its tables.
      if (this.part.seaside && (s.kind === 'beach' || s.kind === 'grass' || s.kitchen)) sunny += s.want;
    }
    const staying = Math.min(limit * 0.45, 4 + walkers * 0.75 + sunny, stay);
    this.wantedCount = Math.round(walkers + joggers + staying);

    let moving = 0, still = 0, running = 0;
    for (const p of this.people) {
      const d = Math.hypot(p.x - viewer.x, p.z - viewer.z);
      if (!p.leaving && (d > radius * 1.15 + 12 || (p.idle > 40 && !viewer.sees(p.x, p.z)))) this.leave(p);
      if (p.leaving) continue;
      if (p.spot) still++;
      else if (p.jogs) running++;
      else moving++;
    }
    if (running > joggers * 1.2 + 2) {
      const p = this.rng.pick(this.people.filter((o) => o.jogs && !o.leaving));
      if (!viewer.sees(p.x, p.z) && !p.busy) this.leave(p.leader ?? p);
    } else if (moving > walkers * 1.2 + 2 || still > staying * 1.25 + 2) {
      // Nightfall or rain: people whom nobody sees go home first.
      const p = this.people[this.rng.int(this.people.length)]!;
      if (!viewer.sees(p.x, p.z) && !p.busy && !p.jogs && (moving > walkers * 1.2 + 2 ? !p.spot : p.spot !== null)) this.leave(p.leader ?? p);
    }
    if (fresh) {
      let made = 0, n = 1;
      while (n && made < fresh && still < staying) {
        n = this.fillSpot(viewer, true);
        still += n;
        made += n;
      }
      for (let i = Math.min(fresh, walkers) * 5; i > 0 && made < fresh && moving < walkers; i--) {
        n = this.spawnWalkers(viewer, radius, true);
        moving += n;
        made += n;
      }
      for (let i = joggers * 3; i > 0 && made < fresh && running + 0.5 < joggers; i--) {
        n = this.spawnWalkers(viewer, radius, true, true);
        running += n;
        made += n;
      }
      return made < fresh;
    }
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return true;
    this.spawnIn = 0.2;
    if (moving < walkers) moving += this.spawnWalkers(viewer, radius, false);
    if (running + 0.5 < joggers) this.spawnWalkers(viewer, radius, false, true);
    if (still < staying) this.fillSpot(viewer, false);
    return true;
  }

  private gather(x: number, z: number, radius: number, c: Conditions): void {
    this.nearX = x;
    this.nearZ = z;
    this.nearR = radius;
    this.again = 5;
    for (const [k, name] of CATEGORIES.entries()) this.levels[k] = footLevel(name, c);
    this.near.length = this.sums.length = this.tracks.length = 0;
    let sum = 0, track = 0;
    const { ways } = this, front = jogLevel('shore', c), streets = jogLevel('streets', c);
    ways.around(x, z, radius, (i) => {
      if (!this.part.owns(ways.sampleX[i]!, ways.sampleZ[i]!) || !this.footing.firm(ways.sampleEdge[i]!)) return;
      let w = 0;
      for (let k = 0; k < this.levels.length; k++) w += ways.samplePull[i * this.levels.length + k]! * this.levels[k]!;
      if (w < 0.004) return;
      this.near.push(i);
      this.sums.push((sum += w));
      const pull = (k: number) => ways.samplePull[i * this.levels.length + k]!;
      const green = ways.isFoot(ways.sampleEdge[i]!) ? 0.35 : 0;
      this.tracks.push((track += (Math.min(1, pull(SHORE)) * front + (green + Math.min(0.5, pull(HOMES)) * 0.5) * streets) / (1 + pull(SHOPS) * 2)));
    });
    this.spots.gather(x, z, radius, c, this.part);
  }

  /** Food that fits the place and the time. */
  private snack(sample: number, t: Taste): Food | null {
    const { rng } = this;
    const around = this.ways.sampleFood[sample]!;
    const day = this.c!.daylight;
    const chance = (t.shore ? 0.24 : 0.05) * (0.3 + 0.7 * day) + around * (0.22 + 0.2 * day);
    if (!rng.chance(chance) || (t.wet && rng.chance(0.6))) return null;
    if (t.night) return rng.pick(['kebab', 'chips', 'burger', 'kebab', 'chips'] as const);
    return t.shore ? rng.pick(['chips', 'ice cream', 'fish and chips', 'doughnut', 'chips', 'ice cream'] as const) : rng.pick(['pasty', 'chips', 'sandwich', 'burger', 'doughnut', 'ice cream'] as const);
  }

  giveFood(p: Person, food: Food): void {
    p.food = food;
    p.foodId = this.foods++;
    p.foodLeft = 70 + this.rng.next() * 120;
    p.held = null;
    p.habit = food === 'chips' || food === 'fish and chips' ? 'tray' : 'eat';
  }

  private create(look: Look, pace: number): Person {
    const p = new Person(this.ids++, look, pace, this.rng.next());
    this.people.push(p);
    return p;
  }

  /** One person, a pair, a family, a runner ... at a random place on the ways. Returns how many. */
  private spawnWalkers(viewer: Viewer, radius: number, anywhere: boolean, jogs = false): number {
    const { rng, ways } = this, sums = jogs ? this.tracks : this.sums;
    const total = sums[sums.length - 1];
    if (!total) return 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = rng.next() * total;
      let lo = 0, hi = sums.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sums[mid]! < r) lo = mid + 1;
        else hi = mid;
      }
      const i = this.near[lo]!;
      const x = ways.sampleX[i]!, z = ways.sampleZ[i]!;
      if (!anywhere && (viewer.sees(x, z) || Math.hypot(x - viewer.x, z - viewer.z) < radius * 0.22)) continue;
      // Nobody appears in front of a vehicle.
      if (this.traffic?.vehicles.some((v) => Math.hypot(v.pose.x - x, v.pose.z - z) < v.length / 2 + 4 + v.v * 1.5)) continue;
      const e = ways.sampleEdge[i]!;
      const side = rng.chance(0.5) ? 1 : -1;
      if (!ways.hasSide(e, side)) continue;
      const at = clamp(ways.sampleAt[i]! + rng.range(-SAMPLE / 2, SAMPLE / 2), 0.2, ways.lengthOf(e) - 0.2);
      const n = this.spawnAt(e, side, at, i, jogs);
      if (n) return n;
    }
    return 0;
  }

  /** A path along a beach that is closed to dogs now. The middle of the path counts. */
  private dogFree(e: number): boolean {
    const { ways, c } = this;
    if (!ways.isFoot(e)) return false;
    const { start, xs, zs } = ways.roads.lines, m = (start[e]! + start[e + 1]!) >> 1;
    return !dogsAllowed(xs[m]!, zs[m]!, c?.month ?? 0);
  }

  /** Puts a new person or group on a way. Used by the tests too. */
  spawnAt(e: number, side: 1 | -1, at: number, sample = -1, jogs = false): number {
    const { rng, ways } = this;
    const c = this.c!;
    const x = sample >= 0 ? ways.sampleX[sample]! : this.nearX, z = sample >= 0 ? ways.sampleZ[sample]! : this.nearZ;
    const t = taste(c, x, z);
    const wide = ways.isFoot(e) ? ways.roads.width[e]! > 1.9 : true;
    const kind = rng.next();
    const promenade = t.shore && ways.isFoot(e);
    const look = dress(rng, t);
    let pace = look.body === 'oldMan' || look.body === 'nan' || look.body === 'lady' ? rng.range(0.85, 1.1) : rng.range(1.2, 1.55);
    const morning = c.hours > 6 && c.hours < 10 ? 1 : 0.5;
    const p = this.create(look, 0);
    const set = (o: Person) => {
      o.edge = e;
      o.side = side;
      o.at = at;
      o.dir = 1;
    };
    set(p);
    p.dir = rng.chance(0.5) ? 1 : -1;
    const spot = ways.spot(e, side, p.lane, at);
    p.x = p.lastX = spot.x;
    p.z = p.lastZ = spot.z;
    p.y = p.lastY = this.footing.height(e, at, p.x, p.z, 1e3);
    if (Number.isNaN(p.x) || !this.stands(p)) {
      this.remove(this.people.length - 1);
      return 0;
    }
    let n = 1;
    if (jogs || kind < (t.shore ? 0.07 : 0.035) * morning * (t.night ? 0.3 : 1)) {
      // A runner.
      p.jogs = true;
      p.look = sportswear(rng, t);
      pace = rng.range(2.6, 3.5);
      // Some go with a friend.
      if (jogs && wide && rng.chance(0.2)) n += this.friend(p, sportswear(rng, t), 0.75, 0.1);
    } else if (promenade && kind < 0.105 && !t.night) {
      p.cart = 'mobility';
      p.stance = 'wheel';
      p.seat = 0.68;
      p.habit = 'handlebar';
      p.cartColour = rng.pick([0xa32f2f, 0x2f4d86, 0x3a3f44]);
      pace = 1.9;
      p.look = { ...dress(rng, t, 'old'), scale: 1 };
    } else if (kind < 0.125 && !t.night) {
      p.cart = 'wheelchair';
      p.stance = 'wheel';
      p.seat = 0.5;
      p.habit = 'free';
      pace = 1.1;
    } else if (kind < 0.24 && !t.night) {
      // A parent with a pushchair or a child.
      p.look = dress(rng, t, 'parent');
      if (rng.chance(0.55)) {
        p.cart = 'pushchair';
        p.habit = 'push';
        p.cartColour = rng.pick([0x2f3f55, 0x7a2f3a, 0x3d5a48, 0x505459]);
      }
      if (!p.cart || rng.chance(0.4)) n += this.friend(p, dress(rng, t, 'child'), 0.62, 0.1);
      pace = rng.range(1.05, 1.25);
    } else if (kind < 0.34 && !this.dogFree(e)) {
      p.dog = true;
      p.habit = 'lead';
    } else if (kind < (wide ? 0.62 : 0.4)) {
      n += this.friend(p, dress(rng, t, look.body === 'nan' || look.body === 'oldMan' ? 'old' : 'any'), 0.68, 0);
      p.habit = rng.chance(0.6) ? 'talk' : 'free';
      pace *= 0.9;
      if (wide && rng.chance(0.2)) n += this.friend(p, dress(rng, t), 0.05, 1.05);
    }
    p.pace = pace;
    for (const f of p.friends) {
      f.pace = pace;
      f.jogs = p.jogs;
    }
    if (!p.cart && !p.jogs && !p.dog) {
      const food = sample >= 0 ? this.snack(sample, t) : null;
      const near = sample >= 0 ? ways.samplePull[sample * CATEGORIES.length + 3]! : 0;
      if (food) this.giveFood(p, food);
      else if (t.wet && c.wind < 13 && rng.chance(0.7)) {
        p.umbrella = true;
        p.held = 'umbrella';
        p.habit = 'umbrella';
      } else if (near > 0.5 && rng.chance(0.35)) {
        p.cart = 'suitcase';
        p.habit = 'pull';
        p.cartColour = rng.pick([0x2f6f8f, 0x8a2f3f, 0x33373b, 0xe2b64a]);
      } else if (!p.friends.length && rng.chance(0.22)) {
        p.held = 'phone';
        p.habit = rng.chance(0.75) ? 'phone' : 'call';
      } else if (rng.chance(t.shore ? 0.06 : 0.24)) p.held = 'bags';
      else if (rng.chance(0.1)) {
        p.held = 'cup';
        p.habit = 'drink';
      }
      for (const f of p.friends) if (!isChild(f.look.body)) {
        const own = food && rng.chance(0.6) ? this.snack(sample, t) ?? food : null;
        if (own) this.giveFood(f, own);
        else if (t.wet && rng.chance(0.6)) {
          f.umbrella = true;
          f.held = 'umbrella';
          f.habit = 'umbrella';
        } else f.habit = rng.chance(0.5) ? 'talk' : 'free';
      } else if (food === 'ice cream' || (food && rng.chance(0.4))) this.giveFood(f, 'ice cream');
    }
    this.plan(p);
    // A corner between two houses that leads nowhere is no place for a walk.
    if (!p.next && !p.kerb && Math.hypot(p.path[p.path.length - 3]! - p.x, p.path[p.path.length - 2]! - p.z) < 5) {
      for (let k = 0; k < n; k++) this.remove(this.people.length - 1);
      return 0;
    }
    const [nx, nz] = [p.path[3] ?? p.x, p.path[4] ?? p.z];
    p.yaw = p.lastYaw = Math.atan2(nx - p.x, -(nz - p.z));
    for (const f of p.friends) {
      set(f);
      this.beside(f, p);
      f.x = f.lastX = f.besideX;
      f.z = f.lastZ = f.besideZ;
      f.y = f.lastY = p.y;
      if (!this.stands(f)) {
        f.x = f.lastX = p.x;
        f.z = f.lastZ = p.z;
      }
      f.yaw = f.lastYaw = p.yaw;
    }
    return n;
  }

  private friend(p: Person, look: Look, side: number, back: number): number {
    const f = this.create(look, p.pace);
    f.leader = p;
    f.mode = 'follow';
    f.gapSide = side;
    f.gapBack = back;
    p.friends.push(f);
    return 1;
  }

  /** Where a friend wants to be: beside the leader, away from the kerb. */
  private beside(f: Person, p: Person): void {
    const { gapSide, gapBack } = f;
    // The houses are on the outer side of the pavement.
    const s = this.ways.isFoot(p.edge) ? (p.lane > 0.5 ? -p.side : p.side) * p.dir : p.side * p.dir * (p.lane > 0.5 ? -1 : 1);
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    f.besideX = p.x + cos * gapSide * s - sin * gapBack;
    f.besideZ = p.z + sin * gapSide * s + cos * gapBack;
    // Between two walls one goes behind the other.
    if (p.id % 6 === this.turn || !f.x) f.behind = !this.footing.walls.clear(p.x, p.z, f.besideX, f.besideZ, p.y, TOUCH);
    if (!f.behind) return;
    f.besideX = p.x - sin * (0.85 + gapBack * 0.8);
    f.besideZ = p.z + cos * (0.85 + gapBack * 0.8);
  }

  /** True when nothing of the person is inside a wall. */
  private stands(p: { x: number; y: number; z: number }): boolean {
    return this.footing.walls.gap(p.x, p.y, p.z) >= TOUCH;
  }

  /** True when a person can walk straight to a point. */
  private open(p: { x: number; y: number; z: number }, x: number, z: number): boolean {
    return this.footing.walls.clear(p.x, p.z, x, z, p.y, TOUCH * 0.8);
  }

  /** True when no wall is between a person and the last step to a place. */
  faces(p: Person, x: number, z: number): boolean {
    const dx = x - p.x, dz = z - p.z, k = Math.max(0, 1 - 1.2 / (Math.hypot(dx, dz) || 1));
    return this.open(p, p.x + dx * k, p.z + dz * k);
  }

  /** True when a way is much higher or lower than a person: a quay and the pontoon below it are two places. */
  private apart(p: Person, edge: number, at: number, { x, z }: { x: number; z: number }): boolean {
    return Math.abs(this.footing.height(edge, at, x, z, 1e3) - p.y) > 1.2;
  }

  private fillSpot(viewer: Viewer, anywhere: boolean): number {
    const open: Spot[] = [];
    for (const s of this.spots.open.values()) if (s.have < s.want && (anywhere || !viewer.sees(s.x, s.z))) open.push(s);
    if (!open.length) return 0;
    const s = this.rng.pick(open);
    const slot = s.slots.find((o) => !o.person && o.role === 'parent') ?? s.slots.find((o) => !o.person);
    if (!slot) {
      s.have = s.want;
      return 0;
    }
    const { rng } = this;
    const t = taste(this.c!, s.x, s.z);
    const look = dress(rng, t, slot.role === 'tourist' ? 'any' : slot.role);
    if (slot.role === 'tourist' && look.voice === 3) look.voice = 8;
    if (slot.role === 'angler') look.voice = 5;
    const p = this.create(look, look.body === 'nan' || look.body === 'oldMan' ? 0.95 : 1.3);
    this.settle(p, s, slot);
    p.x = p.lastX = slot.x;
    p.z = p.lastZ = slot.z;
    p.y = p.lastY = slot.y;
    p.yaw = p.lastYaw = slot.yaw;
    return 1;
  }

  /** A person takes a place at a spot. */
  private settle(p: Person, s: Spot, slot: Slot): void {
    const { rng } = this;
    p.spot = s;
    p.slot = slot;
    slot.person = p;
    s.have++;
    p.mode = slot.roam ? 'play' : 'stay';
    p.stance = slot.stance;
    p.seat = slot.seat;
    p.stay = 60 + rng.next() * 220;
    p.held = slot.held;
    p.habit = rng.pick(slot.arms);
    p.v = 0;
    if (slot.held === null && rng.chance(slot.food)) this.giveFood(p, rng.pick(slot.foods));
    else if (slot.held === 'cup' && rng.chance(slot.food)) this.giveFood(p, rng.pick(slot.foods));
    const meal = slot.kitchen && this.c && mealAt(slot.kitchen, this.c.hours, this.c.weekday);
    if (meal && rng.chance(0.85)) this.giveFood(p, rng.pick(PLATES[meal]));
    this.holdFor(p);
    if (this.c && this.c.rain > 0.25 && slot.stance === 'stand' && !p.food && slot.held !== 'rod' && !slot.roam && rng.chance(0.65)) {
      p.umbrella = true;
      p.held = 'umbrella';
      p.habit = 'umbrella';
    }
    if (slot.roam) {
      p.path.length = 0;
      p.corner = 0;
    }
  }

  /** The thing that fits what the arms do. */
  private holdFor(p: Person): void {
    if (p.food) return;
    if (p.habit === 'phone' || p.habit === 'photo' || p.habit === 'call') p.held = 'phone';
    else if (p.held === 'phone') p.held = null;
    if (p.habit === 'drink' && p.held === null) p.held = 'cup';
  }

  /** Fades out. Friends go together. */
  private leave(p: Person): void {
    p.leaving = true;
    for (const f of p.friends) f.leaving = true;
  }

  /** Whoever stands or walks here fades out, so that nobody walks through a scene. */
  makeRoom(x: number, z: number, radius: number): void {
    for (const p of this.people) if (!p.leaving && Math.hypot(p.x - x, p.z - z) < radius) this.leave(p);
  }

  private remove(i: number): void {
    const p = this.people[i]!;
    this.free(p);
    if (p.crossing) this.release(p);
    if (p.leader) p.leader.friends.splice(p.leader.friends.indexOf(p), 1);
    for (const f of p.friends) {
      f.leader = null;
      f.leaving = true;
    }
    this.people[i] = this.people[this.people.length - 1]!;
    this.people.pop();
    this.onGone?.(p);
  }

  private free(p: Person): void {
    if (!p.slot) return;
    p.slot.person = null;
    p.spot!.have--;
    p.slot = null;
    p.spot = null;
  }

  private release(p: Person): void {
    if (p.mode === 'wait') p.crossing!.waiting--;
    else p.crossing!.walking--;
    p.crossing = null;
  }

  clear(): void {
    while (this.people.length) this.remove(this.people.length - 1);
    this.onRoad.length = 0;
    this.scraps.length = 0;
    this.nearX = Infinity;
  }

  // ---------------------------------------------------------------- the way

  /** Makes the way points to the next junction or to the next crossing. */
  private plan(p: Person): void {
    const { ways, rng } = this;
    const e = p.edge;
    const length = ways.lengthOf(e);
    p.path.length = 0;
    p.path.push(p.x, p.z, p.at);
    p.corner = p.part = 0;
    p.next = null;
    p.kerb = null;
    const node = p.dir > 0 ? length : 0;
    // A crossing on the way?
    if (!ways.isFoot(e)) {
      const origin = p.dir > 0 ? e * 2 : e * 2 + 1;
      let kerb: Person['kerb'] = null;
      if (p.crossSoon) {
        const c = ways.crossingNear(origin, 22);
        if (c) kerb = { crossing: c.crossing, at: c.at };
        else if (ways.isQuiet(e)) kerb = { crossing: null, at: clamp(p.at + p.dir * 0.4, Math.min(1.5, length / 2), Math.max(length - 1.5, length / 2)) };
      } else {
        for (const c of ways.crossingsOn(e)) if ((c.at - p.at) * p.dir > 1.5 && rng.chance(0.4)) kerb = { crossing: c.crossing, at: c.at };
        if (!kerb && ways.isQuiet(e) && Math.abs(node - p.at) > 25 && rng.chance(0.1)) kerb = { crossing: null, at: p.at + (node - p.at) * rng.range(0.25, 0.75) };
        // The warden changes sides only when the way to the gull starts over there.
        if (p.goal) {
          const near = p.dir > 0 ? e * 2 + 1 : e * 2;
          const here = this.shortest(p.goal, near, p.side), there = this.shortest(p.goal, near, -p.side as 1 | -1);
          kerb = there < here - 20 ? { crossing: null, at: clamp(p.at + p.dir * 2, Math.min(1.5, length / 2), Math.max(length - 1.5, length / 2)) } : null;
        }
      }
      const spread = kerb ? clamp(kerb.at + (p.lane - 0.5) * 1.7, 0, length) : 0;
      if (kerb && ways.hasSide(e, -p.side as 1 | -1) && ways.canCross(e, p.side, p.lane, spread)) {
        if (ways.walk(e, p.side, p.lane, p.at, spread, p.path) !== spread) return;
        p.kerb = kerb;
        this.kerbPoint(e, p.side, spread, p.path);
        return;
      }
    }
    p.crossSoon = false;
    const from = p.dir > 0 ? e * 2 + 1 : e * 2;
    const exits = ways.waysOn(from, p.side, this.levels);
    let sum = 0;
    for (const x of exits) {
      if (!this.footing.firm(x.end >> 1) || (p.dog && this.dogFree(x.end >> 1))) x.weight = 0;
      else if (p.goal) {
        // The shortest way to the goal wins nearly always.
        const far = x.end & 1 ? ways.roads.a[x.end >> 1]! : ways.roads.b[x.end >> 1]!;
        x.weight = Math.exp(-(ways.lengthOf(x.end >> 1) + this.toGoal(p.goal, far)) / 7) + 1e-9;
      }
      sum += x.weight;
    }
    // A corner with a wall in it is no way on: take another one.
    let pick: (typeof exits)[number] | null = null;
    while (sum > 1e-12) {
      let r = rng.next() * sum;
      for (const x of exits) {
        r -= x.weight;
        if (x.weight > 0) pick = x;
        if (r <= 0) break;
      }
      if (!pick || (this.level(e, from, pick.end) && ways.turn(from, p.side, pick.end, pick.side, p.lane, out))) break;
      sum -= pick.weight;
      pick.weight = 0;
      pick = null;
    }
    // The end of the way, or a place where nobody gets through: turn round there.
    const leave = pick ? (p.dir > 0 ? length - out.leave : out.leave) : node;
    // Already past the corner: go straight to it.
    if ((leave - p.at) * p.dir > 0.3 && ways.walk(e, p.side, p.lane, p.at, leave, p.path) !== leave) return;
    if (!pick) return;
    p.next = { ...pick };
    p.path.push(out.x, out.z, leave);
    p.next.weight = out.join;
  }

  /** A walk on top of an old wall has no steps to the street below. */
  private level(e: number, from: number, to: number): boolean {
    const { ways, footing } = this;
    const { x, z } = ways.point(e, from & 1 ? ways.lengthOf(e) : 0), w = to >> 1;
    return Math.abs(footing.height(e, from & 1 ? ways.lengthOf(e) : 0, x, z, 1e3) - footing.height(w, to & 1 ? ways.lengthOf(w) : 0, x, z, 1e3)) < 1.7;
  }

  /** The shortest way to the goal from a way end, for somebody on one side of the street. */
  private shortest(goal: { x: number; z: number }, from: number, side: 1 | -1): number {
    const { roads } = this.ways;
    let least = Infinity;
    for (const { end } of this.ways.waysOn(from, side, this.levels)) {
      const e = end >> 1;
      if (this.footing.firm(e)) least = Math.min(least, this.ways.lengthOf(e) + this.toGoal(goal, end & 1 ? roads.a[e]! : roads.b[e]!));
    }
    return least;
  }

  /** Walking distance from a node to the goal of the warden. */
  private toGoal(goal: { x: number; z: number }, node: number): number {
    if (Math.hypot(goal.x - this.trailX, goal.z - this.trailZ) > 8) {
      this.trailX = goal.x;
      this.trailZ = goal.z;
      this.trail = this.ways.distances(goal.x, goal.z, 220);
    }
    return this.trail.get(node) ?? 240;
  }

  /** The edge of the pavement at a crossing. */
  private kerbPoint(e: number, side: 1 | -1, at: number, path: number[]): void {
    const { ways } = this;
    const half = ways.roads.width[e]! / 2 + (ways.offset(e, side, 0) * side > ways.roads.width[e]! / 2 ? 0.32 : -0.45);
    const line: number[] = [];
    ways.trace(e, side * half, at, at, line);
    path.push(line[0]!, line[1]!, at);
  }

  /** The way points are done: what now? */
  private arrive(p: Person): void {
    const { ways } = this;
    if (p.mode === 'go') {
      if (p.boards) this.leave(p);
      else this.sitDown(p);
      return;
    }
    if (p.mode === 'cross') {
      if (p.crossing) this.release(p);
      p.mode = 'walk';
      p.side = -p.side as 1 | -1;
      p.kerb = null;
      p.dir = p.crossSoon ? (-p.dir as 1 | -1) : p.dir;
      p.crossSoon = false;
      this.plan(p);
      return;
    }
    if (p.kerb) {
      p.mode = 'wait';
      p.waited = 0;
      p.v = 0;
      p.crossing = p.kerb.crossing;
      if (p.crossing) p.crossing.waiting++;
      return;
    }
    if (!p.next) {
      this.count(p);
      p.dir = -p.dir as 1 | -1;
      p.at = clamp(p.path[p.path.length - 1]!, 0, ways.lengthOf(p.edge));
      if (ways.isFoot(p.edge)) p.side = -p.side as 1 | -1;
      this.plan(p);
      return;
    }
    this.count(p);
    const { end, side, cross, weight: join } = p.next;
    p.edge = end >> 1;
    p.side = side;
    p.dir = end & 1 ? -1 : 1;
    p.at = end & 1 ? ways.lengthOf(p.edge) - join : join;
    p.crossSoon = cross;
    if (!cross && this.dropIn(p)) return;
    this.plan(p);
  }

  /** Walls on all sides: nobody walks up and down on a few metres for ever. */
  private count(p: Person): void {
    if (Math.hypot(p.x - p.turnX, p.z - p.turnZ) > 5) {
      p.turnX = p.x;
      p.turnZ = p.z;
      p.turns = 0;
    } else if (++p.turns > 3) this.leave(p);
  }

  /** Sometimes a walker has a rest: a free bench, a queue, a view. */
  private dropIn(p: Person): boolean {
    if (p.friends.length || p.leader || p.cart || p.dog || p.jogs || !this.rng.chance(0.4)) return false;
    for (const s of this.spots.open.values()) {
      if (s.have >= s.want || Math.hypot(s.x - p.x, s.z - p.z) > 16) continue;
      const slot = s.slots.find((o) => !o.person && o.role !== 'child' && o.role !== 'angler' && !o.roam);
      if (!slot || Math.hypot(slot.x - p.x, slot.z - p.z) > 16 || this.crosses(p.x, p.z, slot.x, slot.z) || !this.open(p, slot.x, slot.z)) continue;
      p.spot = s;
      p.slot = slot;
      slot.person = p;
      s.have++;
      p.mode = 'go';
      p.path.length = 0;
      p.path.push(p.x, p.z, -1, slot.x, slot.z, -1);
      p.corner = p.part = 0;
      return true;
    }
    return false;
  }

  /** True when the straight line between two points goes over a road. */
  private crosses(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let i = 1; i < n; i++) if (this.ways.roadAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, -0.3) >= 0) return true;
    return false;
  }

  private sitDown(p: Person): void {
    const { spot, slot } = p;
    if (!spot || !slot) {
      p.mode = 'walk';
      this.plan(p);
      return;
    }
    const food = p.food, id = p.foodId, left = p.foodLeft, habit = p.habit;
    spot.have--;
    this.settle(p, spot, slot);
    if (food) Object.assign(p, { food, foodId: id, foodLeft: left, habit, held: null });
  }

  /** Stands up and walks on. */
  private getUp(p: Person): boolean {
    const n = this.ways.nearest(p.x, p.z, 14);
    if (!n || !this.footing.firm(n.edge)) return false;
    const way = this.ways.spot(n.edge, n.side, p.lane, n.at);
    if (Number.isNaN(way.x) || !this.open(p, way.x, way.z) || this.apart(p, n.edge, n.at, way)) return false;
    if (p.slot?.roam || p.held === 'rod' || p.stance === 'lie' || p.stance === 'floor') return false;
    this.free(p);
    p.stance = 'stand';
    p.mode = 'walk';
    p.edge = n.edge;
    p.side = n.side;
    p.at = n.at;
    p.dir = this.rng.chance(0.5) ? 1 : -1;
    if (p.held === 'pint' || p.held === 'phone') p.held = null;
    if (!p.food && !p.umbrella) p.habit = 'free';
    this.plan(p);
    return true;
  }

  // ---------------------------------------------------------------- one step

  step(dt: number): void {
    const { people } = this;
    this.ways.refresh(dt);
    this.onRoad.length = 0;
    this.turn = (this.turn + 1) % 6;
    for (const p of people) {
      this.move(p, dt);
      if (p.mode === 'stay' || p.mode === 'play') continue;
      if (p.id % 6 === this.turn) {
        p.road = p.v > 0.05 && this.ways.roadAt(p.x, p.z, -0.1) >= 0;
        p.kerbside = !p.road && (p.mode === 'walk' || p.mode === 'follow' || p.goal !== null) && this.ways.roadAt(p.x + Math.sin(p.yaw) * 1.7, p.z - Math.cos(p.yaw) * 1.7) >= 0;
      }
      if (p.road || p.kerbside || p.mode === 'cross') this.onRoad.push(p);
    }
    this.stepAside(dt);
    this.keepApart(dt);
    for (const p of people) if (p.mode !== 'stay') this.holdOff(p, dt);
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i]!;
      p.shown = clamp(p.shown + (p.leaving ? -dt : dt) / 0.8, 0, 1);
      if (p.leaving && p.shown <= 0) this.remove(i);
    }
    for (let i = this.scraps.length - 1; i >= 0; i--) {
      const s = this.scraps[i]!;
      s.left -= dt;
      if (s.left <= 0 || s.eaten) this.scraps.splice(i, 1);
    }
  }

  /**
   * Others push, a vehicle comes too close, somebody runs after the gull: whatever moves a person, no part of the body gets
   * into a wall. Who only bumps against it for a while turns round.
   */
  private holdOff(p: Person, dt: number): void {
    // Far from the walls the next look can wait.
    if ((p.x - p.freeX) ** 2 + (p.z - p.freeZ) ** 2 < p.free * p.free && Math.abs(p.y - p.freeY) < 0.05) return;
    const { walls } = this.footing;
    let gap = walls.gap(p.x, p.y, p.z), bumps = false;
    for (let k = 0; k < 3 && gap < TOUCH; k++) {
      bumps = true;
      p.x += walls.nx * (TOUCH + 0.01 - gap);
      p.z += walls.nz * (TOUCH + 0.01 - gap);
      gap = walls.gap(p.x, p.y, p.z);
    }
    if (gap < 0 || ((bumps || Math.hypot(p.x - p.lastX, p.z - p.lastZ) > 0.2) && !walls.clear(p.lastX, p.lastZ, p.x, p.z, p.y, 0))) {
      p.x = p.lastX;
      p.z = p.lastZ;
      // A wall that was not there before, or a jump of the clock.
      if (walls.gap(p.x, p.y, p.z) < 0) this.leave(p);
    }
    p.freeX = p.x;
    p.freeZ = p.z;
    p.freeY = p.y;
    p.free = Math.max(0, gap - TOUCH);
    const way = Math.hypot(p.x - p.lastX, p.z - p.lastZ);
    p.bump = bumps && way < p.v * dt * 0.4 ? p.bump + dt : Math.max(0, p.bump - dt * 0.3);
    if (p.bump < BUMP) return;
    p.bump = 0;
    if (p.mode === 'go') {
      if (p.boards || !p.slot) this.leave(p);
      else {
        this.free(p);
        this.rejoin(p);
      }
    } else if (p.mode === 'walk') this.giveUp(p);
    else if (p.mode === 'chase' && p.goal) {
      this.calm(p);
      p.sight = 6;
    }
    else if (p.mode === 'play') p.path.length = 0;
  }

  private move(p: Person, dt: number): void {
    p.lastX = p.x;
    p.lastY = p.y;
    p.lastZ = p.z;
    p.lastYaw = p.yaw;
    p.roundIn -= dt;
    this.mood(p, dt);
    // Somebody who throws the arms up does not walk on.
    const stopped = p.act !== null && p.act !== 'laugh' && p.act !== 'up' && p.mode !== 'chase' && p.mode !== 'cross';
    let wish = stopped ? 0 : p.pace;
    switch (p.mode) {
      case 'stay':
        p.stay -= dt;
        p.v = 0;
        this.turnTo(p, p.slot ? p.slot.yaw : p.yaw, dt, 3);
        if (p.stay < 0 && !p.busy) p.stay = this.getUp(p) ? 0 : 90;
        this.finish(p, dt);
        return;
      case 'wait': {
        p.waited += dt;
        p.v = Math.max(0, p.v - 3 * dt);
        this.faceRoad(p, dt);
        if (p.waited > 0.9 + p.seed * 0.8 && !stopped && this.mayCross(p)) this.start(p);
        else if (p.waited > 55 && !(p.crossing && p.crossing.kind === 'signal')) this.giveUp(p);
        this.finish(p, dt);
        return;
      }
      case 'follow': {
        const l = p.leader;
        if (!l) {
          p.mode = 'walk';
          this.plan(p);
          break;
        }
        this.beside(p, l);
        const dx = p.besideX - p.x, dz = p.besideZ - p.z, d = Math.hypot(dx, dz);
        const v = stopped || this.lets(p) ? 0 : Math.min(l.v + d * 1.6, d * 5, p.pace * 2.2);
        p.v += clamp(v - p.v, -5 * dt, 4 * dt);
        if (d > 0.02) {
          p.vx = (dx / d) * p.v;
          p.vz = (dz / d) * p.v;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.walked += p.v * dt;
        }
        this.turnTo(p, d > 0.6 && p.v > 0.4 ? Math.atan2(dx, -dz) : l.yaw, dt, 6);
        p.edge = l.edge;
        p.at = l.at;
        this.finish(p, dt, d > 3);
        return;
      }
      case 'play': this.play(p, dt, stopped); this.finish(p, dt); return;
      case 'cross': wish = this.goRound(p, dt) ? 0 : p.pace * 1.18; break;
      case 'chase':
        wish = p.goal ? 2.1 : 1.9;
        if (p.goal) {
          this.hunt(p);
          // Beside the gull the warden stands still.
          if (this.lets(p) || Math.hypot(p.goal.x - p.x, p.goal.z - p.z) < 0.9) wish = 0;
        }
        break;
      case 'walk':
        if (p.goal) {
          wish = 1.9;
          p.sight -= dt;
          if (p.sight <= 0) {
            p.sight = 0.7;
            if (this.isOpen(p, p.goal)) this.chase(p, p.goal.x, p.goal.z);
          }
        }
        // At the mouth of a street a car can stand across the way.
        if (p.road && p.jam >= 0 && this.goRound(p, dt)) {
          wish = 0;
          // The driver waits for this person, and this person for the driver: squeeze past.
          // The other way round is worth a try first.
          if ((p.jam += dt * 2.5) > 3) {
            p.jam = -6;
            p.roundEnd = -p.roundEnd as -1 | 0 | 1;
            p.roundSide = -p.roundSide as -1 | 0 | 1;
          }
        } else {
          p.jam = p.jam < 0 ? Math.min(0, p.jam + dt) : Math.max(0, p.jam - dt * 0.2);
          if (this.lets(p)) wish = 0;
        }
        break;
      default: break;
    }
    if (p.friends.length && p.mode === 'walk') {
      // Wait for slow friends.
      for (const f of p.friends) if (Math.hypot(f.x - f.besideX, f.z - f.besideZ) > 1.6) wish *= 0.35;
    }
    p.v += clamp(wish - p.v, -4 * dt, 2.6 * dt);
    if (this.follow(p, dt)) {
      if (p.mode === 'chase') p.v = 0;
      else this.arrive(p);
    }
    // Nobody runs into the harbour, onto a track or through a wall after a gull.
    if (p.mode === 'chase' && !this.footing.free(p.x, p.z, TOUCH) && this.footing.free(p.lastX, p.lastZ)) {
      p.x = p.lastX;
      p.z = p.lastZ;
      p.v = 0;
    }
    p.idle = p.v < 0.1 && !p.busy ? p.idle + dt : 0;
    this.finish(p, dt);
  }

  /** Walks towards a point a little ahead on the way. Returns true at the end. */
  private follow(p: Person, dt: number): boolean {
    const { path } = p;
    const n = path.length / 3;
    let cx = p.x, cz = p.z, end = false;
    for (;;) {
      if (p.corner >= n - 1) {
        cx = path[n * 3 - 3]!;
        cz = path[n * 3 - 2]!;
        end = true;
        break;
      }
      const i = p.corner * 3;
      const ax = path[i]!, az = path[i + 1]!, dx = path[i + 3]! - ax, dz = path[i + 4]! - az;
      const l = Math.hypot(dx, dz);
      if (l < 0.01) {
        p.corner++;
        p.part = 0;
        continue;
      }
      while (p.part <= l) {
        cx = ax + (dx * p.part) / l;
        cz = az + (dz * p.part) / l;
        if ((cx - p.x) ** 2 + (cz - p.z) ** 2 >= STEP_AHEAD * STEP_AHEAD) break;
        p.part += 0.12;
      }
      if (p.part <= l) {
        if (path[i + 2]! >= 0) p.at = path[i + 2]! + ((path[i + 5]! - path[i + 2]!) * p.part) / l;
        break;
      }
      p.corner++;
      p.part = 0;
    }
    const dx = cx - p.x, dz = cz - p.z, d = Math.hypot(dx, dz);
    if (end && d < (p.mode === 'go' ? 0.12 : 0.3)) return true;
    if (d > 0.001) {
      const v = end ? Math.min(p.v, d * 3 + 0.15) : p.v;
      p.vx = (dx / d) * v;
      p.vz = (dz / d) * v;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.walked += v * dt;
      if (v > 0.15) this.turnTo(p, Math.atan2(dx, -dz), dt, 5.5);
    }
    return false;
  }

  /** "strayed": a companion on the way back to the others is still on the ground of its own place. */
  private finish(p: Person, dt: number, strayed = false): void {
    if (p.mode === 'stay' || p.mode === 'wait') p.vx = p.vz = 0;
    if (p.slot && p.mode === 'stay') {
      p.x += (p.slot.x - p.x) * Math.min(1, dt * 4);
      p.z += (p.slot.z - p.z) * Math.min(1, dt * 4);
      p.y += (p.slot.y - p.y) * Math.min(1, dt * 6);
      return;
    }
    if (p.v > 0.02 || Math.abs(p.y - p.lastY) > 0.001) {
      const { footing } = this;
      let y = footing.height(p.mode === 'play' || p.mode === 'go' || p.mode === 'chase' ? -1 : p.edge, p.at, p.x, p.z, p.y);
      if (strayed) {
        const own = footing.height(-1, p.at, p.x, p.z, p.y);
        if (Math.abs(own - p.y) < Math.abs(y - p.y)) y = own;
      }
      p.y += clamp(y - p.y, -3 * dt, 3 * dt);
      if (Math.abs(y - p.y) > 1.5) p.y = y;
    }
  }

  private turnTo(p: Person, yaw: number, dt: number, rate: number): void {
    p.yaw = wrapAngle(p.yaw + clamp(wrapAngle(yaw - p.yaw), -rate * dt, rate * dt));
  }

  private faceRoad(p: Person, dt: number): void {
    const line = roadLine;
    line.length = 0;
    this.ways.trace(p.edge, 0, p.kerb!.at, p.kerb!.at, line);
    this.turnTo(p, Math.atan2(line[0]! - p.x, -(line[1]! - p.z)), dt, 4);
  }

  /** Children on a playground run from point to point. */
  private play(p: Person, dt: number, stopped: boolean): void {
    const s = p.slot!;
    if (p.path.length === 0) {
      p.waited -= dt;
      p.v = Math.max(0, p.v - 5 * dt);
      if (p.waited > 0) return;
      for (let k = 0; k < 4; k++) {
        const a = this.rng.next() * Math.PI * 2, r = s.roam * (0.3 + 0.7 * this.rng.next());
        const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
        if (!this.footing.free(x, z, TOUCH) || !this.open(p, x, z)) continue;
        p.path.push(p.x, p.z, -1, x, z, -1);
        p.corner = p.part = 0;
        break;
      }
      p.waited = 0.4 + this.rng.next() * 3;
      return;
    }
    p.v += clamp((stopped ? 0 : 2.6 + p.seed) - p.v, -6 * dt, 4 * dt);
    if (this.follow(p, dt)) p.path.length = 0;
  }

  /**
   * A vehicle that turns uses the full width of a narrow street and sometimes cuts a corner. Somebody who stands or
   * walks there takes a step back, as people do. Those who cross have the right of way: for them the vehicle stops.
   */
  private stepAside(dt: number): void {
    if (!this.traffic) return;
    for (const v of this.traffic.vehicles) {
      if (v.v < 0.4) {
        this.keepOut(v, dt);
        continue;
      }
      const { x, y, z, yaw } = v.pose;
      const { length, width } = v.info;
      const fx = Math.sin(yaw), fz = -Math.cos(yaw);
      const front = length / 2 + 0.8 + v.v * 0.9, room = width / 2 + 0.38;
      others: for (const p of this.people) {
        const dx = p.x - x, dz = p.z - z;
        if (dx > front + 1 || dx < -front - 1 || dz > front + 1 || dz < -front - 1) continue;
        const along = dx * fx + dz * fz;
        if (along > front || along < -length / 2 - 0.2 || p.mode === 'cross' || p.mode === 'stay' || Math.abs(p.y - y) > 2) continue;
        const across = -dx * fz + dz * fx;
        const lack = room - Math.abs(across);
        if (lack <= 0) continue;
        const bend = wrapAngle(yaw - v.last.yaw) / dt;
        // Not to the side that the vehicle turns to: it would come after them.
        const side = Math.abs(bend) > 0.12 && Math.abs(across) < room * 0.7 ? -Math.sign(bend) : across < 0 ? -1 : 1, k = Math.min(side * across < 0 ? 9 : lack, 2.6 * dt);
        // Somebody who waits can stand on the edge of the road already, where a wide junction rounds the corner.
        const onEdge = p.road || this.ways.roadAt(p.x, p.z) >= 0;
        // Straight away from the vehicle, or at an angle when there is no room.
        for (const turn of AWAY) for (const away of [side, -side]) {
          const c = Math.cos(turn), s = Math.sin(turn);
          const px = p.x + (-fz * away * c + fx * s) * k, pz = p.z + (fx * away * c + fz * s) * k;
          // In a bend a vehicle points at people on the pavement. They never step out into the road for that.
          if (!this.footing.free(px, pz, TOUCH) || (!onEdge && this.ways.roadAt(px, pz) >= 0)) continue;
          p.x = px;
          p.z = pz;
          continue others;
        }
      }
    }
  }

  /** Nobody walks through a vehicle that stands. Pushed by others or in a group, people slide along its side. */
  private keepOut(v: Vehicle, dt: number): void {
    const { x, y, z, yaw } = v.pose;
    const l = v.info.length / 2 + 0.2, w = v.info.width / 2 + 0.2, fx = Math.sin(yaw), fz = -Math.cos(yaw);
    for (const p of this.people) {
      const dx = p.x - x, dz = p.z - z;
      if (dx > l || dx < -l || dz > l || dz < -l) continue;
      const along = dx * fx + dz * fz, across = -dx * fz + dz * fx;
      const a = l - Math.abs(along), b = w - Math.abs(across);
      if (a <= 0 || b <= 0 || p.mode === 'stay' || Math.abs(p.y - y) > 2) continue;
      // Who walks at it goes round it, and keeps to the side that they took first.
      const ends = a < b, tx = ends ? -fz : fx, tz = ends ? fx : fz, pull = p.vx * tx + p.vz * tz;
      if (p.v > 0.3) {
        if (p.roundIn <= 0) p.roundEnd = p.roundSide = 0;
        p.roundIn = 1.5;
        const first = (Math.abs(pull) > p.v * 0.25 ? pull : ends ? across : along) < 0 ? -1 : 1;
        const way = ends ? (p.roundEnd ||= first) : (p.roundSide ||= first), slip = (1.3 * way - pull) * dt;
        p.x += tx * slip;
        p.z += tz * slip;
      }
      const out = ends ? (along < 0 ? -a : a) : across < 0 ? -b : b;
      p.x += ends ? fx * out : -fz * out;
      p.z += ends ? fz * out : fx * out;
    }
  }

  private keepApart(dt: number): void {
    const { people } = this;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      const still = p.mode === 'stay';
      for (let k = i + 1; k < people.length; k++) {
        const q = people[k]!;
        const dx = q.x - p.x;
        if (dx > 0.8 || dx < -0.8) continue;
        const dz = q.z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.5 || (still && q.mode === 'stay') || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = ((0.71 - d) * 1.5 * dt) / d;
        // Both step a little to their left, so they do not dance in front of each other.
        const sx = dz * 0.6, sz = -dx * 0.6;
        if (!still) {
          p.x -= (dx - sx) * push;
          p.z -= (dz - sz) * push;
        }
        if (q.mode !== 'stay') {
          q.x += (dx - sx) * push;
          q.z += (dz - sz) * push;
        }
      }
    }
  }

  // ---------------------------------------------------------------- crossing a road

  private mayCross(p: Person): boolean {
    const c = p.crossing;
    if (c && c.kind === 'signal') return c.people === 'go';
    return this.isClear(p, c !== null);
  }

  /** Looks at every vehicle that could come. On a zebra it is enough that they stop. */
  private isClear(p: Person, zebra: boolean): boolean {
    if (!this.traffic) return true;
    const { ways } = this;
    roadLine.length = 0;
    ways.trace(p.edge, 0, p.kerb!.at, p.kerb!.at, roadLine);
    const x = roadLine[0]!, z = roadLine[1]!;
    const width = ways.roads.width[p.edge]!;
    const need = width / (p.pace * 1.18) + 1;
    for (const v of this.traffic.vehicles) {
      const dx = x - v.pose.x, dz = z - v.pose.z;
      if (dx * dx + dz * dz > 70 * 70) continue;
      const fx = Math.sin(v.pose.yaw), fz = -Math.cos(v.pose.yaw);
      const ahead = dx * fx + dz * fz - v.info.length / 2, across = Math.abs(-dx * fz + dz * fx);
      const behind = -ahead - v.info.length;
      if (across > width / 2 + 2.5 || behind > 1.5) continue;
      // Stands on the crossing.
      if (ahead < 0.9) return false;
      if (zebra) {
        // Is it slow enough to stop, or does it wait already?
        if (v.v > 0.6 && (v.v * v.v) / (2 * Math.max(0.1, ahead - 1.5)) > 2.4) return false;
      } else if (v.v < 0.2 ? ahead < 2.5 : ahead / Math.max(v.v, 2) < need) return false;
    }
    return true;
  }

  /** A footpath can run over a road without a crossing. Nobody steps out in front of a vehicle there, but nobody waits for ever. */
  private lets(p: Person): boolean {
    if (!p.kerbside || !this.traffic || p.idle > 8) return false;
    const x = p.x + Math.sin(p.yaw) * 2, z = p.z - Math.cos(p.yaw) * 2;
    for (const v of this.traffic.vehicles) {
      if (v.v < 1.5) continue;
      const dx = x - v.pose.x, dz = z - v.pose.z;
      if (dx * dx + dz * dz > 55 * 55) continue;
      const fx = Math.sin(v.pose.yaw), fz = -Math.cos(v.pose.yaw);
      const ahead = dx * fx + dz * fz;
      // A bend can bring the vehicle here from the side.
      if (ahead > -1 && ahead < v.v * 3.2 && Math.abs(-dx * fz + dz * fx) < 2.6 + ahead * 0.3) return true;
    }
    return false;
  }

  /** A vehicle stands in the way on the road: walk round it. */
  private goRound(p: Person, dt: number): boolean {
    if (!this.traffic) return false;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const x = p.x + sin * 0.7, z = p.z - cos * 0.7;
    for (const v of this.traffic.vehicles) {
      const dx = x - v.pose.x, dz = z - v.pose.z;
      if (dx * dx + dz * dz > 90) continue;
      const fx = Math.sin(v.pose.yaw), fz = -Math.cos(v.pose.yaw);
      const along = dx * fx + dz * fz, across = -dx * fz + dz * fx;
      if (Math.abs(along) > v.info.length / 2 + 0.35 || Math.abs(across) > v.info.width / 2 + 0.3) continue;
      if (v.v < 0.3) {
        // Behind the vehicle, unless its front is much closer.
        const way = along > v.info.length * 0.22 ? 1 : -1;
        p.x += fx * way * 1.1 * dt;
        p.z += fz * way * 1.1 * dt;
        p.walked += 1.1 * dt;
      }
      return true;
    }
    return false;
  }

  private start(p: Person): void {
    if (p.crossing) {
      p.crossing.waiting--;
      p.crossing.walking++;
    }
    p.mode = 'cross';
    const at = clamp(p.at, 0, this.ways.lengthOf(p.edge));
    const far = -p.side as 1 | -1;
    p.path.length = 0;
    p.path.push(p.x, p.z, at);
    this.kerbPoint(p.edge, far, at, p.path);
    p.corner = p.part = 0;
  }

  private giveUp(p: Person): void {
    if (p.crossing) this.release(p);
    this.count(p);
    p.mode = 'walk';
    p.crossSoon = false;
    p.kerb = null;
    p.dir = -p.dir as 1 | -1;
    this.plan(p);
  }

  // ---------------------------------------------------------------- moods

  private mood(p: Person, dt: number): void {
    p.patience = Math.max(0, p.patience - dt);
    p.gaze = Math.max(0, p.gaze - dt);
    p.splat = Math.max(0, p.splat - dt / 90);
    p.hop = Math.max(0, p.hop - dt * 1.1);
    if (p.act) {
      p.actLeft -= dt;
      if (p.actLeft <= 0) p.act = null;
    }
    if (!p.act && p.script.length) {
      const s = p.script.shift()!;
      p.act = s.arms;
      p.actLeft = s.for;
      if (s.say) this.onSay?.(p, s.say);
    }
    if (p.food) {
      p.foodLeft -= dt;
      if (p.foodLeft <= 0) {
        p.food = null;
        p.habit = 'free';
      }
    }
    const { gull } = this;
    // People look up when the gull comes close, more so when it is famous.
    const reach = LOOKS_AT_GULL + this.alarm * 3;
    const dx = gull.x - p.x, dz = gull.z - p.z, low = gull.y - p.y < 14;
    if (dx * dx + dz * dz < reach * reach && low && p.gaze <= 0 && this.rng.chance(dt * (0.3 + 0.25 * this.alarm))) p.gaze = 1.5 + p.seed * 2.5;
    if (p.gaze > 0 && p.gazeX !== Infinity) {
      p.gazeX = gull.x;
      p.gazeZ = gull.z;
    }
    if (p.food && !p.busy && low && this.alarm >= 2 && dx * dx + dz * dz < 15 * 15 && p.brave < 0.12 + this.alarm * 0.14) {
      p.act = 'guard';
      p.actLeft = 2.5;
    }
  }

  /** Calls "visit" for everybody near a point. */
  around(x: number, z: number, radius: number, visit: (p: Person, distance: number) => void): void {
    for (const p of this.people) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < radius && !p.leaving) visit(p, d);
    }
  }

  /** Food falls on the ground, where a gull can take it. */
  drop(food: Food, x: number, y: number, z: number): Scrap {
    const s: Scrap = { id: this.foods++, food, x, y, z, left: 45, eaten: false };
    this.scraps.push(s);
    if (this.scraps.length > 12) this.scraps.shift();
    return s;
  }

  /** Walks straight to a point. Returns false for people who cannot. */
  chase(p: Person, x: number, z: number): boolean {
    if (p.stance !== 'stand' || p.cart || p.mode === 'cross' || p.mode === 'wait' || p.mode === 'go') return false;
    // On a bridge or a pier the straight way ends in the water.
    if (p.edge >= 0 && !p.slot && Math.abs(p.y - this.footing.height(-1, 0, p.x, p.z, p.y)) > 0.5) return false;
    if (p.mode !== 'chase') p.before = p.mode;
    p.mode = 'chase';
    p.path.length = 0;
    p.path.push(p.x, p.z, -1, x, z, -1);
    p.corner = p.part = 0;
    return true;
  }

  /** Back to what the person did before the chase. */
  calm(p: Person): void {
    if (p.mode !== 'chase') return;
    p.path.length = p.idle = 0;
    if (p.before === 'follow' && p.leader) p.mode = 'follow';
    else if (p.slot && this.open(p, p.slot.x, p.slot.z)) {
      p.path.push(p.x, p.z, -1, p.slot.x, p.slot.z, -1);
      p.corner = p.part = 0;
      p.mode = 'go';
    } else {
      this.free(p);
      this.rejoin(p);
    }
  }

  /** Goes back to the nearest way that has no wall before it. */
  private rejoin(p: Person): void {
    p.mode = 'walk';
    p.stance = 'stand';
    const n = this.ways.nearest(p.x, p.z, 20);
    const at = n && this.ways.spot(n.edge, n.side, p.lane, n.at);
    if (!n || !at || Number.isNaN(at.x) || !this.open(p, at.x, at.z) || this.apart(p, n.edge, n.at, at)) {
      p.path.length = 0;
      p.path.push(p.x, p.z, p.at);
      p.next = p.kerb = null;
      this.leave(p);
      return;
    }
    p.edge = n.edge;
    p.side = n.side;
    p.at = n.at;
    this.plan(p);
  }

  /** True when nothing stands between a person and a point. A road does not stop the warden, but he looks before he steps out. */
  private isOpen(p: Person, to: { x: number; z: number }): boolean {
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
    if (d > HUNT) return false;
    for (let s = 1; s < d - 1; s += 1.2) if (!this.footing.free(p.x + (dx / d) * s, p.z + (dz / d) * s)) return false;
    return this.open(p, p.x + dx * (1 - 1 / d), p.z + dz * (1 - 1 / d));
  }

  /** The warden follows the gull over open ground, and goes back to the streets when it is far away. */
  private hunt(p: Person): void {
    const g = p.goal!;
    const d = Math.hypot(g.x - p.x, g.z - p.z);
    if (d > HUNT + 5 || (d > 1.2 && !this.footing.free(p.x + ((g.x - p.x) / d) * 0.9, p.z + ((g.z - p.z) / d) * 0.9))) {
      this.calm(p);
      return;
    }
    const n = p.path.length;
    p.path[n - 3] = g.x;
    p.path[n - 2] = g.z;
    if (d < 1.2) p.v *= 0.8;
  }

  /** The council sends somebody in a yellow jacket. Comes from a street some way off. */
  warden(x: number, z: number): Person | null {
    const { ways } = this;
    const goal = { x, z }, { roads } = ways;
    let sample = -1, best = Infinity;
    ways.around(x, z, 75, (i, d) => {
      const e = ways.sampleEdge[i]!, at = ways.sampleAt[i]!;
      // The way on foot counts: the next street can be close by and still be a long walk.
      const walk = Math.min(this.toGoal(goal, roads.a[e]!) + at, this.toGoal(goal, roads.b[e]!) + ways.lengthOf(e) - at);
      const miss = Math.abs(walk - 55) + (d < 25 ? 60 : 0);
      if (miss < best && this.footing.firm(e) && (ways.isFoot(e) || ways.hasSide(e, 1))) {
        best = miss;
        sample = i;
      }
    });
    if (sample < 0) return null;
    const p = this.create({ body: 'warden', upper: 0x2c3a4a, lower: 0x23272c, tone: 0.1, scale: 1.02, voice: 9 }, 1.5);
    p.edge = ways.sampleEdge[sample]!;
    p.side = ways.hasSide(p.edge, 1) ? 1 : -1;
    p.at = ways.sampleAt[sample]!;
    const spot = ways.spot(p.edge, p.side, p.lane, p.at);
    p.x = p.lastX = spot.x;
    p.z = p.lastZ = spot.z;
    p.y = p.lastY = this.footing.height(p.edge, p.at, p.x, p.z, 1e3);
    if (Number.isNaN(p.x) || !this.stands(p)) {
      this.remove(this.people.length - 1);
      return null;
    }
    p.shown = 0;
    p.held = 'umbrella';
    p.habit = 'umbrella';
    p.goal = goal;
    p.dir = this.toGoal(goal, roads.a[p.edge]!) + p.at < this.toGoal(goal, roads.b[p.edge]!) + ways.lengthOf(p.edge) - p.at ? -1 : 1;
    this.plan(p);
    return p;
  }

  /** Changes what somebody who stays does, now and then. */
  chat(dt: number): void {
    const { rng } = this;
    if (!this.people.length || !rng.chance(dt * this.people.length * 0.03)) return;
    const p = rng.pick(this.people);
    // The weather has changed: umbrellas open and close.
    const rain = this.c?.rain ?? 0;
    if (p.umbrella && rain < 0.1 && p.look.body !== 'warden') {
      p.umbrella = false;
      p.held = null;
      p.habit = 'free';
    } else if (!p.umbrella && rain > 0.25 && !p.held && !p.food && !p.cart && !p.dog && !p.slot && p.stance === 'stand' && p.mode === 'walk' && !isChild(p.look.body) && (this.c?.wind ?? 0) < 13 && p.seed > 0.4) {
      p.umbrella = true;
      p.held = 'umbrella';
      p.habit = 'umbrella';
    }
    if (p.mode !== 'stay' || p.busy || p.food || p.umbrella || !p.slot) return;
    const arms: Arms = rng.pick(p.slot.arms);
    if (p.held === 'rod') return;
    p.habit = arms;
    this.holdFor(p);
  }

  /** A bus opens its doors at a stop: some people get on, some get off. */
  bus(v: Vehicle, place: number): void {
    const s = this.spots.open.get(place);
    // The front door is on the left, a little behind the bumper.
    const f = v.info.length / 2 - 1.1, w = v.info.width / 2 + 0.5;
    const sin = Math.sin(v.pose.yaw), cos = Math.cos(v.pose.yaw);
    const x = v.pose.x + sin * f - cos * w, z = v.pose.z - cos * f - sin * w;
    if (s) {
      for (const slot of s.slots) {
        const p = slot.person;
        if (!p || p.mode !== 'stay' || p.busy || !this.rng.chance(0.7) || !this.open(p, x, z)) continue;
        this.free(p);
        p.stance = 'stand';
        p.mode = 'go';
        p.path.length = 0;
        p.path.push(p.x, p.z, -1, x, z, -1);
        p.corner = p.part = 0;
        p.boards = true;
      }
      s.want = 0;
    }
    const n = this.ways.nearest(x, z, 14);
    if (!n || !this.c || !this.ways.hasSide(n.edge, n.side)) return;
    const way = this.ways.spot(n.edge, n.side, 0.5, n.at), door = { x, y: this.footing.height(-1, 0, x, z, 1e3), z };
    if (Number.isNaN(way.x) || !this.stands(door) || !this.open(door, way.x, way.z)) return;
    const off = Math.round(this.rng.next() * 2.4 * ramp(0, 0.4, this.levels[4]!));
    for (let k = 0; k < off; k++) {
      const p = this.create(dress(this.rng, taste(this.c, x, z)), this.rng.range(1.1, 1.5));
      p.x = p.lastX = x - sin * k * 0.5;
      p.z = p.lastZ = z + cos * k * 0.5;
      p.y = p.lastY = door.y;
      p.yaw = p.lastYaw = v.pose.yaw - Math.PI / 2;
      p.shown = 0;
      p.edge = n.edge;
      p.side = n.side;
      p.at = n.at;
      p.dir = this.rng.chance(0.5) ? 1 : -1;
      this.plan(p);
    }
  }

  /** Tables, chairs and towels of the open spots. */
  things(visit: (t: Thing, key: number) => void): void {
    for (const s of this.spots.open.values()) if (s.things.length && (s.want > 0 || s.have > 0)) for (let k = 0; k < s.things.length; k++) visit(s.things[k]!, this.part.first * 8 + s.key * 8 + k);
  }

  get rain(): number {
    return this.c?.rain ?? 0;
  }
  random(): number {
    return this.rng.next();
  }
  newFoodId(): number {
    return this.foods++;
  }
}

const roadLine: number[] = [];
