/** How loud the town is at each place and hour. Pure functions and a small map, so the tests can check them. */
import type { RoadData } from '../core/city';
import { smooth } from './space';

const CELL = 200;
const bump = (v: number, centre: number, width: number) => Math.exp(-(((v - centre) / width) ** 2));

/** Share of the daily traffic peak at an hour, 0 to 1. Weekdays have two rush hours, Sundays one slow hill. */
export function trafficAt(hours: number, weekday: number): number {
  const h = ((hours % 24) + 24) % 24;
  const night = 0.05 + 0.95 * smooth(4.8, 7.4, h) * (1 - 0.72 * smooth(18.5, 21.5, h)) * (1 - 0.8 * smooth(21.5, 24, h));
  if (weekday === 0) return Math.min(1, night * 0.62 * (0.55 + 0.45 * smooth(8, 11, h)));
  if (weekday === 6) return Math.min(1, night * 0.8 * (0.6 + 0.4 * smooth(8, 10.5, h)));
  return Math.min(1, night * (0.74 + 0.26 * (bump(h, 8.2, 1.1) + bump(h, 17.2, 1.5))));
}

/** The traffic of the main roads on a coarse grid: vehicle kilometres in each cell, blurred, 0 to 1. */
export class HumMap {
  private readonly value = new Map<number, number>();

  constructor(roads: Pick<RoadData, 'count' | 'lines' | 'flow'>) {
    this.add(roads);
  }

  /** The roads of one more area. "owns" leaves out the ones that are there already. */
  add(roads: Pick<RoadData, 'count' | 'lines' | 'flow'>, owns?: (x: number, z: number) => boolean): void {
    const raw = new Map<number, number>();
    const { start, xs, zs } = roads.lines;
    for (let e = 0; e < roads.count; e++) {
      const flow = roads.flow[e]!;
      if (!flow) continue;
      for (let k = start[e]!; k < start[e + 1]! - 1; k++) {
        if (owns && !owns(xs[k]!, zs[k]!)) continue;
        const length = Math.hypot(xs[k + 1]! - xs[k]!, zs[k + 1]! - zs[k]!);
        const key = this.key(Math.floor((xs[k]! + xs[k + 1]!) / 2 / CELL), Math.floor((zs[k]! + zs[k + 1]!) / 2 / CELL));
        raw.set(key, (raw.get(key) ?? 0) + (flow * length) / 1000);
      }
    }
    for (const [key, v] of raw) {
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        const k = key + i * 4096 + j;
        this.value.set(k, (this.value.get(k) ?? 0) + v / (1 + 1.6 * (i * i + j * j)));
      }
    }
  }

  private key(cx: number, cz: number): number {
    return (cx + 1024) * 4096 + cz + 2048;
  }

  /** 0 = no main road in hearing distance, 1 = next to the motorway. */
  at(x: number, z: number): number {
    const fx = x / CELL - 0.5, fz = z / CELL - 0.5;
    const cx = Math.floor(fx), cz = Math.floor(fz), u = fx - cx, w = fz - cz;
    const v = (i: number, j: number) => this.value.get(this.key(cx + i, cz + j)) ?? 0;
    const sum = (v(0, 0) * (1 - u) + v(1, 0) * u) * (1 - w) + (v(0, 1) * (1 - u) + v(1, 1) * u) * w;
    return 1 - Math.exp(-sum / 260);
  }
}

/** Songbirds: 0 to 1. The dawn chorus of March to June, a little song by day, robins under the lamps in winter. */
export function songbirds(month: number, sunElevation: number, morning: boolean, rain: number, wind: number): number {
  const spring = [0.25, 0.5, 0.85, 1, 1, 0.8, 0.45, 0.2, 0.25, 0.3, 0.25, 0.2][month] ?? 0.3;
  const dawn = morning ? bump(sunElevation, 0, 7) : 0.55 * bump(sunElevation, 1, 5);
  const day = sunElevation > 2 ? 0.22 : 0;
  return Math.max(dawn, day) * spring * (1 - 0.8 * Math.min(1, rain / 3)) * (1 - 0.7 * Math.min(1, wind / 14));
}

/** Far thunder comes late and low. Returns the delay in seconds, the take (0 near to 2 far) and the loudness. */
export function thunderAt(km: number): { delay: number; take: number; gain: number } {
  return { delay: km / 0.343, take: km < 1.2 ? 0 : km < 3 ? 1 : 2, gain: 1 / (1 + (km / 1.8) ** 1.4) };
}
