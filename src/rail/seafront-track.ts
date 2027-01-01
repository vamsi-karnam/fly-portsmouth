/**
 * The seafront railway on the ground, near the camera: two thin rails on the painted sleepers, boards where a path goes over them, and
 * the low platforms. Buildings and the painted stones come from the world.
 *
 * Measured: the place of the tracks and of the stops. Invented: the size of the platforms, the benches, the boards, the blocks at the
 * ends and the doors of the shed. Beachlands had a platform with a roof over it in photographs; its form here is simple.
 */
import { Group, Mesh, Sphere, Vector3 } from 'three';
import type { Solid } from '../world/query';
import { PATTERN, SolidBuffer } from '../world/build/solid-buffer';
import { solidMaterial } from '../world/materials';
import { solidGeometry } from '../world/render/meshes';
import { HALF_GAUGE, RAIL_UP, type Height, type SeafrontLine } from './seafront-line';

const RUST = 0x77563f, WOOD = 0x7a6650, PAVING = 0xa9a396, KERB = 0xd3cec0, DARK = 0x101214, DOOR = 0x4d6169, FRAME = 0xc8ccca;
/** Pieces of track up to this long follow the ground, metres. Rails are only drawn this near. */
const STEP = 3, SQUARE = 250, NEAR = 260;
/** The side of a platform on the way to the east: 1 = right. Half length, distance of its edges from the middle of the track, and its height above the rail. */
const PLATFORMS = [{ side: 1, half: 8.5, roof: true }, { side: -1, half: 6, roof: false }, { side: 1, half: 8, roof: false }] as const;
const EDGE = 0.86, WIDE = 1.5, HIGH = 0.2;
/** The western wall of the shed in the map, from the north to the south. */
const WALL = [9923.7, 1500.5, 9920.2, 1514] as const;

export class Track {
  readonly group = new Group();
  private readonly squares = new Map<string, { x: number; z: number; out: SolidBuffer; mesh: Mesh | null }>();
  private readonly solid = solidMaterial();

  constructor(private readonly net: SeafrontLine, private readonly height: Height) {
    this.group.name = 'seafront railway';
  }

  *build(addSolid: (s: Solid) => void): Generator<void> {
    for (const line of this.net.tracks) {
      this.rails(line);
      yield;
    }
    for (const q of this.squares.values()) {
      q.mesh = this.mesh(q.out);
      yield;
    }
    const things = new SolidBuffer();
    this.boards(things);
    this.platforms(things, addSolid);
    this.doors(things);
    yield;
    this.mesh(things);
  }

