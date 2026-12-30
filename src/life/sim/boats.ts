/**
 * Boats and their timetables. Every boat follows a fixed line, so it needs almost no time: the line is sampled once with
 * the speed at each place, and each frame only looks up where the boat is. A smaller boat slows down for a larger one.
 *
 * The lines follow the ferry lines of OpenStreetMap (ways 360563563, 1886910, 24977316, 134124129, 435482351 and
 * 420041114), moved a little where our quays, pontoons and ships need it. The names of the companies are not used.
 */
import { Rng } from '../../core/rng';

export type BoatKind = 'ferry' | 'bigferry' | 'hovercraft' | 'fishing' | 'patrol' | 'yacht' | 'ship';
export type BoatModel = 'harbourferry' | 'carferry' | 'fastcat' | 'hovercraft' | 'ship' | 'trawler' | 'patrol' | 'yacht' | 'launch' | 'moored';

export interface BoatInfo {
  kind: BoatKind;
  length: number;
  width: number;
  /** Speed at sea and pull away, m/s and m/s2. */
  speed: number;
  pull: number;
  /** Where the bird can stand: height above the water line, half width, half length, middle behind the middle of the boat. */
  deck: readonly [y: number, halfX: number, halfZ: number, back: number];
  /** How much the waves move it, 0 to 1. */
  lively: number;
  /** Seen up to this distance, metres. */
  reach: number;
}
export const BOATS: Record<BoatModel, BoatInfo> = {
  harbourferry: { kind: 'ferry', length: 32, width: 9.6, speed: 5, pull: 0.22, deck: [6.55, 3.7, 9.5, 2.5], lively: 0.35, reach: 2600 },
  carferry: { kind: 'bigferry', length: 77, width: 17, speed: 6.4, pull: 0.1, deck: [15.6, 6.6, 24, 0], lively: 0.08, reach: 6000 },
  fastcat: { kind: 'ferry', length: 40, width: 11.6, speed: 17, pull: 0.25, deck: [7.3, 4.3, 11, 2], lively: 0.25, reach: 3500 },
  hovercraft: { kind: 'hovercraft', length: 24, width: 12.4, speed: 21, pull: 0.8, deck: [5.02, 3.9, 5.5, 2], lively: 0.5, reach: 3000 },
  ship: { kind: 'ship', length: 146, width: 23, speed: 9, pull: 0.06, deck: [23.2, 8.4, 34, 8], lively: 0.03, reach: 9000 },
  trawler: { kind: 'fishing', length: 11.5, width: 4, speed: 4.4, pull: 0.35, deck: [3.35, 0.95, 1.1, -1.9], lively: 1, reach: 1900 },
  patrol: { kind: 'patrol', length: 15.5, width: 4.4, speed: 6.5, pull: 0.5, deck: [3.75, 1.2, 1.8, -0.4], lively: 0.8, reach: 2000 },
  yacht: { kind: 'yacht', length: 11, width: 3.5, speed: 2.9, pull: 0.12, deck: [1.62, 0.8, 1.7, 0.2], lively: 0.9, reach: 2600 },
  launch: { kind: 'ferry', length: 9, width: 3.1, speed: 3.6, pull: 0.3, deck: [2.62, 1.15, 2, 0.7], lively: 1, reach: 1500 },
  moored: { kind: 'yacht', length: 9.4, width: 3.1, speed: 0, pull: 1, deck: [1.42, 0.7, 1.4, 0.2], lively: 0.9, reach: 1300 },
};

