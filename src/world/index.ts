/**
 * The city, the sea and the sky. This class connects the parts: workers and streaming (stream.ts), water, light,
 * weather, and the queries that the other systems use (query.ts).
 */
import { Fog, Group, SRGBColorSpace, Vector2, Vector4, type InstancedMesh, type Object3D, type Points } from 'three';
import { CHUNK_SIZE } from '../core/city';
import type { GameContext, GameSystem } from '../core/contracts';
import { atmosphere, shared, updateAtmosphere } from './atmosphere';
import { TYPE_CELL } from './build/ground';
import { bilinear } from './build/heights';
import { overviewGrid } from './build/prepare';
import { Lights } from './lights';
import { overviewMaterial, solidMaterial, type SeaMask } from './materials';
import { outerLand } from './outer';
import { CityQuery } from './query';
import { Decks } from './render/decks';
import { bulbs, lampGlow, lampMirror, pointLeast, pointScale } from './render/glow';
import { maskTexture } from './render/mask';
import { picture } from './render/meshes';
import { Buoys, Flags } from './render/moving';
import { noiseTexture } from './render/noise';
import { Signals } from './render/signals';
import { Sky, type Compile } from './render/sky';
import { Trees } from './render/trees';
import { warmShadows, warmUp } from './render/warm';
import { Weather } from './render/weather';
import { Streamer, type Chunk } from './stream';
import { setDepth, Water } from './water';
import { WorkerPool } from './worker/pool';

export { waveHeight, waterTime } from './water';
export { atmosphere } from './atmosphere';
export type { PeopleLight, SignalHead, VehicleLight } from './render/signals';

const CELLS = CHUNK_SIZE / TYPE_CELL;
/** The game starts after this time at the latest, milliseconds. What is not ready then appears later. */
const LONGEST_START = 4000;
/** New shaders wait this long at most for the driver, milliseconds. */
const LONGEST_COMPILE = 20000;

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
  private readonly bulbs = new Map<Chunk, Points>();
  private readonly canvas = new Vector2();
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
      this.sky.mesh, this.lights.group, this.water.group, outerLand(city.terrain),
      this.trees.group, this.signals.mesh, this.flags.mesh, this.buoys.group, this.weather.mesh,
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
    this.nearTypeAt = (x, z) => {
      const chunk = this.streamer.chunkAt(x, z);
      if (!chunk?.types) return -1;
      const c = Math.min(CELLS - 1, Math.floor((x - chunk.cx * CHUNK_SIZE) / TYPE_CELL));
      const r = Math.min(CELLS - 1, Math.floor((z - chunk.cz * CHUNK_SIZE) / TYPE_CELL));
      return chunk.types[r * CELLS + c]!;
    };

    // The shadow setting is part of every program, so it must be right before the shaders are compiled.
    this.lights.sun.castShadow = quality.shadows;
    this.compile = (object) => ctx.renderer.compileAsync(object, ctx.camera, scene);
    const warm = warmUp(ctx, this.streamer.facade, [this.streamer.solid, this.streamer.far, this.streamer.paint], this.mask, this.tide);
    this.warm.push(...warm.keep);
    void warm.facade.then(() => this.streamer.openFacades());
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

  /**
   * A game that started without shadows gets shaders with shadows. The old ones draw the picture until these are ready.
   * All steps share the frames with the game: some forty programs at once would stop it for two seconds.
   */
  private async addShadows({ renderer, scene, camera }: GameContext): Promise<void> {
    if (this.adding) return;
    this.adding = true;
    const { sun } = this.lights;
    let since = performance.now();
    const pause = async () => {
      if (performance.now() - since < 5) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
      since = performance.now();
    };
    // One object for each kind of program: it depends on the material, the attributes and the kind of mesh.
    const kinds = new Map<string, Object3D>();
    for (const root of [scene, ...this.warm]) root.traverse((o) => {
      const { material, geometry, type, isInstancedMesh, instanceColor } = o as InstancedMesh;
      if (!material || !geometry) return;
      const materials = Array.isArray(material) ? material : [material];
      kinds.set([type, isInstancedMesh, !!instanceColor, o.receiveShadow, ...materials.map((m) => m.id), ...Object.keys(geometry.attributes)].join(), o);
    });
    const programs = renderer.info.programs!;
    const before = new Set(programs);
    for (const o of kinds.values()) {
      // The renderer reads both settings during the call only, so the frames in between keep their old programs.
      sun.castShadow = renderer.shadowMap.enabled = true;
      renderer.compile(o, camera, scene);
      sun.castShadow = renderer.shadowMap.enabled = false;
      await pause();
    }
    // compileAsync() cannot wait here: it asks for the present program of a material, and that is the old one again.
    const fresh = programs.filter((p) => !before.has(p)) as unknown as { isReady(): boolean; getUniforms(): unknown }[];
    for (const end = performance.now() + LONGEST_COMPILE; performance.now() < end && !fresh.every((p) => p.isReady()); ) await new Promise((resolve) => setTimeout(resolve, 50));
    for (const p of fresh) {
      p.getUniforms();
      await pause();
    }
    renderer.shadowMap.enabled = true;
    warmShadows(renderer, [this.streamer.solid, this.streamer.facade], this.trees.sample);
    sun.castShadow = true;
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
    setDepth((x, z) => this.seaLevel - bilinear(p.bed, t.nx, t.nz, (x - t.x0) / t.step, (z - t.z0) / t.step));

    const map = picture(pixels, grid.w, grid.h, quality.level === 'low' ? 2 : 8);
    const width = grid.w * grid.mpp, height = grid.h * grid.mpp;
    this.water.setPicture(map, grid.x0, grid.z0, width, height);
    shared.tLamps.value = map;
    shared.uLampFrame.value.set(grid.x0, grid.z0, 1 / width, 1 / height);
    this.water.setLakes(p.lakes);
    const glow = lampGlow(p.lamps);
    this.mirror = lampMirror(glow, p.lamps);
    this.root.add(glow, this.mirror);
    this.useLamps(p.lamps);
    this.platforms = new Decks(city.ground, this, this.streamer.solid);
    this.root.add(this.platforms.group);
    this.streamer.start(overviewMaterial(map, this.mask, grid.x0, grid.z0, width, height, this.tide));
    this.prepared = true;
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
    this.sky.update(env, real, quality.waterDetail, camera, this.compile);
    this.lights.update(ctx, Math.max(this.groundHeight(player.position.x, player.position.z), this.seaLevel));
    this.water.update(env, camera.position, quality.waterDetail, this.compile);
    if (this.prepared) this.streamer.update(real, false);
    if (!this.ready) this.ready = this.prepared && this.streamer.complete(player.position.x, player.position.z);
    this.trees.update(ctx, autumn(env.now), Math.min(1, atmosphere.keyIntensity / 3));
    this.signals.update();
    this.buoys.update(env.tide, camera.position);
    this.platforms?.update(env.tide);
    this.weather.update(env, real, quality.level === 'low' ? 0.4 : 1);
    if (this.mirror) this.mirror.visible = env.wetness > 0.02 && env.lamps > 0.02 && this.snow < 0.5;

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
