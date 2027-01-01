/**
 * Streaming of the city. Every 2 km region has one far mesh for its buildings and one for its land. Around the
 * player, 500 m chunks with more detail take their place: ground pictures, facades, road paint, street furniture.
 * The workers build all of it. The main thread adds one heavy item for each frame.
 */
import { BufferAttribute, DynamicDrawUsage, Group, Mesh, type BufferGeometry, type DataTexture, type Material, type Object3D, type ShaderMaterial, type Texture, type WebGLRenderer } from 'three';
import { CHUNK_SIZE, REGION_SIZE, type CityStore } from '../core/city';
import type { GameContext } from '../core/contracts';
import type { Quality } from '../core/quality';
import { BLOCK, quarter } from './build/far-buildings';
import { chunkRange, TYPE_CELL, type FarGround } from './build/ground';
import { depthMaterial, disposeMaterial, facadeMaterial, farMaterial, groundMaterial, markingMaterial, solidMaterial } from './materials';
import { attribute, ballOf, bounds, facadeParts, farGeometry, FAR_EDGE, FAR_SCALE, FAR_Y0, markingGeometry, picture, piecesOf, reachOf, solidGeometry } from './render/meshes';
import type { TreeList } from './build/trees';
import type { AreaWorkers } from './worker/pool';
import type { Tasks } from './worker/protocol';

type LayerName = 'ground' | 'buildings' | 'detail';

interface Layer {
  /** Level on the screen now, 0 = none. */
  have: number;
  /** Level that was asked from the workers, or "have". */
  asked: number;
  objects: Object3D[];
  release: (() => void)[];
}

export interface Chunk {
  cx: number;
  cz: number;
  region: Region | undefined;
  distance: number;
  /** Shapes of this chunk in the far mesh: 0 all, 1 coarse, 2 plain blocks, 3 the larger half of the blocks. */
  far: number;
  layers: Record<LayerName, Layer>;
  /** Ground classes on a 2 m raster, when the ground is loaded. */
  types: Uint8Array | null;
  detail: Omit<Tasks['detail']['result'], 'markings' | 'props'> | null;
}

interface Far {
  mesh: Mesh;
  full: Uint32Array;
  blocks: Int32Array;
  layer: LayerName;
  dirty: boolean;
}

export interface Region {
  i: number;
  j: number;
  distance: number;
  /** The workers have the buildings of this region. */
  told: boolean;
  asked: boolean;
  treesAsked: boolean;
  exists: boolean;
  /** Four squares of 1 km, so the parts behind the camera are not drawn. */
  buildings: (Far | undefined)[] | null;
  land: Far | null;
  trees: TreeList | null;
}

interface Step {
  run: () => void;
  bytes: number;
}

/** Distance limits in metres for level 1, 2, 3 of each layer. */
function limits(q: Quality): Record<LayerName, readonly number[]> {
  if (q.level === 'low') return { ground: [750, 130, 0], buildings: [q.detailDistance * 0.6, 90], detail: [160] };
  if (q.level === 'medium') return { ground: [1250, 480, 130], buildings: [q.detailDistance * 0.5, 150], detail: [280] };
  return { ground: [1700, 650, 180], buildings: [q.detailDistance * 0.75, 270], detail: [520] };
}
const CELLS = CHUNK_SIZE / TYPE_CELL;
const BIAS: Record<LayerName, number> = { ground: 0, buildings: 30, detail: 110 };
/** Beyond this distance the far city uses its coarse shapes, metres. */
const COARSE = { low: 320, medium: 600, high: 1300 } as const;
/** Beyond this distance the houses of the far city are plain blocks, metres. */
const HORIZON = { low: 800, medium: 1300, high: 2700 } as const;
/** Beyond this distance only the larger half of these blocks is drawn, metres. The others are lower than two pixels there. */
const SPARSE = { low: 2000, medium: 2800, high: 6500 } as const;
/** The smallest shapes on the buildings are drawn up to this distance, metres. */
const FINE = 110;
/** Lamp posts, benches and bins throw shadows up to this distance, metres. Further away the shadows are too thin to see. */
const THIN_SHADOW = { low: 0, medium: 40, high: 90 } as const;
/** The tops of garden walls, sheds and bushes are drawn up to this distance from their chunk, metres. */
const GARDEN = { low: 10, medium: 40, high: 80 } as const;
/** Bytes that may go to the graphics card in one frame. */
const FRAME_BYTES = 2.6e6;
/** Bytes of index lists that may be written in one frame. */
const SIFT_BYTES = 6e5;