/** Solid part of a boat: half width, from and to behind the middle, bottom and top above the water line. */
export type Block = readonly [half: number, from: number, to: number, bottom: number, top: number];
/** The first block is the hull. Its bow narrows over the first part of its length; the car ferry has two bows. */
export const BLOCKS: Record<BoatModel, readonly Block[]> = {
  harbourferry: [[4.7, -16, 16, -2, 2], [4.15, -10, 12.4, 2, 4.5], [2.35, -9.3, -5.8, 4.5, 6.5], [3.8, -7, 12, 6.28, 6.55]],
  carferry: [[8.5, -38.5, 38.5, -2, 4.2], [8.2, -29.2, 29.2, 4.2, 8.1], [7.6, -27.4, 27.4, 8.1, 11], [6.75, -24.1, 24.1, 11, 15.6], [7.9, -17.7, -12.3, 15.6, 18.4], [7.9, 12.3, 17.7, 15.6, 18.4], [5.6, -2.5, 2.5, 15.6, 20]],
  fastcat: [[5.75, -20, 20, -2, 2.5], [5.4, -14.6, 17.4, 2.5, 5.45], [4.5, -9, 13, 5.45, 7.3]],
  hovercraft: [[6.1, -11.9, 11.9, -2, 2.7], [4.4, -8.2, 6.8, 2.7, 5.02], [1.85, -6.2, -2.6, 5.02, 6.8], [4.65, 7, 9.7, 2.7, 7.4]],
  ship: [[11.5, -73, 73, -2, 11], [10.7, -47, 64, 11, 13.9], [10.5, -46, 62, 13.9, 16.8], [10, -43, 56, 16.8, 19.7], [9.3, -38, 42, 19.7, 23.2], [12.7, -36.2, -29.8, 22.6, 25.4], [4.2, 22, 34, 23.2, 33.6]],
  trawler: [[2, -5.7, 5.7, -1, 1.25], [1.05, -3.1, -0.7, 1.25, 3.35]],
  patrol: [[2.2, -7.7, 7.7, -1, 1.6], [1.5, -3.3, 1.9, 1.6, 3.7]],
  yacht: [[1.75, -5.5, 5.5, -1, 1.05], [1.05, -2.7, 1.3, 1.05, 1.62]],
  launch: [[1.5, -4.5, 4.5, -1, 0.95], [1.3, -1.5, 2.9, 2.5, 2.62]],
  moored: [[1.5, -4.7, 4.7, -1, 0.9], [0.9, -2.3, 1.1, 0.9, 1.4]],
};

/** One part of a line: from stop to stop, ahead or astern. */
interface Leg {
  p: readonly (readonly [number, number])[];
  astern?: boolean;
  /** Seconds at the end of the leg. */
  stop: number;
}
interface Service {
  model: BoatModel;
  /** Boats on the line, spread evenly. */
  boats: number;
  legs: readonly Leg[];
  /** First and last hour of the day. Outside these hours the boats wait at their next stop. */
  from: number;
  to: number;
  hull: number;
  second: number;
}

