/** Street furniture of one chunk, drawn into one mesh. Positions come from the city data and from simple rules. */
import { CHUNK_SIZE, CONTROL, GROUND, PLACE, ROAD_FLAG, type PlaceData, type RoadData } from '../../core/city';
import { LOWEST_STREET } from '../../core/geo';
import { hash2 } from '../../core/rng';
import { isMotor, type RegionIndex } from './city-index';
import { crossingsOn, pointAt, tightBox, type RoadTopology } from './markings';
import { LAMP_STRIDE, type Area, type LampList } from './prepare';
import type { SolidBuffer } from './solid-buffer';

type Height = (x: number, z: number) => number;

/** Traffic signal heads, for the life system: it sets the lamps, the world draws them. */
export interface SignalHeads {
  /** x, y, z of the head middle and heading of the face. */
  data: Float32Array;
  /** Control index in RoadData.controls for each head. */
  control: Uint16Array;
  /** 0 = head for vehicles, 1 = small head for people. */
  kind: Uint8Array;
}

export interface PropSources {
  roads: RoadData;
  topology: RoadTopology;
  places: PlaceData;
  lamps: LampList;
  height: Height;
  region: RegionIndex | null;
}

export function chunkProps(
  out: SolidBuffer, cx: number, cz: number, edges: readonly number[], controls: ReadonlyMap<number, number[]>, lampList: readonly number[],
  placeList: readonly number[], areaList: readonly Area[], s: PropSources,
): { heads: SignalHeads; flags: Float32Array } {
  const inside = (x: number, z: number) => Math.floor(x / CHUNK_SIZE) === cx && Math.floor(z / CHUNK_SIZE) === cz;
  const free = (x: number, z: number) => !s.region?.cover(x, z, null);
  const flags: number[] = [];

  for (const i of lampList) {
    const q = i * LAMP_STRIDE;
    const [x, y, z, h, yaw] = [s.lamps.data[q]!, s.lamps.data[q + 1]!, s.lamps.data[q + 2]!, s.lamps.data[q + 3]!, s.lamps.data[q + 4]!];
    if (inside(x, z) && free(x, z)) lampPost(out.at(x, y, z, yaw), h, s.lamps.kind[i]!);
  }

  for (const i of placeList) {
    const x = s.places.x[i]!, z = s.places.z[i]!;
    if (!inside(x, z) || !free(x, z)) continue;
    const y = s.height(x, z);
    if (y < LOWEST_STREET) continue;
    const yaw = s.places.yaw[i]!;
    const r = hash2(i, 17);
    out.at(x, y, z, yaw);
    switch (s.places.type[i]) {
      case PLACE.busStop: busStop(out, r < 0.45); break;
      case PLACE.busShelter: busStop(out, true); break;
      case PLACE.bench: bench(out); break;
      case PLACE.bin: bin(out); break;
      case PLACE.postBox: postBox(out); break;
      case PLACE.phoneBox: phoneBox(out); break;
      case PLACE.lifebuoy: lifebuoy(out); break;
      case PLACE.bollard: bollard(out, 0x2f3336); break;
      case PLACE.bikeBay: bikeStands(out); break;
      case PLACE.scooterBay: scooterBay(out); break;
      case PLACE.buoy: break;
      case PLACE.beachHut: beachHut(out, i); break;
      case PLACE.flagpole:
        flagpole(out, 9);
        flags.push(x, y + 8.9, z, i % 5);
        break;
      default: break;
    }
  }

  const heads: number[] = [];
  const headControl: number[] = [];
  const headKind: number[] = [];
  const { start, xs, zs } = s.roads.lines;
  for (const e of edges) {
    const list = controls.get(e);
    if (!list || s.roads.flags[e]! & (ROAD_FLAG.bridge | ROAD_FLAG.tunnel) || !isMotor(s.roads.cls[e]!)) continue;
    const line: number[] = [];
    for (let k = start[e]!; k < start[e + 1]!; k++) line.push(xs[k]!, zs[k]!);
    const length = s.topology.length[e]!;
    const half = s.roads.width[e]! / 2;
    const crossings = crossingsOn(e, controls, s.roads, s.topology);
    for (const c of list) {
      const type = s.roads.controls.type[c]!;
      const at = s.roads.controls.at[c]!;
      const dir = s.roads.controls.dir[c]!;
      const people = type === CONTROL.crossingSignal;
      const crossing = crossings.find((o) => o.control === c);
      if (crossing?.zebra) {
        if (!crossing.middle) continue;
        const p = pointAt(line, crossing.at);
        for (const side of [1, -1]) {
          const x = p.x - p.tz * (half + 0.6) * side, z = p.z + p.tx * (half + 0.6) * side;
          if (inside(x, z)) belisha(out.at(x, s.height(x, z), z));
        }
        continue;
      }
      if (type !== CONTROL.signal && !(people && crossing)) continue;
      const tb = s.topology.trim[e * 2 + 1]!, ta = s.topology.trim[e * 2]!;
      const oneway = (s.roads.flags[e]! & ROAD_FLAG.oneway) !== 0;
      const post = (where: number, direction: number) => {
        // The post stands on the left pavement, seen by the arriving driver.
        const p = pointAt(line, where);
        const side = -direction;
        const x = p.x - p.tz * (half + 0.55) * side, z = p.z + p.tx * (half + 0.55) * side;
        if (!inside(x, z)) return;
        const y = s.height(x, z);
        // The face looks back at the driver.
        const yaw = Math.atan2(-p.tx * direction, p.tz * direction);
        signalPost(out.at(x, y, z, yaw), people);
        heads.push(x + Math.sin(yaw) * 0.2, y + 2.95, z - Math.cos(yaw) * 0.2, yaw);
        headControl.push(c);
        headKind.push(0);
        if (people) {
          const across = Math.atan2(p.tz * side, p.tx * side);
          heads.push(x + Math.sin(across) * 0.2, y + 2.2, z - Math.cos(across) * 0.2, across);
          headControl.push(c);
          headKind.push(1);
        }
      };
      if (crossing) {
        if (crossing.before) post(crossing.at - Math.min(2.4, crossing.at * 0.6), 1);
        if (crossing.behind) post(crossing.at + Math.min(2.4, (length - crossing.at) * 0.6), -1);
      } else {
        const b = Math.min(at, length - tb - 1.2), a = Math.max(at, ta + 1.2);
        if (dir >= 0 && at > length * 0.4 && b > 3) post(b, 1);
        if (dir <= 0 && !oneway && at < length * 0.6 && a < length - 3) post(a, -1);
      }
    }
  }

  for (const a of areaList) if (a.type === GROUND.playground) playground(out, a, inside, s.height);
  return { heads: { data: new Float32Array(heads), control: new Uint16Array(headControl), kind: new Uint8Array(headKind) }, flags: new Float32Array(flags) };
}