  private mesh(out: SolidBuffer): Mesh {
    const m = out.build(), v = new Vector3(), box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let i = 0; i < m.position.length; i += 3) {
      box.x0 = Math.min(box.x0, m.position[i]!);
      box.x1 = Math.max(box.x1, m.position[i]!);
      box.z0 = Math.min(box.z0, m.position[i + 2]!);
      box.z1 = Math.max(box.z1, m.position[i + 2]!);
    }
    v.set((box.x0 + box.x1) / 2, (m.yMin + m.yMax) / 2, (box.z0 + box.z1) / 2);
    const mesh = new Mesh(solidGeometry(m, new Sphere(v, Math.hypot(box.x1 - box.x0, box.z1 - box.z0, m.yMax - m.yMin) / 2)), this.solid);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private square(x: number, z: number): SolidBuffer {
    const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE), key = `${i},${j}`;
    let q = this.squares.get(key);
    if (!q) this.squares.set(key, (q = { x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, out: new SolidBuffer().at(0, 0, 0).paint(RUST), mesh: null }));
    return q.out;
  }

  private rails(line: readonly number[]): void {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / STEP));
      const nx = -(bz - az) / l, nz = (bx - ax) / l, out = this.square((ax + bx) / 2, (az + bz) / 2);
      const p = (k: number, off: number, y: number) => {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        return [x + nx * off, this.height(x, z) + RAIL_UP + y, z + nz * off];
      };
      for (let k = 0; k < n; k++) {
        for (const at of [-HALF_GAUGE, HALF_GAUGE]) {
          const [a, b] = [at - 0.022, at + 0.022];
          out.quad(p(k, a, 0), p(k, b, 0), p(k + 1, b, 0), p(k + 1, a, 0));
          out.quad(p(k + 1, b, -0.1), p(k + 1, b, 0), p(k, b, 0), p(k, b, -0.1));
          out.quad(p(k, a, -0.1), p(k, a, 0), p(k + 1, a, 0), p(k + 1, a, -0.1));
        }
      }
    }
  }

  /** Wooden boards at the paths, level with the rails, and a block at each open end of a track. */
  private boards(out: SolidBuffer): void {
    for (const { x, z, yaw, half } of this.net.boards) {
      out.at(x, this.height(x, z) + RAIL_UP, z, yaw).paint(WOOD).pattern(PATTERN.boards);
      out.box(0, -0.055, 0, HALF_GAUGE * 2 - 0.12, 0.1, half * 2);
      for (const s of [-1, 1]) out.box(s * (HALF_GAUGE + 0.2), -0.055, 0, 0.3, 0.1, half * 2);
    }
    for (const { x, z, yaw } of this.net.ends) {
      if (x > WALL[2] && z > WALL[1] + 3) continue;
      out.at(x, this.height(x, z) + RAIL_UP, z, yaw).paint(0x5b4a3a);
      for (const s of [-1, 1]) out.box(s * HALF_GAUGE, 0.16, 0.05, 0.14, 0.6, 0.14);
      out.paint(0xb8453a).box(0, 0.36, 0.14, 1.1, 0.2, 0.1);
    }
  }

  private platforms(out: SolidBuffer, addSolid: (s: Solid) => void): void {
    const { line, stops } = this.net, a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    /** Point beside the line, with the height of the top of the platform. */
    const beside = (s: number, off: number, up: number) => {
      line.at(s - 0.5, a);
      line.at(s + 0.5, b);
      const l = Math.hypot(b.x - a.x, b.z - a.z), y = line.at(s, a).y;
      return [a.x - ((b.z - a.z) / l) * off, y + up, a.z + ((b.x - a.x) / l) * off] as const;
    };
    PLATFORMS.forEach(({ side, half, roof }, i) => {
      const n = Math.ceil(half), from = stops[i]! - half, step = (half * 2) / n;
      for (let k = 0; k < n; k++) {
        const [s, t] = side > 0 ? [from + k * step, from + (k + 1) * step] : [from + (k + 1) * step, from + k * step];
        const p = (at: number, off: number, up = HIGH) => beside(at, off * side, up);
        const [e, w] = [EDGE, EDGE + WIDE];
        out.at(0, 0, 0).paint(KERB).quad(p(s, e), p(s, e + 0.25), p(t, e + 0.25), p(t, e));
        out.paint(PAVING).quad(p(s, e + 0.25), p(s, w), p(t, w), p(t, e + 0.25));
        out.paint(PAVING, 0, 0.75).quad(p(t, e, -0.5), p(s, e, -0.5), p(s, e), p(t, e));
        out.quad(p(s, w, -0.5), p(t, w, -0.5), p(t, w), p(s, w));
        if (!k) out.quad(p(s, e, -0.5), p(s, w, -0.5), p(s, w), p(s, e));
        if (k === n - 1) out.quad(p(t, w, -0.5), p(t, e, -0.5), p(t, e), p(t, w));
        const ring = [p(s, e), p(s, w), p(t, w), p(t, e)];
        addSolid({ xs: ring.map((v) => v[0]), zs: ring.map((v) => v[2]), bottom: ring[0]![1] - 0.6, top: (p(s, e)[1] + p(t, e)[1]) / 2, underfoot: true, kind: 'ground', label: 'Platform' });
      }
      // Local frame of the bench and the roof: -z looks to the track.
      const put = (along: number, off: number) => {
        const [x, y, z] = beside(stops[i]! + along, off * side, HIGH), [u, , w] = beside(stops[i]! + along, (off - 1) * side, HIGH);
        out.at(x, y, z, Math.atan2(u - x, z - w));
      };
      put(roof ? 0 : 3, EDGE + WIDE - 0.3);
      out.paint(WOOD).box(0, 0.44, 0, 1.6, 0.05, 0.4).box(0, 0.72, 0.19, 1.6, 0.3, 0.04).paint(0x3b4448);
      for (const s of [-0.65, 0.65]) out.box(s, 0.21, 0, 0.06, 0.42, 0.36);
      if (!roof) return;
      put(0, EDGE + WIDE - 0.55);
      out.paint(0x3e5a52);
      for (const s of [-1.9, 1.9]) for (const z of [-0.5, 0.5]) out.box(s, 1.15, z, 0.1, 2.3, 0.1);
      out.pattern(PATTERN.boards).box(0, 1.1, 0.52, 3.8, 1.9, 0.05);
      const top = 2.3, [hx, hz] = [2.2, 0.85];
      const c = (x: number, y: number, z: number) => [x, y, z];
      out.paint(0x56636a).quad(c(-hx, top, hz), c(hx, top, hz), c(hx, top + 0.25, -hz), c(-hx, top + 0.25, -hz));
      out.quad(c(-hx, top + 0.17, -hz), c(hx, top + 0.17, -hz), c(hx, top - 0.08, hz), c(-hx, top - 0.08, hz));
      out.paint(0xe2e0d6).quad(c(hx, top + 0.17, -hz), c(-hx, top + 0.17, -hz), c(-hx, top + 0.25, -hz), c(hx, top + 0.25, -hz));
      for (const s of [-1, 1]) out.quad(c(s * hx, top - 0.08, hz * s), c(s * hx, top + 0.17, -hz * s), c(s * hx, top + 0.25, -hz * s), c(s * hx, top, hz * s));
      // The gull can sit on the roof.
      const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]] as const, o = beside(stops[i]!, (EDGE + WIDE - 0.55) * side, HIGH), q = beside(stops[i]!, (EDGE + WIDE - 1.55) * side, HIGH);
      const yaw = Math.atan2(q[0] - o[0], o[2] - q[2]), [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      addSolid({
        xs: corners.map(([x, z]) => o[0] + x * cos - z * sin), zs: corners.map(([x, z]) => o[2] + x * sin + z * cos), bottom: o[1] + top - 0.1, top: o[1] + top + 0.25, underfoot: true, label: 'Shelter',
        heightAt: (x, z) => o[1] + top + 0.25 * (0.5 - ((z - o[2]) * cos - (x - o[0]) * sin) / (2 * hz)),
      });
    });
  }

  /** Doors in the wall of the shed, one for each track. The one of the train stands open and is dark inside. */
  private doors(out: SolidBuffer): void {
    const [ax, az, bx, bz] = WALL, ex = bx - ax, ez = bz - az, l = Math.hypot(ex, ez), yaw = Math.atan2(-ez, -ex);
    const end = { x: 0, y: 0, z: 0 }, { shed } = this.net;
    shed.at(shed.length, end);
    for (const line of this.net.tracks) {
      for (let i = 0; i + 3 < line.length; i += 2) {
        const [px, pz] = [line[i]!, line[i + 1]!], fx = line[i + 2]! - px, fz = line[i + 3]! - pz, det = ex * fz - ez * fx;
        if (!det) continue;
        const u = ((px - ax) * fz - (pz - az) * fx) / det, w = ((px - ax) * ez - (pz - az) * ex) / det;
        if (w < 0 || w > 1 || u < 0.9 / l || u > 1 - 0.9 / l) continue;
        const x = ax + ex * u, z = az + ez * u, last = line.length - 2;
        const open = [0, last].some((k) => Math.hypot(line[k]! - end.x, line[k + 1]! - end.z) < 0.5);
        // -z looks out of the wall.
        out.at(x, this.height(x, z), z, yaw).paint(FRAME).box(0, 1.3, -0.03, 1.94, 2.64, 0.06);
        if (open) out.paint(DARK).box(0, 1.25, -0.05, 1.74, 2.5, 0.06);
        else {
          out.paint(DOOR).pattern(PATTERN.boards).box(0, 1.25, -0.05, 1.74, 2.5, 0.06);
          out.paint(DARK).box(0, 1.25, -0.06, 0.03, 2.5, 0.05);
        }
      }
    }
  }

  /** Rails are thin, so only the near ones are drawn. */
  update(x: number, z: number, low: boolean): void {
    for (const q of this.squares.values()) q.mesh!.visible = !low && Math.hypot(Math.max(0, Math.abs(x - q.x) - SQUARE / 2), Math.max(0, Math.abs(z - q.z) - SQUARE / 2)) < NEAR;
  }
}