const GREEN = 0x1f6b4c, WHITE = 0xf1f2ee, NAVY = 0x1e3557;
const SERVICES: readonly Service[] = [
  // In the entrance of the harbour, boats keep to the right: out on the west side, in on the east side.
  {
    // Harbour ferry between The Hard and Gosport, green and white.
    model: 'harbourferry', boats: 2, from: 5.4, to: 24, hull: GREEN, second: WHITE,
    legs: [
      { p: [[-594, 161], [-596.7, 188], [-599.4, 215], [-594, 238], [-572, 251], [-540, 244], [-500, 214], [-430, 160], [-340, 85], [-275, 16], [-246, -34], [-222, -62], [-196, -73.2], [-160, -79.6], [-125.2, -85.8]], stop: 70 },
      { p: [[-125.2, -85.8], [-160, -79.6], [-196, -73.2], [-218, -75]], astern: true, stop: 1 },
      { p: [[-218, -75], [-260, -66], [-330, -40], [-430, 8], [-520, 48], [-564, 70], [-584, 92], [-589.6, 116], [-592, 140], [-594, 161]], stop: 80 },
    ],
  },
  {
    // Car ferry to the Isle of Wight. It has two equal ends and never turns round.
    model: 'carferry', boats: 3, from: 0, to: 24, hull: WHITE, second: 0x27466f,
    legs: [
      { p: [[8, 361.5], [-22, 356], [-52, 342], [-112, 321], [-150, 314], [-187, 318], [-215, 335], [-233, 364], [-243, 400], [-245, 440], [-236, 490], [-200, 606], [-90, 850], [16, 1085], [62, 1190], [68, 1232], [62, 1270], [32, 1385], [-22, 1590], [-92, 1832], [-140, 1945], [-209, 2020], [-790, 2557], [-1384, 3117], [-1996, 3428], [-2746, 3811], [-4287, 4668], [-5786, 5524], [-6490, 5990], [-6850, 6360]], stop: 620 },
      { p: [[-6850, 6360], [-6440, 6038], [-5726, 5590], [-4227, 4734], [-2686, 3877], [-1936, 3494], [-1324, 3183], [-730, 2623], [-149, 2086], [-78, 1985], [-30, 1850], [38, 1540], [88, 1345], [106, 1270], [110, 1232], [102, 1180], [54, 1070], [-46, 850], [-164, 590], [-204, 480], [-214, 430], [-212, 390], [-203, 352], [-187, 327], [-152, 313], [-112, 317], [-52, 340], [-22, 355.5], [8, 361.5]], astern: true, stop: 620 },
    ],
  },
  {
    // Fast catamaran from the station pier to Ryde.
    model: 'fastcat', boats: 2, from: 5.2, to: 23.5, hull: WHITE, second: NAVY,
    legs: [
      { p: [[-122, -29], [-145, -27], [-172, -26]], astern: true, stop: 1 },
      { p: [[-172, -26], [-186, 20], [-204, 160], [-226, 330], [-240, 420], [-234, 500], [-196, 612], [-90, 848], [14, 1070], [56, 1170], [66, 1240], [54, 1310], [14, 1500], [-80, 1880], [-160, 2060], [-1200, 3230], [-3440, 5800], [-3560, 6080], [-3590, 6275]], stop: 300 },
      { p: [[-3590, 6275], [-3588, 6330], [-3560, 6352], [-3530, 6330], [-3524, 6270], [-3516, 5950], [-3400, 5700], [-1208, 3179], [-70, 2044], [-5, 1937], [66, 1623], [112, 1395], [134, 1264], [126, 1179], [-24, 880], [-156, 590], [-196, 480], [-206, 400], [-196, 300], [-166, 60], [-156, 5], [-146, -20], [-122, -29]], stop: 300 },
    ],
  },
  {
    // Hovercraft from the beach at Southsea to the beach at Ryde. It turns on the spot on its pad.
    model: 'hovercraft', boats: 2, from: 6.8, to: 21, hull: WHITE, second: 0x23509c,
    legs: [
      { p: [[545, 1243], [520, 1277], [440, 1388], [-3362, 6644], [-3440, 6790], [-3492, 6947], [-3514, 7060]], stop: 230 },
      { p: [[-3514, 7060], [-3480, 6930], [-3420, 6780], [-3330, 6660], [460, 1400], [524, 1281], [545, 1243]], stop: 230 },
    ],
  },
  {
    // Large ferry to France and Spain.
    model: 'ship', boats: 2, from: 0, to: 24, hull: NAVY, second: WHITE,
    legs: [
      { p: [[760, -1728], [690, -1716], [600, -1702], [500, -1694], [420, -1692]], astern: true, stop: 1 },
      { p: [[420, -1692], [230, -1690], [40, -1668], [-120, -1625], [-260, -1540], [-390, -1390], [-455, -1250], [-474, -1080], [-470, -700], [-420, -300], [-360, 40], [-290, 380], [-222, 590], [-90, 880], [10, 1120], [26, 1250], [8, 1360], [-60, 1620], [-20, 2100], [230, 2700], [600, 3400], [2600, 6400], [6128, 12219]], stop: 900 },
      { p: [[6128, 12219], [2750, 6480], [860, 3540], [400, 2700], [130, 2140], [50, 1700], [108, 1400], [128, 1250], [106, 1120], [0, 880], [-158, 560], [-212, 390], [-300, 40], [-380, -300], [-424, -700], [-430, -1080], [-412, -1250], [-345, -1380], [-225, -1500], [-90, -1585], [70, -1640], [230, -1654], [420, -1672], [600, -1700], [690, -1716], [760, -1728]], stop: 1500 },
    ],
  },
  {
    // A small fishing boat of the Camber goes out along the sea front and comes home.
    model: 'trawler', boats: 2, from: 3.5, to: 21, hull: 0x2b5f9e, second: 0xe8862a,
    legs: [
      { p: [[112, 548], [122, 520], [130, 488], [129, 456], [118, 430], [96, 412], [40, 394], [-8, 389], [-42, 374], [-62, 350], [-94, 336], [-146, 348], [-176, 400], [-168, 480], [-130, 600], [-56, 722], [66, 864], [180, 985], [310, 1150], [430, 1330], [760, 1830], [1180, 2230], [1500, 2330], [2050, 2300], [2520, 2180], [3000, 2120]], stop: 240 },
      { p: [[3000, 2120], [3060, 2180], [3010, 2260], [2500, 2380], [1900, 2480], [1300, 2420], [760, 2000], [400, 1400], [250, 1160], [140, 1010], [20, 870], [-90, 730], [-146, 600], [-182, 480], [-186, 400], [-150, 330], [-94, 325], [-56, 342], [-41, 368], [-8, 384], [42, 389], [100, 406], [124, 430], [134, 456], [134.5, 488], [126, 522], [112, 548]], stop: 700 },
    ],
  },
  {
    // Harbour patrol, from the naval base round the harbour.
    model: 'patrol', boats: 1, from: 0, to: 24, hull: 0x2a3440, second: WHITE,
    legs: [
      { p: [[-322, -520], [-318, -470], [-345, -380], [-400, -200], [-440, 60], [-420, 300], [-330, 480], [-180, 640], [-60, 760], [20, 960], [50, 1130], [20, 1230], [-50, 1220], [-110, 1090], [-160, 860], [-250, 620], [-320, 420], [-350, 180], [-330, -60], [-300, -300], [-306, -440], [-322, -520]], stop: 260 },
    ],
  },
  {
    // Small passenger boat across the mouth of Langstone Harbour.
    model: 'launch', boats: 1, from: 7, to: 19.5, hull: WHITE, second: 0x2c6d8a,
    legs: [
      { p: [[5486, -128], [5560, -122], [5660, -108], [5750, -97], [5784, -93]], stop: 180 },
      { p: [[5784, -93], [5745, -88], [5650, -98], [5550, -112], [5486, -128]], stop: 180 },
    ],
  },
];