const STEEL = 0x8b9296;
const DARK = 0x2b3034;

function lampPost(out: SolidBuffer, h: number, kind: number): void {
  if (kind === 3) {
    // Sea front column in council blue, with arms that carry the bulb strings.
    out.paint(0x2f5d73).tube(0, 0, 0, 0.9, 0.13, 0.1, 8, false).tube(0, 0, 0.9, h, 0.075, 0.05, 6, false);
    out.paint(0xe9e4d2).bar(0, h - 0.25, 0, 0, h - 0.1, -0.9, 0.035).bar(0, h - 0.25, 0, 0, h - 0.1, 0.9, 0.035);
    out.paint(0xfff1d2, 1).box(0, h - 0.18, -0.95, 0.34, 0.16, 0.34, true).box(0, h - 0.18, 0.95, 0.34, 0.16, 0.34, true);
    return;
  }
  if (kind === 2) {
    out.paint(DARK).tube(0, 0, 0, h - 0.4, 0.06, 0.045, 6, false);
    out.paint(0xfff1d2, 1).tube(0, 0, h - 0.4, h - 0.05, 0.1, 0.17, 6, false);
    out.paint(DARK).tube(0, 0, h - 0.05, h + 0.12, 0.22, 0.02, 6, false);
    return;
  }
  const reach = kind === 1 ? 1.7 : 0.95;
  out.paint(STEEL).tube(0, 0, 0, 1.2, 0.1, 0.1, 6, false).tube(0, 0, 1.2, h - 0.15, 0.065, 0.05, 6, false);
  out.bar(0, h - 0.2, 0, 0, h, -reach + 0.3, 0.035);
  out.paint(0x6e767a).box(0, h + 0.04, -reach, 0.26, 0.09, 0.62);
  out.paint(0xfff1d2, 1).box(0, h - 0.02, -reach, 0.2, 0.05, 0.5, true);
}

