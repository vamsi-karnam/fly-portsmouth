/** Paints the sheet of the map: pale land, water lines along the coast, parks, streets and buildings. It can run in a worker. */
import { BUILDING, BUILDING_FLAG, GROUND, REGION_SIZE, ROAD, ROAD_FLAG, type GroundData, type RegionData, type RoadData } from '../core/city';
import { landRings, SHEET, toScreen, turn, type View } from './map-data';

const SEA = '#a5d0de';
const LAND = '#f7f1e2';
const INK = '#33404a';
export const SERIF = 'ui-serif, Georgia, "Times New Roman", serif';

const GREEN = '#c9dfa6';
const FILL: Partial<Record<number, string>> = {
  [GROUND.grass]: GREEN, [GROUND.pitch]: '#b9d791', [GROUND.garden]: '#dbe4bd', [GROUND.shingle]: '#f0dcae', [GROUND.sand]: '#f6e6b4',
  [GROUND.mud]: '#cdd9cf', [GROUND.lake]: SEA, [GROUND.paved]: '#efe5d2', [GROUND.yard]: '#ece5d8', [GROUND.asphalt]: '#e9e3d7',
  [GROUND.wood]: '#a9cb8d', [GROUND.cemetery]: '#d2dfb8', [GROUND.allotment]: '#d6e0b0', [GROUND.rail]: '#e4ddd1', [GROUND.playground]: '#f2d9b4',
  [GROUND.dock]: '#e6dccb', [GROUND.saltmarsh]: '#c4d6ae', [GROUND.promenade]: '#f3e2c2', [GROUND.pier]: '#e3cfa9', [GROUND.pontoon]: '#d5c4a0',
};

interface RoadLook {
  classes: readonly number[];
  /** Width in the world, metres, and the least width on the screen, pixels. */
  metres: number;
  least: number;
  /** Shown from this scale, pixels for one metre. */
  from: number;
  fill: string;
  edge?: string;
  dash?: readonly number[];
}

/** From the bottom to the top. */
const ROADS: readonly RoadLook[] = [
  { classes: [ROAD.path, ROAD.footway, ROAD.steps, ROAD.track, ROAD.cycleway], metres: 1.6, least: 0.9, from: 0.5, fill: '#cf9f7c', dash: [3, 2.4] },
  { classes: [ROAD.service], metres: 4.5, least: 0.7, from: 0.22, fill: '#ffffff', edge: '#ddd1bb' },
  { classes: [ROAD.residential, ROAD.livingStreet, ROAD.pedestrian], metres: 8, least: 0.9, from: 0.06, fill: '#ffffff', edge: '#d5c8b0' },
  { classes: [ROAD.tertiary], metres: 9.5, least: 1.3, from: 0, fill: '#fff3c4', edge: '#d9c48a' },
  { classes: [ROAD.secondary], metres: 11, least: 1.6, from: 0, fill: '#fde596', edge: '#d5b04e' },
  { classes: [ROAD.primary, ROAD.trunk], metres: 12, least: 1.9, from: 0, fill: '#fbcf6b', edge: '#cf9a35' },
  { classes: [ROAD.motorway], metres: 14, least: 2.3, from: 0, fill: '#f3a65c', edge: '#c9762c' },
];

const PUBLIC = new Set<number>([BUILDING.church, BUILDING.civic, BUILDING.hospital, BUILDING.school, BUILDING.university, BUILDING.station, BUILDING.stadium, BUILDING.fort, BUILDING.pier]);

/** What the sheet needs from the city data. It goes to the worker as a copy. */
export interface SheetData {
  ground: Pick<GroundData, 'rings' | 'type' | 'ring' | 'coast' | 'boundary'>;
  roads: Pick<RoadData, 'count' | 'lines' | 'cls' | 'flags'>;
}

/** The buildings of one square. */
export type SheetRegion = Pick<RegionData, 'i' | 'j' | 'count' | 'rings' | 'type' | 'flags'>;

/** From this scale the map shows buildings. */
export const HOUSES_FROM = 0.24;

