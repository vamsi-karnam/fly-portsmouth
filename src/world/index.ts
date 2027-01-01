/**
 * The city, the sea and the sky. This class connects the parts: workers and streaming (stream.ts), water, light,
 * weather, and the queries that the other systems use (query.ts).
 */
import { Fog, Group, SRGBColorSpace, Vector2, Vector3, Vector4, type Mesh, type Object3D, type Points } from 'three';
import { chunkInHayling, inHayling, toHayling } from '../core/areas';
import { CHUNK_SIZE, type CityStore } from '../core/city';
import type { GameContext, GameSystem, SurfaceHit } from '../core/contracts';
import { Annex } from './annex';
import { atmosphere, shared, updateAtmosphere } from './atmosphere';
import { chunkIn } from './build/city-index';
import { bilinear } from './build/heights';
import type { SeaPart } from './build/join';
import { overviewGrid, type LampList } from './build/prepare';
import type { Grid } from './build/raster';
import { Lights } from './lights';
import { overviewMaterial, solidMaterial, type SeaMask } from './materials';
import { outerLand, townLights, underMap } from './outer';
import { CityQuery, type Solid } from './query';
import { Berths } from './render/berths';
import { Decks } from './render/decks';
import { bulbs, dropPoints, lampGlow, lampMirror, pointLeast, pointScale } from './render/glow';
import { maskTexture } from './render/mask';
import { picture } from './render/meshes';
import { Buoys, Flags } from './render/moving';
import { noiseTexture } from './render/noise';
import { Signals } from './render/signals';
import { Sky, type Compile } from './render/sky';
import { Trees } from './render/trees';
import { compileApart, compileShadows, drawAhead, IN_PLAY, warmShadows, warmUp } from './render/warm';
import { Weather } from './render/weather';
import { Streamer, type Chunk } from './stream';
import { setDepth, Water } from './water';
import { WorkerPool } from './worker/pool';

export { waveHeight, waterTime } from './water';
export { atmosphere } from './atmosphere';
export type { PeopleLight, SignalHead, VehicleLight } from './render/signals';

/** The game starts after this time at the latest, milliseconds. What is not ready then appears later. */
const LONGEST_START = 4000;
/**
 * Hayling Island starts to load at this distance from its squares, metres. The gull needs more than a minute for the way, and
 * the haze hides the island from a phone for longer.
 */
const WAKE = { low: 2200, medium: 3400, high: 3400 } as const;
/** After a lost connection the next try comes after this time, seconds. */
const AGAIN = 10;

export class World extends CityQuery implements GameSystem {
  readonly name = 'world';
  readonly root = new Group();
  pool!: WorkerPool;
  streamer!: Streamer;
  /** Lamps of the traffic signals. The life system sets their state. */
  signals!: Signals;
  private readonly tide = { value: 0 };
  private readonly mask: SeaMask = { tMask: { value: null }, uMaskFrame: { value: new Vector4(0, 0, 1, 1) } };
  private water!: Water;
  private sky!: Sky;
  private lights!: Lights;
  private fog!: Fog;
  private trees!: Trees;
  private flags!: Flags;
  private buoys!: Buoys;
  private weather!: Weather;
  private mirror: Points | null = null;
  private platforms: Decks | null = null;
  private readonly berths = new Berths(this.tide);
  private readonly bulbs = new Map<Chunk, Points>();
  private readonly canvas = new Vector2();
  /** Hayling Island, from the moment when it has its place in the world. */
  annex: Annex | null = null;
  /** The number of the island's first traffic control among the signals. */
  islandSignals = 0;
  private guest: Annex | null = null;
  private home: { sea: SeaPart; lamps: LampList; grid: Grid } | null = null;
  private glow: Points | null = null;
  private outer!: Group;
  private towns!: Points;
  private pause = 0;
  private snow = -1;
  private last = 0;
  /** Stand-ins that keep the compiled shaders. */
  readonly warm: Object3D[] = [];

