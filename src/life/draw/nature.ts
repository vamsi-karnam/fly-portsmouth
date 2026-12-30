/** Draws fish and wild birds with the batch of the crowd, and offers the fish to the gull. */
import { Group, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { GROUND } from '../../core/city';
import type { GameContext, SnatchTarget } from '../../core/contracts';
import { waterTime, waveHeight, type World } from '../../world';
import type { Boats } from '../sim/boats';
import type { People } from '../sim/people';
import { Shoals, type Fish, type FishKind } from '../sim/shoals';
import { Wildlife, type Critter, type Species } from '../sim/wildlife';
import type { Crowd } from './crowd';
import type { Decals } from './decals';
import { fish, plainGeometry, plainMaterial, type Thing } from './thing-shapes';
import { rippleDecals } from './wake';

const STAND: Record<Species, Thing> = { pigeon: 'pigeonStand', gull: 'gullStand', goose: 'goose', swan: 'swan', cormorant: 'cormorant' };
const FLY: Record<Species, Thing> = { pigeon: 'pigeonFly', gull: 'gullFly', goose: 'gooseFly', swan: 'swan', cormorant: 'cormorant' };
/** How far the body tips when a bird eats from the ground. */
const TIP: Record<Species, number> = { pigeon: 0.85, gull: 0.5, goose: 0.5, swan: 0, cormorant: 0 };
/** How deep a swimming bird lies in the water, metres. */
const DRAUGHT: Record<Species, number> = { pigeon: 0, gull: 0.15, goose: 0.24, swan: 0.03, cormorant: 0 };
const MOST_RINGS = 36, MOST_DROPS = 42;
/** Old mooring posts in shallow water, where cormorants dry their wings. The number is the height of the top. */
const POSTS: readonly (readonly [x: number, z: number, top: number])[] = [
  [-98, -168, 2.7], [-94, -149, 2.5], [-84, -128, 2.8], [-78, 676, 2.7], [-34, 702, 2.9], [2, 722, 2.6], [5255, -255, 2.8], [5322, -215, 2.6], [5270, -158, 2.9], [-20, -2420, 2.7], [420, -2700, 2.8],
];

const meshes = new Map<FishKind, BufferGeometry>();

export class FishTarget implements SnatchTarget {
  readonly kind = 'fish' as const;
  readonly id: number;
  readonly label: string;
  constructor(readonly fish: Fish, private readonly take: (f: Fish) => void) {
    this.id = fish.id;
    this.label = fish.kind;
  }
  get x(): number {
    return this.fish.x;
  }
  get z(): number {
    return this.fish.z;
  }
  position(out: Vector3): boolean {
    const f = this.fish;
    if (f.gone || f.left < 0.25) return false;
    out.set(f.x, f.y, f.z);
    return true;
  }
  grab(): boolean {
    if (this.fish.gone) return false;
    this.take(this.fish);
    return true;
  }
  carryMesh(): Object3D {
    const { kind } = this.fish;
    let g = meshes.get(kind);
    if (!g) meshes.set(kind, (g = plainGeometry(fish(kind))));
    const mesh = new Mesh(g, plainMaterial);
    mesh.name = kind;
    return mesh;
  }
}

interface Ripple { x: number; z: number; t: number; size: number }
interface Splash { x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number }
interface Sailing { readonly pose: { x: number; y: number; z: number; yaw: number } }
const NOBODY: readonly Sailing[] = [];

export class Nature {
  readonly group = new Group();
  readonly shoals: Shoals;
  readonly wild: Wildlife;
  readonly targets: FishTarget[] = [];
  private readonly ripples: Decals;
  private readonly rings: Ripple[] = [];
  private readonly drops: Splash[] = [];
  private readonly near: Sailing[] = [];
  private readonly bird = { x: 0, y: 0, z: 0, yaw: 0, roll: 0 };
  private readonly watcher = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, above: 0, sits: false };
  private readonly season = { daylight: 1, hours: 12, month: 6, windX: 0, windZ: 0, tide: 0, rain: 0 };
  private readonly time = { sun: 0, rising: 0, month: 6 };
  private readonly push = new Vector3();
  private readonly off: () => void;

  constructor(private readonly ctx: GameContext, world: World, people: People, private readonly crowd: Crowd, private readonly boats: Boats, free: (x: number, z: number) => boolean) {
    const seat = new Vector3();
    this.shoals = new Shoals({
      depth: (x, z) => (world.isWater(x, z) && world.groundType(x, z) !== GROUND.lake ? world.waterLevel(x, z) - world.groundHeight(x, z) : 0),
      height: (x, z) => ctx.env.tide + waveHeight(x, z, waterTime()),
    }, ctx.options.seed);
    this.shoals.onSplash = (x, z, size) => this.splash(x, z, size);
    this.shoals.onGone = (f) => {
      const i = this.targets.findIndex((t) => t.fish === f);
      if (i >= 0) this.targets.splice(i, 1);
    };
    this.wild = new Wildlife({
      groundHeight: (x, z) => world.groundHeight(x, z), groundType: (x, z) => world.groundType(x, z), waterLevel: (x, z) => world.waterLevel(x, z),
      surface: (x, z, most) => world.surface(x, z, most), free,
      lamp: (x, z, reach, out) => {
        if (!world.nearestPerch(x, z, reach, 60, seat)) return false;
        out.x = seat.x;
        out.y = seat.y;
        out.z = seat.z;
        return true;
      },
    }, ctx.options.seed, POSTS.map(([x, z, y]) => ({ x, y, z })));
    this.wild.company = (x, z, radius, visit) => people.around(x, z, radius, visit);
    this.wild.onStrike = (x, y, z) => {
      ctx.player.impulse(this.push.set(x, y * 0.4 - 0.25, z).multiplyScalar(8.5));
      ctx.audio.play('gull-alarm', new Vector3(ctx.player.position.x, ctx.player.position.y, ctx.player.position.z));
    };
    this.ripples = rippleDecals(MOST_RINGS + 8);
    this.group.add(this.ripples.mesh);
    this.off = ctx.events.on('player:squawk', ({ at }) => this.wild.scare(at.x, at.z, 15));
  }

  dispose(): void {
    this.off();
  }

  clear(): void {
    this.shoals.clear();
    this.wild.clear();
    this.rings.length = this.drops.length = 0;
  }

  private splash(x: number, z: number, size: number): void {
    if (this.rings.length >= MOST_RINGS) this.rings.shift();
    this.rings.push({ x, z, t: 0, size });
    if (size < 0.7) return;
    const y = this.ctx.env.tide + waveHeight(x, z, waterTime());
    for (let i = 0; i < 7 && this.drops.length < MOST_DROPS; i++) {
      const a = i * 0.9 + x, v = 0.5 + ((i * 7) % 5) * 0.16;
      this.drops.push({ x, y, z, vx: Math.cos(a) * v, vy: 1.3 + ((i * 3) % 4) * 0.42, vz: Math.sin(a) * v, left: 0.8 });
    }
  }

  /** Call it while the crowd is open for this frame. "share": 0 to 1, how much the computer can draw. */
  update(dt: number, share: number): void {
    const { ctx, crowd, wild, shoals } = this;
    const { player, env } = ctx, w = this.watcher, s = this.season, t = this.time;
    w.x = player.position.x;
    w.y = player.position.y;
    w.z = player.position.z;
    w.vx = player.velocity.x;
    w.vy = player.velocity.y;
    w.vz = player.velocity.z;
    w.speed = Math.hypot(w.vx, w.vz);
    w.above = player.clearance;
    w.sits = player.mode === 'perched' || player.mode === 'riding' || player.mode === 'floating';
    s.daylight = env.daylight;
    s.hours = env.hours;
    s.month = t.month = env.now.getMonth();
    s.windX = env.wind.x;
    s.windZ = env.wind.z;
    s.tide = env.tide;
    s.rain = env.rain;
    t.sun = env.sunElevation;
    t.rising = env.tideRate;
    if (dt > 0) {
      wild.update(dt, w, s, share, ctx.life.wanted, this.fishers());
      shoals.update(dt, w.x, w.z, player.yaw, Math.max(1, Math.round(3 * share)), w.above < 75, t);
      for (const shoal of shoals.all) for (const f of shoal.fish) if (f.up > 0.5 && !this.targets.some((o) => o.fish === f)) this.targets.push(new FishTarget(f, (o) => shoals.caught(o)));
    }

    for (const f of wild.flocks) for (const c of f.birds) this.critter(c, f.water && !c.air ? DRAUGHT[c.species] : 0, f.water && f.species !== 'swan');
    for (const c of wild.perched) this.critter(c, 0, false);
    for (const r of wild.rings) for (const b of r.birds) this.critter(b.c, 0, false);
    for (const c of wild.drying) {
      this.critter(c, 0, false);
      crowd.show(8.6e9 + c.key, 'post', c.x, c.y, c.z, c.seed);
    }
    if (wild.starlings.shown > 0) {
      const n = Math.round(170 * share), { bird } = this;
      for (let i = 0; i < n * wild.starlings.shown; i++) {
        wild.starling(i, n, bird);
        const id = crowd.show(7.5e9 + i, 'starling', bird.x, bird.y, bird.z, bird.yaw, 0, bird.roll, 1.25);
        const beat = Math.sin(wild.starlings.time * 62 + i * 2.1);
        if (id >= 0) crowd.batch.put(id, 3, beat * 0.7, -beat * 0.3, 0, 0);
      }
    }
    const h = wild.hawk;
    if (h.shown > 0) {
      const id = crowd.show(7.9e9, 'hawk', h.x, h.y, h.z, h.yaw, h.pitch, h.roll, 1.15, 0xffffff, h.shown);
      if (id >= 0) crowd.batch.put(id, 3, h.wing, h.tip, 0, 0);
    }
    this.sea(dt);
  }

  private fishers(): readonly Sailing[] {
    if (!this.boats.moving.length) return NOBODY;
    this.near.length = 0;
    for (const b of this.boats.moving) if (b.kind === 'fishing') this.near.push(b);
    return this.near;
  }

  private critter(c: Critter, sinks: number, bobs: boolean): void {
    if (c.shown <= 0) return;
    const y = c.y - sinks + (bobs && !c.air ? waveHeight(c.x, c.z, waterTime()) : 0);
    const id = this.crowd.show(7e9 + c.key, c.air ? FLY[c.species] : STAND[c.species], c.x, y, c.z, c.yaw, c.air ? c.pitch : -c.peck * TIP[c.species], c.air ? c.roll : 0, 0.92 + c.seed * 0.18, 0xffffff, c.shown);
    if (id >= 0 && c.air) this.crowd.batch.put(id, 3, c.wing, c.tip, 0, 0);
  }

  private sea(dt: number): void {
    const { crowd, ripples, ctx } = this, now = waterTime(), { tide } = ctx.env;
    ripples.begin();
    for (const s of this.shoals.all) {
      // A fish lies along its own x axis, with the head on the left.
      for (const f of s.fish) crowd.show(8e9 + (f.id - 3e9), f.kind, f.x, f.y, f.z, f.yaw + Math.PI / 2, 0, f.tilt, f.scale, 0xffffff);
      ripples.add(s.x, tide + waveHeight(s.x, s.z, now), s.z, 0, s.radius, s.radius, -1, s.shown);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.t += dt / (r.size > 0.7 ? 1.7 : 1.2);
      if (r.t >= 1) {
        this.rings.splice(i, 1);
        continue;
      }
      ripples.add(r.x, tide + waveHeight(r.x, r.z, now), r.z, 0, r.size * 1.35, r.size * 1.35, r.t, r.size > 0.7 ? 1 : 0.7);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.vy -= 9.81 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.left -= dt;
      if (d.left <= 0) this.drops.splice(i, 1);
      else crowd.show(8.5e9 + i, 'splashDrop', d.x, d.y, d.z, i);
    }
    ripples.end();
  }
}