export class Streamer {
  readonly root = new Group();
  readonly regions: Region[] = [];
  readonly chunks: Chunk[] = [];
  /** Called when the detail of a chunk comes or goes. */
  onDetail: (chunk: Chunk, shown: boolean) => void = () => {};
  onRegion: (region: Region) => void = () => {};
  private readonly byKey = new Map<number, Chunk>();
  /** The streamers of all areas share one list, so together they do no more in a frame than one. */
  private readonly steps: Step[];
  private readonly uncull: Object3D[] = [];
  readonly facade: Material;
  /** Depth of the walls. A phone sorts hidden pixels out by itself, so the extra pass would only cost time there. */
  readonly depth: ShaderMaterial | null;
  readonly solid: Material;
  readonly far: Material;
  readonly paint: Material;
  /** Near buildings that wait for their shader. The far city stands in their place until then. */
  private held: (() => void)[] | null;
  private overview: Material | null = null;
  private scanX = Infinity;
  private scanZ = Infinity;
  private wait = 0;
  private loading = 0;
  private level = '';

  /** Squares of 500 m that this streamer draws. */
  private owns: (cx: number, cz: number) => boolean = () => true;
  /** A later area stays out of sight until all of it can take over its squares at once. */
  private closed = false;
  private readonly city: CityStore;

  /** "guest" is for an area that comes later: its files, its squares, and the streamer that was here first. */
  constructor(
    private readonly ctx: GameContext, private readonly pool: AreaWorkers, private readonly tide: { value: number },
    private readonly guest: { city: CityStore; owns: (cx: number, cz: number) => boolean; host: Streamer } | null = null,
  ) {
    this.root.name = 'city';
    this.city = guest?.city ?? ctx.city;
    // Nothing in the city moves, and show() has set all places. Without this the renderer would visit some 230 meshes in
    // each picture to find that out again.
    this.root.updateMatrixWorld = () => {};
    if (guest) {
      const { host, owns } = guest;
      ({ facade: this.facade, depth: this.depth, solid: this.solid, far: this.far, paint: this.paint, steps: this.steps } = host);
      this.held = host.held && [];
      this.owns = owns;
      this.closed = true;
    } else {
      this.facade = facadeMaterial();
      this.depth = ctx.quality.touch ? null : depthMaterial();
      this.solid = solidMaterial();
      this.far = farMaterial();
      this.paint = markingMaterial();
      this.steps = [];
      this.held = [];
    }
    const range = chunkRange(this.city.terrain);
    const side = REGION_SIZE / CHUNK_SIZE;
    for (let i = Math.floor(range.x0 / side); i <= Math.floor(range.x1 / side); i++) {
      for (let j = Math.floor(range.z0 / side); j <= Math.floor(range.z1 / side); j++) {
        this.regions.push({ i, j, distance: Infinity, told: false, asked: false, treesAsked: false, exists: this.city.hasRegion(i, j), buildings: null, land: null, trees: null });
      }
    }
    const empty = (): Layer => ({ have: 0, asked: 0, objects: [], release: [] });
    for (let cx = range.x0; cx <= range.x1; cx++) {
      for (let cz = range.z0; cz <= range.z1; cz++) {
        if (!this.owns(cx, cz)) continue;
        const i = Math.floor(cx / side), j = Math.floor(cz / side);
        const region = this.regions.find((r) => r.i === i && r.j === j);
        const chunk: Chunk = { cx, cz, region, distance: Infinity, far: 2, layers: { ground: empty(), buildings: empty(), detail: empty() }, types: null, detail: null };
        this.chunks.push(chunk);
        this.byKey.set(key(cx, cz), chunk);
      }
    }
  }

