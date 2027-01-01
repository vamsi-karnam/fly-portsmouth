/** City worker: builds meshes and textures away from the main thread. */
import { BUILDING, BUILDING_FLAG, CHUNK_SIZE, PLACE, REGION_SIZE } from '../../core/city';
import { nearBuildings } from '../build/buildings';
import { chunkKey, RegionIndex, StreetIndex, type Building } from '../build/city-index';
import { farBuildings } from '../build/far-buildings';
import { bulbStrings } from '../build/bulbs';
import { farGround, groundChunk } from '../build/ground';
import { drawnGrid, triangleHeight, type HeightGrid } from '../build/heights';
import { findLakes, lakeMesh, shoresOf, type Lake, type Shore } from '../build/lakes';
import { join, lampsOf as lampsIn, seaMask } from '../build/join';
import { markings, roadTopology, type RoadTopology } from '../build/markings';
import { driveways, gardenThings, gardenWalls } from '../build/gardens';
import { gateways } from '../build/gateways';
import { makePlots, type Plot } from '../build/plots';
import { groundAreas, LAMP_STRIDE, openCoast, paintOverview, prepare, typeRaster, wallLines, type Area, type BaseData } from '../build/prepare';
import { chunkProps } from '../build/props';
import { SolidBuffer } from '../build/solid-buffer';
import { bridges, lakeBanks, quayWalls, rocks } from '../build/structures';
import { regionTrees } from '../build/trees';
import type { Reply, Request, Shared, TaskName, Tasks } from './protocol';

const none: never[] = [];
const KEEP_PLOTS = 12;

const push = (map: Map<number, number[]>, key: number, value: number) => {
  const list = map.get(key);
  if (list) {
    if (list[list.length - 1] !== value) list.push(value);
  } else map.set(key, [value]);
};
const chunkOf = (v: number) => Math.floor(v / CHUNK_SIZE);

type Run = { [K in TaskName]: (args: Tasks[K]['args']) => Tasks[K]['result'] };