/** Squares of the city that the view touches. */
export function squaresIn(v: View, all: readonly { i: number; j: number }[]): { i: number; j: number }[] {
  const halfW = v.w / 2 / v.k;
  const halfH = v.h / 2 / v.k;
  return all.filter(({ i, j }) => (i + 1) * REGION_SIZE > v.x - halfW && i * REGION_SIZE < v.x + halfW && (j + 1) * REGION_SIZE > v.z - halfH && j * REGION_SIZE < v.z + halfH);
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class SheetPainter {
  private readonly land = new Path2D();
  private readonly shore = new Path2D();
  private readonly ground: { fill: string; path: Path2D }[] = [];
  private readonly roads: Path2D[] = [];
  private readonly rail = new Path2D();
  private readonly border = new Path2D();
  private readonly blocks: Block[] = [];

  constructor({ ground, roads }: SheetData) {
    for (const ring of landRings(ground.coast, -5400, 6610)) {
      ring.forEach((v, i) => i % 2 && (i === 1 ? this.land.moveTo(ring[0]!, v) : this.land.lineTo(ring[i - 1]!, v)));
      this.land.closePath();
    }
    const { start, xs, zs } = ground.coast;
    for (let i = 0; i < start.length - 1; i++) trace(this.shore, xs, zs, start[i]!, start[i + 1]!);

    // The rings come in paint order with one class after the other, so one path for each class keeps that order.
    let type = -1;
    let path = new Path2D();
    const g = ground.rings;
    for (let i = 0; i < ground.type.length; i++) {
      if (ground.type[i] !== type) {
        type = ground.type[i]!;
        path = new Path2D();
        const fill = FILL[type];
        if (fill) this.ground.push({ fill, path });
      }
      // Areas can lie on each other. Holes run the other way round, so only they stay open.
      const from = g.start[i]!;
      const to = g.start[i + 1]!;
      trace(path, g.xs, g.zs, from, to, turn(g.xs, g.zs, from, to) > 0 !== (ground.ring[i] === 1));
      path.closePath();
    }

    const look = new Map<number, Path2D>([[ROAD.rail, this.rail]]);
    for (const r of ROADS) {
      const p = new Path2D();
      this.roads.push(p);
      for (const c of r.classes) look.set(c, p);
    }
    for (let e = 0; e < roads.count; e++) {
      const p = look.get(roads.cls[e]!);
      if (p && !(roads.flags[e]! & ROAD_FLAG.tunnel)) trace(p, roads.lines.xs, roads.lines.zs, roads.lines.start[e]!, roads.lines.start[e + 1]!);
    }
    trace(this.border, ground.boundary.xs, ground.boundary.zs, 0, ground.boundary.xs.length);
    this.border.closePath();
  }

  // ------------------------------------------------------------------ the sheet

  paint(g: Pen, v: View, dpr: number): void {
    const { k } = v;
    const px = 1 / k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    const [ox, oy] = toScreen(v, 0, 0);
    g.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr);
    g.lineJoin = g.lineCap = 'round';
    g.save();
    g.beginPath();
    g.rect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
    g.clip();
    g.fillStyle = SEA;
    g.fillRect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
    this.decorate(g, v);

    // Water lines: pale bands that follow the coast, as on old charts.
    for (const [width, colour] of [[34, '#aed6e2'], [22, '#b9dde7'], [11, '#c8e6ed']] as const) this.line(g, this.land, colour, width * Math.min(1.6, Math.max(0.5, k * 6)) * px);
    g.fillStyle = LAND;
    g.fill(this.land);
    for (const { fill, path } of this.ground) {
      g.fillStyle = fill;
      g.fill(path);
    }
    this.line(g, this.shore, '#7fb0bf', Math.min(1.4, 0.5 + k * 2) * px);
    if (k > HOUSES_FROM) this.houses(g, v, px);

    this.line(g, this.rail, '#8b8f97', Math.max(1.3 * px, 3.2));
    if (k > 0.12) this.line(g, this.rail, '#f4f1ea', Math.max(0.7 * px, 2), [5 * px, 5 * px]);
    const shown = ROADS.map((r) => k >= r.from);
    ROADS.forEach((r, i) => shown[i] && r.edge && k > 0.09 && this.line(g, this.roads[i]!, r.edge, Math.max(r.least * px, r.metres) + 1.6 * px));
    ROADS.forEach((r, i) => shown[i] && this.line(g, this.roads[i]!, r.fill, Math.max(r.least * px, r.metres), r.dash?.map((d) => d * px), r.dash ? 'butt' : 'round'));

    this.line(g, this.border, 'rgba(192, 57, 43, .55)', 1.6 * px, [9 * px, 6 * px], 'butt');
    g.restore();
    // The frame of the sheet.
    g.lineJoin = 'miter';
    g.setLineDash([]);
    g.strokeStyle = '#fbf6ea';
    g.lineWidth = 7 * px;
    g.strokeRect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
    g.strokeStyle = INK;
    g.lineWidth = px;
    g.strokeRect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
  }

  private line(g: Pen, path: Path2D, colour: string, width: number, dash: number[] = [], cap: CanvasLineCap = 'round'): void {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.lineCap = cap;
    g.setLineDash(dash);
    g.stroke(path);
  }

  /** Title and compass rose in the empty sea of the south-west. They belong to the sheet and grow with it. */
  private decorate(g: Pen, v: View): void {
    if (v.k > 0.4) return;
    g.save();
    g.translate(-2900, 3700);
    g.fillStyle = 'rgba(38, 74, 92, .78)';
    g.textAlign = 'center';
    g.font = `italic 500 330px ${SERIF}`;
    g.fillText('A gull’s map of', 0, -160);
    g.font = `700 720px ${SERIF}`;
    g.fillText('Portsmouth', 0, 520);
    g.translate(0, 1950);
    for (let i = 0; i < 16; i++) {
      const long = i % 4 === 0 ? 820 : i % 2 === 0 ? 560 : 300;
      g.save();
      g.rotate((i * Math.PI) / 8);
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(side * long * 0.13, -long * 0.2);
        g.lineTo(0, -long);
        g.closePath();
        g.fillStyle = side > 0 ? 'rgba(38, 74, 92, .8)' : 'rgba(244, 250, 251, .85)';
        g.fill();
      }
      g.restore();
    }
    g.fillStyle = 'rgba(38, 74, 92, .8)';
    g.font = `700 300px ${SERIF}`;
    g.fillText('N', 0, -930);
    g.restore();
  }

  add(region: SheetRegion): void {
    this.blocks.push(...blocksOf(region));
  }

  private houses(g: Pen, v: View, px: number): void {
    const halfW = v.w / 2 / v.k + 60;
    const halfH = v.h / 2 / v.k + 60;
    for (const b of this.blocks) {
      if (b.x + BLOCK < v.x - halfW || b.x > v.x + halfW || b.z + BLOCK < v.z - halfH || b.z > v.z + halfH) continue;
      g.fillStyle = '#ddcdb6';
      g.fill(b.houses);
      g.fillStyle = '#dba98c';
      g.fill(b.public);
      if (v.k < 0.7) continue;
      this.line(g, b.houses, '#c3ae90', 0.7 * px);
      this.line(g, b.public, '#b97f61', 0.7 * px);
    }
  }
}

