/**
 * Life on the shores of Hayling Island: seals, porpoises, dolphins, the birds of the mud, and windsurfers. This folder is loaded with the
 * island and not before. The rules are in almanac.ts (when), seals.ts, cetaceans.ts, waders.ts and boards.ts (how), without any drawing.
 *
 * For the screen and the sound:
 *   shore.seen     what the player can see now, the nearest first. Renewed twice a second. Do not keep it.
 *   shore.ride     the ride on a windsurf board that goes on now, or null.
 *   shore.sources  the boards on the water as sources of sound, like the boats of the city.
 */
import { Group, Vector3 } from 'three';
import { toHayling } from '../../core/areas';
import type { GameContext, SoundSource, SurfaceHit } from '../../core/contracts';
import { waterTime, waveHeight } from '../../world';
import { shadowDecals, type Decals } from '../draw/decals';
import { rippleDecals, Wakes } from '../draw/wake';
import { calm, dayOf, hoursFromLow, nextLowWater } from './almanac';
import { Boards, FAR, AREA, type Surfer } from './boards';
import { Cast } from './cast';
import { Whales } from './cetaceans';
import { drawPods, drawSeals, drawWaders } from './draw-animals';
import { drawSurfer, drawWake, HEAD } from './draw-boards';
import { SealGroup, type Gull, type Sea } from './seals';
import { Waders, type Beach } from './waders';

export type SeenKind = 'harbour seal' | 'grey seal' | 'harbour porpoise' | 'bottlenose dolphin' | 'brent goose' | 'curlew' | 'oystercatcher' | 'common tern' | 'windsurfer';
export interface Seen {
  kind: SeenKind;
  /** How many of them are near this place. */
  number: number;
  /** The nearest one. */
  x: number;
  z: number;
  distance: number;
}
export interface BoardRide {
  readonly board: Surfer;
  seconds: number;
  /** Metres on the water, and the best speed in m/s. */
  metres: number;
  fastest: number;
  gybes: number;
}

/** Farther from the island than this nothing runs here, metres. */
const SLEEP = 1500;
/** Seals live and are drawn this near. */
const SEALS_LIVE = 750;
const MOST_RINGS = 40, MOST_DROPS = 60;
/** Seconds until the sailor sees his guest, and between two things that he says. */
const NOTICE = 2.5, QUIET = 17;
const HELLO = ["Oi! There's a gull on my board!", 'Hello! Have you got a ticket?', 'No wetsuit? You are harder than I am.', 'Hello, captain! You have the best seat.'] as const;
const CHAT = ['Hold on tight, feathers!', 'You could flap a bit. It would help.', 'Lean out! No? Just me, then.', 'My friends will never believe this.', 'Mind your tail. It gets wet back there.', 'If I fall in, it was your fault.'] as const;
const TURN = ['Gybing! Mind your beak!', 'Round we go! Duck! Well, gull.', 'Other way now. Stay there!'] as const;
const FAST = ['Yes! Look at us go!', 'Faster than the ferry!'] as const;
const BYE = ['Same time tomorrow?', 'Well, that was odd.'] as const;

interface Ring { x: number; z: number; t: number; size: number }
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number; size: number }

export class Shore {
  readonly group = new Group();
  readonly seals: readonly SealGroup[];
  readonly whales: Whales;
  readonly waders: Waders;
  readonly boards: Boards;
  readonly seen: Seen[] = [];
  ride: BoardRide | null = null;
  readonly sources: SoundSource[] = [];
  /** Milliseconds of the last frame: for the measurements. */
  cost = 0;

