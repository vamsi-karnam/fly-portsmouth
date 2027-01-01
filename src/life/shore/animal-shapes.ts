/**
 * Models of seals, a porpoise, a dolphin and the birds of the shore, built with the kit of shape.ts. Seals and dolphins lie along x with
 * the head at +x: so the joints of a bird's wings bend their bodies. Texel 3: both ends up (+) or down (-), and the head up.
 */
import { BONE, ROLE, Shape } from '../draw/shape';
import { thingShape } from '../draw/thing-shapes';

type V = readonly [number, number, number];
/** Half width, half height and height of the middle of a body at a place along it. Front is negative. */
type Cut = readonly [z: number, rx: number, ry: number, y: number];

function slice([z, rx, ry, y]: Cut, n: number, flat = 1): V[] {
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = Math.sin(a);
    // A heavy animal on the ground is flat below.
    out.push([Math.cos(a) * rx, y + s * ry * (s < 0 ? flat : 1), z]);
  }
  return out;
}
/** A flat thing that is seen from both sides. */
const sheet = (s: Shape, a: V, b: V, c: V, d: V): Shape => s.quad(a, b, c, d).quad(d, c, b, a);

/** Repeatable noise for coats, 0 to 1. */
const noise = (a: number, b = 0): number => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Turns the nose from -z to +x, and gives each corner its joint: front part, rear part and head. */
function jointed(s: Shape, front: number, rear: number, neck: number, y: number, neckY = y): Shape {
  for (let i = 0; i < s.count; i++) {
    for (const list of [s.position, s.normal]) {
      const x = list[i * 3]!;
      list[i * 3] = -list[i * 3 + 2]!;
      list[i * 3 + 2] = x;
    }
    const x = s.position[i * 3]!, head = x > neck, bone = head ? BONE.tipR : x > front ? BONE.wingR : x < -rear ? BONE.wingL : BONE.none;
    s.part[i * 4 + 1] = bone;
    s.part[i * 4 + 2] = head ? neck : 0;
    s.part[i * 4 + 3] = head ? neckY : y;
    s.tint[i * 4 + 3] = Math.round((x > 0 ? front : rear) * 100);
  }
  return s;
}
/** Colours each corner from its height and its place. Only the shapes from corner "from" on. */
function coat(s: Shape, from: number, to: number, colour: (x: number, y: number, z: number, up: number) => number): void {
  for (let i = from; i < to; i++) {
    const k = colour(s.position[i * 3]!, s.position[i * 3 + 1]!, s.position[i * 3 + 2]!, s.normal[i * 3 + 1]!);
    s.tint[i * 4] = (k >> 16) & 255;
    s.tint[i * 4 + 1] = (k >> 8) & 255;
    s.tint[i * 4 + 2] = k & 255;
  }
}
const mix = (a: number, b: number, k: number): number => {
  const f = Math.min(1, Math.max(0, k)), c = (o: number) => Math.round(((a >> o) & 255) * (1 - f) + ((b >> o) & 255) * f) << o;
  return c(16) | c(8) | c(0);
};

/** Point on the skin at a place along the body and an angle round it (0 = right side, a quarter turn = back). */
function skin(cuts: readonly Cut[], z: number, a: number, out: number): V {
  let i = 0;
  while (i + 2 < cuts.length && cuts[i + 1]![0] < z) i++;
  const p = cuts[i]!, q = cuts[i + 1]!, f = (z - p[0]) / (q[0] - p[0]), at = (k: 1 | 2 | 3) => p[k] + (q[k] - p[k]) * f;
  return [Math.cos(a) * (at(1) + out), at(3) + Math.sin(a) * (at(2) + out), z];
}
/** Marks that lie on the skin. None where the neck bends: there the skin stretches and a mark would float. */
function marks(s: Shape, cuts: readonly Cut[], n: number, from: number, to: number, bend: readonly [number, number], size: (i: number) => number, ink: (i: number) => number, sides: number): void {
  for (let i = 0; i < n; i++) {
    const z = from + (to - from) * noise(i, 1), a = Math.PI * (-0.02 + 1.04 * noise(i, 2)), r = size(i), girth = 0.2, first = s.count;
    if (z + r > bend[0] && z - r < bend[1]) continue;
    const ring: V[] = [];
    for (let k = 0; k < sides; k++) {
      const q = (k / sides) * Math.PI * 2, j = r * (0.7 + 0.6 * noise(i * 9 + k, 3));
      ring.push(skin(cuts, Math.min(to, Math.max(from, z - Math.cos(q) * j * 1.25)), a + (Math.sin(q) * j) / girth, 0.004));
    }
    s.ink(ink(i), ROLE.cloth).poly(ring);
    // Light falls on a mark as on the skin below it. The uneven edge alone gives no safe direction.
    for (let k = first; k < s.count; k++) s.normal.splice(k * 3, 3, Math.cos(a), Math.sin(a), 0);
  }
}