  async init(ctx: GameContext): Promise<void> {
    const { scene, city, quality } = ctx;
    this.root.name = 'world';
    scene.add(this.root);
    shared.uNoise.value = noiseTexture();
    this.fog = new Fog(0xffffff, 1, 1e5);
    scene.fog = this.fog;
    this.sky = new Sky(quality.waterDetail);
    this.lights = new Lights();
    this.water = new Water(this.mask, this.tide, quality.waterDetail);
    this.trees = new Trees(ctx.renderer);
    this.signals = new Signals(city.roads.controls.edge.length);
    this.flags = new Flags();
    this.buoys = new Buoys(city.places, solidMaterial());
    this.weather = new Weather();
    this.root.add(
      this.sky.mesh, this.lights.group, this.water.group, (this.outer = outerLand(city.terrain)), (this.towns = townLights(city.terrain)),
      this.trees.group, this.signals.mesh, this.flags.mesh, this.buoys.group, this.weather.mesh, this.berths.group,
    );

    const cores = navigator.hardwareConcurrency || 4;
    this.pool = new WorkerPool(quality.touch || quality.level === 'low' ? Math.min(2, Math.max(1, cores - 2)) : Math.min(4, Math.max(2, Math.floor(cores / 2) - 1)));
    this.streamer = new Streamer(ctx, this.pool, this.tide);
    this.streamer.onRegion = (r) => {
      if (r.trees) this.trees.add(r.trees);
      else void city.region(r.i, r.j).then((data) => this.addRegion(data));
    };
    this.streamer.onDetail = (chunk, shown) => this.detail(chunk, shown);
    this.root.add(this.streamer.root);
    ctx.areas.build = (hayling) => this.addHayling(ctx, hayling);
    this.nearTypeAt = (x, z) => this.streamer.typeAt(x, z);

    // The shadow setting is part of every program, so it must be right before the shaders are compiled.
    this.lights.sun.castShadow = quality.shadows;
    this.compile = (object) => compileApart(ctx.renderer, () => void ctx.renderer.compile(object, ctx.camera, scene), IN_PLAY);
    const warm = warmUp(ctx, this.streamer.facade, [this.streamer.solid, this.streamer.far, this.streamer.paint, ...(this.streamer.depth ? [this.streamer.depth] : [])], this.mask, this.tide);
    this.warm.push(...warm.keep);
    void warm.facade.then(() => {
      this.streamer.openFacades();
      this.guest?.streamer.openFacades();
    });
    let drawable = false;
    void warm.basic.then(() => {
      warmShadows(ctx.renderer, [this.streamer.solid, this.streamer.facade], this.trees.sample);
      drawable = true;
    });

    void this.pool.tell('base', { terrain: { ...city.terrain, far: { ...city.terrain.far, h: new Float32Array(0) } }, roads: city.roads, ground: city.ground, places: city.places });
    // The other workers can already build the far city while the first one prepares the land.
    for (let i = 1; i < this.pool.size; i++) this.pool.open(i);
    void this.prepare(ctx);

    // The start screen stays until the surroundings of the player can be seen.
    const started = performance.now();
    while (!(this.ready && drawable) && performance.now() - started < LONGEST_START) {
      this.streamer.update(0.1, true);
      this.ready = this.prepared && this.streamer.complete(ctx.player.position.x, ctx.player.position.z);
      if (!this.ready) await new Promise((resolve) => setTimeout(resolve, 16));
    }
    this.update(0, ctx);
  }

  private prepared = false;
  private compile: Compile = async () => {};
  private adding = false;
  /** Work for the next frames before the picture, one piece in each. */
  private readonly chores: (() => void)[] = [];
  /** New shaders are drawn for the first time, one in each picture. These pictures say nothing about the speed of the device. */
  get busy(): boolean {
    return this.chores.length > 0;
  }
  private readonly inFrame = (work: () => void) => new Promise<void>((resolve) => void this.chores.push(() => (work(), resolve())));

