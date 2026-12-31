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
import type { EnvironmentState, GameContext, GameSystem, LifeApi, SnatchTarget, SoundId, SoundSource, SurfaceHit } from '../core/contracts';
import type { World } from '../world';
import { roadTopology, type RoadTopology } from '../world/build/markings';
import { Flotilla, type BoatView } from './draw/boats';
import { Crowd } from './draw/crowd';
import { splatDecals } from './draw/decals';
import type { Batch } from './draw/batch';
import { Fleet, type View } from './draw/fleet';
import { Nature } from './draw/nature';
import { warmLife } from './draw/warm';
import { Boats, wallClock } from './sim/boats';
import type { Conditions } from './sim/demand';
import { CityFooting } from './sim/footing';
import { Network, type Crossing } from './sim/network';
import { Parking } from './sim/parking';
import { People } from './sim/people';
import { Spots } from './sim/spots';
import { Traffic, type Viewer } from './sim/traffic';
import { Walkways } from './sim/walkways';
import { Street } from './street';

/** Seconds of one step of the simulation. */
const STEP = 1 / 30;
/** Milliseconds of each frame for work at the start. A slow computer has longer frames, so it gets longer slices. */
const SLICE = 5, LONGEST_SLICE = 10;
/** Vehicles, and then people, that appear in one frame when the streets are filled. */
const FILL = 6;
const NO_SOURCES: readonly SoundSource[] = [];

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

  net: Network | null = null;
  traffic: Traffic | null = null;
  parking: Parking | null = null;
  fleet: Fleet | null = null;
  people: People | null = null;
  crowd: Crowd | null = null;
  street: Street | null = null;
  boatsNow: Boats | null = null;
  flotilla: Flotilla | null = null;
  nature: Nature | null = null;
  private footing: CityFooting | null = null;
  private closed: readonly (readonly number[])[] = [];
  private readonly closures = new Map<string, readonly (readonly number[])[]>();
  private work: Generator<void> | null = null;
  private started = false;
  private last = 0;
  /** The shaders are ready, so the first picture does not stop the game. */
  private drawable = false;
  /** Things that are not drawn yet: one more in each frame, because each sends its models to the graphics card. */
  private readonly unseen: Object3D[] = [];
  private filled = false;
  private cold = true;
  /** Models of the boats, and the answer of the worker. Both are made while the city loads. */
  private hulls: Batch | null = null;
  private topology: RoadTopology | null = null;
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
    this.survey(ctx);
    void this.model(ctx);
    this.work = this.prepare(ctx);
  }

  /** The junctions of all roads, in a worker. */
  private survey({ city: { roads } }: GameContext): void {
    const worker = new Worker(new URL('./topology.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<RoadTopology>) => {
      this.topology = data;
      worker.terminate();
    };
    worker.onerror = () => {
      this.topology ??= roadTopology(roads);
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
    const { roads, places, ground } = ctx.city;
    const topology = this.topology!;
    const heights = { height: (x: number, z: number) => world.groundHeight(x, z), road: (edge: number, at: number) => world.roadHeight(edge, at) };
    const net = new Network(roads, topology, places, heights);
    yield* net.prepare();
    this.net = net;
    const traffic = new Traffic(net, ctx.options.seed);
    yield* traffic.prepare();
    traffic.signals.onChange = (control, light, figure) => world.signals.set(control, light, figure);
    traffic.signals.announce();
    yield;
    const parking = new Parking(net, heights);
    yield* parking.prepare(ground);
    parking.yards = world.streamer.chunks;
    this.parking = parking;
    const footing = new CityFooting(roads, world);
    this.footing = footing;
    footing.close(this.closed);
    const ways = new Walkways(net, places);
    yield* ways.prepare();
    ways.use({ walls: footing.walls, height: (e, at, x, z) => footing.height(e, at, x, z, 1e3), dry: (x, z) => !world.isWater(x, z) });
    const spots = new Spots(ways, places, {
      height: heights.height, type: (x, z) => world.groundType(x, z), free: (x, z, room) => footing.free(x, z, room), tide: () => ctx.env.tide,
    });
    yield* spots.prepare(ground);
    const people = new People(ways, spots, traffic, footing, ctx.options.seed);
    traffic.walkers = people.onRoad;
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
    this.people = people;
    yield;
    const crowd = this.crowd!, fleet = this.fleet!;
    people.onGone = (p) => crowd.drop(p);
    traffic.onGone = (v) => fleet.drop(v);
    traffic.onHorn = (v) => {
      const at = new Vector3(v.pose.x, v.pose.y + 1, v.pose.z);
      ctx.events.emit('life:horn', { at, kind: v.info.carrier ?? 'car' });
    };
    yield;
    const boats = new Boats((x, z) => world.groundHeight(x, z) < -2.6 && world.isWater(x, z));
    yield* boats.prepare(wallClock(ctx.env.now, ctx.env.hours));
    const flotilla = new Flotilla(boats, world, ctx.quality.level === 'low' ? 5 : 10, this.hulls!);
    flotilla.onHorn = (v) => this.departs(v);
    this.boatsNow = boats;
    this.flotilla = flotilla;
    yield;
    const nature = new Nature(ctx, world, people, crowd, boats, (x, z) => footing.free(x, z));
    this.nature = nature;
    const splats = splatDecals(40);
    this.group.add(flotilla.group, nature.group, splats.mesh);
    this.street = new Street(ctx, people, crowd, fleet, splats);
    this.traffic = traffic;
    yield;
    void warmLife(ctx.renderer, ctx.camera, ctx.scene, this.group, null).then(() => (this.drawable = true));
  }

  /** Closes the footways that go through these outlines, each a list of x, z. An empty list opens those of this owner again. */
  closeWays(outlines: readonly (readonly number[])[], owner = 'decor'): void {
    this.closures.set(owner, outlines);
    this.closed = [...this.closures.values()].flat();
    this.footing?.close(this.closed);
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
    const { traffic, fleet, parking, people, crowd, street, flotilla, boatsNow, nature } = this;
    if (!traffic || !fleet || !parking || !people || !crowd || !street || !flotilla || !boatsNow || !nature) return;
    this.look(ctx);
    const c = this.weather(ctx);
    const { quality, env, player } = ctx;
    const most = quality.maxVehicles;

    // First picture, or a jump to another part of the city: fill the streets at once.
    if (Math.hypot(this.viewer.x - this.centre.x, this.viewer.z - this.centre.z) > 260) {
      traffic.clear();
      people.clear();
      nature.clear();
      this.filled = false;
    }
    this.centre.set(this.viewer.x, 0, this.viewer.z);
    this.close.x = this.viewer.x;
    this.close.z = this.viewer.z;
    const reach = this.radius * 0.55;
    this.footing!.tide(env.tide);
    // First the vehicles, then the people, a few in each frame.
    if (!this.filled) {
      this.filled = traffic.populate(this.viewer, this.radius, most, c, STEP, FILL) && people.populate(this.close, reach, quality.maxPeople, c, STEP, FILL);
      if (!this.started && !this.filled) return;
      this.rest = STEP;
    }
    street.before(dt);
    this.rest += dt;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      traffic.populate(this.viewer, this.radius, most, c, STEP);
      people.populate(this.close, reach, quality.maxPeople, c, STEP);
      traffic.step(STEP);
      people.step(STEP);
      people.chat(STEP);
    }
    traffic.prebuild(this.viewer.x, this.viewer.z);
    if (this.beep) this.sound('crossing-beep', this.beep.x, this.ground(this.beep.x, this.beep.z) + 1.2, this.beep.z, 60);
    this.beep = null;

    const lit = env.lamps > 0.25 || env.rain > 0.3 || env.visibilityM < 1500;
    const beam = Math.max(env.lamps, lit ? 0.35 : 0) * (1 - 0.75 * env.daylight);
    const near = quality.level === 'low' ? 22 : 40;
    const night = 1 - env.daylight;
    fleet.park(parking, player.position.x, player.position.z, quality.level === 'low' ? 200 : quality.level === 'medium' ? 280 : 400, 0.74 + 0.2 * night, 0.2 + 0.5 * env.daylight);
    const k = Math.min(1, this.rest / STEP);
    fleet.update(traffic.vehicles, k, dt, ctx.camera, lit, beam, near);
    // The very first time everything runs slowly: the rest waits for the next frame.
    if (this.cold) {
      this.cold = false;
      return;
    }
    boatsNow.update(dt, wallClock(env.now, env.hours), Math.atan2(-env.wind.x, env.wind.z), this.sailing(env), env.clock.warping);
    flotilla.update(dt, ctx.camera, env, lit, fleet.glow, quality.level === 'low' ? 0.5 : quality.level === 'medium' ? 0.8 : 1);
    crowd.begin(dt);
    crowd.people(people, k, dt, ctx.camera, fleet.shadows);
    street.after(dt);
    nature.update(dt, quality.level === 'low' ? 0.4 : quality.level === 'medium' ? 0.7 : 1);
    crowd.end();
    fleet.finish();

    this.stats.vehicles = traffic.vehicles.length;
    this.stats.people = people.people.length;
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
    for (const p of people.people) voices += Math.max(0, 1 - Math.hypot(p.x - player.position.x, p.z - player.position.z) / 45);
    this.bustle += (Math.min(1, close / 9 + voices / 12) - this.bustle) * Math.min(1, dt * 0.8);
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
    c.rain = env.rain;
    c.temperature = env.temperatureC;
    c.cloud = env.cloudCover;
    c.wind = Math.hypot(env.wind.x, env.wind.z);
    c.daylight = env.daylight;
    return c;
  }

  /** Moving vehicles for the engine sounds: the live list of the traffic. */
  get vehicles(): readonly SoundSource[] {
    return this.traffic?.vehicles ?? NO_SOURCES;
  }

  /** Moving boats, with their wash and engines. */
  get boats(): readonly SoundSource[] {
    return this.boatsNow?.moving ?? NO_SOURCES;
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
    this.people?.makeRoom(x, z, radius);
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
    if (!boat) return null;
    hit.y = flotilla.deckY;
    hit.kind = 'boat';
    hit.carrier = boat;
    return hit;
  }
}
