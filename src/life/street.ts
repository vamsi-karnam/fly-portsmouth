/**
 * What the gull does to the city, and what the city does to the gull: stolen food, cries, droppings, rides on roofs,
 * people who shoo or take pictures, and the "Most Wanted Gull" level with the warden. The people and the traffic only
 * move; the jokes are here.
 */
import { Vector3 } from 'three';
import { PLACE } from '../core/city';
import type { Carrier, GameContext, LineGroup } from '../core/contracts';
import { hash2 } from '../core/rng';
import type { BoatView } from './draw/boats';
import type { Crowd, FoodTarget } from './draw/crowd';
import type { Decals } from './draw/decals';
import type { Fleet, View } from './draw/fleet';
import { onShore } from './sim/part';
import type { People } from './sim/people';
import { isChild, VOICE, type Person } from './sim/person';
import type { Vehicle } from './sim/traffic';

/** Heat at which each level of "Most Wanted Gull" starts. */
const LEVELS = [7, 20, 38, 58, 80] as const;
/** Seconds without a new crime until the heat falls, and how fast it falls. */
const CALM_AFTER = 14, COOLING = 0.62;
const MOST_SPLATS = 40;
/** Seconds until a dropping is washed away. */
const SPLAT_LIFE = 150;
const DRIVERS = [VOICE.docker, VOICE.lad, VOICE.mum, VOICE.trader, VOICE.docker, VOICE.nan, VOICE.trader, VOICE.posh] as const;

interface Splat {
  x: number; y: number; z: number;
  size: number;
  seed: number;
  left: number;
  /** On a vehicle: x and z are measured in its own frame, y above the road. */
  on: View | null;
}
interface Drop {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
}
/** Somebody who is nearer than this can send the gull away from where they are, metres. */
const ARM = 4.5;

/** Keeps the speech bubble above somebody who moves. */
interface Speaker {
  at: Vector3;
  person: Person | null;
  view: View | null;
  left: number;
}

export type Drama = 'theft' | 'splat' | 'cry' | 'ride';

export class Street {
  heat = 0;
  level = 0;
  /** Seconds since the last crime. */
  quiet = 1e3;
  warden: Person | null = null;
  ride: { view: View; time: number; notice: number; end: number; shouts: number; horn: number; told: boolean } | null = null;
  private readonly splats: Splat[] = [];
  private readonly drops: Drop[] = [];
  private readonly speakers: Speaker[] = [];
  private readonly off: (() => void)[] = [];
  private shooer: Person | null = null;
  private shooFor = 0;
  private shooSaid = false;
  private perched = 0;
  private photoIn = 4;
  private chatIn = 3;
  private snackIn = 0;
  private wardenIn = 0;
  private alone = 0;
  private readonly spot = new Vector3();

  constructor(private readonly ctx: GameContext, private people: People, private readonly crowd: Crowd, private readonly fleet: Fleet, private readonly decals: Decals) {
    const { events } = ctx;
    crowd.onTake = (t) => this.take(t);
    this.listen(people);
    this.off.push(
      events.on('player:squawk', ({ at }) => this.squawk(at)),
      events.on('player:dropping', ({ from, velocity }) => {
        if (this.drops.length < 12) this.drops.push({ x: from.x, y: from.y, z: from.z, vx: velocity.x, vy: velocity.y, vz: velocity.z });
      }),
      events.on('player:dodge', ({ source }) => this.fright(source as Vehicle)),
    );
  }

  dispose(): void {
    for (const f of this.off) f();
  }

  private listen(people: People): void {
    people.onSay = (p, group) => void this.speak(group, p);
  }

  /** The gull has come to another area: from now on its people matter, and the others forget the gull. */
  enter(people: People): void {
    const before = this.people;
    if (people === before) return;
    for (const p of [this.warden, this.shooer]) if (p) {
      p.goal = null;
      before.calm(p);
    }
    this.warden = this.shooer = null;
    before.alarm = 0;
    before.gull.y = 1e4;
    before.gull.sits = false;
    this.people = people;
    this.listen(people);
  }