  private readonly beach: Beach;
  private readonly rings: Ring[] = [];
  private readonly drops: Drop[] = [];
  private readonly ripples: Decals;
  private readonly wakes: Wakes;
  private readonly shadows = shadowDecals(130);
  private cast: Cast | null = null;
  private work: Generator<void, Cast> | null = null;
  private readonly gull: Gull = { x: 0, y: 0, z: 0, speed: 0, sits: false };
  private readonly watcher = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, above: 0, sits: false };
  private readonly season = { daylight: 1, hours: 12, month: 6, windX: 0, windZ: 0, tide: 0, rain: 0 };
  private readonly moon = { month: 0, day: 0, hours: 0 as number | null };
  private readonly clock = { day: 0, month: 0, weekday: 0, hours: 12 };
  private readonly hit: SurfaceHit = { y: 0, kind: 'boat' };
  private readonly look = new Vector3();
  private readonly said = new Vector3();
  private talker: Surfer | null = null;
  private quiet = 0;
  private words = 0;
  private lastTurn = false;
  private lowAt = NaN;
  private low = 0;
  private nextSeen = 0;
  private spray = 0;
  private time = 0;
  private awake = false;
  private readonly off: () => void;

  constructor(private readonly ctx: GameContext) {
    const { world, options } = ctx;
    this.group.name = 'shore';
    this.group.visible = false;
    const sea: Sea = {
      groundHeight: (x, z) => world.groundHeight(x, z), isWater: (x, z) => world.isWater(x, z),
      tide: () => ctx.env.tide, wave: (x, z) => waveHeight(x, z, waterTime()),
    };
    this.beach = {
      ...sea, groundType: (x, z) => world.groundType(x, z),
      free: (x, z) => {
        const s = world.surface(x, z);
        return s.kind === 'ground' && s.y < world.groundHeight(x, z) + 0.3;
      },
    };
    const splash = (x: number, z: number, size: number) => this.splash(x, z, size);
    this.seals = (['langstone', 'chichester'] as const).map((site) => new SealGroup(site, sea, options.seed));
    this.whales = new Whales(sea, options.seed);
    this.waders = new Waders(this.beach, options.seed);
    this.boards = new Boards(sea, options.seed);
    for (const o of [...this.seals, this.whales, this.waders, this.boards]) o.onSplash = splash;
    this.boards.onGybe = (s) => {
      if (this.ride?.board !== s) return;
      this.ride.gybes++;
      this.lastTurn = true;
    };
    this.ripples = rippleDecals(MOST_RINGS);
    this.wakes = new Wakes(3);
    this.group.add(this.shadows.mesh, this.ripples.mesh, this.wakes.mesh);
    this.off = ctx.events.on('player:squawk', ({ at }) => {
      this.waders.scare(at.x, at.z, 18);
      for (const g of this.seals) g.call(at.x, at.z);
    });
  }

  dispose(): void {
    this.off();
  }

  /** After a jump to another place. */
  clear(): void {
    for (const g of this.seals) g.clear();
    this.whales.clear();
    this.waders.clear();
    if (!this.ride) this.boards.clear();
    this.rings.length = this.drops.length = 0;
  }

  /** The next low water, as a time in milliseconds: seals lie on the mud from two hours before it. */
  get nextLow(): number {
    return nextLowWater(this.ctx.env.now.getTime());
  }

  private splash(x: number, z: number, size: number): void {
    const p = this.ctx.player.position, far = Math.hypot(x - p.x, z - p.z);
    if (far > 420) return;
    if (this.rings.length >= MOST_RINGS) this.rings.shift();
    this.rings.push({ x, z, t: 0, size });
    if (size < 0.4 || far > 200) return;
    const y = this.ctx.env.tide + waveHeight(x, z, waterTime()), n = size > 1.2 ? 14 : size > 0.7 ? 7 : 4;
    for (let i = 0; i < n && this.drops.length < MOST_DROPS; i++) {
      const a = i * 2.4 + x, v = (0.4 + ((i * 7) % 5) * 0.2) * Math.max(0.7, size);
      this.drops.push({ x, y, z, vx: Math.cos(a) * v, vy: (1.2 + ((i * 3) % 4) * 0.45) * Math.max(0.7, size ** 0.7), vz: Math.sin(a) * v, left: 1.1, size: 0.9 });
    }
    if (size >= 0.9 && far < 90) this.ctx.audio.play('splash', new Vector3(x, y, z), Math.min(1, size * 0.5));
  }

  /** "share": 0 to 1, how much the computer can draw. */
  update(dt: number, share: number): void {
    const { ctx, group } = this, { player, env } = ctx, p = player.position, away = toHayling(p.x, p.z);
    if (away > SLEEP) {
      if (this.awake) this.clear();
      this.awake = group.visible = false;
      this.seen.length = 0;
      return;
    }
    this.awake = true;
    const start = performance.now();
    // One model in each frame, so nobody sees the work.
    if (!this.cast) {
      const step = (this.work ??= Cast.make()).next();
      if (!step.done) return;
      this.cast = step.value;
      group.add(this.cast.batch.mesh);
    }
    this.time += dt;
    const { gull, watcher: w, season: s, clock: c, moon } = this, sits = player.mode === 'perched' || player.mode === 'riding' || player.mode === 'floating';
    w.x = gull.x = p.x;
    w.y = gull.y = p.y;
    w.z = gull.z = p.z;
    w.vx = player.velocity.x;
    w.vy = player.velocity.y;
    w.vz = player.velocity.z;
    w.speed = gull.speed = Math.hypot(w.vx, w.vz);
    w.above = player.clearance;
    w.sits = gull.sits = sits;
    const ms = env.now.getTime();
    s.daylight = env.daylight;
    s.hours = c.hours = env.hours;
    s.month = c.month = moon.month = env.now.getMonth();
    s.windX = env.wind.x;
    s.windZ = env.wind.z;
    s.tide = env.tide;
    s.rain = env.rain;
    c.weekday = env.weekday;
    c.day = moon.day = dayOf(env.now, env.hours);
    if (!(Math.abs(ms - this.lowAt) < 20_000)) {
      this.lowAt = ms;
      this.low = hoursFromLow(ms);
    }
    moon.hours = env.source.tide === 'override' ? null : this.low;

    const sealsNear = this.seals.map((g) => Math.hypot(g.place.x - p.x, g.place.z - p.z) < SEALS_LIVE);
    if (dt > 0) {
      for (const [i, g] of this.seals.entries()) if (sealsNear[i]) g.update(dt, gull, moon);
      this.whales.update(dt, ms, calm(env));
      this.waders.update(dt, w, s, share);
      this.guest();
      this.boards.visitor = sits ? null : p;
      this.boards.update(dt, env, c, Math.hypot(Math.max(0, AREA.x0 - p.x, p.x - AREA.x1), Math.max(0, AREA.z0 - p.z, p.z - AREA.z1)));
      this.rides(dt);
    }
    this.draw(dt, sealsNear);
    this.nextSeen -= dt;
    if (this.nextSeen <= 0) {
      this.nextSeen = 0.5;
      this.watch(sealsNear);
    }
    this.cost = performance.now() - start;
  }

  // ---------------------------------------------------------------- the gull on a board

  /** For the surfaces of the city life: the tail of a board at this place. */
  surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null {
    const { mode } = this.ctx.player;
    const s = this.boards.at(x, z, maxY, mode !== 'riding' && mode !== 'perched');
    if (!s) return null;
    this.hit.y = this.boards.deckY;
    this.hit.carrier = s;
    return this.hit;
  }

  private guest(): void {
    const { player } = this.ctx;
    this.boards.rider = player.mode === 'riding' ? this.boards.all.find((s) => s === player.carrier) ?? null : null;
  }

  private rides(dt: number): void {
    const { rider } = this.boards, { ride } = this;
    this.quiet -= dt;
    if (ride && ride.board !== rider) {
      if (ride.seconds > 12 && this.quiet < QUIET - 3) this.speak(ride.board, BYE);
      this.ride = null;
      this.talker = null;
    }
    if (!rider) return;
    const r = (this.ride ??= { board: rider, seconds: 0, metres: 0, fastest: 0, gybes: 0 });
    r.seconds += dt;
    r.metres += rider.speed * dt;
    r.fastest = Math.max(r.fastest, rider.speed);
    // The words go along with the sailor.
    if (this.talker) this.head(rider, this.said);
    if (r.seconds < NOTICE) return;
    if (this.talker !== rider) {
      this.talker = rider;
      this.speak(rider, HELLO);
    } else if (this.lastTurn && this.quiet < QUIET - 5) this.speak(rider, TURN);
    else if (this.quiet <= 0) this.speak(rider, rider.speed > 7.5 && this.words % 4 === 1 ? FAST : CHAT);
    this.lastTurn = false;
  }
  private head(s: Surfer, out: Vector3): Vector3 {
    return out.set(s.x + Math.cos(s.yaw) * s.stands * 0.55, s.y + HEAD * (0.15 + 0.85 * s.aboard), s.z + Math.sin(s.yaw) * s.stands * 0.55);
  }
  private speak(s: Surfer, lines: readonly string[]): void {
    this.quiet = QUIET;
    this.ctx.events.emit('speech', { text: lines[(this.words++ + s.plan.seed) % lines.length]!, at: this.head(s, this.said), who: 'person', by: s });
  }

  // ---------------------------------------------------------------- the picture

  private draw(dt: number, sealsNear: readonly boolean[]): void {
    const { ctx, cast, group, rings, drops, ripples, wakes, shadows } = this, { env } = ctx, eye = ctx.camera.position, now = waterTime(), p = ctx.player.position;
    if (!cast) return;
    cast.begin();
    shadows.begin();
    for (const [i, g] of this.seals.entries()) if (sealsNear[i]) drawSeals(cast, shadows, g.all, env.now.getMonth(), eye.x, eye.z, 520);
    drawPods(cast, this.whales.pods);
    drawWaders(cast, shadows, this.waders);
    shadows.end();
    wakes.begin();
    this.sources.length = 0;
    for (const s of this.boards.all) {
      const far = Math.hypot(s.x - eye.x, s.z - eye.z);
      if (far > FAR) continue;
      const flat = Math.hypot(s.x - p.x, s.z - p.z), looks = this.ride?.board === s && this.ride.seconds > NOTICE - 0.8 && Math.sin(this.time * 0.45) > -0.35;
      drawSurfer(cast, s, env.tide + waveHeight(s.x, s.z, now), looks ? Math.atan2(p.x - s.x, s.z - p.z) : null, s.clock);
      drawWake(wakes, s, env.tide, now, far);
      if (s.speed > 0.5) this.sources.push({ id: -7000 - s.id, kind: 'yacht', pose: s, v: s.speed });
      if (s.speed > 5.5 && flat < 120) this.wet(s, dt);
    }
    wakes.end();
    ripples.begin();
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]!;
      r.t += dt / (1.1 + r.size * 0.7);
      if (r.t >= 1) rings.splice(i, 1);
      else ripples.add(r.x, env.tide + waveHeight(r.x, r.z, now), r.z, 0, 0.5 + r.size * 1.3, 0.5 + r.size * 1.3, r.t, Math.min(1, 0.5 + r.size * 0.5));
    }
    ripples.end();
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]!;
      d.vy -= 9.81 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.left -= dt;
      if (d.left <= 0 || d.y < env.tide - 0.5) drops.splice(i, 1);
      else cast.show('drop', d.x, d.y, d.z, i, 0, 0, d.size, 0xffffff, 1);
    }
    cast.end();
    group.visible = cast.count > 0 || rings.length > 0;
  }

  /** Spray from the edge of a fast board, on the side of the sailor. */
  private wet(s: Surfer, dt: number): void {
    this.spray += dt * (s.speed - 4) * 5;
    while (this.spray > 1) {
      this.spray--;
      if (this.drops.length >= MOST_DROPS) continue;
      const k = Math.random(), sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), out = s.stands > 0 ? 1 : -1, z = 0.1 + k * 0.5, x = out * 0.33, v = 0.8 + Math.random() * 1.3;
      this.drops.push({
        x: s.x + cos * x - sin * z, y: s.y + 0.04, z: s.z + sin * x + cos * z,
        vx: sin * s.speed * 0.55 + cos * out * v, vy: 0.9 + Math.random() * 1.3, vz: -cos * s.speed * 0.55 + sin * out * v, left: 0.6, size: 0.3 + k * 0.25,
      });
    }
  }

  // ---------------------------------------------------------------- what the player sees

  private watch(sealsNear: readonly boolean[]): void {
    const { seen, ctx, look } = this, { camera } = ctx, eye = camera.position, light = ctx.env.daylight > 0.12;
    seen.length = 0;
    if (!light) return;
    camera.getWorldDirection(look);
    const flat = Math.hypot(look.x, look.z) || 1;
    const note = (kind: SeenKind, x: number, z: number, reach: number): void => {
      const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
      // In the picture, and large enough there.
      if (d > reach || (d > 6 && (dx * look.x + dz * look.z) / (d * flat) < 0.72)) return;
      const old = seen.find((o) => o.kind === kind);
      if (!old) seen.push({ kind, number: 1, x, z, distance: d });
      else {
        old.number++;
        if (d < old.distance) Object.assign(old, { x, z, distance: d });
      }
    };
    for (const [i, g] of this.seals.entries()) if (sealsNear[i]) for (const s of g.all) if (s.shown > 0.5 && s.mode !== 'under') note(s.kind === 'grey' ? 'grey seal' : 'harbour seal', s.x, s.z, 160);
    for (const pod of this.whales.pods) for (const o of pod.whales) if (o.up) note(pod.visit.kind === 'porpoise' ? 'harbour porpoise' : 'bottlenose dolphin', o.x, o.z, 220);
    for (const g of this.waders.groups) for (const b of g.birds) note(g.kind === 'goose' ? 'brent goose' : g.kind, b.x, b.z, 75);
    for (const t of this.waders.terns) note('common tern', t.x, t.z, 75);
    for (const s of this.boards.all) if (s.shown > 0.5) note('windsurfer', s.x, s.z, 400);
    seen.sort((a, b) => a.distance - b.distance);
  }
}
export { PLACES as SEAL_PLACES, SEAL_DISTANCE } from './seals';