  /** For parts that arrive while the player flies: compiles their shaders and draws each once, before they come into view. */
  async prepareToDraw(ctx: GameContext, object: Object3D): Promise<void> {
    await this.compile(object);
    await drawAhead(ctx, [object], this.inFrame);
  }

  /** All systems are in the scene now. The people, boats and birds bring their shaders some seconds later. */
  async drawAhead(ctx: GameContext): Promise<void> {
    for (const wait of [0, 4000, 8000]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      await drawAhead(ctx, [...this.warm, ctx.scene], this.inFrame).catch((error: unknown) => console.error(error));
    }
  }

  /** A game that started without shadows gets shaders with shadows, beside the running game. */
  private async addShadows(ctx: GameContext): Promise<void> {
    if (this.adding) return;
    this.adding = true;
    await compileShadows(ctx, this.lights.sun, this.warm, this.inFrame).catch((error: unknown) => console.error(error));
    this.lights.start();
    this.adding = false;
  }

  private async prepare(ctx: GameContext): Promise<void> {
    const { city, quality } = ctx;
    const { pool } = this;
    const p = await pool.direct(0, 'prepare', null);
    if (!p) return;
    for (let i = 1; i < pool.size; i++) void pool.direct(i, 'shared', { land: p.land, coast: p.coast, deck: p.deck, lamps: p.lamps });
    pool.open(0);
    // The picture of the whole city and the ground classes come from all workers together, before any other job.
    const t = city.terrain;
    const size = quality.level === 'low' ? 1024 : 2048;
    const grid = overviewGrid(t, size);
    const parts = pool.size * 2;
    const pixels = new Uint8Array(grid.w * grid.h * 4);
    const [types] = await Promise.all([
      // The longest job goes first, so the strips can fill the time beside it.
      pool.ask('types', null, () => -2),
      ...Array.from({ length: parts }, async (_, part) => {
        const strip = await pool.ask('overview', { size, part, parts }, () => -1);
        if (strip) pixels.set(strip.pixels, Math.round((strip.grid.z0 - grid.z0) / grid.mpp) * grid.w * 4);
      }),
    ]);
    if (!types) return;
    const land = { ...t, h: p.land };
    this.useGround({ land, bed: p.bed, coast: p.coast, types, lakes: p.lakes.rings, deck: p.deck });

    this.mask.tMask.value = maskTexture(p.mask, t.nx, t.nz);
    this.mask.uMaskFrame.value.set(t.x0 - t.step / 2, t.z0 - t.step / 2, 1 / (t.nx * t.step), 1 / (t.nz * t.step));
    this.useBed(p.bed, t);

    const map = picture(pixels, grid.w, grid.h, quality.level === 'low' ? 2 : 8);
    const width = grid.w * grid.mpp, height = grid.h * grid.mpp;
    this.water.setPicture(map, grid.x0, grid.z0, width, height);
    shared.tLamps.value = map;
    shared.uLampFrame.value.set(grid.x0, grid.z0, 1 / width, 1 / height);
    this.water.addLakes(p.lakes);
    this.home = { sea: { x0: t.x0, z0: t.z0, step: t.step, nx: t.nx, nz: t.nz, coast: p.coast, bed: p.bed }, lamps: p.lamps, grid };
    const glow = (this.glow = lampGlow(p.lamps));
    this.mirror = lampMirror(glow, p.lamps);
    this.root.add(glow, this.mirror);
    this.useLamps(p.lamps);
    this.platforms = new Decks(city.ground, this, this.streamer.solid);
    this.root.add(this.platforms.group);
    void this.berths.fill(city.ground, { ...t, coast: p.coast, bed: p.bed }, this);
    this.streamer.start(overviewMaterial(map, this.mask, grid.x0, grid.z0, width, height, this.tide));
    this.prepared = true;
  }