/** Moored yachts: the middle of each group, half size, number. They swing with the wind. */
const MOORINGS: readonly [x: number, z: number, halfX: number, halfZ: number, n: number][] = [
  [-900, -1560, 120, 190, 14], [-1180, -2060, 150, 150, 12], [5190, 60, 70, 110, 12], [5240, -520, 60, 190, 10], [-880, 660, 90, 40, 7],
];
/** Fishing boats at the quays of the Camber: place and heading in degrees. */
const CAMBER: readonly [number, number, number][] = [[144, 450, 12], [141, 484, 190], [84, 566, 78], [58, 578, 150], [48, 594, 330], [-39, 436, 4]];
/** Places that every sailing line keeps away from: the forts. */
const ROCKS: readonly [number, number, number][] = [[640, 2840, 190], [2537.6, 5087.2, 230], [974.8, 6293.4, 230]];

/** Slow water: the whole harbour and its entrance. */
const slow = (x: number, z: number): number => (z < 1330 && x < 700 ? 5.1 : z > 6500 ? 9 : 99);
const turn = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** A line in small steps. For each step: x, z, heading, and the time from the start. */
class Line {
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  readonly t: Float32Array;
  /** Times when the boat has stopped at a place, and until when. */
  readonly stops: { at: number; until: number }[] = [];
  readonly period: number;