  /** True when the player has this person in the picture: then a shout has a face. */
  private shown(p: Person): boolean {
    const { x, y, z } = this.spot.set(p.x, p.y + 1.2, p.z).project(this.ctx.camera);
    return Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1;
  }

  // ---------------------------------------------------------------- speech

  /** A person says a line that fits. Returns false when nobody would hear it. */
  speak(group: LineGroup, p: Person): boolean {
    const s = this.speaker(p, null);
    const text = this.ctx.audio.say(group, s.at, p.look.voice);
    if (!text) {
      s.left = 0;
      return false;
    }
    this.ctx.events.emit('speech', { text, at: s.at, who: 'person', by: p });
    return true;
  }

  private shout(view: View): void {
    const s = this.speaker(null, view);
    const bus = view.kind === 'bus';
    const text = this.ctx.audio.say('driver', s.at, bus ? VOICE.busdriver : DRIVERS[(view.vehicle?.driver ?? view.id) % DRIVERS.length]!);
    if (text) this.ctx.events.emit('speech', { text, at: s.at, who: 'driver', by: view.vehicle ?? view });
    else s.left = 0;
  }

  private speaker(person: Person | null, view: View | null): Speaker {
    let s = this.speakers.find((o) => o.left <= 0);
    if (!s) this.speakers.push((s = { at: new Vector3(), person: null, view: null, left: 0 }));
    s.person = person;
    s.view = view;
    s.left = 7;
    // A new vector: the bubble of the last speaker may still use the old one.
    s.at = new Vector3();
    this.follow(s);
    return s;
  }

  private follow(s: Speaker): void {
    if (s.person) {
      const p = s.person, seated = p.stance === 'stand' ? 0 : p.stance === 'lie' || p.stance === 'floor' ? -0.9 : p.seat - 0.9;
      s.at.set(p.x, p.y + 1.85 * p.look.scale + seated * p.look.scale + 0.1, p.z);
    } else if (s.view) {
      // At the window of the driver, on the right.
      const v = s.view, sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
      s.at.set(v.x + cos * v.half.x + sin * 0.6, v.y + (v.kind === 'bus' || v.kind === 'lorry' ? 2.4 : 1.6), v.z + sin * v.half.x - cos * 0.6);
    }
  }

  // ---------------------------------------------------------------- crimes

  crime(kind: Drama, amount: number): void {
    this.quiet = 0;
    this.heat = Math.min(100, this.heat + amount * (kind === 'cry' && this.heat > 30 ? 0.4 : 1));
  }

  /** The beak has reached some food. */
  private take(t: FoodTarget): boolean {
    const { people } = this;
    if (t.scrap) {
      t.scrap.eaten = true;
      return true;
    }
    const p = t.person!;
    // Somebody who watches the gull and holds on to the food wins sometimes.
    if (p.act === 'guard' && people.random() < 0.18 + this.level * 0.07) {
      p.react({ arms: 'shoo', for: 1.4, say: 'shoo' }, { arms: 'laugh', for: 1.8 });
      return false;
    }
    p.food = null;
    p.habit = 'free';
    p.gaze = 7;
    p.hop = 0.12;
    if (t.food === 'chips' || t.food === 'fish and chips') people.drop(t.food, p.x + Math.sin(p.yaw) * 0.5, p.y, p.z - Math.cos(p.yaw) * 0.5);
    p.react({ arms: 'shock', for: 0.9 }, { arms: 'fist', for: 1.6, say: 'snatched' }, { arms: 'empty', for: 1.8 }, { arms: isChild(p.look.body) ? 'empty' : 'fist', for: 2.6 });
    p.patience = 25;
    let laughs = 0;
    people.around(p.x, p.z, 11, (o, d) => {
      if (o === p || o.busy) return;
      o.gaze = 4;
      const r = people.random();
      if (d < 9 && r < 0.42 && laughs < 5) {
        laughs++;
        o.react({ arms: 'up', for: 0.5 + r }, { arms: 'laugh', for: 2.6 });
      } else if (r < 0.62) o.react({ arms: 'point', for: 2.2 });
      else if (r < 0.75) o.react({ arms: 'photo', for: 3 });
    });
    this.crime('theft', 8);
    return true;
  }