function trace(path: Path2D, xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number, backwards = false): void {
  if (backwards) for (let i = to - 1; i >= from; i--) i === to - 1 ? path.moveTo(xs[i]!, zs[i]!) : path.lineTo(xs[i]!, zs[i]!);
  else for (let i = from; i < to; i++) i === from ? path.moveTo(xs[i]!, zs[i]!) : path.lineTo(xs[i]!, zs[i]!);
}

/** Side of a block of buildings, metres. */
const BLOCK = 250;

interface Block {
  x: number;
  z: number;
  houses: Path2D;
  public: Path2D;
}

/** The buildings in small blocks. One path with 20,000 outlines takes seconds to build, because the work grows with the square. */
function blocksOf(r: SheetRegion): Block[] {
  const out = new Map<string, Block>();
  const { start, xs, zs } = r.rings;
  for (let k = 0; k < r.count; k++) {
    const x = Math.floor(xs[start[k]!]! / BLOCK) * BLOCK;
    const z = Math.floor(zs[start[k]!]! / BLOCK) * BLOCK;
    const key = `${x},${z}`;
    let b = out.get(key);
    if (!b) out.set(key, (b = { x, z, houses: new Path2D(), public: new Path2D() }));
    const path = r.flags[k]! & BUILDING_FLAG.landmark || PUBLIC.has(r.type[k]!) ? b.public : b.houses;
    trace(path, xs, zs, start[k]!, start[k + 1]!);
    path.closePath();
  }
  return [...out.values()];
}
