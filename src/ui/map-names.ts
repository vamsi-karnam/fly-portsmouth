/** The names on the map: which ones fit, where they stand, and how they look. */
import { inHayling } from '../core/areas';
import { ROAD, type CityStore } from '../core/city';
import { AREAS, WATERS } from './areas';
import { DISPLAY, PLAIN } from './fonts';
import { pointAt, SHEET, streets, toScreen, type Street, type View } from './map-data';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A name with a fixed place in the world. */
export interface Label {
  text: string;
  x: number;
  z: number;
  /** Shift on the screen, pixels. */
  dy: number;
  angle: number;
  style: 'area' | 'water' | 'street' | 'landmark';
  size: number;
}

/** Keeps names apart. */
export class Boxes {
  private readonly taken: Box[] = [];
  free(b: Box): boolean {
    return !this.taken.some((t) => Math.abs(t.x - b.x) * 2 < t.w + b.w && Math.abs(t.y - b.y) * 2 < t.h + b.h);
  }
  add(b: Box): void {
    this.taken.push(b);
  }
  claim(b: Box): boolean {
    if (!this.free(b)) return false;
    this.add(b);
    return true;
  }
}

/** A street with its name in words. */
type Named = Street & { text: string };

const named = ({ roads, places }: CityStore): Named[] => streets(roads, ROAD.pedestrian).map((s) => ({ ...s, text: places.names[s.name]! }));

export class MapNames {
  /** Longest first. */
  private streets: Named[];
  private readonly widths = new Map<string, number>();

  constructor(city: CityStore) {
    this.streets = named(city);
  }

  /** The streets of Hayling Island. Each street comes from the area that owns its middle. */
  addHayling(city: CityStore): void {
    const there = (s: Named) => inHayling(...pointAt(s.line, s.length / 2));
    this.streets = [...this.streets.filter((s) => !there(s)), ...named(city).filter(there)].sort((p, q) => q.length - p.length);
  }

  /** Measures all names again. */
  forget(): void {
    this.widths.clear();
  }

