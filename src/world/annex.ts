/**
 * Hayling Island in the world. It has its own files, its own streamer and its own queries, and the materials, the workers,
 * the trees and the water of Portsmouth. prepare() does the long work out of sight, in small steps. Then the world takes the
 * squares of the island from Portsmouth and opens it, all in one frame, so nobody sees a change. See src/core/areas.ts.
 */
import { Group, RedFormat, type DataTexture, type Points } from 'three';
import { chunkInHayling, inHayling } from '../core/areas';
import type { CityStore, PlaceData } from '../core/city';
import type { GameContext } from '../core/contracts';
import type { Joined, SeaPart } from './build/join';
import { overviewGrid, type LampList } from './build/prepare';
import type { Grid } from './build/raster';
import { overviewMaterial, type SeaMask } from './materials';
import { CityQuery, ringDistance } from './query';
import { Decks } from './render/decks';
import { lampGlow, lampMirror } from './render/glow';
import { maskTexture } from './render/mask';
import { picture } from './render/meshes';
import { Buoys } from './render/moving';
import { Streamer } from './stream';
import { workersFor, type WorkerPool } from './worker/pool';
import type { Tasks } from './worker/protocol';

/** The number of the island in the workers. */
const AREA = 1;

/** Work of one step before a picture. */
type InFrame = (work: () => void) => Promise<void>;

/** What the annex needs to know of Portsmouth for the pictures that cover both. */
export interface Home {
  sea: SeaPart;
  lamps: LampList;
  /** Frame of the picture of the whole city. */
  grid: Grid;
  places: PlaceData;
  streamer: Streamer;
}

export class Annex extends CityQuery {
  readonly root = new Group();
  readonly streamer: Streamer;
  readonly buoys: Buoys;
  /** The workers know the area, so the squares can come. */
  private told = false;
  platforms!: Decks;
  mirror!: Points;
  ponds!: Tasks['prepare']['result']['lakes'];
  sea!: SeaPart;
  /** Distance to the coast and lamp light of both areas together. */
  mask!: { texture: DataTexture; frame: readonly [number, number, number, number] };
  light!: { texture: DataTexture; grid: Grid };

  constructor(private readonly ctx: GameContext, readonly data: CityStore, private readonly pool: WorkerPool, private readonly home: Home, tide: { value: number }) {
    super(data);
    this.root.name = 'hayling island';
    this.nearTypeAt = (x, z) => this.streamer.typeAt(x, z);
    this.streamer = new Streamer(ctx, workersFor(pool, AREA), tide, { city: data, owns: chunkInHayling, host: home.streamer });
    this.buoys = new Buoys(data.places, home.streamer.solid, inHayling, home.places);
    this.root.add(this.buoys.group);
    this.root.visible = false;
  }

  async prepare(mask: SeaMask, tide: { value: number }, inFrame: InFrame): Promise<void> {
    const { data, pool, home, streamer } = this;
    const { terrain, roads, ground, places } = data;
    const low = this.ctx.quality.level === 'low';
    // Each message copies some megabytes, so there is one in a frame.
    const base = { terrain: { ...terrain, far: { ...terrain.far, h: new Float32Array(0) } }, roads, ground, places };
    for (let i = 0; i < pool.size; i++) await inFrame(() => void pool.direct(i, 'base', base, AREA));
    this.told = true;
    const p = await pool.direct(0, 'prepare', null, AREA);
    for (let i = 1; i < pool.size; i++) await inFrame(() => void pool.direct(i, 'shared', { land: p.land, coast: p.coast, deck: p.deck, lamps: p.lamps }, AREA));
    this.ponds = p.lakes;
    const { x0, z0, step, nx, nz } = terrain;
    this.sea = { x0, z0, step, nx, nz, coast: p.coast, bed: p.bed };

    // The same metres for one pixel as in the picture of Portsmouth.
    const size = Math.round(((nx - 1) * step) / home.grid.mpp);
    const grid = overviewGrid(terrain, size);
    const parts = pool.size * 2;
    const pixels = new Uint8Array(grid.w * grid.h * 4);
    const light: Grid = { ...home.grid, w: Math.ceil((x0 + (nx - 1) * step - home.grid.x0) / home.grid.mpp) };
    const workers = workersFor(pool, AREA);
    // The streets round the gull come first: these jobs wait like a place some hundred metres away.
    const later = () => 400;
    const [joined, types] = await Promise.all([
      workers.ask('join', { sea: [home.sea, this.sea], lamps: [home.lamps, p.lamps], grid: light }, later),
      workers.ask('types', null, later),
      ...Array.from({ length: parts }, async (_, part) => {
        const strip = await workers.ask('overview', { size, part, parts }, later);
        if (strip) pixels.set(strip.pixels, Math.round((strip.grid.z0 - grid.z0) / grid.mpp) * grid.w * 4);
      }),
    ]);
    if (!joined || !types) throw new Error('The workers could not prepare Hayling Island.');
    await inFrame(() => this.useGround({ land: { ...terrain, h: p.land }, bed: p.bed, coast: p.coast, types, lakes: p.lakes.rings, deck: p.deck }));
    await inFrame(() => {
      const glow = lampGlow(p.lamps);
      this.mirror = lampMirror(glow, p.lamps);
      this.root.add(glow, this.mirror);
      this.useLamps(p.lamps);
    });
    await inFrame(() => {
      this.platforms = new Decks(ground, this, streamer.solid, inHayling);
      this.root.add(this.platforms.group);
    });
    const map = picture(pixels, grid.w, grid.h, low ? 2 : 8);
    this.useJoined(joined, light);
    await Promise.all([map, this.mask.texture, this.light.texture].map((t) => streamer.upload(t)));
    streamer.start(overviewMaterial(map, mask, grid.x0, grid.z0, grid.w * grid.mpp, grid.h * grid.mpp, tide));
  }

  private useJoined({ mask: m, lamps }: Joined, grid: Grid): void {
    this.mask = { texture: maskTexture(m.data, m.nx, m.nz), frame: [m.x0 - m.step / 2, m.z0 - m.step / 2, 1 / (m.nx * m.step), 1 / (m.nz * m.step)] };
    this.light = { texture: picture(lamps, grid.w, grid.h, 1, RedFormat), grid };
  }

  boundaryDistance(x: number, z: number): number {
    const { xs, zs } = this.city.ground.boundary;
    return ringDistance(xs, zs, x, z);
  }

  /** Brings the squares, also while the island is still out of sight. */
  stream(real: number): void {
    if (this.told) this.streamer.update(real, false);
  }

  update(tide: number): void {
    this.seaLevel = tide;
    this.buoys.update(tide, this.ctx.camera.position);
    this.platforms.update(tide);
  }
}