/** A harbour seal is short and round with a head like a dog's and a pug nose, and has a fine net of small spots. */
const HARBOUR: readonly Cut[] = [
  [-0.785, 0.042, 0.034, 0.163], [-0.765, 0.066, 0.053, 0.165], [-0.722, 0.079, 0.068, 0.172], [-0.69, 0.098, 0.094, 0.19], [-0.62, 0.113, 0.113, 0.198], [-0.53, 0.123, 0.12, 0.19], [-0.47, 0.142, 0.135, 0.186],
  [-0.42, 0.158, 0.148, 0.182], [-0.26, 0.203, 0.178, 0.186], [-0.04, 0.232, 0.194, 0.192], [0.2, 0.216, 0.176, 0.174], [0.4, 0.162, 0.132, 0.13], [0.57, 0.092, 0.073, 0.082], [0.68, 0.05, 0.036, 0.052],
];
/** A grey seal is longer, with a flat head, a long straight nose and a few large dark blotches. */
const GREY: readonly Cut[] = [
  [-1.1, 0.03, 0.03, 0.176], [-1.085, 0.058, 0.054, 0.178], [-1.05, 0.078, 0.07, 0.182], [-0.96, 0.089, 0.083, 0.194], [-0.88, 0.118, 0.11, 0.21], [-0.77, 0.142, 0.13, 0.214], [-0.67, 0.162, 0.15, 0.21],
  [-0.58, 0.18, 0.168, 0.206], [-0.34, 0.24, 0.208, 0.212], [-0.02, 0.272, 0.226, 0.224], [0.28, 0.245, 0.198, 0.198], [0.56, 0.17, 0.136, 0.136], [0.78, 0.086, 0.066, 0.078], [0.92, 0.052, 0.038, 0.055],
];