function busStop(out: SolidBuffer, shelter: boolean): void {
  out.paint(0x3a4247).tube(0, 0, 0, 2.75, 0.04, 0.04, 6);
  out.paint(0xe8ecee).box(0.26, 2.45, 0, 0.44, 0.52, 0.05);
  out.paint(0x1f6f78).box(0.26, 2.56, 0, 0.45, 0.2, 0.06);
  out.paint(0xf2f2ec).box(0.12, 1.45, 0.02, 0.24, 0.42, 0.04);
  if (!shelter) return;
  const x = 2.6, z = 0.5;
  out.paint(0x31474f);
  for (const [px, pz] of [[-1.7, -0.65], [1.7, -0.65], [-1.7, 0.65], [1.7, 0.65]] as const) out.bar(x + px, 0, z + pz, x + px, 2.35, z + pz, 0.035);
  out.paint(0xc9d3d6).box(x, 2.42, z, 3.8, 0.12, 1.6, true);
  out.paint(0xfff3dc, 0.55).box(x, 2.33, z, 3.0, 0.05, 0.12, true);
  out.paint(0xa9c2c9);
  out.box(x, 1.35, z + 0.66, 3.3, 1.5, 0.03).box(x - 1.68, 1.35, z + 0.2, 0.03, 1.5, 0.8).box(x + 1.68, 1.25, z + 0.2, 0.08, 1.8, 0.95);
  out.paint(0x7c5a3a).box(x - 0.3, 0.5, z + 0.42, 2.2, 0.06, 0.3, true);
}

function bench(out: SolidBuffer): void {
  out.paint(0x7a5b3d);
  for (const z of [-0.12, 0.02, 0.16]) out.box(0, 0.45, z, 1.6, 0.04, 0.11, true);
  out.box(0, 0.68, 0.27, 1.6, 0.1, 0.035).box(0, 0.84, 0.3, 1.6, 0.1, 0.035);
  out.paint(DARK);
  for (const x of [-0.65, 0.65]) out.bar(x, 0, -0.12, x, 0.43, -0.12, 0.03).bar(x, 0, 0.18, x, 0.9, 0.3, 0.03);
}

function bin(out: SolidBuffer): void {
  out.paint(0x23272a).tube(0, 0, 0, 0.95, 0.26, 0.28, 8, true);
  out.paint(0x3f474b).tube(0, 0, 0.95, 1.12, 0.29, 0.16, 8, true);
}

function postBox(out: SolidBuffer): void {
  out.paint(0x1b1c1e).tube(0, 0, 0, 0.18, 0.26, 0.26, 10);
  out.paint(0xc0211f).tube(0, 0, 0.18, 1.36, 0.23, 0.23, 10, false).tube(0, 0, 1.36, 1.42, 0.27, 0.27, 10, false).tube(0, 0, 1.42, 1.56, 0.27, 0.05, 10);
  out.paint(0x121314).box(0, 1.2, -0.225, 0.24, 0.04, 0.03);
  out.paint(0xf0efe6).box(0, 1.0, -0.225, 0.16, 0.18, 0.02);
}

