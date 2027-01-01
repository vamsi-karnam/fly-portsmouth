/**
 * City life: traffic, people, boats, birds and fish around the player. The rules live in sim/ (no rendering, repeatable
 * from a seed), the pictures in draw/. street.ts has the jokes: snatches, shooing, rides, droppings, the wanted level.
 * This class connects everything with the game. Heavy work at the start is cut into slices of a few milliseconds, so the
 * game never waits for it.
 *
 * For the sound:
 *   life.vehicles   live list of the moving vehicles: id, kind (see sim/kinds.ts), pose {x, y, z, yaw}, v (m/s), a (m/s2).
 *                   "pose" moves 30 times a second. A vehicle that leaves is removed from the list, so do not keep it.
 *   life.boats      the same for boats.
 *   life:horn       somebody uses the horn: place and kind. Drivers of blocked roads do it too, not only for the gull.
 *   audio.say(...)  drivers have voice 4 in a bus, else 0, 1, 2, 3, 6 or 9. A person keeps one voice: see VOICE and VOICES in
 *                   sim/person.ts for the figure that belongs to each number.
 *   life.bustle     0 to 1, from the people and the vehicles near the gull.
 */
import { Frustum, Group, Matrix4, Vector3, type Light, type Object3D } from 'three';
import { again } from '../core/again';
import { livesInHayling } from '../core/areas';
import type { CityStore, RoadData } from '../core/city';
import type { EnvironmentState, GameContext, GameSystem, LifeApi, SnatchTarget, SoundId, SoundSource, SurfaceHit } from '../core/contracts';
import type { World } from '../world';
import { roadTopology, type RoadTopology } from '../world/build/markings';
import type { Shore } from './shore';
import { Flotilla, type BoatView } from './draw/boats';
import { Crowd } from './draw/crowd';
import { splatDecals } from './draw/decals';
import type { Batch } from './draw/batch';
import { Fleet, type View } from './draw/fleet';
import { Nature } from './draw/nature';
import { warmLife } from './draw/warm';
import { Boats, wallClock } from './sim/boats';
import type { Conditions } from './sim/demand';
import type { Floor } from './sim/footing';
import type { Crossing, Network } from './sim/network';
import type { Parking } from './sim/parking';
import { onShore, type Part } from './sim/part';
import type { People } from './sim/people';
import { HAYLING_ROUTES, ROUTES } from './sim/routes';
import type { Traffic, Vehicle, Viewer } from './sim/traffic';
import { Street } from './street';
import { Town } from './town';

/** Seconds of one step of the simulation. */
const STEP = 1 / 30;
/** Milliseconds of each frame for work at the start. A slow computer has longer frames, so it gets longer slices. */
const SLICE = 5, LONGEST_SLICE = 10;
/** The same for Hayling Island, while the gull is flying there. */
const ASIDE = 2.5;
/** The numbers of everybody on Hayling Island start here: far above all numbers that a long game gives in Portsmouth. */
const ISLAND_NUMBERS = 50_000_000;
/** Vehicles, and then people, that appear in one frame when the streets are filled. */
const FILL = 6;
const NO_SOURCES: readonly SoundSource[] = [], NOBODY: readonly Vehicle[] = [];

export class Life implements GameSystem, LifeApi {
  readonly name = 'life';
  readonly group = new Group();
  readonly stats = { people: 0, vehicles: 0, boats: 0 };
  readonly surfaces = {
    surfaceAt: (x: number, z: number, maxY: number) => this.surfaceAt(x, z, maxY),
    collide: (at: Vector3, radius: number, normal: Vector3): boolean => {
      const a = this.flotilla?.collide(at, radius, normal) ?? false;
      return (this.fleet?.collide(at, radius, normal) ?? false) || a;
    },
    touches: (x: number, z: number, y: number, room: number): boolean => this.fleet?.touches(x, z, y, room) ?? false,
  };
  bustle = 0;
  get wanted(): number {
    return this.street?.level ?? 0;
  }

