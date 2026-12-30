/**
 * The way of a boat on one trip, in small steps with the speed at each place. A boat that knows how long it is on its way
 * only looks up where it is, so a hundred boats need almost no time and everybody sees them at the same places.
 */
import type { BoatInfo } from './boats';

/** One part of a trip, ahead or astern. "stop" = seconds at its end. */
export interface Leg {
  p: readonly (readonly [number, number])[];
  astern?: boolean;
  stop?: number;
}
export interface Place { x: number; z: number; yaw: number }

/** Slow water: the whole harbour and its entrance, and the shore of the island. */
const slow = (x: number, z: number): number => (z < 1330 && x < 700 ? 5.1 : z > 6500 && x < 0 ? 9 : 99);
export const turn = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** Seconds between the places in the table for the traffic rules. */
export const STEP = 2;

/** For each step: x, z, heading, and the time from the start. */
export class Line {
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  readonly t: Float32Array;
  readonly duration: number;
  /** The same way with a place every STEP seconds. */
  readonly gx: Float32Array;
  readonly gz: Float32Array;
  readonly ga: Float32Array;
  /** First and last second in the narrow entrance of the harbour. */
  readonly gate: readonly [number, number];

  /**
   * "before" = heading of the boat when it lies at the start. A closed line has no start: the boat goes round and round.
   * "takes" = minutes that the trip must take: the boat goes a little slower or faster all the way.
   */
  constructor(legs: readonly Leg[], info: BoatInfo, readonly closed = false, before: number | null = null, takes?: number) {
    const x: number[] = [], z: number[] = [], yaw: number[] = [], t: number[] = [];
    let time = 0, last = before;
    for (const leg of legs) {
      const [px, pz] = smooth(leg.p, Math.min(8, info.length * 0.3));
      const n = px.length;
      const s = new Float64Array(n), v = new Float64Array(n);
      for (let i = 1; i < n; i++) s[i] = s[i - 1]! + Math.hypot(px[i]! - px[i - 1]!, pz[i]! - pz[i - 1]!);
      for (let i = 0; i < n; i++) v[i] = Math.min(info.speed * (leg.astern && info.kind !== 'bigferry' ? 0.45 : 1), slow(px[i]!, pz[i]!));
      if (!closed) v[0] = v[n - 1] = 0.12;
      for (let i = 1; i < n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * info.pull * (s[i]! - s[i - 1]!)));
      for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * info.pull * 0.8 * (s[i + 1]! - s[i]!)));
      const flip = leg.astern ? Math.PI : 0;
      // The heading is the chord below the hull, so long ships swing slowly.
      const heading = (i: number) => {
        const reach = info.length * 0.42;
        let a = i, b = i;
        while (a > 0 && s[i]! - s[a]! < reach) a--;
        while (b < n - 1 && s[b]! - s[i]! < reach) b++;
        return Math.atan2(px[b]! - px[a]!, pz[a]! - pz[b]!) + flip;
      };
      const start = heading(0);
      if (last !== null) {
        // Turns on the spot to the heading of the next leg. At the last moment before it leaves, not when it arrives.
        const by = turn(start - last);
        if (Math.abs(by) > 0.1) {
          const seconds = Math.max(6, Math.abs(by) * (6 + info.length * 0.22)), steps = Math.ceil(seconds / 2);
          for (let k = x.length ? 1 : 0; k <= steps; k++) {
            const f = k / steps;
            x.push(px[0]!); z.push(pz[0]!); yaw.push(last + by * f * f * (3 - 2 * f)); t.push(time + seconds * f);
          }
          time += seconds;
        }
      }
      for (let i = 0; i < n; i++) {
        if (i) time += (2 * (s[i]! - s[i - 1]!)) / Math.max(0.12, v[i]! + v[i - 1]!);
        x.push(px[i]!); z.push(pz[i]!); yaw.push(heading(i)); t.push(time);
      }
      last = yaw[yaw.length - 1]!;
      if (leg.stop) {
        time += leg.stop;
        x.push(px[n - 1]!); z.push(pz[n - 1]!); yaw.push(last); t.push(time);
      }
    }
    if (takes) {
      const pace = (takes * 60) / time;
      for (let i = 0; i < t.length; i++) t[i]! *= pace;
      time = takes * 60;
    }
    this.duration = time;
    this.x = Float32Array.from(x);
    this.z = Float32Array.from(z);
    this.yaw = Float32Array.from(yaw);
    this.t = Float32Array.from(t);
    const n = Math.ceil(time / STEP) + 1;
    this.gx = new Float32Array(n);
    this.gz = new Float32Array(n);
    this.ga = new Float32Array(n);
    const p = { x: 0, z: 0, yaw: 0 };
    let from = Infinity, to = 0;
    for (let i = 0; i < n; i++) {
      this.read(Math.min(i * STEP, time - 1e-3), p);
      if (p.z > 280 && p.z < 1750 && p.x < 500) {
        from = Math.min(from, i * STEP);
        to = i * STEP;
      }
      this.gx[i] = p.x;
      this.gz[i] = p.z;
      this.ga[i] = p.yaw;
    }
    this.gate = [from, to];
  }

  /** Place at a time after the start. Returns the speed over the ground. */
  read(time: number, out: Place): number {
    const { t, duration } = this;
    const at = this.closed ? ((time % duration) + duration) % duration : Math.max(0, Math.min(duration, time));
    let a = 0, b = t.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (t[m]! <= at) a = m;
      else b = m;
    }
    const d = t[b]! - t[a]!;
    const f = d > 1e-6 ? Math.min(1, (at - t[a]!) / d) : 0;
    const dx = this.x[b]! - this.x[a]!, dz = this.z[b]! - this.z[a]!;
    out.x = this.x[a]! + dx * f;
    out.z = this.z[a]! + dz * f;
    out.yaw = this.yaw[a]! + turn(this.yaw[b]! - this.yaw[a]!) * f;
    return d > 1e-6 && (this.closed || (time >= 0 && time < duration)) ? Math.hypot(dx, dz) / d : 0;
  }
}