function phoneBox(out: SolidBuffer): void {
  out.paint(0xb51f1f);
  for (const [x, z] of [[-0.41, -0.41], [0.41, -0.41], [-0.41, 0.41], [0.41, 0.41]] as const) out.box(x, 1.15, z, 0.1, 2.3, 0.1);
  out.box(0, 0.12, 0, 0.88, 0.24, 0.88).box(0, 2.34, 0, 0.96, 0.24, 0.96, true).tube(0, 0, 2.46, 2.66, 0.6, 0.2, 4);
  out.paint(0xf3eed8, 0.7);
  for (const [x, z, w, d] of [[0, -0.43, 0.7, 0.02], [0, 0.43, 0.7, 0.02], [-0.43, 0, 0.02, 0.7], [0.43, 0, 0.02, 0.7]] as const) out.box(x, 2.34, z * 1.13, w, 0.12, d);
  out.paint(0x9fb4b8, 0.35);
  for (const [x, z, w, d] of [[0, -0.42, 0.72, 0.02], [0, 0.42, 0.72, 0.02], [-0.42, 0, 0.02, 0.72], [0.42, 0, 0.02, 0.72]] as const) out.box(x, 1.25, z, w, 1.9, d);
  out.paint(0xb51f1f);
  for (let k = 1; k < 7; k++) for (const z of [-0.435, 0.435]) out.box(0, 0.3 + k * 0.28, z, 0.72, 0.03, 0.02);
}

function lifebuoy(out: SolidBuffer): void {
  out.paint(0xe9e6dc).bar(0, 0, 0, 0, 1.6, 0, 0.05);
  out.paint(0xe2431e).box(0, 1.4, -0.05, 0.75, 0.75, 0.12);
  out.paint(0xf6f4ee).box(0, 1.4, -0.12, 0.3, 0.3, 0.04).box(0, 1.68, -0.115, 0.14, 0.16, 0.03).box(0, 1.12, -0.115, 0.14, 0.16, 0.03);
}

function bollard(out: SolidBuffer, rgb: number): void {
  out.paint(rgb).tube(0, 0, 0, 0.9, 0.085, 0.075, 8).tube(0, 0, 0.9, 1.02, 0.1, 0.05, 8);
}

function bikeStands(out: SolidBuffer): void {
  out.paint(0x9aa3a8);
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * 0.9;
    out.bar(x, 0, -0.35, x, 0.75, -0.35, 0.025).bar(x, 0.75, -0.35, x, 0.75, 0.35, 0.025).bar(x, 0.75, 0.35, x, 0, 0.35, 0.025);
  }
}

function scooterBay(out: SolidBuffer): void {
  out.paint(0x3a4247).tube(0, 0, 0, 2.2, 0.035, 0.035, 6);
  out.paint(0xe5604c).box(0, 1.95, 0, 0.4, 0.5, 0.04);
  for (let k = 0; k < 4; k++) {
    const x = 0.8 + k * 0.55;
    out.paint(0x2a2d30).box(x, 0.14, 0, 0.16, 0.05, 0.9, true).bar(x, 0.15, -0.42, x, 1.05, -0.5, 0.025).bar(x - 0.22, 1.08, -0.5, x + 0.22, 1.08, -0.5, 0.02);
    out.paint(0xe5604c).box(x, 0.18, 0.05, 0.14, 0.03, 0.6);
  }
}

const HUTS = [0x5aa0b8, 0xe2b64a, 0xd76a5a, 0x7fb08a, 0xe9e4d6, 0x4f6fa5, 0xe59ab0, 0xb7d3c6];
function beachHut(out: SolidBuffer, seed: number): void {
  const c = HUTS[seed % HUTS.length]!;
  out.paint(c).box(0, 1.15, 0, 2, 2.3, 2.6);
  out.quad([-1, 2.3, 1.3], [1, 2.3, 1.3], [0, 3.05, 1.3], [0, 3.05, 1.3]);
  out.quad([1, 2.3, -1.3], [-1, 2.3, -1.3], [0, 3.05, -1.3], [0, 3.05, -1.3]);
  out.paint(0x6b6f73);
  out.quad([-1.15, 2.2, 1.45], [0, 3.1, 1.45], [0, 3.1, -1.5], [-1.15, 2.2, -1.5]);
  out.quad([0, 3.1, 1.45], [1.15, 2.2, 1.45], [1.15, 2.2, -1.5], [0, 3.1, -1.5]);
  out.paint(0xf6f4ec).box(0, 1.05, -1.31, 1.2, 2.0, 0.04);
  out.paint(c, 0, 0.8).box(0, 1.05, -1.34, 0.05, 1.9, 0.03);
}