  private width(g: CanvasRenderingContext2D, text: string, style: Label['style'], size: number): number {
    const key = `${style}${size}${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.setFont(g, style, size);
      this.widths.set(key, (w = g.measureText(text).width));
    }
    return w;
  }

  private setFont(g: CanvasRenderingContext2D, style: Label['style'], size: number): void {
    g.font = style === 'water' ? `italic 500 ${size}px ${DISPLAY}` : style === 'street' ? `550 ${size}px ${PLAIN}` : `${style === 'area' ? 650 : 620} ${size}px ${DISPLAY}`;
    if ('letterSpacing' in g) g.letterSpacing = style === 'area' ? `${(size * 0.1).toFixed(1)}px` : style === 'water' ? `${(size * 0.05).toFixed(1)}px` : '0px';
  }

  /** Puts a name of a landmark below or above its icon when there is room. */
  landmark(g: CanvasRenderingContext2D, v: View, boxes: Boxes, text: string, x: number, z: number, away: number): Label | null {
    const size = 13;
    const w = this.width(g, text, 'landmark', size) + 8;
    const [px, py] = toScreen(v, x, z);
    for (const dy of [away, -away]) if (boxes.claim({ x: px, y: py + dy, w, h: size + 4 })) return { text, x, z, dy, angle: 0, style: 'landmark', size };
    return null;
  }

  /** Chooses the names of waters, districts and streets for this view. */
  choose(g: CanvasRenderingContext2D, v: View, boxes: Boxes): Label[] {
    const out: Label[] = [];
    const inside = (px: number, py: number, m: number) => px > -m && py > -m && px < v.w + m && py < v.h + m;
    const put = (text: string, x: number, z: number, style: 'area' | 'water', size: number) => {
      if (x > SHEET.x1) return;
      const [px, py] = toScreen(v, x, z);
      const w = this.width(g, text, style, size) + 12;
      if (inside(px, py, w) && boxes.claim({ x: px, y: py, w, h: size + 8 })) out.push({ text, x, z, dy: 0, angle: 0, style, size });
    };
    for (const { name, at } of WATERS) put(name, at[0], at[1], 'water', Math.min(30, Math.max(12, 10 + v.k * 90)));
    if (v.k < 1.1) {
      for (const rank of [1, 2] as const) {
        if (rank === 2 && v.k < 0.075) continue;
        for (const a of AREAS) if (a.rank === rank) put(a.name.toUpperCase(), a.at[0]![0], a.at[0]![1], 'area', (rank === 1 ? 11 : 10) + Math.min(5, v.k * 9));
      }
    }
    if (v.k < 0.34) return out;
    const size = 11;
    const halfW = v.w / 2 / v.k;
    const halfH = v.h / 2 / v.k;
    const seen = new Map<string, [number, number][]>();
    for (const s of this.streets) {
      if (s.length * v.k < 40) break;
      if (v.k < 0.6 && s.cls > ROAD.tertiary && s.length < 420) continue;
      const { text } = s;
      const w = this.width(g, text, 'street', size);
      const reach = (w / 2 + 6) / v.k;
      if (s.length < reach * 2) continue;
      // A long street gets its name again and again.
      const gap = Math.max(reach * 2, 520 / v.k);
      const n = Math.max(1, Math.floor(s.length / gap));
      for (let i = 0; i < n; i++) {
        const mid = (s.length * (i + 0.5)) / n;
        const [x, z] = pointAt(s.line, mid);
        if (Math.abs(x - v.x) > halfW || Math.abs(z - v.z) > halfH) continue;
        const [ax, az] = pointAt(s.line, Math.max(0, mid - reach));
        const [bx, bz] = pointAt(s.line, Math.min(s.length, mid + reach));
        // Only where the street is nearly straight.
        if (Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) * v.k > 2.5) continue;
        const [sx, sy] = toScreen(v, x, z);
        const near = seen.get(text) ?? [];
        if (near.some(([nx, ny]) => Math.hypot(nx - sx, ny - sy) < 260)) continue;
        let angle = Math.atan2(bz - az, bx - ax);
        if (angle > Math.PI / 2) angle -= Math.PI;
        else if (angle <= -Math.PI / 2) angle += Math.PI;
        // Small boxes along the line follow a sloping name better than one large box.
        const parts: Box[] = [];
        const steps = Math.ceil(w / 14);
        for (let p = 0; p <= steps; p++) {
          const d = (p / steps - 0.5) * w;
          parts.push({ x: sx + Math.cos(angle) * d, y: sy + Math.sin(angle) * d, w: 13, h: 13 });
        }
        if (!parts.every((b) => boxes.free(b))) continue;
        for (const b of parts) boxes.add(b);
        near.push([sx, sy]);
        seen.set(text, near);
        out.push({ text, x, z, dy: 0, angle, style: 'street', size });
      }
    }
    return out;
  }

  draw(g: CanvasRenderingContext2D, v: View, labels: readonly Label[]): void {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const l of labels) {
      const [px, py] = toScreen(v, l.x, l.z);
      if (px < -200 || py < -60 || px > v.w + 200 || py > v.h + 60) continue;
      this.setFont(g, l.style, l.size);
      g.save();
      g.translate(px, py + l.dy);
      if (l.angle) g.rotate(l.angle);
      g.strokeStyle = l.style === 'water' ? 'rgba(200, 230, 237, .7)' : 'rgba(255, 252, 244, .92)';
      g.lineWidth = l.style === 'street' ? 3 : 4;
      g.strokeText(l.text, 0, 0);
      g.fillStyle = l.style === 'water' ? '#2b647b' : l.style === 'area' ? '#6d5f4a' : l.style === 'street' ? '#4d4a45' : '#14232e';
      g.fillText(l.text, 0, 0);
      g.restore();
    }
  }

  /** Streets whose name fits the search. Streets with the same name in different parts of the city come as separate places. */
  findStreets(fits: (name: string) => boolean): { name: string; x: number; z: number }[] {
    const out = new Map<string, { name: string; x: number; z: number }[]>();
    // The longest piece of each street comes first, so its middle stands for the pieces near it.
    for (const s of this.streets) {
      const name = s.text;
      const same = out.get(name) ?? [];
      if (!same.length && !fits(name)) continue;
      const [x, z] = pointAt(s.line, s.length / 2);
      if (same.some((o) => Math.hypot(o.x - x, o.z - z) < 900)) continue;
      same.push({ name, x, z });
      out.set(name, same);
    }
    return [...out.values()].flat();
  }
}
