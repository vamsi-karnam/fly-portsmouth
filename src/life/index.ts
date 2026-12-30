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
import { Frustum, Group, Matrix4, Vector3 } from 'three';
import type { GameContext, GameSystem, LifeApi, SnatchTarget, SoundSource, SurfaceHit } from '../core/contracts';
import type { World } from '../world';
import { roadTopology } from '../world/build/markings';
import { Crowd } from './draw/crowd';
import { splatDecals } from './draw/decals';
import { Fleet, type View } from './draw/fleet';
import type { Conditions } from './sim/demand';
import { CityFooting } from './sim/footing';
import { Network } from './sim/network';
import { Parking } from './sim/parking';
import { People } from './sim/people';
import { Spots } from './sim/spots';
import { Traffic, type Viewer } from './sim/traffic';
import { Walkways } from './sim/walkways';
import { Street } from './street';

/** Seconds of one step of the simulation. */
const STEP = 1 / 30;
/** Milliseconds of each frame for work at the start. */
const SLICE = 5;
const NO_SOURCES: readonly SoundSource[] = [];

export class Life implements GameSystem, LifeApi {
  readonly name = 'life';
  readonly group = new Group();
  readonly stats = { people: 0, vehicles: 0, boats: 0 };
  readonly surfaces = { surfaceAt: (x: number, z: number, maxY: number) => this.surfaceAt(x, z, maxY) };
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
  private footing: CityFooting | null = null;
  private work: Generator<void> | null = null;
  private started = false;
  /** The shaders are ready, so the first picture does not stop the game. */
  private drawable = false;
  private filled = false;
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
    if (ctx.options.empty) return;
    this.ground = (x, z) => ctx.world.groundHeight(x, z);
    this.work = this.prepare(ctx);
  }

  private *prepare(ctx: GameContext): Generator<void> {
    const world = ctx.world as World;
    // The heights of roads and car parks need the finished ground.
    while (!world.ready) yield;
    const { roads, places, ground } = ctx.city;
    const topology = roadTopology(roads);
    yield;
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
    this.parking = parking;
    const footing = new CityFooting(roads, world);
    this.footing = footing;
    const ways = new Walkways(net, places);
    ways.isFree = (x, z) => footing.free(x, z) || world.isWater(x, z);
    yield* ways.prepare();
    const spots = new Spots(ways, places, {
      height: heights.height, type: (x, z) => world.groundType(x, z), free: (x, z) => footing.free(x, z), tide: () => ctx.env.tide,
    });
    yield* spots.prepare(ground);
    const people = new People(ways, spots, traffic, footing, ctx.options.seed);
    traffic.walkers = people.onRoad;
    traffic.onBus = (v, place, open) => open && people.bus(v, place);
    this.people = people;
    yield;
    const crowd = new Crowd();
    people.onGone = (p) => crowd.drop(p);
    this.crowd = crowd;
    yield;
    const fleet = new Fleet(80);
    traffic.onGone = (v) => fleet.drop(v);
    this.fleet = fleet;
    traffic.onHorn = (v) => {
      const at = new Vector3(v.pose.x, v.pose.y + 1, v.pose.z);
      ctx.events.emit('life:horn', { at, kind: v.info.carrier ?? 'car' });
    };
    const splats = splatDecals(40);
    this.group.add(fleet.group, crowd.batch.mesh, splats.mesh);
    this.street = new Street(ctx, people, crowd, fleet, splats);
    this.traffic = traffic;
    yield;
    this.group.visible = true;
    void ctx.renderer.compileAsync(this.group, ctx.camera, ctx.scene).then(() => (this.drawable = true), () => (this.drawable = true));
    this.group.visible = false;
  }

  update(dt: number, ctx: GameContext): void {
    if (this.work) {
      const until = performance.now() + SLICE;
      while (performance.now() < until) {
        if (!this.work.next().done) {
          if (!(ctx.world as World).ready) break;
          continue;
        }
        this.work = null;
        break;
      }
      return;
    }
    const { traffic, fleet, parking, people, crowd, street } = this;
    if (!traffic || !fleet || !parking || !people || !crowd || !street) return;
    this.look(ctx);
    const c = this.weather(ctx);
    const { quality, env, player } = ctx;
    const most = quality.maxVehicles;

    // First picture, or a jump to another part of the city: fill the streets at once.
    if (Math.hypot(this.viewer.x - this.centre.x, this.viewer.z - this.centre.z) > 260) {
      traffic.clear();
      people.clear();
      this.filled = false;
    }
    this.centre.set(this.viewer.x, 0, this.viewer.z);
    this.close.x = this.viewer.x;
    this.close.z = this.viewer.z;
    const reach = this.radius * 0.55;
    this.footing!.tide(env.tide);
    if (!this.filled) {
      this.filled = true;
      traffic.populate(this.viewer, this.radius, most, c, STEP, true);
      people.populate(this.close, reach, quality.maxPeople, c, STEP, true);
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

    const lit = env.lamps > 0.25 || env.rain > 0.3 || env.visibilityM < 1500;
    const beam = Math.max(env.lamps, lit ? 0.35 : 0) * (1 - 0.75 * env.daylight);
    const near = quality.level === 'low' ? 22 : 40;
    const night = 1 - env.daylight;
    fleet.park(parking, player.position.x, player.position.z, quality.level === 'low' ? 200 : quality.level === 'medium' ? 280 : 400, 0.74 + 0.2 * night, 0.2 + 0.5 * env.daylight);
    const k = Math.min(1, this.rest / STEP);
    fleet.update(traffic.vehicles, k, dt, ctx.camera, lit, beam, near);
    crowd.begin(dt);
    crowd.people(people, k, dt, ctx.camera, fleet.shadows);
    street.after(dt);
    crowd.end();
    fleet.finish();

    this.stats.vehicles = traffic.vehicles.length;
    this.stats.people = people.people.length;
    if (!this.started && this.drawable) {
      this.started = true;
      this.group.visible = true;
    }
    let close = 0;
    for (const v of fleet.views.values()) close += Math.max(0, 1 - Math.hypot(v.x - player.position.x, v.z - player.position.z) / 90);
    let voices = 0;
    for (const p of people.people) voices += Math.max(0, 1 - Math.hypot(p.x - player.position.x, p.z - player.position.z) / 45);
    this.bustle += (Math.min(1, close / 9 + voices / 12) - this.bustle) * Math.min(1, dt * 0.8);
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

  targets(x: number, z: number, radius: number): readonly SnatchTarget[] {
    const { found } = this;
    found.length = 0;
    if (!this.crowd) return found;
    for (const t of this.crowd.targets) if ((t.x - x) ** 2 + (t.z - z) ** 2 < radius * radius) found.push(t);
    return found;
  }

  private surfaceAt(x: number, z: number, maxY: number): SurfaceHit | null {
    const view: View | null = this.fleet?.roofAt(x, z, maxY) ?? null;
    if (!view) return null;
    this.hit.y = this.fleet!.roofY;
    this.hit.kind = 'vehicle';
    this.hit.carrier = view;
    return this.hit;
  }
}