  /** On its own, because this function stays: inside prepare() it would keep the 19 MB of the city picture alive. */
  private useBed(bed: Float32Array, { x0, z0, nx, nz, step }: GameContext['city']['terrain']): void {
    setDepth((x, z) => {
      const sea = this.annex && inHayling(x, z) ? this.annex.sea : null;
      return this.seaLevel - (sea ? bilinear(sea.bed, sea.nx, sea.nz, (x - sea.x0) / sea.step, (z - sea.z0) / sea.step) : bilinear(bed, nx, nz, (x - x0) / step, (z - z0) / step));
    });
  }

  // ------------------------------------------------------------------ Hayling Island

  /** All of it is made ready out of sight. Then the island takes its place in the world in one frame. */
  private async addHayling(ctx: GameContext, city: CityStore): Promise<void> {
    while (!this.ready || !this.home) await new Promise((resolve) => setTimeout(resolve, 200));
    // The map, the sound and others have just read the new data in this same moment.
    await new Promise((resolve) => setTimeout(resolve, 16));
    const annex = (this.guest = new Annex(ctx, city, this.pool, { ...this.home, places: ctx.city.places, streamer: this.streamer }, this.tide));
    const { streamer } = annex;
    const first = (this.islandSignals = this.signals.extend(city.roads.controls.edge.length));
    streamer.onDetail = (chunk, shown) => {
      if (shown && chunk.detail) for (let i = 0, { control } = chunk.detail.heads; i < control.length; i++) control[i]! += first;
      this.detail(chunk, shown);
    };
    const trees: (() => void)[] = [];
    streamer.onRegion = (r) => {
      if (r.trees) {
        const list = r.trees, add = () => this.trees.add(list, inHayling);
        if (this.annex) add();
        else trees.push(add);
      } else void city.region(r.i, r.j).then((data) => {
        annex.addRegion(data);
        this.built++;
        // A wall at the line between the areas stops the gull on both sides of it.
        this.addRegion(data, (x0, x1, z0, z1) => inHayling((x0 + x1) / 2, (z0 + z1) / 2) && !(inHayling(x0, z0) && inHayling(x0, z1)));
      });
    };
    this.root.add(streamer.root, annex.root);
    await annex.prepare(this.mask, this.tide, this.inFrame);
    while (!streamer.settled) await new Promise((resolve) => setTimeout(resolve, 50));
    let land!: Group, hills!: Group, lights!: Points;
    await this.inFrame(() => void (land = outerLand(ctx.city.terrain, city.terrain)));
    await this.inFrame(() => void (hills = outerLand(city.terrain, null, true)));
    await this.inFrame(() => void (lights = townLights(city.terrain, ctx.city.terrain)));
    await this.inFrame(() => {
      const { mask, light } = annex;
      for (const { i, j } of this.streamer.regions) void (ctx.city.hasRegion(i, j) && (i + 1) * 4 > 11 && ctx.city.region(i, j).then((data) => annex.addRegion(data, (x0, x1, z0, z1) =>
        !chunkInHayling(chunkIn(i, (x0 + x1) / 2), chunkIn(j, (z0 + z1) / 2)) && (inHayling(x1, z0) || inHayling(x1, z1)))));
      this.streamer.cede(chunkInHayling);
      this.trees.drop(inHayling);
      for (const add of trees) add();
      dropPoints(this.glow!, inHayling);
      this.buoys.drop(inHayling);
      this.platforms?.cede();
      this.berths.drop(inHayling);
      this.outer.removeFromParent();
      for (const tile of this.outer.children) (tile as Mesh).geometry.dispose();
      dropPoints(this.towns, underMap(city.terrain));
      this.outer = land;
      this.root.add(land, hills, lights);
      this.mask.tMask.value?.dispose();
      this.mask.tMask.value = mask.texture;
      this.mask.uMaskFrame.value.set(...mask.frame);
      const { grid } = light, width = grid.w * grid.mpp, height = grid.h * grid.mpp;
      this.water.setPicture(light.texture, grid.x0, grid.z0, width, height);
      this.water.addLakes(annex.ponds, inHayling);
      shared.tLamps.value = light.texture;
      shared.uLampFrame.value.set(grid.x0, grid.z0, 1 / width, 1 / height);
      shared.uLampPick.value.set(1, 0, 0, 0);
      annex.root.visible = true;
      this.annex = annex;
      this.built++;
      streamer.open();
      ctx.areas.opened();
    });
    // The island has the same lamps, so it does no harm to have them twice for a moment. To take them out is long work, and it gets a picture of its own.
    await this.inFrame(() => this.loseLamps(inHayling));
    await this.berths.fill(city.ground, annex.sea, this, inHayling);
  }