  constructor(legs: readonly Leg[], info: BoatInfo) {
    const x: number[] = [], z: number[] = [], yaw: number[] = [], t: number[] = [];
    let time = 0;
    for (const leg of legs) {
      const [px, pz] = smooth(leg.p, Math.min(8, info.length * 0.3));
      const n = px.length;
      const s = new Float64Array(n), v = new Float64Array(n);
      for (let i = 1; i < n; i++) s[i] = s[i - 1]! + Math.hypot(px[i]! - px[i - 1]!, pz[i]! - pz[i - 1]!);
      for (let i = 0; i < n; i++) v[i] = Math.min(info.speed * (leg.astern && info.kind !== 'bigferry' ? 0.45 : 1), slow(px[i]!, pz[i]!));
      if (leg.stop > 0 || legs.length > 1) v[0] = v[n - 1] = 0.12;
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
      if (yaw.length) {
        // Turns on the spot to the heading of the next leg.
        const last = yaw[yaw.length - 1]!, by = turn(start - last);
        if (Math.abs(by) > 0.1) {
          const seconds = Math.max(6, Math.abs(by) * (6 + info.length * 0.22)), steps = Math.ceil(seconds / 2);
          for (let k = 1; k <= steps; k++) {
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
      if (leg.stop > 0) {
        this.stops.push({ at: time, until: time + leg.stop });
        time += leg.stop;
        x.push(px[n - 1]!); z.push(pz[n - 1]!); yaw.push(yaw[yaw.length - 1]!); t.push(time);
      }
    }
    // The way from the last heading to the first one.
    const by = turn(yaw[0]! - yaw[yaw.length - 1]!);
    if (Math.abs(by) > 0.1) {
      const last = yaw[yaw.length - 1]!, seconds = Math.max(6, Math.abs(by) * (6 + info.length * 0.22));
      for (let k = 1; k <= 12; k++) {
        const f = k / 12;
        x.push(x[0]!); z.push(z[0]!); yaw.push(last + by * f * f * (3 - 2 * f)); t.push(time + seconds * f);
      }
      time += seconds;
    }
    this.period = time;
    this.x = Float32Array.from(x);
    this.z = Float32Array.from(z);
    this.yaw = Float32Array.from(yaw);
    this.t = Float32Array.from(t);
  }

  /** Place at a time. Returns the speed over the ground. */
  read(time: number, out: { x: number; z: number; yaw: number }): number {
    const { t } = this;
    const at = ((time % this.period) + this.period) % this.period;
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
    return d > 1e-6 ? Math.hypot(dx, dz) / d : 0;
  }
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

export class Boat {
  readonly kind: BoatKind;
  readonly info: BoatInfo;
  readonly pose = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Speed, m/s, and acceleration, m/s2. */
  v = 0;
  a = 0;
  /** Own clock on the line, and how fast it runs: less than 1 behind a larger boat. */
  clock = 0;
  rate = 1;
  /** Seconds behind the timetable. */
  late = 0;
  /** Stays at home: a yacht in bad weather or at night. */
  away = false;
  /** A boat at a mooring points into the wind. */
  swings = false;
  constructor(readonly id: number, readonly model: BoatModel, readonly line: Line | null, readonly hull: number, readonly second: number, readonly from = 0, readonly to = 24) {
    this.info = BOATS[model];
    this.kind = this.info.kind;
  }
  /** Where the boat is "ahead" seconds later (or earlier: for the wake). Returns the speed there. */
  place(ahead: number, out: { x: number; z: number; yaw: number }): number {
    if (this.line) return this.line.read(this.clock + ahead, out);
    out.x = this.pose.x;
    out.z = this.pose.z;
    out.yaw = this.pose.yaw;
    return 0;
  }
  get stopped(): boolean {
    const at = this.clock % (this.line?.period ?? 1);
    return !this.line || this.line.stops.some((s) => at >= s.at && at < s.until);
  }
}

const p = { x: 0, z: 0, yaw: 0 }, q = { x: 0, z: 0, yaw: 0 };

/** True when a hull comes into the box around a larger hull. */
export function meets(a: { x: number; z: number; yaw: number }, ai: BoatInfo, b: { x: number; z: number; yaw: number }, bi: BoatInfo, gap = 4): boolean {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = a.x - b.x, dz = a.z - b.z;
  const side = Math.abs(dx * c + dz * s), along = Math.abs(-dx * s + dz * c);
  const across = Math.abs(Math.sin(a.yaw - b.yaw)), same = Math.abs(Math.cos(a.yaw - b.yaw));
  return side < (bi.width + across * ai.length + same * ai.width) / 2 + gap && along < (bi.length + same * ai.length + across * ai.width) / 2 + gap * 2;
}

export class Boats {
  readonly all: Boat[] = [];
  /** Boats that move now: for the sound. */
  readonly moving: Boat[] = [];
  private look = 0;
  private time = 0;
  private yachts = 0;

  /** "sea" says if a place is always covered with water. */
  constructor(sea: (x: number, z: number) => boolean, seed: number, seconds: number) {
    const rng = new Rng(seed * 977 + 41);
    // Far from the numbers of the vehicles: the sound keeps both in one list.
    let id = 900001;
    for (const s of SERVICES) {
      const line = new Line(s.legs, BOATS[s.model]);
      for (let i = 0; i < s.boats; i++) {
        const b = new Boat(id++, s.model, line, i && s.model === 'trawler' ? 0x9c2f2a : s.hull, s.second, s.from, s.to);
        b.clock = seconds + (i * line.period) / s.boats;
        this.all.push(b);
      }
    }
    // Yachts sail round marks between the sea front and the forts.
    for (let i = 0; i < 9; i++) {
      const cx = i < 4 ? rng.range(500, 3600) : rng.range(-900, 4600), cz = i < 4 ? rng.range(2250, 2700) + Math.max(0, 1400 - cx) * 0.25 : rng.range(2800, 4700);
      const n = 5 + (i % 3), points: [number, number][] = [];
      const start = rng.next() * 6.28, r = i < 4 ? 330 : 700;
      for (let k = 0; k < n; k++) {
        const a = start + (k / n) * Math.PI * 2, d = r * rng.range(0.55, 1.1);
        let x = cx + Math.cos(a) * d * 1.5, z = cz + Math.sin(a) * d * 0.55;
        for (const [rx, rz, far] of ROCKS) {
          const l = Math.hypot(x - rx, z - rz);
          if (l < far) { x = rx + ((x - rx) / l) * far; z = rz + ((z - rz) / l) * far; }
        }
        points.push([x, z]);
      }
      points.push(points[0]!, points[1]!);
      const clear = points.every(([x, z], k) => {
        const [x1, z1] = points[Math.min(k + 1, points.length - 1)]!;
        for (let f = 0; f < 1; f += 0.1) {
          const u = x + (x1 - x) * f, w = z + (z1 - z) * f;
          if (!sea(u, w) || ROCKS.some(([rx, rz, far]) => Math.hypot(u - rx, w - rz) < far * 0.6)) return false;
        }
        return true;
      });
      if (!clear) continue;
      // Closed line: from the middle of the first piece round to the same place.
      const mid: [number, number] = [(points[0]![0] + points[1]![0]) / 2, (points[0]![1] + points[1]![1]) / 2];
      const line = new Line([{ p: [mid, ...points.slice(1, -1), mid], stop: 0 }], BOATS.yacht);
      const b = new Boat(id++, 'yacht', line, [WHITE, WHITE, 0x20365c, 0xf4efe0, 0x7a2230][i % 5]!, i % 4 === 1 ? 0xc8442e : i % 4 === 2 ? 0x2b5aa0 : 0xf4f2ea, 0, 24);
      b.clock = rng.next() * line.period;
      this.all.push(b);
      this.yachts++;
    }
    for (const [x, z, hx, hz, n] of MOORINGS) {
      for (let i = 0, tries = 0; i < n && tries < n * 9; tries++) {
        const px = x + rng.range(-hx, hx), pz = z + rng.range(-hz, hz);
        if (!sea(px, pz) || !sea(px + 9, pz) || !sea(px - 9, pz) || !sea(px, pz + 9) || !sea(px, pz - 9)) continue;
        if (this.all.some((o) => !o.line && Math.hypot(o.pose.x - px, o.pose.z - pz) < 21)) continue;
        const b = new Boat(id++, rng.chance(0.18) ? 'trawler' : 'moored', null, rng.pick([WHITE, WHITE, WHITE, 0x20365c, 0xf0e6cf, 0x7a2230, 0x2f6b55]), rng.pick([0x2f4d77, 0xf4f2ea, 0x6b2b2f]));
        b.pose.x = px;
        b.pose.z = pz;
        b.swings = true;
        this.all.push(b);
        i++;
      }
    }
    for (const [x, z, a] of CAMBER) {
      const b = new Boat(id++, 'trawler', null, rng.pick([0x2b5f9e, 0x9c2f2a, 0x2f6b55, 0xd8d3c4, 0x33383d]), rng.pick([0xe8862a, 0xe9d9a0, WHITE]));
      b.pose.x = x;
      b.pose.z = z;
      b.pose.yaw = (a * Math.PI) / 180;
      this.all.push(b);
    }
  }

  /** One frame. "sail" is 0 when nobody goes sailing: at night, in rain, fog or a gale. */
  update(dt: number, hours: number, windYaw: number, sail: number): void {
    this.look -= dt;
    this.time += dt;
    const check = this.look <= 0;
    if (check) this.look = 0.5;
    this.moving.length = 0;
    let n = 0;
    for (const b of this.all) {
      if (!b.line) {
        if (b.swings) b.pose.yaw = windYaw + 0.12 * Math.sin(this.time * 0.05 + b.id * 2.4) + 0.08 * Math.sin(b.id * 7.7);
        continue;
      }
      if (b.model === 'yacht') b.away = ++n > this.yachts * sail;
      const open = b.from <= hours && hours < b.to;
      if (check) this.giveWay(b);
      if (dt > 0) {
        const asleep = !open && b.stopped;
        // A late boat makes a shorter stop and goes a little faster.
        const rate = b.late > 1 && b.rate > 0.95 ? (b.stopped ? 2 : 1.12) : b.rate;
        if (!asleep) {
          b.clock += dt * rate;
          b.late = Math.max(0, b.late + dt * (1 - rate));
        }
        const v = b.place(0, p) * rate;
        b.a += ((v - b.v) / dt - b.a) * Math.min(1, dt * 2);
        b.v = asleep ? 0 : v;
      } else b.place(0, p);
      b.pose.x = p.x;
      b.pose.z = p.z;
      b.pose.yaw = p.yaw;
      if (b.v > 0.05 && !b.away) this.moving.push(b);
    }
  }

  /** A smaller boat waits when a larger one comes close within half a minute. */
  private giveWay(b: Boat): void {
    let rate = 1, flee = false;
    if (!b.stopped && b.info.length < 80) {
      for (const o of this.all) {
        if (o === b || !o.line || o.info.length < b.info.length || (o.info.length === b.info.length && o.id >= b.id)) continue;
        if (Math.abs(o.pose.x - b.pose.x) > 420 || Math.abs(o.pose.z - b.pose.z) > 420) continue;
        const now = Math.hypot(o.pose.x - b.pose.x, o.pose.z - b.pose.z);
        for (let s = 4; s <= 36; s += 4) {
          b.place(s, p);
          o.place(o.stopped ? 0 : s, q);
          if (!o.stopped && meets(b.pose, b.info, q, o.info, 8)) {
            // It would be run down where it is now: away from here, not slower.
            flee = true;
            break;
          }
          if (Math.hypot(p.x - q.x, p.z - q.z) < now && meets(p, b.info, q, o.info, o.stopped ? 0 : 4)) rate = Math.min(rate, s <= 12 ? 0 : 0.35);
        }
      }
    }
    if (flee) rate = 1.5;
    b.rate += (rate - b.rate) * 0.5;
    if (b.rate < 0.04) b.rate = 0;
  }
}