  chunkAt(x: number, z: number): Chunk | undefined {
    return this.byKey.get(key(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
  }

  /** Ground class from the fine raster of a loaded square, or -1. */
  typeAt(x: number, z: number): number {
    const chunk = this.chunkAt(x, z);
    if (!chunk?.types) return -1;
    const c = Math.min(CELLS - 1, Math.floor((x - chunk.cx * CHUNK_SIZE) / TYPE_CELL));
    const r = Math.min(CELLS - 1, Math.floor((z - chunk.cz * CHUNK_SIZE) / TYPE_CELL));
    return chunk.types[r * CELLS + c]!;
  }

  /** The city-wide data is ready: the land can be shown. */
  start(overview: Material): void {
    this.overview = overview;
  }

  /** The facade shader is ready: near buildings can be shown without a stop of the game. */
  openFacades(): void {
    const held = this.held ?? [];
    this.held = null;
    for (const add of held) add();
  }

  /**
   * True when the place of the player can be shown: land, far city and the ground under the player. The near buildings
   * may come later when their shader is not ready, because the far city shows them until then.
   */
  complete(x: number, z: number): boolean {
    const chunk = this.chunkAt(x, z);
    const near = this.regions.filter((r) => r.distance < 600);
    return this.steps.length === 0 && near.every((r) => r.land && (!r.exists || r.buildings)) && (!chunk || (chunk.layers.ground.have > 0 && (this.held !== null || chunk.layers.buildings.have > 0 || !chunk.region?.exists)));
  }

  /** An area that is still out of sight: everything that the player will see of it is on the graphics card. */
  get settled(): boolean {
    const view = this.ctx.quality.viewDistance * 1.35;
    return this.overview !== null && this.scanX !== Infinity && !this.steps.length && this.regions.every((r) => r.distance >= view || (r.land !== null && r.land.full.length > 0 && (!r.exists || r.buildings !== null)));
  }

  /** The area comes into sight. */
  open(): void {
    this.closed = false;
    this.wait = 0;
    this.siftAll();
  }

  /** Another streamer takes these squares over. */
  cede(gone: (cx: number, cz: number) => boolean): void {
    this.owns = (cx, cz) => !gone(cx, cz);
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]!;
      if (!gone(c.cx, c.cz)) continue;
      for (const name of NAMES) {
        c.layers[name].asked = 0;
        this.clear(c, name);
      }
      this.chunks.splice(i, 1);
      this.byKey.delete(key(c.cx, c.cz));
    }
    this.siftAll();
  }

  private siftAll(): void {
    for (const r of this.regions) for (const far of [r.land, ...(r.buildings ?? [])]) if (far?.full.length) this.sift(far);
  }

  /** Brings a picture to the graphics card in pieces, between the other work. */
  upload(t: DataTexture): Promise<void> {
    const pieces = piecesOf(this.ctx.renderer, t);
    return new Promise((done) => {
      for (const { bytes, run } of pieces) this.later(bytes, run);
      this.later(0, done);
    });
  }

  /** Milliseconds between two pictures, smoothed, and the time of the last one. */
  private beat = 16;
  private before = performance.now();