  /** The queries of the area that owns the place. */
  private there(x: number, z: number): Annex | null {
    return this.annex && inHayling(x, z) ? this.annex : null;
  }

  groundHeight(x: number, z: number): number {
    const a = this.there(x, z);
    return a ? a.groundHeight(x, z) : super.groundHeight(x, z);
  }

  waterLevel(x: number, z: number): number {
    const a = this.there(x, z);
    return a ? a.waterLevel(x, z) : super.waterLevel(x, z);
  }

  groundType(x: number, z: number): number {
    const a = this.there(x, z);
    return a ? a.groundType(x, z) : super.groundType(x, z);
  }

  surface(x: number, z: number, maxY?: number): SurfaceHit {
    const a = this.there(x, z);
    return a ? a.surface(x, z, maxY) : super.surface(x, z, maxY);
  }

  collide(pos: Vector3, radius: number, outNormal: Vector3): boolean {
    const a = this.there(pos.x, pos.z);
    return a ? a.collide(pos, radius, outNormal) : super.collide(pos, radius, outNormal);
  }

  addSolid(solid: Solid): void {
    const a = this.there(solid.xs[0]!, solid.zs[0]!);
    if (!a) return super.addSolid(solid);
    a.addSolid(solid);
    this.built++;
  }

  outlines(ax: number, az: number, bx: number, bz: number, visit: Parameters<CityQuery['outlines']>[4]): void {
    const a = this.there(ax, az), b = this.there(bx, bz);
    if (!a || !b) super.outlines(ax, az, bx, bz, visit);
    (a ?? b)?.outlines(ax, az, bx, bz, visit);
  }

  lampLight(x: number, y: number, z: number): number {
    const light = super.lampLight(x, y, z);
    return this.annex ? Math.min(1.2, light + this.annex.lampLight(x, y, z)) : light;
  }

  private readonly perch = new Vector3();
  nearestPerch(x: number, z: number, reach: number, maxY: number, out: Vector3): boolean {
    const found = super.nearestPerch(x, z, reach, maxY, out), { perch } = this;
    if (!this.annex?.nearestPerch(x, z, reach, maxY, perch)) return found;
    if (!found || Math.hypot(perch.x - x, perch.z - z) < Math.hypot(out.x - x, out.z - z)) out.copy(perch);
    return true;
  }

  boundaryDistance(x: number, z: number): number {
    const home = super.boundaryDistance(x, z);
    return this.annex ? Math.max(home, this.annex.boundaryDistance(x, z)) : home;
  }

  /** Small moving parts of a chunk: lamps of the signals, flags, bulbs. */
  private detail(chunk: Chunk, shown: boolean): void {
    const d = chunk.detail;
    if (!d) return;
    if (shown) {
      this.signals.add(d.heads);
      this.flags.add(d.flags);
      if (d.bulbs.length) {
        const points = bulbs(d.bulbs, (chunk.cx + 0.5) * CHUNK_SIZE, (chunk.cz + 0.5) * CHUNK_SIZE);
        this.bulbs.set(chunk, points);
        this.root.add(points);
      }
      return;
    }
    this.signals.remove(d.heads);
    this.flags.remove(d.flags);
    const points = this.bulbs.get(chunk);
    if (!points) return;
    points.removeFromParent();
    points.geometry.dispose();
    this.bulbs.delete(chunk);
  }

