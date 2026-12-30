/**
 * The city, the sea and the sky. This class connects the parts: workers and streaming (stream.ts), water, light,
 * weather, and the queries that the other systems use (query.ts).
 */
import { Fog, Group, SRGBColorSpace, Vector2, Vector4, type Points } from 'three';
import { CHUNK_SIZE } from '../core/city';
import type { GameContext, GameSystem } from '../core/contracts';
import { atmosphere, shared, updateAtmosphere } from './atmosphere';
import { TYPE_CELL } from './build/ground';
import { bilinear } from './build/heights';
import { Lights } from './lights';
import { overviewMaterial, solidMaterial, type SeaMask } from './materials';
import { outerLand } from './outer';
import { CityQuery } from './query';
import { bulbs, lampGlow, pointLeast, pointScale } from './render/glow';
import { maskTexture } from './render/mask';
import { picture } from './render/meshes';
import { Buoys, Flags } from './render/moving';
import { noiseTexture } from './render/noise';
import { Signals } from './render/signals';
import { Sky } from './render/sky';
import { Trees } from './render/trees';
import { Weather } from './render/weather';
import { Streamer, type Chunk } from './stream';
import { setDepth, Water } from './water';
import { WorkerPool } from './worker/pool';

export { waveHeight, waterTime } from './water';
export { atmosphere } from './atmosphere';
export type { PeopleLight, SignalHead, VehicleLight } from './render/signals';

const CELLS = CHUNK_SIZE / TYPE_CELL;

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
  private readonly bulbs = new Map<Chunk, Points>();
  private readonly canvas = new Vector2();
  private snow = -1;
  private last = 0;

  async init(ctx: GameContext): Promise<void> {
    const { scene, city, quality } = ctx;
    this.root.name = 'world';
    scene.add(this.root);
    shared.uNoise.value = noiseTexture();
    this.fog = new Fog(0xffffff, 1, 1e5);
    scene.fog = this.fog;
    this.sky = new Sky();
    this.lights = new Lights();
    this.water = new Water(this.mask, this.tide);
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

    void this.pool.tell('base', { terrain: { ...city.terrain, far: { ...city.terrain.far, h: new Float32Array(0) } }, roads: city.roads, ground: city.ground, places: city.places });
    // The other workers can already build the far city while the first one prepares the land.
    for (let i = 1; i < this.pool.size; i++) this.pool.open(i);
    void this.prepare(ctx);

    // The start screen stays until the surroundings of the player can be seen.
    const started = performance.now();
    while (!this.ready && performance.now() - started < 25_000) {
      this.streamer.update(0.1, true);
      this.ready = this.prepared && this.streamer.complete(ctx.player.position.x, ctx.player.position.z);
      if (!this.ready) await new Promise((resolve) => setTimeout(resolve, 16));
    }
    this.update(0, ctx);
    await ctx.renderer.compileAsync(scene, ctx.camera).catch(() => undefined);
  }

  private prepared = false;

  private async prepare(ctx: GameContext): Promise<void> {
    const { city, quality } = ctx;
    const p = await this.pool.direct(0, 'prepare', { size: quality.level === 'low' ? 1024 : 2048 });
    if (!p) return;
    for (let i = 1; i < this.pool.size; i++) void this.pool.direct(i, 'shared', { land: p.land, coast: p.coast, deck: p.deck, lamps: p.lamps });
    const t = city.terrain;
    const land = { ...t, h: p.land };
    this.useGround({ land, bed: p.bed, coast: p.coast, types: p.types, lakes: p.lakes.rings, deck: p.deck });

    this.mask.tMask.value = maskTexture(p.mask, t.nx, t.nz);
    this.mask.uMaskFrame.value.set(t.x0 - t.step / 2, t.z0 - t.step / 2, 1 / (t.nx * t.step), 1 / (t.nz * t.step));
    setDepth((x, z) => this.seaLevel - bilinear(p.bed, t.nx, t.nz, (x - t.x0) / t.step, (z - t.z0) / t.step));

    const { grid, pixels } = p.overview;
    const map = picture(pixels, grid.w, grid.h, quality.level === 'low' ? 2 : 8);
    const width = grid.w * grid.mpp, height = grid.h * grid.mpp;
    this.water.setPicture(map, grid.x0, grid.z0, width, height);
    this.water.setLakes(p.lakes);
    this.root.add(lampGlow(p.lamps));
    this.streamer.start(overviewMaterial(map, this.mask, grid.x0, grid.z0, width, height, this.tide));
    this.pool.open(0);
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

    this.sky.update(env, real, quality.waterDetail, camera);
    this.lights.update(ctx, Math.max(this.groundHeight(player.position.x, player.position.z), this.seaLevel));
    this.water.update(env, camera.position, quality.waterDetail);
    if (this.prepared) this.streamer.update(real, false);
    this.trees.update(ctx, autumn(env.now), Math.min(1, atmosphere.keyIntensity / 3));
    this.signals.update();
    this.buoys.update(env.tide, camera.position);
    this.weather.update(env, real, quality.level === 'low' ? 0.4 : 1);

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