  private squawk(at: Vector3): void {
    const { people } = this;
    let count = 0;
    let dog: Person | null = null;
    people.around(at.x, at.z, 13, (p, d) => {
      if (Math.abs(p.y - at.y) > 13) return;
      if (p.dog) dog = p;
      p.gaze = 3.5;
      if (people.random() > 1.15 - d * 0.05) return;
      count++;
      p.hop = p.stance === 'stand' ? 0.16 : 0;
      if (p.food && people.random() < 0.3) {
        people.drop(p.food, p.x + Math.sin(p.yaw) * 0.45, p.y, p.z - Math.cos(p.yaw) * 0.45);
        p.food = null;
        p.habit = 'free';
        p.react({ arms: 'shock', for: 0.8, say: 'startled' }, { arms: 'empty', for: 2.2 });
      } else p.react({ arms: 'shock', for: 0.65, ...(count < 3 ? { say: 'startled' as const } : {}) });
    });
    if (dog) {
      const p = dog as Person;
      this.ctx.audio.play('dog-bark', new Vector3(p.x, p.y + 0.5, p.z));
    }
    if (!count) return;
    this.ctx.events.emit('life:startled', { at: at.clone(), count });
    this.crime('cry', Math.min(4, 1 + count * 0.6));
  }

  // ---------------------------------------------------------------- droppings

