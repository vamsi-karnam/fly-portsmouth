/** Road paint, beacons and signal posts at the places where people cross. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTROL, decodeRoads, ROAD, type RoadData } from '../src/core/city';
import { isMotor } from '../src/world/build/city-index';
import { crossingsOn, MARK, markings, remains, roadTopology } from '../src/world/build/markings';
import { readCity } from './city-file';

const FILE = resolve(import.meta.dirname, '../city/roads.fpb');

/** One straight street along x in pieces of 40 m, with controls [edge, metres, type]. */
function street(pieces: number, list: [number, number, number][]): RoadData {
  const all = (v: number) => new Uint8Array(pieces).fill(v);
  const xs: number[] = [], start = [0];
  for (let e = 0; e < pieces; e++) {
    xs.push(e * 40, e * 40 + 40);
    start.push(xs.length);
  }
  return {
    count: pieces, cls: all(ROAD.secondary), width: new Float32Array(pieces).fill(7), flags: new Uint16Array(pieces), lanesF: all(1), lanesB: all(1), name: all(0),
    a: Uint32Array.from({ length: pieces }, (_, e) => e), b: Uint32Array.from({ length: pieces }, (_, e) => e + 1),
    lines: { start: Uint32Array.from(start), xs: Float32Array.from(xs), zs: new Float32Array(xs.length) },
    controls: { edge: list.map((c) => c[0]), at: list.map((c) => c[1]), type: list.map((c) => c[2]), dir: list.map(() => 0), group: list.map(() => 0) },
  } as unknown as RoadData;
}

const byEdge = (roads: RoadData): Map<number, number[]> => {
  const map = new Map<number, number[]>();
  for (let c = 0; c < roads.controls.edge.length; c++) map.set(roads.controls.edge[c]!, [...(map.get(roads.controls.edge[c]!) ?? []), c]);
  return map;
};

/** The painted strips as [pattern, lowest x, highest x]. */
function painted(roads: RoadData): [kind: number, x0: number, x1: number][] {
  const m = markings(Array.from({ length: roads.count }, (_, e) => e), byEdge(roads), [], [], {
    roads, topology: roadTopology(roads), places: { count: 0, type: [], x: [], z: [] } as never, areas: [], height: () => 0, deckHeight: () => null,
  });
  const out: [number, number, number][] = [];
  for (let i = 0; i < m.index.length; i += 6) {
    const x = Array.from(m.index.subarray(i, i + 6), (k) => m.position[k * 3]!);
    out.push([m.mark[m.index[i]! * 4 + 3]!, Math.min(...x), Math.max(...x)]);
  }
  return out;
}
const of = (strips: ReturnType<typeof painted>, kind: number) => strips.filter((s) => s[0] === kind);

describe('crossings', () => {
  it('get one set of stripes where the map cuts the street into two pieces', () => {
    const strips = painted(street(2, [[0, 40, CONTROL.zebra], [1, 0, CONTROL.zebra]]));
    const stripes = of(strips, MARK.zebra);
    expect(Math.min(...stripes.map((s) => s[1]))).toBeCloseTo(38.5, 1);
    expect(Math.max(...stripes.map((s) => s[2]))).toBeCloseTo(41.5, 1);
    // One layer only: two would flicker.
    expect(stripes.length).toBe(of(painted(street(1, [[0, 20, CONTROL.zebra]])), MARK.zebra).length);
    // A waiting line on each side.
    const waits = of(strips, MARK.giveWay).map((s) => Math.round((s[1] + s[2]) * 5) / 10);
    expect([...new Set(waits)].sort()).toEqual([37.4, 42.6]);
  });

  it('look the same in the middle of a piece and between two pieces', () => {
    const middle = painted(street(1, [[0, 20, CONTROL.crossingSignal]])), joint = painted(street(2, [[0, 40, CONTROL.crossingSignal], [1, 0, CONTROL.crossingSignal]]));
    for (const kind of [MARK.studs, MARK.stop]) expect(of(joint, kind).length).toBe(of(middle, kind).length);
    expect(of(joint, MARK.studs).length).toBeGreaterThan(0);
  });

  it('have zigzag lines in the place of the middle line, but not at traffic lights', () => {
    const strips = painted(street(2, [[0, 40, CONTROL.zebra], [1, 0, CONTROL.zebra]]));
    expect(of(strips, MARK.zigzag).length).toBeGreaterThan(0);
    for (const [, x0, x1] of of(strips, MARK.zigzag)) expect(x0 > 26.9 && x1 < 53.1 && (x1 < 37.4 || x0 > 42.6)).toBe(true);
    for (const kind of [MARK.longDash, MARK.dash, MARK.doubleYellow]) for (const [, x0, x1] of of(strips, kind)) expect(x1 < 27.1 || x0 > 52.9, `${kind}: ${x0} to ${x1}`).toBe(true);
    const lights = painted(street(2, [[0, 40, CONTROL.crossingSignal], [1, 0, CONTROL.crossingSignal], [1, 30, CONTROL.signal]]));
    expect(of(lights, MARK.zigzag).length).toBe(0);
    expect(of(lights, MARK.studs).length).toBeGreaterThan(0);
  });

  it('cuts the gaps out of a line', () => {
    expect(remains(0, 10, [])).toEqual([[0, 10]]);
    expect(remains(0, 10, [[6, 8], [2, 3], [2.5, 4]])).toEqual([[0, 2], [4, 6], [8, 10]]);
    expect(remains(0, 10, [[-5, 1], [9, 30]])).toEqual([[1, 9]]);
    expect(remains(0, 10, [[-1, 11]])).toEqual([]);
  });

  it.skipIf(!existsSync(FILE))('are complete in the real city: every zebra has its stripes once', () => {
    const roads = decodeRoads(readCity(FILE) as never);
    const topology = roadTopology(roads), controls = byEdge(roads), { lines } = roads;
    const drawn = new Map<string, number>(), known = new Set<string>();
    const place = (e: number, at: number) => {
      const k = at <= 1.2 ? lines.start[e]! : at >= topology.length[e]! - 1.2 ? lines.start[e + 1]! - 1 : -1;
      return k < 0 ? `${e} ${at}` : `${lines.xs[k]!.toFixed(1)} ${lines.zs[k]!.toFixed(1)}`;
    };
    for (let e = 0; e < roads.count; e++) {
      if (!isMotor(roads.cls[e]!)) continue;
      for (const c of controls.get(e) ?? []) if (roads.controls.type[c] === CONTROL.zebra) known.add(place(e, roads.controls.at[c]!));
      for (const c of crossingsOn(e, controls, roads, topology)) if (c.zebra && c.middle) drawn.set(place(e, c.at), (drawn.get(place(e, c.at)) ?? 0) + 1);
    }
    expect(drawn.size).toBeGreaterThan(180);
    // The few at the node of a junction have no room of their own.
    expect(known.size - drawn.size).toBeLessThan(6);
    expect([...drawn.values()].filter((n) => n > 1).length).toBe(0);
  });
});
