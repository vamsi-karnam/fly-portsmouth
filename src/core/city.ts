/**
 * City data: loads the .fpb files in /city and gives typed, decoded views to all systems.
 * The data is an ODbL derivative of OpenStreetMap. See city/README.md.
 */
import { clearWays } from './misread';
import { decodeLines, loadContainer, type Column, type Container, type Lines } from './container';

export const REGION_SIZE = 2000;
export const CHUNK_SIZE = 500;

export const GROUND = {
  sea: 0, urban: 1, grass: 2, pitch: 3, garden: 4, shingle: 5, sand: 6, mud: 7, lake: 8, asphalt: 9, paved: 10,
  yard: 11, wood: 12, cemetery: 13, allotment: 14, rail: 15, playground: 16, dock: 17, saltmarsh: 18, promenade: 19,
  /** A deck on piles over water, and a floating pontoon in a marina. Both lie above the sea, not on the ground. */
  pier: 20, pontoon: 21,
  /** Farmland. Only Hayling Island has it: the few fields of Portsmouth are allotments in its files. */
  field: 22,
} as const;

export const ROAD = {
  motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, residential: 5, service: 6, livingStreet: 7,
  pedestrian: 8, footway: 9, cycleway: 10, path: 11, steps: 12, track: 13, rail: 14,
} as const;

export const ROAD_FLAG = {
  oneway: 1, bridge: 2, tunnel: 4, roundabout: 8, lit: 16, pavementLeft: 32, pavementRight: 64, cycleLane: 128,
  busOnly: 256, noMotor: 512, seafront: 1024,
  /** Set by the game: a road or path that climbs to a bridge over the railway. It has deck heights like a bridge. */
  ramp: 2048,
} as const;

/** Traffic controls that sit on an edge. */
export const CONTROL = { signal: 1, crossingSignal: 2, zebra: 3, giveWay: 4, stop: 5 } as const;

export const BUILDING = {
  generic: 0, terrace: 1, semi: 2, detached: 3, flats: 4, tower: 5, shop: 6, office: 7, industrial: 8, warehouse: 9,
  school: 10, church: 11, garage: 12, hospital: 13, civic: 14, hotel: 15, pub: 16, university: 17, station: 18,
  military: 19, shed: 20, canopy: 21, carPark: 22, stadium: 23, pier: 24, fort: 25, outline: 26,
} as const;

export const ROOF = { flat: 0, gabled: 1, hipped: 2, pyramid: 3, lean: 4, dome: 5, mansard: 6 } as const;

export const BUILDING_FLAG = {
  /** A hand-made landmark model replaces this building. Do not draw it when the model is shown. */
  landmark: 1,
  /** The ground floor has a shop front. */
  shopfront: 2,
  /** Outside the council boundary: draw it simply, without windows. */
  outline: 4,
  /** Bay windows on the front, common in Southsea and North End terraces. */
  bay: 8,
  /** Rear wing of the house just before it in the list: no front door, no chimney, no shop. */
  wing: 16,
  /**
   * Only for lean roofs. The high side of a lean roof is on the side of the vector (cos ridge, sin ridge).
   * With this flag it is on the other side.
   */
  leanFlip: 32,
  /** The outline is an estimate from the LiDAR surface, because OpenStreetMap has no outline here. */
  estimated: 64,
} as const;

export const PLACE = {
  busStop: 1, busShelter: 2, bench: 3, bin: 4, postBox: 5, phoneBox: 6, streetLamp: 7, signalPost: 8,
  fastFood: 10, cafe: 11, restaurant: 12, pub: 13, iceCream: 14, shop: 15,
  statue: 20, memorial: 21, artwork: 22, fountain: 23, flagpole: 24, viewpoint: 25, attraction: 26, museum: 27,
  bikeBay: 30, scooterBay: 31, taxi: 32, station: 33, ferryTerminal: 34, toilets: 35, lifebuoy: 36,
  buoy: 40, playground: 41, fishing: 42, bollard: 43, bandstand: 44, beachHut: 45,
} as const;