  /** Portsmouth, and Hayling Island when the gull has been near it. */
  readonly towns: Town[] = [];
  /** The streets of Portsmouth, with the level crossing. */
  get net(): Network | null {
    return this.towns[0]?.net ?? null;
  }
  get traffic(): Traffic | null {
    return this.towns[0]?.traffic ?? null;
  }
  fleet: Fleet | null = null;
  crowd: Crowd | null = null;
  street: Street | null = null;
  boatsNow: Boats | null = null;
  flotilla: Flotilla | null = null;
  nature: Nature | null = null;
  /** Seals, dolphins, shore birds and windsurfers of Hayling Island. They come with the island. */
  shore: Shore | null = null;
  private island: Town | null = null;
  /** The work that makes the island. */
  private aside: Generator<void> | null = null;
  private peopleOf: readonly People[] = [];
  private parkings: readonly Parking[] = [];
  /** The vehicles of both towns. */
  private readonly moving: Vehicle[] = [];
  private closed: readonly (readonly number[])[] = [];
  private readonly closures = new Map<string, readonly (readonly number[])[]>();
  private work: Generator<void> | null = null;
  private started = false;
  private last = 0;
  /** The shaders are ready, so the first picture does not stop the game. */
  private drawable = false;
  /** Things that are not drawn yet: one more in each frame, because each sends its models to the graphics card. */
  private readonly unseen: Object3D[] = [];
  private cold = true;
  /** Models of the boats, and the answer of the worker. Both are made while the city loads. */
  private hulls: Batch | null = null;
  private topology: RoadTopology | null = null;
  /** The same answer for Hayling Island. */
  private junctions: RoadTopology | null = null;
  private game: GameContext | null = null;
  private beep: Crossing | null = null;
  private rest = 0;
  private readonly centre = new Vector3(Infinity, 0, 0);
  private radius = 0;
  private readonly conditions: Conditions = { hours: 12, weekday: 1, rain: 0, temperature: 15, cloud: 0, wind: 0, daylight: 1 };
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly spot = new Vector3();
  private readonly viewer: Viewer & { eye: Vector3; limit: number };
  /** The same view for people, who are too small to be seen from far away. */
  private readonly close: Viewer;
  private readonly found: SnatchTarget[] = [];
  private readonly hit: SurfaceHit = { y: 0, kind: 'vehicle' };

  constructor() {
    this.group.name = 'life';
    this.group.visible = false;
    const eye = new Vector3();
    const sees = (x: number, z: number, limit: number): boolean => {
      const d = Math.hypot(x - eye.x, z - eye.z);
      if (d > limit) return false;
      return d < 14
        || this.frustum.containsPoint(this.spot.set(x, eye.y > 40 ? 4 : Math.min(eye.y, 6), z))
        || this.frustum.containsPoint(this.spot.set(x, this.ground(x, z) + 1, z));
    };
    this.viewer = { x: 0, z: 0, eye, limit: 200, sees: (x, z) => sees(x, z, this.viewer.limit) };
    this.close = { x: 0, z: 0, sees: (x, z) => sees(x, z, this.viewer.limit * 0.55) };
  }

  private ground: (x: number, z: number) => number = () => 0;

  init(ctx: GameContext): void {
    ctx.scene.add(this.group);
    this.game = ctx;
    if (ctx.options.empty) return;
    this.ground = (x, z) => ctx.world.groundHeight(x, z);
    this.survey(ctx.city.roads, (topology) => (this.topology = topology));
    void this.model(ctx);
    this.work = this.prepare(ctx);
    void ctx.areas.shown.then(() => {
      const city = ctx.areas.hayling!;
      this.survey(city.roads, (topology) => (this.junctions = topology));
      this.aside = this.addHayling(ctx, city);
      void again(() => import('./shore')).then(({ Shore }) => {
        this.shore = new Shore(ctx);
        this.group.add(this.shore.group);
      }, (error: unknown) => console.warn('The wildlife of Hayling Island did not arrive', error));
    });
  }