  update(real: number, hurry: boolean): void {
    for (const o of this.uncull) o.frustumCulled = true;
    this.uncull.length = 0;
    const { x, z } = this.ctx.player.position;
    this.wait -= real;
    if (hurry || this.wait <= 0 || Math.hypot(x - this.scanX, z - this.scanZ) > 25 || this.level !== this.ctx.quality.level) {
      this.wait = 0.4;
      this.scanX = x;
      this.scanZ = z;
      this.level = this.ctx.quality.level;
      this.scan();
    }
    const started = performance.now();
    // An eighth of the time between two pictures, so the streets do not take minutes on a computer that shows few of them.
    this.beat += (Math.min(1000, started - this.before) - this.beat) * 0.3;
    this.before = started;
    const time = Math.max(3, this.beat / 8);
    const most = (FRAME_BYTES * time) / 3;
    let bytes = 0;
    while (!this.guest && this.steps.length && (bytes === 0 || hurry || (bytes + this.steps[0]!.bytes < most && performance.now() - started < time))) {
      const step = this.steps.shift()!;
      step.run();
      bytes += step.bytes;
    }
    // Only some index lists for each frame, because all of them together have many megabytes.
    let sifted = 0;
    for (const r of this.regions) {
      if (r.land?.dirty) sifted += this.sift(r.land);
      for (const far of r.buildings ?? []) if (far?.dirty && (hurry || sifted < SIFT_BYTES)) sifted += this.sift(far);
      if (!hurry && sifted >= SIFT_BYTES) break;
    }
  }

  // -------------------------------------------------------------- what should be loaded

  private scan(): void {
    const { player, quality, camera } = this.ctx;
    const { x, y, z } = player.position;
    const up = Math.max(0, y - 20) * 0.6;
    const boxDistance = (x0: number, z0: number, side: number) => Math.hypot(Math.max(0, x0 - x, x - x0 - side), Math.max(0, z0 - z, z - z0 - side), up);
    const view = quality.viewDistance * 1.35;

    for (const r of this.regions) {
      r.distance = boxDistance(r.i * REGION_SIZE, r.j * REGION_SIZE, REGION_SIZE);
      const visible = r.distance < view;
      for (const far of r.buildings ?? []) if (far) far.mesh.visible = visible;
      if (r.land) r.land.mesh.visible = visible;
      if (this.overview && !r.land && visible) this.askLand(r);
      if (this.overview && r.told && !r.treesAsked) {
        r.treesAsked = true;
        void this.pool.ask('trees', { i: r.i, j: r.j }, () => r.distance + 400).then((t) => {
          if (!t) return;
          r.trees = t;
          this.onRegion(r);
        });
      }
    }
    // Two regions at a time, the nearest first.
    if (this.loading < 2) {
      let best: Region | null = null;
      for (const r of this.regions) if (r.exists && !r.asked && r.distance < view && (!best || r.distance < best.distance)) best = r;
      if (best) void this.loadRegion(best);
    }

    if (this.closed) return;
    const limit = limits(quality);
    const edge = Math.max(...NAMES.map((name) => limit[name][0]!));
    camera.getWorldDirection(forward);
    for (const c of this.chunks) {
      c.distance = boxDistance(c.cx * CHUNK_SIZE, c.cz * CHUNK_SIZE, CHUNK_SIZE);
      const { region, layers } = c;
      const shapes = c.distance > SPARSE[quality.level] * (c.far > 2 ? 0.97 : 1.02) ? 3 : c.distance > HORIZON[quality.level] * (c.far > 1 ? 0.95 : 1.03) ? 2 : c.distance > COARSE[quality.level] * (c.far > 0 ? 0.94 : 1.04) ? 1 : 0;
      if (shapes !== c.far) {
        c.far = shapes;
        this.mark(c, 'buildings');
      }
      // Most squares of the city are far away and have nothing that could change.
      if (c.distance >= edge && !(layers.ground.asked || layers.buildings.asked || layers.detail.asked || layers.ground.have || layers.buildings.have || layers.detail.have)) continue;
      for (const name of NAMES) {
        const layer = layers[name];
        const list = limit[name];
        let want = 0;
        for (let k = 0; k < list.length; k++) if (c.distance < list[k]!) want = k + 1;
        // Keep a finer level a little longer, so a bird on the border does not load it again and again.
        if (layer.have > want && c.distance < (list[layer.have - 1] ?? 0) * 1.15 + 40) want = layer.have;
        if (name !== 'buildings' && !this.overview) continue;
        // The ground waits too: its picture has the gardens, and they come from the houses.
        if (!region?.told && (name === 'buildings' || region?.exists)) continue;
        // After the start or a jump the small picture of the ground comes first. It is ready ten times sooner.
        if (name === 'ground' && !layer.have && want > 1) want = 1;
        if (want === layer.asked) continue;
        layer.asked = want;
        if (want === 0) this.clear(c, name);
        else if (want !== layer.have) this.ask(c, name, want);
      }
      for (const o of layers.buildings.objects) if ((o as Mesh).material === this.facade) o.renderOrder = 1 + Math.min(60, Math.floor(c.distance / 100));
      for (const o of layers.detail.objects) if (o.name.startsWith('props')) o.castShadow = c.distance < THIN_SHADOW[quality.level];
      for (const o of layers.ground.objects) o.renderOrder = 1.5 + Math.min(60, Math.floor(c.distance / 100));
    }
  }