export interface Manifest {
  version: number;
  built: string;
  /** Where the buildings come from: outlines from the map, outlines from LiDAR, rear wings, tall parts, buildings outside the city. */
  counts?: { openstreetmap: number; lidar: number; wings: number; parts: number; outside: number };
  regions: { i: number; j: number; buildings: number; bytes: number }[];
  attribution: string[];
}

export interface TerrainData {
  /** Fine grid that covers the city. */
  x0: number; z0: number; step: number; nx: number; nz: number; h: Float32Array;
  /** Coarse grid that covers the far surroundings. */
  far: { x0: number; z0: number; step: number; nx: number; nz: number; h: Float32Array };
}

/** One entry is one edge between two junction nodes. Shape points run from node a to node b. */
export interface RoadData {
  count: number;
  lines: Lines;
  cls: Uint8Array;
  /** Carriageway width, metres. */
  width: Float32Array;
  lanesF: Uint8Array;
  lanesB: Uint8Array;
  /** Miles per hour. */
  speed: Uint8Array;
  flags: Uint16Array;
  layer: Int8Array;
  /** Index into places.names; 0 = no name. */
  name: Uint16Array;
  a: Uint16Array;
  b: Uint16Array;
  /** Annual average daily flow of motor vehicles, in hundreds. 0 = unknown. */
  flow: Uint16Array;
  nodeX: Float32Array;
  nodeZ: Float32Array;
  controls: {
    edge: Uint16Array;
    /** Distance along the edge from node a, metres. */
    at: Float32Array;
    type: Uint8Array;
    /** 1 = for traffic from a to b, -1 = from b to a, 0 = both. */
    dir: Int8Array;
    /** Controls with the same group belong to one junction. */
    group: Uint16Array;
  };
}

export interface GroundData {
  /** Rings in paint order. ring = 1 marks a hole of the outer ring before it. */
  rings: Lines;
  type: Uint8Array;
  ring: Uint8Array;
  /** Coast lines with the land on the left. kind: 0 beach or natural, 1 wall or quay, 2 pier, 3 rocks. */
  coast: Lines;
  coastKind: Uint8Array;
  /** Council boundary, closed ring, metres. */
  boundary: { xs: Float32Array; zs: Float32Array };
}

export interface PlaceData {
  count: number;
  type: Uint8Array;
  x: Float32Array;
  z: Float32Array;
  /** Heading in radians, 0 = north, clockwise. */
  yaw: Float32Array;
  /** Index into names; 0 = no name. */
  name: Uint16Array;
  names: string[];
}

export interface RegionData {
  i: number;
  j: number;
  count: number;
  /**
   * Outer rings, open (the last point is not repeated), counter-clockwise when seen from above.
   * The first wall (point 0 to point 1) is the front: it faces the street.
   */
  rings: Lines;
  /** Ground height at the building, metres AOD. */
  base: Float32Array;
  /** Height of the walls above base, metres. */
  eaves: Float32Array;
  /** Height of the roof above the eaves, metres. */
  rise: Float32Array;
  roof: Uint8Array;
  /** Direction of the ridge in radians, 0 = north, clockwise, below pi. */
  ridge: Float32Array;
  type: Uint8Array;
  /** Index into WALL_COLOURS and ROOF_COLOURS in src/core/palette.ts. */
  wall: Uint8Array;
  roofColour: Uint8Array;
  flags: Uint8Array;
  trees: { count: number; x: Float32Array; z: Float32Array; height: Float32Array; kind: Uint8Array };
}