function seal(cuts: readonly Cut[], kind: 'harbour' | 'grey', near: boolean): Shape {
  const s = new Shape(), n = near ? 12 : 7, body = near ? cuts : cuts.filter((_, i) => i % 2 === 0 || i > cuts.length - 2), harbour = kind === 'harbour';
  s.ink(0xffffff, ROLE.cloth).loft(body.map((c) => slice(c, n, 0.94)));
  // Darker on the back, paler below, and mud where it touches the ground.
  coat(s, 0, s.count, (x, y, z, up) => {
    const spot = noise(Math.round(z * 21), Math.round(x * 25) + Math.round(y * 25) * 7);
    const base = mix(0xe6dfce, harbour ? 0xb9b6ac : 0xa9aaa8, up * 0.75 + 0.45);
    return mix(mix(0x6f6350, base, (y - 0.03) / 0.13), 0x6d6a62, harbour ? (spot - 0.45) * 0.7 : (spot - 0.72) * 0.9);
  });
  const tail = cuts[cuts.length - 1]!, L = tail[0];
  // Hind flippers like two hands, and short front ones at the chest.
  s.ink(0x77736a, ROLE.cloth).both((t) => {
    sheet(t, [0.005, 0.06, L - 0.05], [0.055, 0.05, L - 0.05], [0.14, 0.035, L + 0.2], [0.02, 0.035, L + 0.23]);
    const chest = harbour ? -0.3 : -0.4, w = harbour ? 0.17 : 0.205;
    sheet(t, [w - 0.02, 0.13, chest], [w - 0.01, 0.11, chest + 0.1], [w + 0.1, 0.012, chest + 0.2], [w + 0.12, 0.012, chest + 0.06]);
  });
  const face = harbour ? { eye: skin(cuts, -0.706, 0.62, -0.006), r: 0.019, nose: [0, 0.18, -0.787] as V, mouth: -0.745 } : { eye: skin(cuts, -0.91, 0.62, -0.006), r: 0.019, nose: [0, 0.196, -1.1] as V, mouth: -1.045 };
  s.ink(0x0d0c0b, ROLE.chrome).both((t) => void t.ball(...face.eye, face.r, face.r, face.r, near ? 7 : 4, near ? 5 : 3));
  s.ink(0x1f1c1a, ROLE.plain).box(...face.nose, 0.034, 0.022, 0.016, 0.8);
  if (near) {
    // Pale lips with whiskers.
    s.ink(0xd9d2c2, ROLE.cloth).both((t) => void t.ball(0.028, face.nose[1] - 0.02, face.mouth, 0.034, 0.024, 0.04, 6, 4));
    s.ink(0xefeae0).both((t) => {
      for (let i = 0; i < 3; i++) t.bar([0.05, face.nose[1] - 0.02 - i * 0.008, face.mouth], [0.115, face.nose[1] - 0.03 - i * 0.02, face.mouth + 0.02 + i * 0.012], 0.0016, 0.0008, 3);
    });
    if (harbour) marks(s, cuts, 230, -0.68, 0.6, [-0.47, -0.42], (i) => 0.006 + 0.011 * noise(i, 5), (i) => (noise(i, 6) < 0.72 ? 0x57514a : 0xe8e4d8), 4);
    else marks(s, cuts, 62, -0.82, 0.76, [-0.67, -0.58], (i) => 0.014 + 0.055 * noise(i, 5) ** 2, (i) => (noise(i, 6) < 0.82 ? 0x7d7973 : 0xe4e1d8), 8);
  }
  return harbour ? jointed(s, 0.16, 0.22, 0.45, 0.1, 0.15) : jointed(s, 0.22, 0.3, 0.63, 0.1, 0.17);
}

const PORPOISE: readonly Cut[] = [
  [-0.76, 0.03, 0.028, -0.02], [-0.735, 0.062, 0.062, -0.016], [-0.67, 0.1, 0.106, -0.006], [-0.53, 0.14, 0.15, 0], [-0.28, 0.172, 0.182, 0], [0, 0.172, 0.184, 0], [0.26, 0.125, 0.142, 0.006], [0.5, 0.06, 0.084, 0.012], [0.69, 0.026, 0.036, 0.012],
];
const DOLPHIN: readonly Cut[] = [
  [-1.43, 0.032, 0.026, -0.085], [-1.38, 0.046, 0.038, -0.083], [-1.24, 0.058, 0.05, -0.072], [-1.2, 0.1, 0.1, -0.03], [-1.1, 0.145, 0.158, 0.002], [-0.86, 0.202, 0.216, 0], [-0.42, 0.25, 0.268, 0], [0.02, 0.25, 0.27, 0], [0.44, 0.19, 0.218, 0.01], [0.84, 0.1, 0.138, 0.02], [1.16, 0.045, 0.07, 0.022], [1.3, 0.03, 0.042, 0.022],
];