export function flagpole(out: SolidBuffer, h: number): void {
  out.paint(0xf1f1ec).tube(0, 0, 0, h, 0.07, 0.035, 6).tube(0, 0, h, h + 0.12, 0.08, 0.02, 6);
}

function belisha(out: SolidBuffer): void {
  for (let k = 0; k < 6; k++) out.paint(k & 1 ? 0x16181a : 0xf1f0ea).tube(0, 0, k * 0.42, (k + 1) * 0.42, 0.055, 0.055, 6, false);
  out.paint(0xffa526, 0.9).tube(0, 0, 2.52, 2.68, 0.05, 0.16, 8, false).tube(0, 0, 2.68, 2.84, 0.16, 0.04, 8);
}

function signalPost(out: SolidBuffer, people: boolean): void {
  out.paint(0x1f2326).tube(0, 0, 0, 3.4, 0.06, 0.06, 6);
  out.box(0, 2.95, -0.1, 0.34, 1.0, 0.18, true);
  out.paint(0xf0f0ea).box(0, 2.95, -0.02, 0.46, 1.12, 0.02, true);
  out.paint(0x1f2326).box(0, 2.95, -0.045, 0.43, 1.09, 0.03, true);
  if (people) {
    out.box(0, 2.2, 0, 0.3, 0.56, 0.3, true);
    out.paint(0xe9c335).box(0, 1.05, 0, 0.16, 0.3, 0.16, true);
  }
}

function playground(out: SolidBuffer, a: Area, inside: (x: number, z: number) => boolean, height: Height): void {
  const b = tightBox(a.rings[0]!);
  if (b.hw < 3 || !inside(b.x, b.z)) return;
  const yaw = Math.atan2(b.ax, -b.az);
  const along = (d: number, side: number): [number, number] => [b.x + b.ax * d - b.az * side, b.z + b.az * d + b.ax * side];
  const place = (d: number, side: number) => {
    const [x, z] = along(d, side);
    out.at(x, height(x, z), z, yaw);
  };
  // Swings.
  place(-Math.min(6, b.hl * 0.5), 0);
  out.paint(0x2f6fb0).bar(-0.5, 0, -1.8, 0, 2.3, -1.8, 0.05).bar(0.5, 0, -1.8, 0, 2.3, -1.8, 0.05).bar(-0.5, 0, 1.8, 0, 2.3, 1.8, 0.05).bar(0.5, 0, 1.8, 0, 2.3, 1.8, 0.05).bar(0, 2.3, -1.8, 0, 2.3, 1.8, 0.05);
  for (const z of [-0.8, 0.8]) out.paint(0x3c4043).bar(0, 2.3, z - 0.2, 0, 0.5, z - 0.2, 0.012).bar(0, 2.3, z + 0.2, 0, 0.5, z + 0.2, 0.012).box(0, 0.48, z, 0.2, 0.04, 0.46, true);
  // Climbing frame with a roof and a slide.
  place(Math.min(5, b.hl * 0.45), 0);
  out.paint(0xd7472f);
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]] as const) out.bar(x, 0, z, x, 2.6, z, 0.06);
  out.paint(0xe9b93a).box(0, 1.3, 0, 1.6, 0.08, 1.6, true);
  out.paint(0x3a8f5c).tube(0, 0, 2.5, 3.3, 1.25, 0.05, 4);
  out.paint(0x3b86c6).quad([-0.35, 1.3, 0.8], [-0.35, 0.25, 3.2], [0.35, 0.25, 3.2], [0.35, 1.3, 0.8]);
  out.quad([0.35, 1.3, 0.8], [0.35, 0.25, 3.2], [-0.35, 0.25, 3.2], [-0.35, 1.3, 0.8]);
}