/** Everything that the worker knows about one area of the game (see src/core/areas.ts), and its jobs. */
function areaJobs(area: number): Run {
  let base!: BaseData;
  let areas: Area[] = [];
  let walls: Float32Array[] = [];
  let beaches: Float32Array[] = [];
  let streets!: StreetIndex;
  let topology!: RoadTopology;
  let shared!: Shared;
  let grid!: HeightGrid;
  let lakes: Lake[] = [];
  let shores: Shore[] | null = null;
  const regions = new Map<string, RegionIndex>();
  const edgesOf = new Map<number, number[]>();
  const lampsOf = new Map<number, number[]>();
  const placesOf = new Map<number, number[]>();
  const controlsOf = new Map<number, number[]>();
  const height = (x: number, z: number) => triangleHeight(grid, x, z);
  const regionAt = (cx: number, cz: number) => regions.get(`${Math.floor((cx * CHUNK_SIZE) / REGION_SIZE)}_${Math.floor((cz * CHUNK_SIZE) / REGION_SIZE)}`);

  /** Items whose light, shade or paint can reach over the chunk border. */
  function around(map: Map<number, number[]>, cx: number, cz: number): number[] {
    const out: number[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const v of map.get(chunkKey(cx + i, cz + j)) ?? none) out.push(v);
    return out;
  }

  function buildingsAround(cx: number, cz: number): Building[] {
    const out: Building[] = [];
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = regionAt(cx + i, cz + j)?.byChunk.get(chunkKey(cx + i, cz + j));
        if (list) for (const b of list) out.push(b);
      }
    }
    return out;
  }

  /** Gardens of the last chunks. The ground pictures of a chunk and its walls ask for the same ones. */
  const plotsOf = new Map<number, readonly Plot[]>();
  function plotsAt(cx: number, cz: number): readonly Plot[] {
    const key = chunkKey(cx, cz);
    let plots = plotsOf.get(key);
    if (!plots) {
      plots = makePlots(cx, cz, {
        roads: base.roads, areas, streets, edges: new Set(around(edgesOf, cx, cz)), buildings: buildingsAround(cx, cz),
        indexOf: (b) => regions.get(`${b.region.i}_${b.region.j}`),
      });
    } else plotsOf.delete(key);
    plotsOf.set(key, plots);
    if (plotsOf.size > KEEP_PLOTS) plotsOf.delete(plotsOf.keys().next().value!);
    return plots;
  }

  function useShared(s: Shared): void {
    shared = s;
    grid = { ...base.terrain, h: s.land };
    lakes = findLakes(areas, s.coast, base.terrain);
    shores = null;
    for (let i = 0; i < s.lamps.count; i++) push(lampsOf, chunkKey(chunkOf(s.lamps.data[i * LAMP_STRIDE]!), chunkOf(s.lamps.data[i * LAMP_STRIDE + 2]!)), i);
  }

  /** Bridge height as a function, for the paint on the deck. */
  function deckHeight(edge: number): ((x: number, z: number) => number) | null {
    const { start, xs, zs } = base.roads.lines;
    const from = start[edge]!, to = start[edge + 1]!;
    if (Number.isNaN(shared.deck[from]!)) return null;
    return (x, z) => {
      let best = Infinity;
      let y = 0;
      for (let k = from; k < to - 1; k++) {
        const ex = xs[k + 1]! - xs[k]!, ez = zs[k + 1]! - zs[k]!;
        const t = Math.min(1, Math.max(0, ((x - xs[k]!) * ex + (z - zs[k]!) * ez) / (ex * ex + ez * ez || 1)));
        const d = (x - xs[k]! - ex * t) ** 2 + (z - zs[k]! - ez * t) ** 2;
        if (d < best) {
          best = d;
          y = shared.deck[k]! + (shared.deck[k + 1]! - shared.deck[k]!) * t;
        }
      }
      return y + 0.05;
    };
  }

  return {
    base(args) {
      base = args;
      areas = groundAreas(base.ground);
      walls = wallLines(base.ground, areas);
      beaches = openCoast(base.ground);
      streets = new StreetIndex(base.roads);
      topology = roadTopology(base.roads);
      const { start, xs, zs } = base.roads.lines;
      for (let e = 0; e < base.roads.count; e++) {
        for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
          const xa = chunkOf(Math.min(xs[k]!, xs[k + 1]!) - 10), xb = chunkOf(Math.max(xs[k]!, xs[k + 1]!) + 10);
          const za = chunkOf(Math.min(zs[k]!, zs[k + 1]!) - 10), zb = chunkOf(Math.max(zs[k]!, zs[k + 1]!) + 10);
          for (let cx = xa; cx <= xb; cx++) for (let cz = za; cz <= zb; cz++) push(edgesOf, chunkKey(cx, cz), e);
        }
      }
      const { places } = base;
      for (let i = 0; i < places.count; i++) push(placesOf, chunkKey(chunkOf(places.x[i]!), chunkOf(places.z[i]!)), i);
      const c = base.roads.controls;
      for (let i = 0; i < c.edge.length; i++) push(controlsOf, c.edge[i]!, i);
      return null;
    },
    prepare() {
      const p = prepare(base);
      // The files of Hayling Island hold some streets of Eastney, so its own ones fit to them. Portsmouth has their lamps.
      if (area) p.lamps = lampsIn(p.lamps, true);
      useShared({ land: p.land.slice(), coast: p.coast.slice(), deck: p.deck.slice(), lamps: { count: p.lamps.count, data: p.lamps.data.slice(), kind: p.lamps.kind.slice() } });
      return { ...p, lakes: lakeMesh(lakes), mask: seaMask(p.coast, p.bed) };
    },
    shared(args) {
      useShared(args);
      return null;
    },
    overview({ size, part, parts }) {
      return paintOverview(base, areas, shared.coast, shared.lamps, size, part, parts);
    },
    types() {
      return typeRaster(base, areas, shared.coast);
    },
    join(args) {
      return join(args);
    },
    region(region) {
      const index = new RegionIndex(region);
      regions.set(`${region.i}_${region.j}`, index);
      // Gardens at the border of this region were made without its houses.
      plotsOf.clear();
      // A mapped shop or cafe inside a building gives it a shop front.
      const { places } = base;
      for (let i = 0; i < places.count; i++) {
        const type = places.type[i]!;
        if (type < PLACE.fastFood || type > PLACE.shop || type === PLACE.pub) continue;
        const b = index.cover(places.x[i]!, places.z[i]!, null);
        if (b && b.area < 900 && [BUILDING.generic, BUILDING.terrace, BUILDING.shop, BUILDING.semi].includes(b.type as 0)) b.flags |= BUILDING_FLAG.shopfront;
      }
      return null;
    },
    terrain({ i, j }) {
      return farGround(i, j, grid, shared.coast);
    },
    trees({ i, j }) {
      const index = regions.get(`${i}_${j}`)!;
      return regionTrees(index.region, index, areas, grid);
    },
    far({ i, j }) {
      return farBuildings(regions.get(`${i}_${j}`)!, i * REGION_SIZE, j * REGION_SIZE);
    },
    buildings({ cx, cz, lod }) {
      const index = regionAt(cx, cz);
      return nearBuildings(index?.byChunk.get(chunkKey(cx, cz)) ?? none, index!, streets, lod);
    },
    ground({ cx, cz, size, step }) {
      const edges = edgesOf.get(chunkKey(cx, cz)) ?? none;
      const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
      // Coarse triangles would cut across the narrow level shelf behind a quay wall.
      const walled = walls.some((line) => {
        for (let i = 0; i < line.length; i += 2) if (line[i]! > x0 - 60 && line[i]! < x0 + CHUNK_SIZE + 60 && line[i + 1]! > z0 - 60 && line[i + 1]! < z0 + CHUNK_SIZE + 60) return true;
        return false;
      });
      const triangles = step || (walled ? 10 : 20);
      const chunk = groundChunk(cx, cz, size, triangles, {
        height: grid, coast: shared.coast, areas, walls, open: beaches, roads: base.roads, edges, lamps: shared.lamps, lampList: around(lampsOf, cx, cz), buildings: buildingsAround(cx, cz),
        plots: plotsAt(cx, cz),
      });
      const out = new SolidBuffer();
      quayWalls(out, walls, cx, cz, height);
      rocks(out, base.ground, cx, cz, height);
      // The bank ends at the ground as this square draws it.
      const drawn = drawnGrid(grid, x0, z0, CHUNK_SIZE, triangles);
      lakeBanks(out, (shores ??= shoresOf(lakes, areas)), cx, cz, (x, z) => triangleHeight(drawn, x, z));
      const { start, xs, zs } = base.roads.lines;
      bridges(out, base.roads, edges.filter((e) => chunkOf(xs[start[e]!]!) === cx && chunkOf(zs[start[e]!]!) === cz), shared.deck, height);
      return { ...chunk, structures: out.build() };
    },
    detail({ cx, cz }) {
      const key = chunkKey(cx, cz);
      const touching = edgesOf.get(key) ?? none;
      const { start, xs, zs } = base.roads.lines;
      const own = touching.filter((e) => chunkOf(xs[start[e]!]!) === cx && chunkOf(zs[start[e]!]!) === cz);
      const placeList = placesOf.get(key) ?? none;
      const lampList = lampsOf.get(key) ?? none;
      const own2 = areas.filter((a) => chunkOf((a.x0 + a.x1) / 2) === cx && chunkOf((a.z0 + a.z1) / 2) === cz);
      const paint = markings(own, controlsOf, placeList, own2, { roads: base.roads, topology, places: base.places, areas, height, deckHeight });
      const out = new SolidBuffer();
      const extra = chunkProps(out, cx, cz, touching, controlsOf, lampList, placeList, own2, { roads: base.roads, topology, places: base.places, lamps: shared.lamps, height, region: regionAt(cx, cz) ?? null });
      const index = regionAt(cx, cz);
      if (index) gateways(out, base.roads, own, index, height);
      const plots = plotsAt(cx, cz);
      const first = out.triangles;
      gardenWalls(out, cx, cz, plots, height);
      out.startFine();
      gardenThings(out, cx, cz, plots, height, first);
      return { markings: paint, props: out.build(), ...extra, bulbs: bulbStrings(shared.lamps, lampList, around(lampsOf, cx, cz)), drives: driveways(cx, cz, plots) };
    },
  };
}

const jobs: Run[] = [];

/** Collects the buffers of a result, so they move to the game without a copy. */
function buffers(value: unknown, out: Set<ArrayBuffer>): void {
  if (ArrayBuffer.isView(value)) out.add(value.buffer as ArrayBuffer);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) buffers(v, out);
}

addEventListener('message', (event: MessageEvent<Request>) => {
  const { id, task, args, area } = event.data;
  const started = performance.now();
  const reply: Reply = { id, ms: 0 };
  const move = new Set<ArrayBuffer>();
  try {
    const run = (jobs[area] ??= areaJobs(area));
    reply.result = (run[task] as (a: unknown) => unknown)(args);
    buffers(reply.result, move);
  } catch (error) {
    reply.error = error instanceof Error ? `${task}: ${error.stack ?? error.message}` : String(error);
  }
  reply.ms = performance.now() - started;
  (self as unknown as Worker).postMessage(reply, [...move]);
});