/** Heading of a boat at the end of a trip. */
export function headingAtEnd(legs: readonly Leg[], info: BoatInfo): number {
  // The last part is enough: the heading only depends on its own places.
  const l = new Line(legs.slice(-1), info);
  return l.yaw[l.yaw.length - 1]!;
}

/** The same trip from and to other berths: the first and the last metres move aside by "a" and "b". */
export function aside(legs: readonly Leg[], a: readonly [number, number], b: readonly [number, number], taper: number): Leg[] {
  if (!a[0] && !a[1] && !b[0] && !b[1]) return [...legs];
  const first = legs[0]!.p[0]!, end = legs[legs.length - 1]!.p, last = end[end.length - 1]!;
  const share = (d: number) => {
    const f = Math.max(0, 1 - d / taper);
    return f * f * (3 - 2 * f);
  };
  // A round trip starts and ends at the same place, so each half looks at its own end.
  const half = legs.reduce((n, l) => n + l.p.length, 0) / 2;
  let n = 0;
  return legs.map((l) => ({
    ...l,
    p: l.p.map(([x, z]): [number, number] => {
      const [d, from] = n++ < half ? [a, first] : [b, last];
      const k = share(Math.hypot(x - from[0], z - from[1]));
      return [x + d[0] * k, z + d[1] * k];
    }),
  }));
}

/** Catmull-Rom curve through the points, in steps of about "step" metres (longer steps far out at sea). */
function smooth(p: readonly (readonly [number, number])[], step: number): [number[], number[]] {
  const xs: number[] = [], zs: number[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [b, c] = [p[i]!, p[i + 1]!];
    const a = p[i - 1] ?? b, d = p[i + 2] ?? c;
    const l = Math.hypot(c[0] - b[0], c[1] - b[1]);
    // The tangents are never longer than this piece, so a short piece beside a long one stays smooth.
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]) || l, ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || l;
    const m0 = [((c[0] - a[0]) * l) / (l + la), ((c[1] - a[1]) * l) / (l + la)], m1 = [((d[0] - b[0]) * l) / (l + ld), ((d[1] - b[1]) * l) / (l + ld)];
    const n = Math.max(1, Math.min(60, Math.round(l / step)));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
      xs.push(h0 * b[0] + h1 * m0[0]! + h2 * c[0] + h3 * m1[0]!);
      zs.push(h0 * b[1] + h1 * m0[1]! + h2 * c[1] + h3 * m1[1]!);
    }
  }
  return [xs, zs];
}