function whale(cuts: readonly Cut[], kind: 'porpoise' | 'dolphin'): Shape {
  const s = new Shape(), dolphin = kind === 'dolphin', tail = cuts[cuts.length - 1]![0];
  const [dark, side, pale] = dolphin ? [0x46525c, 0x7b8993, 0xd3d6d6] as const : [0x2c3236, 0x737c82, 0xdde0de] as const;
  s.ink(0xffffff, ROLE.paint).loft(cuts.map((c) => slice(c, 12)));
  coat(s, 0, s.count, (_, y, z, up) => {
    // The pale side of a porpoise rises in front of the fin.
    const k = up + (dolphin ? 0.08 : 0.16 * Math.sin(z * 3 + 2.2)) + y * 0.4;
    return k > 0.05 ? mix(side, dark, k * 2.2) : mix(side, pale, -k * 1.8);
  });
  const fin = dark;
  s.ink(fin, ROLE.paint);
  if (dolphin) {
    // A tall fin that bends back like a hook.
    s.both((t) => {
      const e = 0.018;
      t.quad([e, 0.24, 0.4], [e, 0.25, -0.06], [e * 0.7, 0.41, 0.12], [e * 0.7, 0.4, 0.34]);
      t.quad([e * 0.7, 0.4, 0.34], [e * 0.7, 0.41, 0.12], [0, 0.51, 0.27], [0, 0.525, 0.4]);
    });
  } else {
    // A small, low triangle: the best mark of a porpoise.
    s.both((t) => t.quad([0.016, 0.165, 0.2], [0.016, 0.175, -0.07], [0, 0.272, 0.1], [0, 0.268, 0.15]));
  }
  const span = dolphin ? 0.37 : 0.21, len = dolphin ? 0.3 : 0.17, y = dolphin ? 0.022 : 0.012;
  s.both((t) => {
    sheet(t, [0, y, tail - 0.06], [span * 0.55, y, tail + len * 0.3], [span, y, tail + len], [0, y, tail + len * 0.62]);
    const z = dolphin ? -0.74 : -0.45, w = dolphin ? 0.17 : 0.11, l = dolphin ? 0.38 : 0.2;
    sheet(t, [w, -0.1, z], [w, -0.12, z + l * 0.45], [w + l * 0.55, -0.1 - l * 0.6, z + l], [w + l * 0.5, -0.08 - l * 0.55, z + l * 0.7]);
  });
  s.ink(0x0b0c0d, ROLE.chrome).both((t) => void t.ball(dolphin ? 0.128 : 0.088, dolphin ? -0.03 : -0.01, dolphin ? -1.12 : -0.65, 0.014, 0.014, 0.016, 6, 4));
  // A thin line for the smile.
  if (dolphin) s.ink(0x343d45).both((t) => void t.bar([0.045, -0.088, -1.4], [0.105, -0.06, -1.17], 0.004, 0.004, 3));
  return jointed(s, dolphin ? 0.4 : 0.22, dolphin ? 0.45 : 0.24, 99, 0);
}

interface Feathers {
  readonly body: number;
  readonly back: number;
  readonly belly: number;
  readonly head: number;
  readonly tip: number;
  /** Stripe over the wing when it flies. */
  readonly bar: number;
  readonly rump: number;
  readonly bill: number;
  readonly legs: number;
  /** Length of body, bill, leg and wing, metres. */
  readonly long: number;
  readonly beak: number;
  readonly leg: number;
  readonly wing: number;
  /** How far the bill bends down, and how far the tail streams behind. */
  readonly bow: number;
  readonly fork?: number;
  readonly eye: number;
}
/** Measures: curlew 50-60 cm with a bill of 13 cm, oystercatcher 40-45 cm, common tern 31-35 cm (British Trust for Ornithology, https://www.bto.org/learn/about-birds/birdfacts). */
const CURLEW: Feathers = { body: 0x9a8468, back: 0x6f5c46, belly: 0xd8ccb4, head: 0x9c876b, tip: 0x2e2822, bar: 0x8a765c, rump: 0xefeae0, bill: 0x4a3a30, legs: 0x7d8580, long: 0.42, beak: 0.15, leg: 0.2, wing: 0.46, bow: 0.05, eye: 0x15110e };
const OYSTER: Feathers = { body: 0x121315, back: 0x17181a, belly: 0xf3f3f0, head: 0x0f1012, tip: 0x0c0d0e, bar: 0xf3f3f0, rump: 0xf3f3f0, bill: 0xf0591c, legs: 0xe58c86, long: 0.33, beak: 0.085, leg: 0.13, wing: 0.4, bow: 0, eye: 0xd8281c };
const TERN: Feathers = { body: 0xf2f4f5, back: 0xc3cbd1, belly: 0xffffff, head: 0x0e0f11, tip: 0x5a6268, bar: 0xd5dbdf, rump: 0xffffff, bill: 0xe2391f, legs: 0xd23a22, long: 0.25, beak: 0.05, leg: 0.03, wing: 0.4, bow: 0, fork: 0.14, eye: 0x050505 };