  private priority(c: Chunk, name: LayerName, level: number): () => number {
    return () => {
      if (c.layers[name].asked !== level) return Infinity;
      const p = this.ctx.player.position;
      const dx = c.cx * CHUNK_SIZE + CHUNK_SIZE / 2 - p.x, dz = c.cz * CHUNK_SIZE + CHUNK_SIZE / 2 - p.z;
      const ahead = (dx * forward.x + dz * forward.z) / (Math.hypot(dx, dz) || 1);
      return c.distance * (1.35 - 0.35 * ahead) + BIAS[name] + (level > 1 ? 60 : 0);
    };
  }

  private ask(c: Chunk, name: LayerName, level: number): void {
    const { cx, cz } = c;
    const priority = this.priority(c, name, level);
    const wanted = () => c.layers[name].asked === level;
    if (name === 'buildings') {
      void this.pool.ask('buildings', { cx, cz, lod: level > 1 ? 0 : 1 }, priority).then((m) => m && wanted() && this.addBuildings(c, level, m));
    } else if (name === 'ground') {
      const top = Math.min(1024, this.ctx.quality.groundTexture);
      const size = level === 3 ? top : level === 2 ? Math.min(512, top) : 256;
      void this.pool.ask('ground', { cx, cz, size, step: level > 1 ? 10 : 0 }, priority).then((m) => m && wanted() && this.addGround(c, level, size, m));
    } else {
      void this.pool.ask('detail', { cx, cz }, priority).then((m) => m && wanted() && this.addDetail(c, m));
    }
  }

  private async loadRegion(r: Region): Promise<void> {
    r.asked = true;
    this.loading++;
    try {
      const data = await this.city.region(r.i, r.j);
      void this.pool.tell('region', data);
      r.told = true;
      this.onRegion(r);
      this.finishBorder(r);
      const near = () => r.distance;
      void this.pool.ask('far', { i: r.i, j: r.j }, near).then((m) => {
        if (!m) return;
        if (!m.index.length) {
          r.buildings = [];
          return;
        }
        const quarters: number[][] = [[], [], [], []];
        for (let k = 0; k < m.blocks.length; k += BLOCK) quarters[quarter(m.blocks[k]!, m.blocks[k + 1]!)]!.push(...m.blocks.subarray(k, k + BLOCK));
        const shapes = farGeometry(m, 4);
        r.buildings = quarters.map((blocks, q) => {
          if (!blocks.length) return undefined;
          const g = shapes[q]!;
          const mesh = new Mesh(g, this.far);
          mesh.scale.copy(FAR_SCALE);
          mesh.position.set(r.i * REGION_SIZE - FAR_EDGE, FAR_Y0, r.j * REGION_SIZE - FAR_EDGE);
          g.boundingSphere = ballOf(m.boxes, q);
          // The ball is measured in metres; undo the scale of the mesh, whose largest factor is FAR_SCALE.x.
          g.boundingSphere.center.sub(mesh.position).divide(FAR_SCALE);
          g.boundingSphere.radius /= FAR_SCALE.x;
          mesh.name = `far ${r.i}_${r.j}_${q}`;
          mesh.renderOrder = 70;
          return this.asFar(mesh, m.index, Int32Array.from(blocks), 'buildings');
        });
        this.later(m.position.byteLength + m.index.byteLength, () => {
          for (const far of r.buildings!) {
            if (!far) continue;
            this.show(far.mesh);
            far.dirty = true;
          }
        });
      });
    } catch (error) {
      console.error(error);
      r.asked = false;
    } finally {
      this.loading--;
    }
  }

