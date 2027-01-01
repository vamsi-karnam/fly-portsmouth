/** Paints the sheet of the map: pale land, water lines along the coast, parks, streets and buildings. It can run in a worker. */
import { inHayling } from '../core/areas';
import { BUILDING, BUILDING_FLAG, CHUNK_SIZE, GROUND, REGION_SIZE, ROAD, ROAD_FLAG, type GroundData, type RegionData, type RoadData } from '../core/city';
import { DISPLAY } from './fonts';
import { landRings, SHEET, toScreen, toWorld, turn, widen, type View } from './map-data';

const SEA = '#a5d0de';
const LAND = '#f7f1e2';
const INK = '#33404a';

const GREEN = '#c9dfa6';
const FILL: Partial<Record<number, string>> = {
  [GROUND.grass]: GREEN, [GROUND.pitch]: '#b9d791', [GROUND.garden]: '#dbe4bd', [GROUND.shingle]: '#f0dcae', [GROUND.sand]: '#f6e6b4',
  [GROUND.mud]: '#cdd9cf', [GROUND.lake]: SEA, [GROUND.paved]: '#efe5d2', [GROUND.yard]: '#ece5d8', [GROUND.asphalt]: '#e9e3d7',
  [GROUND.wood]: '#a9cb8d', [GROUND.cemetery]: '#d2dfb8', [GROUND.allotment]: '#d6e0b0', [GROUND.rail]: '#e4ddd1', [GROUND.playground]: '#f2d9b4',
  [GROUND.dock]: '#e6dccb', [GROUND.saltmarsh]: '#c4d6ae', [GROUND.promenade]: '#f3e2c2', [GROUND.pier]: '#e3cfa9', [GROUND.pontoon]: '#d5c4a0',
  [GROUND.field]: '#e6e3b0',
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

/** What the sheet needs from the data of one area. It goes to the worker as a copy. */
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

/** Side of a square of lines, metres. */
const SQUARE = 600;

/** Lines in squares, so that a painting of one street does not draw the whole city. Wide lines cost the most. */
class Lines {
  private readonly squares = new Map<string, { path: Path2D; x0: number; z0: number; x1: number; z1: number }>();

  add(xs: ArrayLike<number>, zs: ArrayLike<number>, from: number, to: number): void {
    const key = `${Math.floor(xs[from]! / SQUARE)},${Math.floor(zs[from]! / SQUARE)}`;
    let s = this.squares.get(key);
    if (!s) this.squares.set(key, (s = { path: new Path2D(), x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }));
    trace(s.path, xs, zs, from, to);
    for (let i = from; i < to; i++) {
      const x = xs[i]!, z = zs[i]!;
      if (x < s.x0) s.x0 = x;
      if (x > s.x1) s.x1 = x;
      if (z < s.z0) s.z0 = z;
      if (z > s.z1) s.z1 = z;
    }
  }

  /** The squares that a line of this width can touch. */
  *seen(v: View, width: number): Generator<Path2D> {
    const halfW = v.w / 2 / v.k + width, halfH = v.h / 2 / v.k + width;
    for (const s of this.squares.values()) if (s.x1 > v.x - halfW && s.x0 < v.x + halfW && s.z1 > v.z - halfH && s.z0 < v.z + halfH) yield s.path;
  }
}

/** A piece of a picture, in its pixels. */
interface Part { x: number; y: number; w: number; h: number }

/** West and east end of the coast lines in the data of each area, metres. */
const REACH = [[-5400, 6610], [5100, 13410]] as const;

/** The shapes of one area. */
class Layer {
  readonly land = new Path2D();
  readonly shore = new Lines();
  readonly ground: { fill: string; path: Path2D }[] = [];
  readonly roads: Lines[] = [];
  readonly rail = new Lines();
  readonly border = new Path2D();
  readonly blocks: Block[] = [];

  constructor({ ground, roads }: SheetData, [west, east]: readonly [number, number]) {
    for (const ring of landRings(ground.coast, west, east)) {
      ring.forEach((v, i) => i % 2 && (i === 1 ? this.land.moveTo(ring[0]!, v) : this.land.lineTo(ring[i - 1]!, v)));
      this.land.closePath();
    }
    const { start, xs, zs } = ground.coast;
    for (let i = 0; i < start.length - 1; i++) this.shore.add(xs, zs, start[i]!, start[i + 1]!);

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

    const look = new Map<number, Lines>([[ROAD.rail, this.rail]]);
    for (const r of ROADS) {
      const p = new Lines();
      this.roads.push(p);
      for (const c of r.classes) look.set(c, p);
    }
    for (let e = 0; e < roads.count; e++) {
      const p = look.get(roads.cls[e]!);
      if (p && !(roads.flags[e]! & ROAD_FLAG.tunnel)) p.add(roads.lines.xs, roads.lines.zs, roads.lines.start[e]!, roads.lines.start[e + 1]!);
    }
    trace(this.border, ground.boundary.xs, ground.boundary.zs, 0, ground.boundary.xs.length);
    this.border.closePath();
  }
}

/** North end of the map data of Hayling Island, metres. The sheet goes on, so the colours run out softly there. */
const NORTH = -6400;

function fadeNorth(g: Pen): void {
  const clear = `${LAND}00`, fade = g.createLinearGradient(0, NORTH - 20, 0, NORTH + 420);
  fade.addColorStop(0, LAND);
  fade.addColorStop(1, clear);
  g.save();
  g.fillStyle = fade;
  // Towards Portsmouth, which has data up to the edge of the sheet, it ends in small steps.
  const steps = 16, wide = 60, east = 6000;
  for (let i = 0; i < steps; i++) {
    g.globalAlpha = (i + 0.5) / steps;
    g.fillRect(east - (steps - i) * wide, SHEET.z0, wide, NORTH + 420 - SHEET.z0);
  }
  g.globalAlpha = 1;
  g.fillRect(east, SHEET.z0, SHEET.x1 - east, NORTH + 420 - SHEET.z0);
  g.restore();
}

/** The squares of Hayling Island, in large. */
function islandSquares(): Path2D {
  const far = 1e5, path = new Path2D();
  let west = 0, line = -far;
  while (!inHayling(west, 0)) west += CHUNK_SIZE;
  let north = west;
  while (!inHayling(north, line)) north += CHUNK_SIZE;
  while (!inHayling(west, line)) line = line === -far ? -20 * CHUNK_SIZE : line + CHUNK_SIZE;
  trace(path, [north, far, far, west, west, north], [-far, -far, far, far, line, line], 0, 6);
  path.closePath();
  return path;
}

export class SheetPainter {
  /** Portsmouth, and Hayling Island when its data is there. */
  private readonly layers: Layer[];
  private island: Path2D | null = null;
  /** Changes when a new painting of the same view would look different. */
  edition = 0;

  constructor(data: SheetData) {
    this.layers = [new Layer(data, REACH[0])];
  }

  /** The sheet grows to the east and shows Hayling Island too. */
  addHayling(data: SheetData): void {
    widen();
    this.layers.push(new Layer(data, REACH[1]));
    this.island = islandSquares();
    this.edition++;
  }

  // ------------------------------------------------------------------ the sheet

  /** `part`: only this piece of the picture, in pixels of the canvas. */
  paint(g: Pen, whole: View, dpr: number, part: Part = { x: 0, y: 0, w: g.canvas.width, h: g.canvas.height }): void {
    const { k } = whole;
    const px = 1 / k;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    g.rect(part.x, part.y, part.w, part.h);
    g.clip();
    g.clearRect(part.x, part.y, part.w, part.h);
    // What lies outside of the piece is not drawn at all.
    const [x, z] = toWorld(whole, (part.x + part.w / 2) / dpr, (part.y + part.h / 2) / dpr);
    const v: View = { x, z, k, w: part.w / dpr, h: part.h / dpr };
    const [ox, oy] = toScreen(whole, 0, 0);
    g.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr);
    g.lineJoin = g.lineCap = 'round';
    g.save();
    g.beginPath();
    g.rect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
    g.clip();
    g.fillStyle = SEA;
    g.fillRect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
    this.decorate(g, v);
    const [city, hayling] = this.layers as [Layer, Layer?];
    this.layer(g, v, city);
    if (hayling) {
      // The island covers its own squares. What the city knows of them stays below, so there is no line between the two.
      g.save();
      g.clip(this.island!);
      g.fillStyle = SEA;
      g.fillRect(SHEET.x0, SHEET.z0, SHEET.x1 - SHEET.x0, SHEET.z1 - SHEET.z0);
      this.layer(g, v, hayling);
      g.restore();
      fadeNorth(g);
    }
    // The gull flies freely from one area to the other, so only the outer edge of both together is a border.
    for (const { border } of this.layers) {
      g.save();
      for (const other of this.layers) {
        if (other.border === border) continue;
        const outside = new Path2D(other.border);
        outside.rect(-1e5, -1e5, 2e5, 2e5);
        g.clip(outside, 'evenodd');
      }
      this.line(g, border, 'rgba(192, 57, 43, .55)', 1.6 * px, [9 * px, 6 * px], 'butt');
      g.restore();
    }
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
    g.restore();
  }

  /** Land, streets and houses of one area. */
  private layer(g: Pen, v: View, of: Layer): void {
    const { k } = v, px = 1 / k;
    // Water lines: pale bands that follow the coast, as on old charts.
    for (const [width, colour] of [[34, '#aed6e2'], [22, '#b9dde7'], [11, '#c8e6ed']] as const) this.line(g, of.land, colour, width * Math.min(1.6, Math.max(0.5, k * 6)) * px);
    g.fillStyle = LAND;
    g.fill(of.land);
    for (const { fill, path } of of.ground) {
      g.fillStyle = fill;
      g.fill(path);
    }
    const lines = (from: Lines, colour: string, width: number, dash?: number[], cap?: CanvasLineCap) => {
      for (const path of from.seen(v, width)) this.line(g, path, colour, width, dash, cap);
    };
    lines(of.shore, '#7fb0bf', Math.min(1.4, 0.5 + k * 2) * px);
    if (k > HOUSES_FROM) this.houses(g, v, px, of.blocks);

    lines(of.rail, '#8b8f97', Math.max(1.3 * px, 3.2));
    if (k > 0.12) lines(of.rail, '#f4f1ea', Math.max(0.7 * px, 2), [5 * px, 5 * px]);
    const shown = ROADS.map((r) => k >= r.from);
    ROADS.forEach((r, i) => shown[i] && r.edge && k > 0.09 && lines(of.roads[i]!, r.edge, Math.max(r.least * px, r.metres) + 1.6 * px));
    ROADS.forEach((r, i) => shown[i] && lines(of.roads[i]!, r.fill, Math.max(r.least * px, r.metres), r.dash?.map((d) => d * px), r.dash ? 'butt' : 'round'));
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
    g.font = `italic 500 340px ${DISPLAY}`;
    g.fillText('A gull’s map of', 0, -160);
    g.font = `650 720px ${DISPLAY}`;
    g.fillText('Portsmouth', 0, 520);
    if (this.island) {
      g.font = `italic 500 340px ${DISPLAY}`;
      g.fillText('and Hayling Island', 0, 950);
    }
    g.translate(0, this.island ? 2250 : 1950);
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
    g.font = `650 300px ${DISPLAY}`;
    g.fillText('N', 0, -930);
    g.restore();
  }

  /** The houses of one square: area 0 is Portsmouth and 1 is Hayling Island. */
  add(region: SheetRegion, area = 0): void {
    this.layers[area]?.blocks.push(...blocksOf(region));
    this.edition++;
  }

  private houses(g: Pen, v: View, px: number, blocks: readonly Block[]): void {
    const halfW = v.w / 2 / v.k + 60;
    const halfH = v.h / 2 / v.k + 60;
    for (const b of blocks) {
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

/**
 * Keeps the last painting. When the map only moves, it copies that one and paints the strips that came into view: about a
 * sixth of the work, so the map stays below the finger on a phone too.
 */
export class MovingSheet<C extends HTMLCanvasElement | OffscreenCanvas> {
  private front: C | null = null;
  private back: C | null = null;
  private last: { view: View; ratio: number; edition: number } | null = null;

  constructor(readonly painter: SheetPainter, private readonly make: (w: number, h: number) => C) {}

  /** Paints the view. The place can differ by a part of a pixel: the result says which view it shows. */
  paint(view: View, ratio: number): { view: View; canvas: C } {
    const w = Math.round(view.w * ratio), h = Math.round(view.h * ratio);
    const { last, painter } = this;
    const { edition } = painter;
    if (this.front?.width !== w || this.front.height !== h) {
      this.front = this.make(w, h);
      this.back = null;
    } else if (last && last.view.k === view.k && last.ratio === ratio && last.edition === edition) {
      const step = view.k * ratio;
      const dx = Math.round((view.x - last.view.x) * step), dy = Math.round((view.z - last.view.z) * step);
      if (Math.abs(dx) < w * 0.6 && Math.abs(dy) < h * 0.6) {
        view = { ...view, x: last.view.x + dx / step, z: last.view.z + dy / step };
        if (dx || dy) {
          const old = this.front, canvas = (this.back ??= this.make(w, h));
          const g = pen(canvas);
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, w, h);
          g.drawImage(old, -dx, -dy);
          const top = Math.max(0, -dy), rest = h - Math.abs(dy);
          if (dy) painter.paint(g, view, ratio, { x: 0, y: dy > 0 ? h - dy : 0, w, h: Math.abs(dy) });
          if (dx) painter.paint(g, view, ratio, { x: dx > 0 ? w - dx : 0, y: top, w: Math.abs(dx), h: rest });
          this.front = canvas;
          this.back = old;
        }
        this.last = { view, ratio, edition };
        return { view, canvas: this.front };
      }
    }
    painter.paint(pen(this.front), view, ratio);
    this.last = { view, ratio, edition };
    return { view, canvas: this.front };
  }
}

/** The graphics card is slower than the processor for paths with this many points. */
const pen = (canvas: HTMLCanvasElement | OffscreenCanvas): Pen => canvas.getContext('2d', { willReadFrequently: true }) as Pen;

/** The whole sheet as a small picture. It lies below the large one, so a quick move never shows an empty place. */
export function smallView(): { view: View; ratio: number } {
  const k = 0.07;
  return { view: { x: (SHEET.x0 + SHEET.x1) / 2, z: (SHEET.z0 + SHEET.z1) / 2, k, w: (SHEET.x1 - SHEET.x0) * k + 8, h: (SHEET.z1 - SHEET.z0) * k + 8 }, ratio: 1 };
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