/** A bird that stands on the ground or flies. The joints are those of the other birds in thing-shapes.ts. */
function bird(f: Feathers, flies: boolean): Shape {
  const s = new Shape(), L = f.long, y0 = flies ? 0 : f.leg + L * 0.17, lift = flies ? 0 : 0.22;
  const cut = (z: number, r: number, y: number, h = r): V[] => slice([z * L, r * L, h * L, y0 + y * L - z * lift * L], 8);
  const first = s.count;
  s.ink(f.body).loft([cut(-0.46, 0.06, 0.05), cut(-0.36, 0.13, 0.02), cut(-0.12, 0.19, 0, 0.2), cut(0.14, 0.17, 0, 0.17), cut(0.36, 0.09, 0.02, 0.08), cut(0.48, 0.05, 0.03, 0.03)]);
  coat(s, first, s.count, (x, _, z, up) => (up < -0.25 || (f === OYSTER && up < 0.15 && z > -0.2 * L) ? f.belly : f === CURLEW && noise(Math.round(z * 60), Math.round(x * 50)) < 0.4 ? f.back : up > 0.2 ? mix(f.body, f.back, 0.6) : f.body));
  // Neck and head.
  const hz = flies ? -0.66 * L : -0.52 * L, hy = y0 + (flies ? 0.07 : f === TERN ? 0.26 : 0.5) * L, r = f === CURLEW ? 0.088 : f === OYSTER ? 0.12 : 0.14;
  s.ink(f === TERN ? f.body : f.head).bar([0, y0 + (flies ? 0.03 : 0.16) * L, -0.34 * L], [0, hy, hz], r * 1.05 * L, r * 0.72 * L, 7);
  s.ink(f.head).ball(0, hy + 0.01 * L, hz - 0.02 * L, r * L * 0.92, r * L * 0.9, r * L * 1.2, 8, 6, 0, f === TERN ? 0.5 : 1);
  if (f === TERN) s.ink(f.body).ball(0, hy + 0.01 * L, hz - 0.02 * L, r * L * 0.92, r * L * 0.9, r * L * 1.2, 8, 3, 0.5, 1);
  const b0 = hz - r * L * 1.1, parts = f.bow ? 4 : 1;
  s.ink(f.bill);
  for (let i = 0; i < parts; i++) {
    const at = (k: number): V => [0, hy - 0.01 * L - f.bow * (k / parts) ** 2, b0 - (f.beak * k) / parts];
    const thick = (k: number) => (0.0095 - 0.0062 * (k / parts)) * (f === CURLEW ? 0.8 : 1);
    s.bar(at(i), at(i + 1), thick(i), thick(i + 1), 4);
  }
  s.ink(f.eye).both((t) => void t.ball(r * L * 0.8, hy + 0.03 * L, hz - 0.06 * L, 0.0065, 0.0065, 0.0065, 5, 3));
  // Tail.
  const ty = y0 + 0.02 * L - 0.44 * lift * L, tz = 0.42 * L, te = 0.72 * L;
  s.ink(f.rump);
  sheet(s, [-0.05 * L, ty, tz - 0.1 * L], [-0.08 * L, ty - 0.01, te - 0.08 * L], [0.08 * L, ty - 0.01, te - 0.08 * L], [0.05 * L, ty, tz - 0.1 * L]);
  s.ink(f.tip === 0x5a6268 ? f.rump : f.tip);
  sheet(s, [-0.08 * L, ty - 0.01, te - 0.08 * L], [-0.09 * L, ty - 0.014, te + 0.02], [0.09 * L, ty - 0.014, te + 0.02], [0.08 * L, ty - 0.01, te - 0.08 * L]);
  if (f.fork) s.ink(f.rump).both((t) => void sheet(t, [0.03 * L, ty - 0.01, te - 0.08 * L], [0.09 * L, ty - 0.01, te - 0.08 * L], [0.13 * L, ty - 0.012, te + f.fork!], [0.11 * L, ty - 0.012, te + f.fork! * 0.9]));
  if (flies) {
    const root = 0.12 * L, wrist = f.wing * 0.46, end = f.wing, wy = 0.07 * L, c = f === TERN ? 0.26 * L : 0.34 * L;
    s.both((t, side) => {
      const [wing, tip] = side > 0 ? [BONE.wingR, BONE.tipR] : [BONE.wingL, BONE.tipL];
      t.bone(wing, 0, wy, root).ink(f.back);
      sheet(t, [root, wy, c * 0.45], [wrist, wy, c * 0.4], [wrist, wy, -c * 0.75], [root, wy, -c * 0.6]);
      t.ink(f.bar);
      sheet(t, [root, wy + 0.001, c * 0.85], [wrist, wy + 0.001, c * 0.75], [wrist, wy, c * 0.4], [root, wy, c * 0.45]);
      t.bone(tip, wrist, wy, root).ink(f.back);
      const m = (wrist + end) / 2;
      sheet(t, [wrist, wy, c * 0.4], [m, wy, c * 0.45], [m, wy, -c * 0.5], [wrist, wy, -c * 0.75]);
      t.ink(f.bar);
      sheet(t, [wrist, wy, c * 0.75], [m, wy, c * 0.68], [m, wy, c * 0.45], [wrist, wy, c * 0.4]);
      t.ink(f.tip);
      sheet(t, [m, wy, c * 0.68], [end, wy, c * 0.95], [end, wy, c * 0.72], [m, wy, -c * 0.5]);
      t.bone(BONE.none);
      if (f !== TERN) t.ink(f.legs).bar([0.02, y0 - 0.04 * L, 0.3 * L], [0.02, y0 - 0.02 * L, 0.3 * L + f.leg * 1.5], 0.004, 0.004, 3);
    });
  } else {
    s.both((t) => {
      const wing = (z: number, x: number, y: number, rx: number, ry: number): V[] => slice([z * L, rx * L, ry * L, y0 + y * L - z * lift * L], 7).map(([a, b, q]): V => [a + x * L, b, q]);
      const from = t.count;
      t.ink(f.back).loft([wing(-0.3, 0.1, 0.06, 0.05, 0.05), wing(-0.05, 0.14, 0.05, 0.07, 0.14), wing(0.25, 0.11, 0.04, 0.05, 0.1), wing(0.5, 0.05, 0.03, 0.02, 0.03)]);
      if (f === CURLEW) coat(t, from, t.count, (x, y, z) => (noise(Math.round(z * 55), Math.round((x + y) * 70)) < 0.45 ? 0x4b3d2e : f.back));
      t.ink(f.tip).bar([0.07 * L, y0 - 0.06 * L, 0.38 * L], [0.02 * L, y0 - 0.11 * L, 0.66 * L], 0.035 * L, 0.008, 5);
      const k = f.leg * 0.52;
      t.ink(f.legs).bar([0.028, y0 - 0.1 * L, 0.03], [0.028, k, 0.045], 0.0055, 0.0045, 4).bar([0.028, k, 0.045], [0.028, 0.004, 0.02], 0.0045, 0.0045, 4).box(0.028, 0.004, 0.005, 0.035, 0.007, 0.05);
    });
  }
  return s;
}

export const ANIMALS = ['harbour', 'harbourFar', 'grey', 'greyFar', 'porpoise', 'dolphin', 'goose', 'gooseFly', 'curlew', 'curlewFly', 'oystercatcher', 'oystercatcherFly', 'tern', 'drop'] as const;
export type Animal = (typeof ANIMALS)[number];

export function animalShape(kind: Animal): Shape {
  switch (kind) {
    case 'harbour': return seal(HARBOUR, 'harbour', true);
    case 'harbourFar': return seal(HARBOUR, 'harbour', false);
    case 'grey': return seal(GREY, 'grey', true);
    case 'greyFar': return seal(GREY, 'grey', false);
    case 'porpoise': return whale(PORPOISE, 'porpoise');
    case 'dolphin': return whale(DOLPHIN, 'dolphin');
    case 'goose': return thingShape('goose');
    case 'gooseFly': return thingShape('gooseFly');
    case 'curlew': return bird(CURLEW, false);
    case 'curlewFly': return bird(CURLEW, true);
    case 'oystercatcher': return bird(OYSTER, false);
    case 'oystercatcherFly': return bird(OYSTER, true);
    case 'tern': return bird(TERN, true);
    case 'drop': return thingShape('splashDrop');
  }
}