  /** Gardens and walls look at the houses beside them. Squares at the border of a new region were made without its houses. */
  private finishBorder(r: Region): void {
    const x = r.i * REGION_SIZE, z = r.j * REGION_SIZE;
    for (const c of this.chunks) {
      if (c.region === r || !c.region?.told) continue;
      const cx = c.cx * CHUNK_SIZE, cz = c.cz * CHUNK_SIZE;
      if (cx > x + REGION_SIZE || cx + CHUNK_SIZE < x || cz > z + REGION_SIZE || cz + CHUNK_SIZE < z) continue;
      const { detail, ground } = c.layers;
      if (detail.asked) this.ask(c, 'detail', detail.asked);
      // The small picture is for squares far away, where nobody sees a garden.
      if (ground.asked > 1) this.ask(c, 'ground', ground.asked);
    }
  }

  private askLand(r: Region): void {
    const place = new Mesh();
    r.land = { mesh: place, full: new Uint32Array(0), blocks: new Int32Array(0), layer: 'ground', dirty: false };
    void this.pool.ask('terrain', { i: r.i, j: r.j }, () => r.distance * 0.5).then((m: FarGround | null) => {
      if (!m) return;
      const mesh = place as unknown as Mesh<BufferGeometry, Material>;
      mesh.geometry.dispose();
      mesh.geometry.setAttribute('position', attribute(m.position, 3));
      mesh.geometry.setAttribute('normal', attribute(m.normal, 4, true));
      mesh.geometry.setIndex(new BufferAttribute(m.index, 1));
      mesh.geometry.boundingSphere = bounds(r.i * REGION_SIZE, r.j * REGION_SIZE, REGION_SIZE, m.yMin, m.yMax, 0);
      mesh.material = this.overview!;
      mesh.receiveShadow = true;
      mesh.renderOrder = 71;
      mesh.name = `land ${r.i}_${r.j}`;
      r.land = this.asFar(place, m.index, m.blocks, 'ground');
      this.later(m.position.byteLength, () => {
        this.show(place);
        r.land!.dirty = true;
      });
    });
  }

  private asFar(mesh: Mesh, full: Uint32Array, blocks: Int32Array, layer: LayerName): Far {
    // Room for the finest shapes of all chunks in this mesh.
    let size = 0;
    for (let k = 0; k < blocks.length; k += BLOCK) size += Math.max(blocks[k + 3]!, blocks[k + 5]!, blocks[k + 7]!);
    const index = attribute(new Uint32Array(size), 1);
    index.setUsage(DynamicDrawUsage);
    mesh.geometry.setIndex(index);
    return { mesh, full, blocks, layer, dirty: false };
  }

  /** Takes the near chunks out of a far mesh. Returns the number of bytes for the graphics card. */
  private sift(far: Far): number {
    far.dirty = false;
    // A near chunk can arrive before the far mesh of its region. That mesh is marked again when it comes.
    const index = far.mesh.geometry.index;
    if (!index) return 0;
    // The list of the last time lives only on the graphics card. All lists together would take 17 MB.
    if (!index.array.length) index.array = new Uint32Array(index.count);
    const out = index.array as Uint32Array;
    let used = 0;
    for (let k = 0; k < far.blocks.length; k += BLOCK) {
      if (this.closed || !this.owns(far.blocks[k]!, far.blocks[k + 1]!)) continue;
      const chunk = this.byKey.get(key(far.blocks[k]!, far.blocks[k + 1]!));
      if (chunk && chunk.layers[far.layer].have > 0) continue;
      const shapes = chunk?.far ?? 2;
      const level = 2 + Math.min(2, shapes) * 2;
      const first = far.blocks[k + level]!, all = far.blocks[k + level + 1]!;
      const count = shapes === 3 && far.layer === 'buildings' ? Math.ceil(all / 6) * 3 : all;
      out.set(far.full.subarray(first, first + count), used);
      used += count;
    }
    index.clearUpdateRanges();
    if (used) index.addUpdateRange(0, used);
    index.needsUpdate = true;
    far.mesh.geometry.setDrawRange(0, used);
    return used * 4;
  }