  treeBetween(a: readonly [number, number, number], b: readonly [number, number, number]): boolean {
    return this.trees.between(a, b);
  }

  update(_dt: number, ctx: GameContext): void {
    const { env, quality, player, camera } = ctx;
    const now = performance.now();
    const real = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.seaLevel = this.tide.value = env.tide;

    updateAtmosphere(env, now / 1000, quality.viewDistance);
    shared.uSeason.value = winter(env.now);
    // Snow builds up over about a minute and melts slower.
    const target = env.weather === 'snow' || env.snow > 0.05 ? 1 : 0;
    this.snow = this.snow < 0 ? target : this.snow + (target - this.snow) * (1 - Math.exp(-real / (target > this.snow ? 25 : 60)));
    shared.uSnow.value = this.snow < 0.01 ? 0 : this.snow;

    const h = atmosphere.horizon;
    this.fog.color.setRGB(h.x, h.y, h.z, SRGBColorSpace);
    ctx.renderer.toneMappingExposure = atmosphere.exposure;

    if (quality.shadows && !this.lights.sun.castShadow) void this.addShadows(ctx);
    this.chores.shift()?.();
    this.sky.update(env, real, quality.waterDetail, camera, this.compile);
    this.lights.update(ctx, Math.max(this.groundHeight(player.position.x, player.position.z), this.seaLevel));
    this.water.update(env, camera.position, quality.waterDetail, this.compile);
    if (this.prepared) this.streamer.update(real, false);
    this.guest?.stream(real);
    this.annex?.update(env.tide);
    // The island comes when the gull is on its way to it.
    this.pause -= real;
    if (!this.guest && this.ready && this.pause <= 0) {
      this.pause = 0.5;
      if (toHayling(player.position.x, player.position.z) < WAKE[quality.level]) {
        this.pause = AGAIN;
        void ctx.areas.wake().catch((error: unknown) => console.warn(error));
      }
    }
    if (!this.ready) this.ready = this.prepared && this.streamer.complete(player.position.x, player.position.z);
    this.trees.update(ctx, autumn(env.now), Math.min(1, atmosphere.keyIntensity / 3));
    this.signals.update();
    this.buoys.update(env.tide, camera.position);
    this.platforms?.update(env.tide);
    this.berths.update(ctx);
    this.weather.update(env, real, quality.level === 'low' ? 0.4 : 1);
    for (const mirror of [this.mirror, this.annex?.mirror]) if (mirror) mirror.visible = env.wetness > 0.02 && env.lamps > 0.02 && this.snow < 0.5;

    // A far near-plane keeps the depth values precise from high up; close to the bird it must be small.
    const near = Math.min(1.2, Math.max(0.1, camera.position.distanceTo(player.position) * 0.28));
    if (Math.abs(near - camera.near) > 0.02) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    ctx.renderer.getDrawingBufferSize(this.canvas);
    pointScale.value = camera.projectionMatrix.elements[5]! * this.canvas.y * 0.5;
    pointLeast.value = Math.max(1.7, this.canvas.y / 460);
  }
}

const DAY = 86_400_000;
const dayOfYear = (date: Date) => (date.getTime() / DAY) % 365.25;
const ramp = (day: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (day - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0 in summer, 1 when the trees are bare. Leaves fall in November and come back in April. */
export function winter(date: Date): number {
  const day = dayOfYear(date);
  return day > 200 ? ramp(day, 300, 338) : 1 - ramp(day, 92, 128);
}

/** 0 = green leaves, 1 = all leaves have their autumn colour. */
export function autumn(date: Date): number {
  const day = dayOfYear(date);
  return day > 200 ? ramp(day, 262, 312) : 0;
}