const files = import.meta.glob('/city/**/*.fpb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const manifests = import.meta.glob('/city/**/manifest.json', { import: 'default', eager: true }) as Record<string, Manifest>;

const scaled = (source: Column, scale: number): Float32Array => {
  const out = new Float32Array(source.length);
  for (let i = 0; i < source.length; i++) out[i] = source[i]! * scale;
  return out;
};

// ---------------------------------------------------------------- byte columns (see docs/data-format.md)

/** Joins the low, high and optional top byte columns to signed integers. */
function joinBytes(c: Container<never>, name: string): Int32Array {
  const low = c.col(`${name}l`);
  const high = c.col(`${name}h`);
  const top = c.has(`${name}t`) ? c.col(`${name}t`) : null;
  const out = new Int32Array(low.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = top ? ((low[i]! | (high[i]! << 8) | (top[i]! << 16)) << 8) >> 8 : ((low[i]! | (high[i]! << 8)) << 16) >> 16;
  }
  return out;
}

/** The same, for columns that hold the step from the entry before. */
function joinSteps(c: Container<never>, name: string): Int32Array {
  const out = joinBytes(c, name);
  for (let i = 1; i < out.length; i++) out[i] = out[i]! + out[i - 1]!;
  return out;
}

/**
 * Lines from byte columns, metres. In rings each step from the third on is stored as its sum with the step two
 * places before, because walls come in parallel pairs.
 */
function unpackLines(c: Container<never>, prefix: string, rings: boolean): Lines {
  const n = c.col(`${prefix}n`);
  const x0 = joinSteps(c, `${prefix}x`);
  const z0 = joinSteps(c, `${prefix}z`);
  const dx = joinBytes(c, `${prefix}dx`);
  const dz = joinBytes(c, `${prefix}dz`);
  if (rings) {
    for (let i = 0, d = 0; i < n.length; i++) {
      for (let k = 2; k < n[i]! - 1; k++) {
        dx[d + k] = dx[d + k]! - dx[d + k - 2]!;
        dz[d + k] = dz[d + k]! - dz[d + k - 2]!;
      }
      d += n[i]! - 1;
    }
  }
  return decodeLines(n, x0, z0, dx, dz);
}

/** A height grid: each value is a step from the mean of its left and upper neighbour. Land is exact to 0.1 m. */
function unpackGrid(c: Container<never>, name: string, nx: number, nz: number): Float32Array {
  const steps = joinBytes(c, name);
  const value = new Int32Array(nx * nz);
  const out = new Float32Array(nx * nz);
  for (let row = 0, at = 0; row < nz; row++) {
    let left = row ? value[at - nx]! : 0;
    for (let k = 0; k < nx; k++, at++) {
      const guess = (left + (row ? value[at - nx]! : 0)) >> 1;
      left = guess + steps[at]! * (guess >= 20 ? 3 : guess > -35 ? 5 : 9);
      value[at] = left;
      out[at] = left / 10;
    }
  }
  return out;
}

export function decodeTerrain(source: Container<{ fine: number[]; far: number[] }>): TerrainData {
  const c = source as unknown as Container<never>;
  const [x0, z0, step, nx, nz] = source.meta.fine as [number, number, number, number, number];
  const [fx0, fz0, fstep, fnx, fnz] = source.meta.far as [number, number, number, number, number];
  return {
    x0, z0, step, nx, nz, h: unpackGrid(c, 'h', nx, nz),
    far: { x0: fx0, z0: fz0, step: fstep, nx: fnx, nz: fnz, h: unpackGrid(c, 'far', fnx, fnz) },
  };
}

export function decodeRoads(source: Container): RoadData {
  const c = source as unknown as Container<never>;
  const between = c.col('n');
  const count = between.length;
  const nodeX = joinSteps(c, 'nodeX'), nodeZ = joinSteps(c, 'nodeZ');
  const a = joinSteps(c, 'a'), b = joinBytes(c, 'b');
  const dx = joinBytes(c, 'dx'), dz = joinBytes(c, 'dz');
  for (let e = 0; e < count; e++) b[e] = b[e]! + a[e]!;
  // The file has only the points between the two nodes. The ends are the nodes.
  const start = new Uint32Array(count + 1);
  for (let e = 0; e < count; e++) start[e + 1] = start[e]! + between[e]! + 2;
  const xs = new Float32Array(start[count]!), zs = new Float32Array(xs.length);
  for (let e = 0, p = 0, d = 0; e < count; e++) {
    let x = nodeX[a[e]!]!, z = nodeZ[a[e]!]!;
    xs[p] = x / 10; zs[p++] = z / 10;
    for (let k = between[e]!; k > 0; k--, d++) {
      x += dx[d]!; z += dz[d]!;
      xs[p] = x / 10; zs[p++] = z / 10;
    }
    xs[p] = nodeX[b[e]!]! / 10; zs[p++] = nodeZ[b[e]!]! / 10;
  }
  return {
    count, lines: { start, xs, zs },
    cls: c.col('cls'), width: scaled(c.col('width'), 0.1), lanesF: c.col('lanesF'), lanesB: c.col('lanesB'),
    speed: c.col('speed'), flags: Uint16Array.from(joinBytes(c, 'flags')), layer: c.col('layer'), name: Uint16Array.from(joinBytes(c, 'name')),
    a: Uint16Array.from(a), b: Uint16Array.from(b), flow: Uint16Array.from(joinBytes(c, 'flow')),
    nodeX: scaled(nodeX, 0.1), nodeZ: scaled(nodeZ, 0.1),
    controls: {
      edge: Uint16Array.from(joinSteps(c, 'cEdge')), at: scaled(joinBytes(c, 'cAt'), 0.1), type: c.col('cType'), dir: c.col('cDir'),
      group: Uint16Array.from(joinBytes(c, 'cGroup')),
    },
  };
}

export function decodeGround(source: Container): GroundData {
  const c = source as unknown as Container<never>;
  return {
    rings: unpackLines(c, '', false),
    type: c.col('type'), ring: c.col('ring'),
    coast: unpackLines(c, 'c', false),
    coastKind: c.col('ckind'),
    boundary: { xs: scaled(c.col('bx'), 0.1), zs: scaled(c.col('bz'), 0.1) },
  };
}

export function decodePlaces(source: Container<{ names: string[] }>): PlaceData {
  const c = source as unknown as Container<never>;
  return {
    count: c.col('type').length, type: c.col('type'), x: scaled(joinSteps(c, 'x'), 0.1), z: scaled(joinSteps(c, 'z'), 0.1),
    yaw: scaled(c.col('yaw'), (Math.PI * 2) / 256), name: Uint16Array.from(joinBytes(c, 'name')), names: source.meta.names,
  };
}

const ridgeOf = (dx: number, dz: number): number => {
  const angle = Math.atan2(dx, -dz) % Math.PI;
  return angle < 0 ? angle + Math.PI : angle;
};

/** Width of a rear wing as a part of the house width. The same number is in tools/citydata/footprints.py. */
const WING_SHARE = 0.56;

export function decodeRegion(source: Container<{ i: number; j: number }>): RegionData {
  const c = source as unknown as Container<never>;
  const own = unpackLines(c, '', true);
  const single = own.start.length - 1;
  const rows = c.has('rN') ? c.col('rN') : new Uint8Array(0);
  const perHouse = rows.length ? c.col('hs') : new Uint8Array(0);
  let wings = 0;
  for (let k = 0; k < perHouse.length; k++) if (perHouse[k]! & 3) wings++;
  const count = single + perHouse.length + wings;
  const points = own.start[single]!;

  const start = new Uint32Array(count + 1);
  start.set(own.start);
  for (let k = single; k < count; k++) start[k + 1] = start[k]! + 4;
  const xs = new Float32Array(points + 4 * (count - single));
  const zs = new Float32Array(xs.length);
  xs.set(own.xs);
  zs.set(own.zs);

  const out: RegionData = {
    i: source.meta.i, j: source.meta.j, count, rings: { start, xs, zs },
    base: new Float32Array(count), eaves: new Float32Array(count), rise: new Float32Array(count), roof: new Uint8Array(count),
    ridge: new Float32Array(count), type: new Uint8Array(count), wall: new Uint8Array(count), roofColour: new Uint8Array(count),
    flags: new Uint8Array(count),
    trees: { count: 0, x: new Float32Array(0), z: new Float32Array(0), height: new Float32Array(0), kind: new Uint8Array(0) },
  };
  out.base.set(scaled(joinSteps(c, 'base'), 0.1));
  out.eaves.set(scaled(joinBytes(c, 'eaves'), 0.1));
  out.rise.set(scaled(c.col('rise'), 0.1));
  for (const name of ['roof', 'type', 'wall', 'roofColour', 'flags'] as const) out[name].set(c.col(name));
  const turn = c.col('ridge');
  for (let k = 0; k < single; k++) {
    const p = start[k]!;
    const front = Math.atan2(Math.round((xs[p + 1]! - xs[p]!) * 10), -Math.round((zs[p + 1]! - zs[p]!) * 10));
    const angle = (front + (turn[k]! * Math.PI) / 256) % Math.PI;
    out.ridge[k] = angle < 0 ? angle + Math.PI : angle;
  }
  if (rows.length) expandRows(c, out, rows, perHouse, single);

  const tx = joinSteps(c, 'tx');
  const tz = joinSteps(c, 'tz');
  out.trees = { count: tx.length, x: scaled(tx, 0.5), z: scaled(tz, 0.5), height: scaled(c.col('th'), 0.2), kind: c.col('tk') };
  return out;
}

/** Rows of joined houses are stored as one record each. This writes every house, and its rear wing after it. */
function expandRows(c: Container<never>, out: RegionData, rows: Column, perHouse: Column, at: number): void {
  const { start, xs, zs } = out.rings;
  const X = joinSteps(c, 'rX'), Z = joinSteps(c, 'rZ'), U = joinBytes(c, 'rU'), V = joinBytes(c, 'rV'), B = joinSteps(c, 'rB');
  const D = c.col('rD'), S = c.col('rS'), E = c.col('rE'), R = c.col('rR'), F = c.col('rF'), T = c.col('rT'), L = c.col('rL');
  const G = c.col('rG'), H = c.col('rH'), wall = c.col('hw'), roofColour = c.col('hc');
  const quad = (k: number, ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    const p = start[k]!;
    xs[p] = ax; zs[p] = az;
    xs[p + 1] = bx; zs[p + 1] = bz;
    xs[p + 2] = bx + nx; zs[p + 2] = bz + nz;
    xs[p + 3] = ax + nx; zs[p + 3] = az + nz;
  };
  // Sets the ridge direction, and the flag that tells on which side a lean roof is high.
  const lean = (k: number, ridgeX: number, ridgeZ: number, highX: number, highZ: number) => {
    const angle = ridgeOf(ridgeX, ridgeZ);
    out.ridge[k] = angle;
    if (Math.cos(angle) * highX + Math.sin(angle) * highZ < 0) out.flags[k] = out.flags[k]! | BUILDING_FLAG.leanFlip;
    else out.flags[k] = out.flags[k]! & ~BUILDING_FLAG.leanFlip;
  };
  for (let r = 0, h = 0, k = at; r < rows.length; r++) {
    const n = rows[r]!;
    const x0 = X[r]! / 10, z0 = Z[r]! / 10, ux = U[r]! / 10, uz = V[r]! / 10;
    const length = Math.hypot(ux, uz) || 1;
    // The inside is on the left of the front when seen from above.
    const inX = uz / length, inZ = -ux / length;
    const depth = D[r]! / 10;
    const slope = S[r]! / 10;
    for (let q = 0; q < n; q++, h++) {
      const f0 = q / n, f1 = (q + 1) / n;
      const bits = perHouse[h]!;
      const base = B[r]! / 10 + Math.min(slope * f0, slope * f1);
      quad(k, x0 + ux * f0, z0 + uz * f0, x0 + ux * f1, z0 + uz * f1, inX * depth, inZ * depth);
      out.base[k] = base;
      out.eaves[k] = E[r]! / 10;
      out.rise[k] = R[r]! / 10;
      out.roof[k] = F[r]!;
      out.type[k] = T[r]!;
      out.wall[k] = wall[h]!;
      out.roofColour[k] = roofColour[h]!;
      out.flags[k] = L[r]! | (bits & 4 ? BUILDING_FLAG.shopfront : 0);
      const rear = (L[r]! & BUILDING_FLAG.leanFlip) !== 0;
      if (F[r] === ROOF.lean) lean(k, ux, uz, rear ? inX : -inX, rear ? inZ : -inZ);
      else out.ridge[k] = ridgeOf(ux, uz);
      k++;
      const side = bits & 3;
      if (!side) continue;
      const w0 = side === 2 ? (q + 1 - WING_SHARE) / n : f0;
      const w1 = side === 1 ? (q + WING_SHARE) / n : f1;
      const reach = G[r]! / 10;
      const top = H[r]! / 10;
      quad(k, x0 + ux * w0 + inX * depth, z0 + uz * w0 + inZ * depth, x0 + ux * w1 + inX * depth, z0 + uz * w1 + inZ * depth, inX * reach, inZ * reach);
      out.base[k] = base;
      out.rise[k] = top > 3.6 ? 1.1 : 0.5;
      out.eaves[k] = Math.min(top - out.rise[k]! / 2, E[r]! / 10 + R[r]! / 20);
      out.roof[k] = ROOF.lean;
      out.type[k] = T[r]!;
      out.wall[k] = wall[h]!;
      out.roofColour[k] = roofColour[h]!;
      out.flags[k] = BUILDING_FLAG.wing | BUILDING_FLAG.estimated;
      // Two neighbours lean their wings against the same party wall, so the pair looks like one gable.
      if (side === 3) lean(k, ux, uz, -inX, -inZ);
      else lean(k, inX, inZ, side === 1 ? -ux : ux, side === 1 ? -uz : uz);
      k++;
    }
  }
}

export class CityStore {
  readonly manifest: Manifest;
  terrain!: TerrainData;
  roads!: RoadData;
  ground!: GroundData;
  places!: PlaceData;
  private readonly regions = new Map<string, Promise<RegionData>>();

  /** "folder" is the place of the files below /city, for an area other than Portsmouth: "hayling/". */
  constructor(readonly folder = '') {
    const manifest = manifests[`/city/${folder}manifest.json`];
    if (!manifest) throw new Error(`city/${folder}manifest.json is missing. Run tools/citydata/build_city.py.`);
    this.manifest = manifest;
  }

  private url(name: string): string {
    const url = files[`/city/${this.folder}${name}.fpb`];
    if (!url) throw new Error(`city/${this.folder}${name}.fpb is missing`);
    return url;
  }

  /** Loads the parts that the whole city needs: terrain, roads, ground areas and places. */
  async loadBase(onProgress?: (done: number, total: number) => void): Promise<void> {
    let done = 0;
    const step = <T>(value: T): T => (onProgress?.(++done, 4), value);
    // Behind the title nobody sees the work. Hayling Island comes while the gull flies, so there each file waits for the next picture.
    let turn = Promise.resolve();
    const inTurn = <T>(value: T): T | Promise<T> => {
      if (!this.folder) return value;
      const mine = turn;
      turn = mine.then(() => new Promise((resolve) => setTimeout(resolve, 16)));
      return mine.then(() => value);
    };
    [this.terrain, this.roads, this.ground, this.places] = await Promise.all([
      loadContainer<{ fine: number[]; far: number[] }>(this.url('terrain')).then(inTurn).then(decodeTerrain).then(step),
      loadContainer<Record<string, unknown>>(this.url('roads')).then(inTurn).then(decodeRoads).then(step),
      loadContainer<Record<string, unknown>>(this.url('ground')).then(inTurn).then(decodeGround).then(step),
      loadContainer<{ names: string[] }>(this.url('places')).then(inTurn).then(decodePlaces).then(step),
    ]);
    await inTurn(null);
  }

  hasRegion(i: number, j: number): boolean {
    return this.manifest.regions.some((r) => r.i === i && r.j === j);
  }

  /** Buildings and trees of one 2 km square. The result is cached. */
  region(i: number, j: number): Promise<RegionData> {
    const key = `${i}_${j}`;
    let promise = this.regions.get(key);
    if (!promise) {
      promise = loadContainer<{ i: number; j: number }>(this.url(`region_${key}`)).then(decodeRegion).then((r) => (this.folder ? r : clearWays(r)));
      promise.catch(() => this.regions.delete(key));
      this.regions.set(key, promise);
    }
    return promise;
  }
}