  // -------------------------------------------------------------- results from the workers

  private later(bytes: number, run: () => void): void {
    this.steps.push({ run, bytes });
  }

  /** Adds an object and draws it once, also behind the camera, so the upload does not wait for a turn of the head. */
  private show(object: Object3D): void {
    this.root.add(object);
    object.updateMatrixWorld(true);
    object.matrixAutoUpdate = false;
    if (object.frustumCulled) {
      object.frustumCulled = false;
      this.uncull.push(object);
    }
  }

  private clear(c: Chunk, name: LayerName): void {
    const layer = c.layers[name];
    for (const o of layer.objects) o.removeFromParent();
    for (const f of layer.release) f();
    layer.objects = [];
    layer.release = [];
    if (name === 'detail' && c.detail) {
      this.onDetail(c, false);
      c.detail = null;
    }
    if (layer.have) this.mark(c, name);
    layer.have = 0;
  }

  private mark(c: Chunk, name: LayerName): void {
    const { region } = c;
    const far = name === 'buildings' ? region?.buildings?.[quarter(c.cx, c.cz)] : name === 'ground' ? region?.land : null;
    if (far) far.dirty = true;
  }

  private swap(c: Chunk, name: LayerName, level: number, meshes: Mesh[], release: (() => void)[]): void {
    this.clear(c, name);
    const layer = c.layers[name];
    layer.have = level;
    layer.objects = meshes;
    layer.release = [...meshes.map((m) => () => m.geometry.dispose()), ...release];
    for (const m of meshes) this.show(m);
    this.mark(c, name);
  }

  private addBuildings(c: Chunk, level: number, m: Tasks['buildings']['result']): void {
    if (this.held) {
      this.held.push(() => this.addBuildings(c, level, m));
      return;
    }
    this.later(m.position.length * 12, () => {
      if (c.layers.buildings.asked !== level) return;
      const meshes: Mesh[] = [];
      if (m.index.length) {
        const parts = facadeParts(m);
        for (const { geometry: g, first, fine, end, reach } of parts) {
          if (end === first) continue;
          const mesh = new Mesh(g, this.facade);
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.name = `buildings ${c.cx}_${c.cz}`;
          mesh.renderOrder = 1 + Math.min(60, Math.floor(c.distance / 100));
          if (end > fine) hideFine(mesh, first, fine, end, reach + FINE);
          meshes.push(mesh);
          if (!this.depth) continue;
          const depth = new Mesh(g, this.depth);
          depth.name = 'depth of buildings';
          depth.onBeforeRender = mesh.onBeforeRender;
          meshes.push(depth);
        }
      }
      this.swap(c, 'buildings', level, meshes, []);
    });
  }