  private fall(dt: number): void {
    const { wind } = this.ctx.env;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      const before = d.y;
      const drag = Math.min(1, dt * 0.45);
      d.vx += (wind.x - d.vx) * drag;
      d.vz += (wind.z - d.vz) * drag;
      d.vy -= 9.81 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (this.lands(d, before)) this.drops.splice(i, 1);
      else this.crowd.show(6e9 + i, 'dropping', d.x, d.y, d.z, 0);
    }
  }

  private lands(d: Drop, before: number): boolean {
    const { ctx, people, fleet } = this;
    const p = this.under(d, before);
    if (p) {
      p.splat = 1;
      p.gaze = 6;
      p.react({ arms: 'shock', for: 0.8 }, { arms: 'empty', for: 1.6, say: 'splat' }, { arms: 'fist', for: 2.6 });
      people.around(p.x, p.z, 9, (o) => void (o !== p && !o.busy && people.random() < 0.6 && o.react({ arms: 'laugh', for: 2.8 })));
      this.emitSplat(d.x, p.y + 1.5, d.z, 'person', 9);
      return true;
    }
    const view = fleet.roofAt(d.x, d.z, before + 0.3);
    if (view && fleet.roofY >= d.y) {
      const dx = d.x - view.x, dz = d.z - view.z, s = Math.sin(view.yaw), c = Math.cos(view.yaw);
      this.splat(dx * c + dz * s, fleet.roofY - view.y, -dx * s + dz * c, 0.24, view);
      this.emitSplat(d.x, fleet.roofY, d.z, 'vehicle', 5);
      if (view.vehicle) {
        this.horn(view);
        this.shout(view);
      }
      return true;
    }
    const hit = ctx.world.surface(d.x, d.z, before + 0.25);
    if (d.y > hit.y) return d.y < -30;
    if (hit.kind === 'water') return true;
    const statue = hit.y > ctx.world.groundHeight(d.x, d.z) + 0.6 && this.isStatue(d.x, d.z, hit.label);
    this.splat(d.x, hit.y, d.z, 0.24 + Math.min(0.14, Math.abs(d.vy) * 0.008), null);
    this.emitSplat(d.x, hit.y, d.z, statue ? 'statue' : 'ground', statue ? 4 : 0.6);
    return true;
  }

  private under(d: Drop, before: number): Person | null {
    let hit: Person | null = null;
    // Wider than the shoulders: to hit a head from a moving gull is difficult enough.
    this.people.around(d.x, d.z, 0.8, (p) => {
      const top = p.y + (p.stance === 'stand' ? 1.8 : 1.3) * p.look.scale;
      if (d.y < top && before > p.y + 0.2) hit = p;
    });
    return hit;
  }

  private isStatue(x: number, z: number, label: string | undefined): boolean {
    if (label && /statue|monument|memorial/i.test(label)) return true;
    const { city, areas } = this.ctx;
    return [city, areas.hayling].some((area) => {
      if (!area) return false;
      const { places } = area;
      for (let i = 0; i < places.count; i++) if (places.type[i] === PLACE.statue && (places.x[i]! - x) ** 2 + (places.z[i]! - z) ** 2 < 9) return true;
      return false;
    });
  }

  private emitSplat(x: number, y: number, z: number, on: 'person' | 'vehicle' | 'statue' | 'ground', heat: number): void {
    this.ctx.events.emit('life:splat', { at: new Vector3(x, y, z), on });
    this.crime('splat', heat);
  }

  private splat(x: number, y: number, z: number, size: number, on: View | null): void {
    if (this.splats.length >= MOST_SPLATS) this.splats.shift();
    this.splats.push({ x, y, z, size, seed: this.people.random(), left: SPLAT_LIFE, on });
  }

  private drawSplats(dt: number): void {
    const { decals, splats } = this;
    decals.begin();
    const rain = 1 + this.ctx.env.rain * 2;
    for (let i = splats.length - 1; i >= 0; i--) {
      const s = splats[i]!;
      s.left -= dt * rain;
      if (s.left <= 0 || s.on?.gone) {
        splats.splice(i, 1);
        continue;
      }
      const a = Math.min(0.95, s.left / 25);
      if (!s.on) decals.add(s.x, s.y, s.z, s.seed * 6, s.size, s.size, s.seed, a);
      else {
        const v = s.on, sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
        decals.add(v.x + cos * s.x - sin * s.z, v.y + s.y + 0.01, v.z + sin * s.x + cos * s.z, v.yaw + s.seed * 6, s.size, s.size, s.seed, a);
      }
    }
    decals.end();
  }

  // ---------------------------------------------------------------- the ride

  private horn(view: View): void {
    this.ctx.events.emit('life:horn', { at: new Vector3(view.x, view.y + 1, view.z), kind: view.kind });
  }

  private riding(dt: number): void {
    const { player, events } = this.ctx;
    const carrier = player.mode === 'riding' ? (player.carrier as View | null) : null;
    const r = this.ride;
    if (r && r.view !== carrier) this.endRide();
    this.cruising(dt);
    if (!carrier || !('vehicle' in carrier) || !carrier.vehicle) return;
    const v = carrier.vehicle;
    if (!this.ride) {
      const slow = carrier.kind === 'bus' || carrier.kind === 'lorry';
      const luck = hash2(v.driver, Math.round(v.rolled));
      const notice = slow ? 7 + luck * 5 : 2 + luck * 3;
      this.ride = { view: carrier, time: 0, notice, end: notice + 10 + luck * 15, shouts: 0, horn: 0, told: false };
      v.held = true;
    }
    const ride = this.ride!;
    ride.time += dt;
    const t = ride.time - ride.notice;
    v.held = true;
    if (t < 0) return;
    // First a shout, then the horn, then again and again.
    if (t > ride.shouts * 6.5) {
      ride.shouts++;
      this.shout(carrier);
    }
    if (t > 1.6 + ride.horn * 5.2) {
      ride.horn++;
      this.horn(carrier);
    }
    // Swings from side to side and dabs the brakes, as far as the street allows it.
    const anger = Math.min(1, t / 9);
    v.swerve = Math.sin(ride.time * 2.5) * 0.3 * anger * Math.min(1, v.v / 4);
    v.force = v.v > 3 && Math.sin(ride.time * 1.35) > 0.86 ? -2.4 - anger * 1.6 : 0;
    if (ride.time < ride.end) return;
    // The last trick: a short hard stop.
    v.force = -6.5;
    if (ride.time > ride.end + 0.45 || v.v < 1) {
      this.horn(carrier);
      player.launch('shaken');
      events.emit('life:ride', { carrier, seconds: ride.time });
      ride.told = true;
      this.crime('ride', 5);
      this.endRide();
    }
  }

  /** Nobody on a boat minds a gull. The trip counts when it ends. */
  private cruising(dt: number): void {
    const { player, events } = this.ctx;
    const boat = player.mode === 'riding' && player.carrier && (player.carrier.kind === 'boat' || player.carrier.kind === 'ferry') ? player.carrier : null;
    const c = this.cruise;
    if (c && c.carrier !== boat) {
      if (c.seconds > 3) events.emit('life:ride', { carrier: c.carrier, seconds: c.seconds });
      this.cruise = null;
    }
    if (!boat) return;
    if (!this.cruise) this.cruise = { carrier: boat, seconds: 0 };
    // A moored boat goes nowhere.
    if ((boat as BoatView).speed > 0.3) this.cruise.seconds += dt;
  }
  private cruise: { carrier: Carrier; seconds: number } | null = null;

  /** The gull jumped away in front of a vehicle: the driver stands on the brake for a moment and then says something. */
  private fright(source: Vehicle): void {
    // A boat is not in this list: it does nothing.
    const view = this.fleet.views.get(source), v = view?.vehicle;
    if (!v || v.held) return;
    if (this.braking) this.braking.v.force = 0;
    this.braking = { v, view, left: 0.8 };
    // A cyclist with a bell needs no words every time.
    if (this.people.random() < (v.info.slim ? 0.35 : 0.7)) this.shout(view);
  }

  private brake(dt: number): void {
    const b = this.braking;
    if (!b) return;
    b.left -= dt;
    const over = b.left <= 0 || b.view.gone;
    if (over) this.braking = null;
    // A ride on this roof has its own use of the pedals.
    if (!b.v.held) b.v.force = over ? 0 : -6;
  }
  private braking: { v: Vehicle; view: View; left: number } | null = null;

  private endRide(): void {
    const r = this.ride;
    if (!r) return;
    const v = r.view.vehicle!;
    v.held = false;
    v.swerve = 0;
    v.force = 0;
    this.ride = null;
    if (r.told) return;
    this.ctx.events.emit('life:ride', { carrier: r.view, seconds: r.time });
    if (r.shouts) this.crime('ride', 3);
  }

  // ---------------------------------------------------------------- shooing

  private shooing(dt: number): void {
    const { player, events } = this.ctx;
    const { people } = this;
    const sits = player.mode === 'perched' || (player.mode === 'riding' && (player.carrier as View | null)?.parked !== null && player.carrier !== null && 'parked' in player.carrier);
    const at = player.position;
    if (!sits) {
      this.perched = 0;
      if (this.shooer) {
        const p = this.shooer;
        this.shooer = null;
        people.calm(p);
        p.react({ arms: 'fist', for: 1.2 });
        p.patience = 14;
      }
      return;
    }
    this.perched += dt;
    this.photoIn -= dt;
    const s = this.shooer;
    if (s) {
      this.shooFor += dt;
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      s.gaze = 1;
      s.act = 'shoo';
      s.actLeft = 0.5;
      if (!this.shooSaid && (d < ARM || this.shown(s))) this.shooSaid = this.speak('shoo', s) || this.shooFor > 2;
      if (s.leaving || d > 14 || (this.shooFor > 7.5 && d > ARM)) {
        // Somebody who cannot come near gives up.
        this.shooer = null;
        s.patience = 14;
        people.calm(s);
      } else if (d < 1.65 || this.shooFor > 7.5) {
        player.launch('shooed');
        this.crime('cry', 1);
      }
      return;
    }
    if (this.perched < 2.2 - this.level * 0.3) return;
    let best: Person | null = null, least = 6.2 + this.level * 0.7;
    people.around(at.x, at.z, least, (p, d) => {
      if (Math.abs(p.y + 1 - at.y) > 2.1 || p.busy || p.patience > 0 || p.jogs || !people.faces(p, at.x, at.z)) return;
      if (p.kind) {
        if (this.photoIn > 0) return;
        this.photoIn = 9;
        p.patience = 20;
        p.gaze = 6;
        // Gull lovers take a picture, and some give a chip away.
        if (p.food === 'chips' && at.y - p.y < 1) {
          const k = Math.max(0, (d - 2.8) / d);
          people.drop('chips', p.x + (at.x - p.x) * k, this.ctx.world.groundHeight(p.x + (at.x - p.x) * k, p.z + (at.z - p.z) * k), p.z + (at.z - p.z) * k);
          p.react({ arms: 'wave', for: 1.6 });
        } else p.react({ arms: 'photo', for: 4 }, { arms: 'laugh', for: 1.5 });
        return;
      }
      if (p.brave < 0.35 - this.level * 0.07 || d >= least || (d > ARM && p.stance !== 'stand')) return;
      least = d;
      best = p;
    });
    if (!best) return;
    const p: Person = best;
    if (this.people.random() > dt * (0.45 + this.level * 0.3)) return;
    // Who does not get up waves for a moment, from close by.
    const comes = people.chase(p, at.x, at.z);
    if (!comes && Math.hypot(p.x - at.x, p.z - at.z) > ARM) return;
    this.shooer = p;
    this.shooFor = comes ? 0 : 5.2;
    this.shooSaid = false;
    events.emit('life:shoo', { at: new Vector3(p.x, p.y + 1, p.z) });
  }

  // ---------------------------------------------------------------- most wanted

  private notoriety(dt: number): void {
    const { player } = this.ctx;
    this.quiet += dt;
    if (this.quiet > CALM_AFTER) this.heat = Math.max(0, this.heat - COOLING * dt);
    let level = 0;
    while (level < 5 && this.heat >= LEVELS[level]! - (this.level > level ? 3 : 0)) level++;
    if (level !== this.level) {
      const up = level > this.level;
      this.level = level;
      this.ctx.events.emit('life:wanted', { level });
      if (up && level >= 3) {
        const near = this.nearest(14, (p) => !isChild(p.look.body) && !p.busy && this.shown(p));
        if (near) this.speak('wanted', near);
      }
    }
    this.people.alarm = this.level;

    // The council sends a gull warden with an umbrella.
    const w = this.warden;
    if (w && (w.leaving || !this.people.people.includes(w))) this.warden = null;
    else if (w && this.level < 3) {
      w.goal = null;
      this.people.calm(w);
      this.warden = null;
    } else if (w) {
      const at = player.position;
      w.goal!.x = at.x;
      w.goal!.z = at.z;
      const d = Math.hypot(w.x - at.x, w.z - at.z);
      w.gaze = d < 40 ? 1 : 0;
      if (d < 9 && at.y - w.y < 6 && !w.busy && (d < ARM || this.shown(w))) w.react({ arms: 'shoo', for: 2.2, say: 'wanted' }, { arms: 'point', for: 1.5 });
      if (d < 2.6 && player.mode === 'perched' && Math.abs(at.y - w.y - 1) < 2) player.launch('shooed');
      this.wardenIn = 12;
    } else if (this.level >= 4 && (this.wardenIn -= dt) <= 0) {
      this.wardenIn = 4;
      this.warden = this.people.warden(player.position.x, player.position.z);
    }
  }

  private nearest(reach: number, fits: (p: Person) => boolean): Person | null {
    let best: Person | null = null, least = reach;
    const { x, y, z } = this.ctx.player.position;
    this.people.around(x, z, reach, (p, flat) => {
      // A gull high above the street hears nobody.
      const d = Math.hypot(flat, y - p.y - 1);
      if (d < least && fits(p)) {
        least = d;
        best = p;
      }
    });
    return best;
  }

  // ---------------------------------------------------------------- small talk and snacks

  private talk(dt: number): void {
    if ((this.chatIn -= dt) > 0) return;
    this.chatIn = 7 + this.people.random() * 9;
    const p = this.nearest(11, (o) => !o.busy && (o.arms === 'talk' || o.held === 'rod' || o.arms === 'photo' || o.look.voice === VOICE.tourist) && this.people.random() < 0.7);
    if (!p) return;
    this.speak(p.held === 'rod' ? 'fisher' : p.look.voice === VOICE.tourist ? 'tourist' : 'chat', p);
  }

  /** By day there is always something to steal somewhere near. */
  private snacks(dt: number): void {
    if ((this.snackIn -= dt) > 0) return;
    this.snackIn = 1.5;
    const { player, env, quality } = this.ctx;
    const { x, z } = player.position;
    const reach = Math.min(150, quality.lifeRadius * 0.5);
    let n = 0;
    for (const t of this.crowd.targets) if (Math.hypot(t.x - x, t.z - z) < reach) n++;
    const want = env.daylight > 0.25 ? 2 : this.people.people.length > 6 ? 1 : 0;
    if (n >= want) {
      this.alone = 0;
      return;
    }
    this.alone += 1.5;
    if (env.daylight < 0.25 && this.alone < 25) return;
    // Somebody finds a snack in the bag.
    let best: Person | null = null, score = Infinity;
    this.people.around(x, z, reach, (p, d) => {
      if (p.food || p.busy || p.umbrella || p.cart || p.dog || p.jogs || p.look.body === 'warden' || p.held === 'rod' || p.held === 'pint' || p.stance === 'lie' || p.slot?.roam || (d < 12 && d > 2)) return;
      const s = Math.abs(d - 30) + (p.stance === 'stand' ? 0 : 6);
      if (s < score) {
        score = s;
        best = p;
      }
    });
    if (!best) return;
    const p: Person = best;
    p.react({ arms: 'empty', for: 1.3 });
    const shore = onShore(p.x, p.z), foods = env.daylight < 0.25 ? (['kebab', 'chips'] as const) : shore ? (['ice cream', 'chips', 'doughnut'] as const) : (['pasty', 'sandwich', 'doughnut', 'chips'] as const);
    this.people.giveFood(p, foods[Math.floor(this.people.random() * foods.length)]!);
  }

  // ---------------------------------------------------------------- one frame

  /** Before the simulation moves. */
  before(dt: number): void {
    const { player } = this.ctx;
    const g = this.people.gull;
    g.x = player.position.x;
    g.y = player.position.y;
    g.z = player.position.z;
    g.sits = player.mode === 'perched';
    if (dt <= 0) return;
    this.riding(dt);
    this.brake(dt);
    this.shooing(dt);
    this.notoriety(dt);
    this.talk(dt);
    this.snacks(dt);
  }

  /** After everything has moved, while the crowd is open for this frame. */
  after(dt: number): void {
    this.fall(dt);
    this.drawSplats(dt);
    for (const s of this.speakers) {
      if (s.left <= 0) continue;
      s.left -= dt;
      this.follow(s);
    }
  }
}