  /** The junctions of all roads, in a worker. */
  private survey(roads: RoadData, ready: (topology: RoadTopology) => void): void {
    const worker = new Worker(new URL('./topology.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<RoadTopology>) => {
      ready(data);
      worker.terminate();
    };
    worker.onerror = () => {
      ready(roadTopology(roads));
      worker.terminate();
    };
    worker.postMessage(roads);
  }

  /** Builds all models and their shaders beside the loading of the city. */
  private async model(ctx: GameContext): Promise<void> {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 12));
    const apart = async <T>(steps: Generator<void, T>): Promise<T> => {
      for (let until = performance.now() + SLICE; ; ) {
        const r = steps.next();
        if (r.done) return r.value;
        if (performance.now() < until) continue;
        await pause();
        until = performance.now() + SLICE;
      }
    };
    const crowd = await apart(Crowd.make());
    const fleet = await apart(Fleet.make(80));
    this.hulls = await apart(Flotilla.models());
    this.group.add(fleet.group, crowd.batch.mesh, this.hulls.mesh);
    // The lights are a part of every program, and the world brings them.
    const lit = () => {
      let any = false;
      ctx.scene.traverseVisible((o) => void (any ||= (o as Light).isLight === true));
      return any;
    };
    while (!lit()) await pause();
    await warmLife(ctx.renderer, ctx.camera, ctx.scene, this.group, crowd.batch);
    this.crowd = crowd;
    this.fleet = fleet;
  }

  private *prepare(ctx: GameContext): Generator<void> {
    const world = ctx.world as World;
    // The streets on the other side of the harbour mouth are in both files. Hayling Island takes them over when it is there.
    const town = yield* this.settle(ctx, { first: 0, owns: (x, z) => !this.island || !livesInHayling(x, z), beyond: livesInHayling, routes: ROUTES }, ctx.city, this.topology!, world, world.streamer.chunks, 0);
    yield;
    const crowd = this.crowd!, fleet = this.fleet!;
    const boats = new Boats((x, z) => world.groundHeight(x, z) < -2.6 && world.isWater(x, z));
    yield* boats.prepare(wallClock(ctx.env.now, ctx.env.hours));
    const flotilla = new Flotilla(boats, world, ctx.quality.level === 'low' ? 5 : 10, this.hulls!);
    flotilla.onHorn = (v) => this.departs(v);
    this.boatsNow = boats;
    this.flotilla = flotilla;
    yield;
    const nature = new Nature(ctx, world, (...near) => this.around(...near), crowd, boats, (x, z) => this.at(x, z).footing.free(x, z));
    this.nature = nature;
    const splats = splatDecals(40);
    this.group.add(flotilla.group, nature.group, splats.mesh);
    this.street = new Street(ctx, town.people, crowd, fleet, splats);
    this.join(town);
    yield;
    void warmLife(ctx.renderer, ctx.camera, ctx.scene, this.group, null).then(() => (this.drawable = true));
  }

  private *addHayling(ctx: GameContext, city: CityStore): Generator<void> {
    const world = ctx.world as World, annex = world.annex!;
    while (!this.junctions) yield;
    const floor: Floor = {
      groundHeight: (x, z) => world.groundHeight(x, z), roadHeight: (edge, at) => annex.roadHeight(edge, at), isWater: (x, z) => world.isWater(x, z),
      surface: (x, z, maxY) => world.surface(x, z, maxY), outlines: (ax, az, bx, bz, visit) => world.outlines(ax, az, bx, bz, visit),
      get built() {
        return world.built;
      },
    };
    const town = yield* this.settle(ctx, { first: ISLAND_NUMBERS, owns: livesInHayling, beyond: (x, z) => !livesInHayling(x, z), routes: HAYLING_ROUTES, seaside: onShore }, city, this.junctions, floor, annex.streamer.chunks, world.islandSignals);
    this.junctions = null;
    this.island = town;
    this.join(town);
    this.towns[0]!.parking.share();
  }

  /** Makes the streets of an area and connects them with the sounds and the pictures. */
  private *settle(ctx: GameContext, part: Part, city: CityStore, topology: RoadTopology, floor: Floor, yards: World['streamer']['chunks'], firstSignal: number): Generator<void, Town> {
    const world = ctx.world as World;
    const town = yield* Town.make(part, {
      city, topology, floor, yards, firstSignal, seed: ctx.options.seed, signals: world.signals,
      groundType: (x, z) => world.groundType(x, z), tide: () => ctx.env.tide,
    });
    const { traffic, people } = town;
    traffic.onBus = (v, place, open) => {
      if (!open) return;
      people.bus(v, place);
      this.sound('bus-doors', v.pose.x, v.pose.y + 1.2, v.pose.z, 70);
    };
    // All crossings of a junction change together: only the nearest one beeps.
    traffic.signals.onWalk = (x) => {
      const { x: px, z: pz } = ctx.player.position;
      const b = this.beep;
      if (!b || Math.hypot(x.x - px, x.z - pz) < Math.hypot(b.x - px, b.z - pz)) this.beep = x;
    };
    yield;
    const crowd = this.crowd!, fleet = this.fleet!;
    people.onGone = (p) => crowd.drop(p);
    traffic.onGone = (v) => fleet.drop(v);
    traffic.onHorn = (v) => {
      const at = new Vector3(v.pose.x, v.pose.y + 1, v.pose.z);
      ctx.events.emit('life:horn', { at, kind: v.info.carrier ?? 'car' });
    };
    return town;
  }

  private join(town: Town): void {
    town.footing.close(this.closed);
    this.towns.push(town);
    this.peopleOf = this.towns.map((t) => t.people);
    this.parkings = this.towns.map((t) => t.parking);
  }

  /** The town that looks after a place. */
  private at(x: number, z: number): Town {
    return this.island && livesInHayling(x, z) ? this.island : this.towns[0]!;
  }

  private around(...near: Parameters<People['around']>): void {
    for (const p of this.peopleOf) p.around(...near);
  }

  /** Closes the footways that go through these outlines, each a list of x, z. An empty list opens those of this owner again. */
  closeWays(outlines: readonly (readonly number[])[], owner = 'decor'): void {
    this.closures.set(owner, outlines);
    this.closed = [...this.closures.values()].flat();
    for (const t of this.towns) t.footing.close(this.closed);
  }

  update(dt: number, ctx: GameContext): void {
    if (this.work) {
      const now = performance.now();
      const until = now + Math.min(LONGEST_SLICE, Math.max(SLICE, (now - this.last) * 0.25));
      this.last = now;
      // The heights of roads and car parks need the finished ground.
      if (!(ctx.world as World).ready || !this.topology || !this.fleet) return;
      while (performance.now() < until) {
        if (!this.work.next().done) continue;
        this.work = null;
        break;
      }
      return;
    }
    const { towns, fleet, crowd, street, flotilla, boatsNow, nature } = this;
    if (!towns.length || !fleet || !crowd || !street || !flotilla || !boatsNow || !nature) return;
    if (this.aside) for (const until = performance.now() + ASIDE; performance.now() < until; ) {
      // Without the answer of the worker there is nothing to do.
      if (!this.junctions) break;
      if (!this.aside.next().done) continue;
      this.aside = null;
      break;
    }
    this.look(ctx);
    const c = this.weather(ctx);
    const { quality, env, player } = ctx;

    // First picture, or a jump to another part of the city: fill the streets at once.
    if (Math.hypot(this.viewer.x - this.centre.x, this.viewer.z - this.centre.z) > 260) {
      for (const t of towns) t.clear();
      nature.clear();
      this.shore?.clear();
    }
    this.centre.set(this.viewer.x, 0, this.viewer.z);
    this.close.x = this.viewer.x;
    this.close.z = this.viewer.z;
    const reach = this.radius * 0.55;
    for (const t of towns) t.footing.tide(env.tide);
    for (const t of towns) {
      if (t.filled) continue;
      t.fill(this.viewer, this.close, this.radius, reach, this.room(t), this.seats(t), c, STEP, FILL);
      if (!this.started && !t.filled) return;
      this.rest = STEP;
    }
    street.enter(this.at(player.position.x, player.position.z).people);
    street.before(dt);
    this.rest += dt;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      for (const t of towns) t.step(this.viewer, this.close, this.radius, reach, this.room(t), this.seats(t), c, STEP);
      if (this.island) this.cross(fleet);
    }
    for (const t of towns) t.traffic.prebuild(this.viewer.x, this.viewer.z);
    const { vehicles } = this;
    if (this.beep) this.sound('crossing-beep', this.beep.x, this.ground(this.beep.x, this.beep.z) + 1.2, this.beep.z, 60);
    this.beep = null;

    const lit = env.lamps > 0.25 || env.rain > 0.3 || env.visibilityM < 1500;
    const beam = Math.max(env.lamps, lit ? 0.35 : 0) * (1 - 0.75 * env.daylight);
    const near = quality.level === 'low' ? 22 : 40;
    const night = 1 - env.daylight;
    fleet.park(this.parkings, player.position.x, player.position.z, quality.level === 'low' ? 200 : quality.level === 'medium' ? 280 : 400, 0.74 + 0.2 * night, 0.2 + 0.5 * env.daylight);
    const k = Math.min(1, this.rest / STEP);
    fleet.update(vehicles, k, dt, ctx.camera, lit, beam, near);
    // The very first time everything runs slowly: the rest waits for the next frame.
    if (this.cold) {
      this.cold = false;
      return;
    }
    boatsNow.update(dt, wallClock(env.now, env.hours), Math.atan2(-env.wind.x, env.wind.z), this.sailing(env), env.clock.warping);
    flotilla.update(dt, ctx.camera, env, lit, fleet.glow, quality.level === 'low' ? 0.5 : quality.level === 'medium' ? 0.8 : 1);
    crowd.begin(dt);
    crowd.people(this.peopleOf, k, dt, ctx.camera, fleet.shadows);
    street.after(dt);
    const share = quality.level === 'low' ? 0.4 : quality.level === 'medium' ? 0.7 : 1;
    nature.update(dt, share);
    this.shore?.update(dt, share);
    crowd.end();
    fleet.finish();

    this.stats.vehicles = vehicles.length;
    this.stats.people = 0;
    for (const p of this.peopleOf) this.stats.people += p.people.length;
    this.stats.boats = boatsNow.moving.length;
    if (!this.started && this.drawable) {
      this.started = true;
      this.unseen.push(...fleet.group.children.slice(0, 3), crowd.batch.mesh, flotilla.group, nature.group);
      for (const o of this.unseen) o.visible = false;
      this.group.visible = true;
    } else if (this.unseen.length) this.unseen.pop()!.visible = true;
    let close = 0;
    for (const v of fleet.views.values()) close += Math.max(0, 1 - Math.hypot(v.x - player.position.x, v.z - player.position.z) / 90);
    let voices = 0;
    this.around(player.position.x, player.position.z, 45, (_, d) => void (voices += 1 - d / 45));
    this.bustle += (Math.min(1, close / 9 + voices / 12) - this.bustle) * Math.min(1, dt * 0.8);
  }

  /** The largest number of vehicles in a town: both share what the computer can draw. */
  private room(town: Town): number {
    let n = this.game!.quality.maxVehicles;
    for (const t of this.towns) if (t !== town) n -= t.traffic.vehicles.length;
    return Math.max(0, n);
  }

  private seats(town: Town): number {
    let n = this.game!.quality.maxPeople;
    for (const t of this.towns) if (t !== town) n -= t.people.people.length;
    return Math.max(0, n);
  }

  /** At Farlington some roads go from one town into the other. A vehicle that passes the line goes on in the streets there. */
  private cross(fleet: Fleet): void {
    for (const t of this.towns) for (let i = t.traffic.vehicles.length - 1; i >= 0; i--) {
      const v = t.traffic.vehicles[i]!, there = this.at(v.pose.x, v.pose.z);
      if (there === t) continue;
      const next = there.traffic.adopt(v);
      if (!next) continue;
      fleet.hand(v, next);
      t.traffic.remove(i);
    }
  }

  /** A sound of the street, only when the gull can hear it. */
  private sound(id: SoundId, x: number, y: number, z: number, reach: number): void {
    const { player, audio } = this.game!;
    if (this.started && Math.hypot(player.position.x - x, player.position.y - y, player.position.z - z) < reach) audio.play(id, new Vector3(x, y, z));
  }

  /** How many of the yachts go out, 0 to 1: nobody sails at night, in heavy rain, in fog or in a gale. */
  private sailing(env: EnvironmentState): number {
    const wind = Math.hypot(env.wind.x, env.wind.z);
    if (env.daylight < 0.45 || env.visibilityM < 1500 || env.rain > 2 || wind > 15) return 0;
    return (env.temperatureC > 12 ? 1 : 0.5) * (env.weekday === 0 || env.weekday === 6 ? 1 : 0.7) * (env.rain > 0.3 ? 0.5 : 1);
  }

  /** The horn of a ferry or a ship that leaves. It is heard far away. */
  private departs(v: BoatView): void {
    const { player, audio, events } = this.game!;
    if (!this.started || Math.hypot(player.position.x - v.x, player.position.z - v.z) > 900) return;
    const at = new Vector3(v.x, v.y + 12, v.z);
    if (v.boat.kind === 'ship') audio.play('horn-ship', at);
    else if (v.boat.kind !== 'hovercraft') events.emit('life:horn', { at, kind: 'ferry' });
  }

  /** Where life happens: around the bird, and further ahead when it flies high. */
  private look(ctx: GameContext): void {
    const { player, camera, quality } = ctx;
    const high = Math.min(1, Math.max(0, (player.clearance - 25) / 90));
    this.radius = quality.lifeRadius * (1 + 0.35 * high);
    const ahead = quality.lifeRadius * 0.55 * high;
    this.viewer.x = player.position.x + Math.sin(player.yaw) * ahead;
    this.viewer.z = player.position.z - Math.cos(player.yaw) * ahead;
    this.viewer.eye.copy(camera.position);
    this.viewer.limit = quality.lifeRadius * (0.72 + 0.3 * high);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  private weather(ctx: GameContext): Conditions {
    const { env } = ctx;
    const c = this.conditions;
    c.hours = env.hours;
    c.weekday = env.weekday;
    c.month = env.now.getUTCMonth();
    c.rain = env.rain;
    c.temperature = env.temperatureC;
    c.cloud = env.cloudCover;
    c.wind = Math.hypot(env.wind.x, env.wind.z);
    c.daylight = env.daylight;
    return c;
  }

  /** Moving vehicles for the engine sounds and the pictures: the live list of the traffic. */
  get vehicles(): readonly Vehicle[] {
    const { towns: [home], island, moving } = this;
    if (!home) return NOBODY;
    if (!island?.traffic.vehicles.length) return home.traffic.vehicles;
    if (!home.traffic.vehicles.length) return island.traffic.vehicles;
    moving.length = 0;
    moving.push(...home.traffic.vehicles, ...island.traffic.vehicles);
    return moving;
  }

  /** Moving boats, with their wash and engines. */
  get boats(): readonly SoundSource[] {
    const { moving = NO_SOURCES } = this.boatsNow ?? {}, boards = this.shore?.sources ?? NO_SOURCES;
    if (!boards.length) return moving;
    this.craft.length = 0;
    this.craft.push(...moving, ...boards);
    return this.craft;
  }
  private readonly craft: SoundSource[] = [];

  get sights(): LifeApi['sights'] {
    return this.shore?.seen;
  }

  get boardRide(): LifeApi['boardRide'] {
    return this.shore?.ride;
  }

  targets(x: number, z: number, radius: number): readonly SnatchTarget[] {
    const { found } = this;
    found.length = 0;
    if (!this.crowd || !this.nature) return found;
    for (const t of this.crowd.targets) if ((t.x - x) ** 2 + (t.z - z) ** 2 < radius * radius) found.push(t);
    for (const t of this.nature.targets) if ((t.x - x) ** 2 + (t.z - z) ** 2 < radius * radius) found.push(t);
    return found;
  }

  makeRoom(x: number, z: number, radius: number): void {
    for (const p of this.peopleOf) p.makeRoom(x, z, radius);
  }

  private surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null {
    const { fleet, flotilla, hit } = this;
    if (!fleet || !flotilla) return null;
    const view: View | null = fleet.roofAt(x, z, maxY);
    if (view) {
      hit.y = fleet.roofY;
      hit.kind = 'vehicle';
      hit.carrier = view;
      return hit;
    }
    const boat = flotilla.deckAt(x, z, maxY);
    if (!boat) return this.shore?.surfaceAt(x, z, maxY) ?? null;
    hit.y = flotilla.deckY;
    hit.kind = 'boat';
    hit.carrier = boat;
    return hit;
  }
}