  private addGround(c: Chunk, level: number, size: number, m: Tasks['ground']['result']): void {
    const sharp = this.ctx.quality.level === 'high' ? 8 : this.ctx.quality.level === 'medium' ? 4 : 2;
    const paint = picture(m.paint, size, size, sharp);
    const field = picture(m.field, size, size, sharp);
    const renderer: WebGLRenderer = this.ctx.renderer;
    // Once out of date is always out of date: a picture with a missing piece must not come back.
    let old = false;
    const stale = () => (old ||= c.layers.ground.asked !== level);
    for (const p of [paint, field]) for (const { bytes, run } of piecesOf(renderer, p)) this.later(bytes, () => void (stale() || run()));
    this.later(m.position.byteLength + m.index.byteLength + m.structures.position.length * 6, () => {
      if (stale()) {
        paint.dispose();
        field.dispose();
        return;
      }
      const material = groundMaterial(paint, field, m.grid.x0, m.grid.z0, m.grid.mpp * size, this.tide);
      const land = new Mesh(terrainGeometry(m), material);
      land.geometry.boundingSphere = bounds(c.cx * CHUNK_SIZE, c.cz * CHUNK_SIZE, CHUNK_SIZE, m.yMin, m.yMax, 0);
      land.receiveShadow = true;
      land.name = `ground ${c.cx}_${c.cz}`;
      land.renderOrder = 1.5 + Math.min(60, Math.floor(c.distance / 100));
      const meshes: Mesh[] = [land];
      if (m.structures.index.length) {
        const s = new Mesh(solidGeometry(m.structures, ballOf(m.structures.box)), this.solid);
        s.castShadow = s.receiveShadow = true;
        s.name = `structures ${c.cx}_${c.cz}`;
        meshes.push(s);
      }
      this.swap(c, 'ground', level, meshes, [farewell(material, paint, field)]);
      c.types = m.types;
    });
  }

  private addDetail(c: Chunk, m: Tasks['detail']['result']): void {
    this.later(m.markings.position.length * 12 + m.props.position.length * 6, () => {
      if (c.layers.detail.asked !== 1) return;
      const meshes: Mesh[] = [];
      if (m.markings.index.length) {
        const mesh = new Mesh(markingGeometry(m.markings, ballOf(m.markings.box)), this.paint);
        mesh.receiveShadow = true;
        mesh.renderOrder = -20;
        mesh.name = `markings ${c.cx}_${c.cz}`;
        meshes.push(mesh);
      }
      if (m.props.index.length) {
        const mesh = new Mesh(solidGeometry(m.props, ballOf(m.props.box)), this.solid);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = `props ${c.cx}_${c.cz}`;
        const { fine } = m.props, end = m.props.index.length;
        if (end > fine) hideFine(mesh, 0, fine, end, reachOf(m.props.box) + GARDEN[this.ctx.quality.level]);
        meshes.push(mesh);
      }
      this.swap(c, 'detail', 1, meshes, []);
      c.detail = { heads: m.heads, flags: m.flags, bulbs: m.bulbs, drives: m.drives };
      this.onDetail(c, true);
    });
  }

  /** Everything that is still on its way, for tests and for the start screen. */
  get busy(): number {
    return this.pool.pending + this.steps.length + this.loading;
  }
}

// These two stand alone on purpose. A function that lives as long as its mesh keeps everything alive that stands around
// it, and inside the methods above that would be all the arrays from the worker: some 60 MB for the whole neighbourhood.

/** Chimney pots and copings are drawn only from close by, and never in the shadow map. */
function hideFine(mesh: Mesh, first: number, fine: number, end: number, far: number): void {
  const g = mesh.geometry;
  const { center } = g.boundingSphere!;
  mesh.onBeforeShadow = () => g.setDrawRange(first, fine - first);
  mesh.onAfterShadow = () => g.setDrawRange(first, end - first);
  mesh.onBeforeRender = (_r, _s, camera) => {
    const eye = camera.position;
    const near = Math.abs(center.x - eye.x) < far && Math.abs(center.z - eye.z) < far && eye.y - center.y < FINE + 20;
    g.setDrawRange(first, (near ? end : fine) - first);
  };
}

function farewell(material: Material, ...pictures: Texture[]): () => void {
  return () => {
    disposeMaterial(material);
    for (const p of pictures) p.dispose();
  };
}

function terrainGeometry(m: { position: Float32Array; normal: Int8Array; index: Uint32Array }) {
  const g = new Mesh().geometry;
  g.setAttribute('position', attribute(m.position, 3));
  g.setAttribute('normal', attribute(m.normal, 4, true));
  g.setIndex(attribute(m.index, 1));
  return g;
}

const NAMES: readonly LayerName[] = ['ground', 'buildings', 'detail'];
const key = (cx: number, cz: number) => (cx + 4096) * 8192 + cz + 4096;
const forward = new Mesh().position.clone();
