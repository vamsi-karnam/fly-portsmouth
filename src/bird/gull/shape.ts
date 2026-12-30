/**
 * Measured shape of the gull, in metres. The bird looks along -z, x is to its right, y is up.
 * The model is made in one bind pose: gliding, wings fully open. Total length 0.62 m, wingspan 1.42 m.
 */

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Smooth curve through a table of [key, value, value...] rows (cubic Hermite with averaged slopes). */
export function curve(table: readonly (readonly number[])[], column: number, key: number): number {
  const n = table.length;
  let i = 0;
  while (i < n - 2 && key > table[i + 1]![0]!) i++;
  const a = table[i]!;
  const b = table[i + 1]!;
  const h = b[0]! - a[0]!;
  const t = clamp01((key - a[0]!) / h);
  const slope = (b[column]! - a[column]!) / h;
  const before = i > 0 ? (a[column]! - table[i - 1]![column]!) / (a[0]! - table[i - 1]![0]!) : slope;
  const after = i < n - 2 ? (table[i + 2]![column]! - b[column]!) / (table[i + 2]![0]! - b[0]!) : slope;
  // A flat tangent at local peaks stops the curve from bulging past the table values.
  const m0 = before * slope <= 0 ? 0 : (before + slope) / 2;
  const m1 = after * slope <= 0 ? 0 : (after + slope) / 2;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[column]! + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * b[column]! + (t3 - t2) * h * m1;
}

// ------------------------------------------------------------------ body

/** z, half width, height above the centre line, depth below it, centre line y. */
const BODY: readonly (readonly number[])[] = [
  [-0.2520, 0.0085, 0.0095, 0.0085, 0.0165],
  [-0.2460, 0.0135, 0.0140, 0.0125, 0.0175],
  [-0.2360, 0.0190, 0.0195, 0.0165, 0.0190],
  [-0.2220, 0.0235, 0.0245, 0.0205, 0.0205],
  [-0.2050, 0.0268, 0.0278, 0.0245, 0.0210],
  [-0.1850, 0.0290, 0.0285, 0.0290, 0.0195],
  [-0.1600, 0.0325, 0.0290, 0.0355, 0.0160],
  [-0.1300, 0.0405, 0.0335, 0.0445, 0.0115],
  [-0.1000, 0.0515, 0.0405, 0.0535, 0.0075],
  [-0.0650, 0.0630, 0.0480, 0.0605, 0.0045],
  [-0.0250, 0.0700, 0.0520, 0.0640, 0.0020],
  [0.0200, 0.0705, 0.0510, 0.0630, 0.0005],
  [0.0700, 0.0640, 0.0460, 0.0560, 0.0000],
  [0.1150, 0.0520, 0.0375, 0.0455, 0.0010],
  [0.1550, 0.0390, 0.0275, 0.0340, 0.0025],
  [0.1900, 0.0285, 0.0180, 0.0230, 0.0040],
  [0.2150, 0.0210, 0.0110, 0.0140, 0.0050],
  [0.2380, 0.0120, 0.0045, 0.0060, 0.0060],
];

/** The same outline with a long rear end: the folded wings and the primaries lie on it. */
const SHELL: readonly (readonly number[])[] = [
  [-0.1000, 0.0515, 0.0405, 0.0535, 0.0075],
  [-0.0650, 0.0630, 0.0480, 0.0605, 0.0045],
  [-0.0250, 0.0700, 0.0520, 0.0640, 0.0020],
  [0.0200, 0.0705, 0.0515, 0.0630, 0.0005],
  [0.0700, 0.0650, 0.0475, 0.0560, 0.0000],
  [0.1150, 0.0550, 0.0415, 0.0450, 0.0010],
  [0.1550, 0.0450, 0.0350, 0.0330, 0.0020],
  [0.2000, 0.0345, 0.0275, 0.0220, 0.0035],
  [0.2500, 0.0245, 0.0205, 0.0140, 0.0050],
  [0.3000, 0.0160, 0.0150, 0.0100, 0.0065],
  [0.3500, 0.0095, 0.0110, 0.0080, 0.0080],
];

export const BODY_FRONT = -0.252;
export const BODY_BACK = 0.238;

function section(table: typeof BODY, z: number, angle: number, out: Vec): Vec {
  const w = curve(table, 1, z);
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  // A power a little below 1 gives the full, rounded flanks of a feathered body.
  out.x = w * Math.sign(s) * Math.abs(s) ** 0.94;
  out.y = curve(table, 4, z) - Math.sign(c) * Math.abs(c) ** 0.94 * curve(table, c > 0 ? 3 : 2, z);
  out.z = z;
  return out;
}

/** Angle 0 is the belly, pi is the back, positive x is the right side. */
export const bodyPoint = (z: number, angle: number, out: Vec): Vec => {
  section(BODY, z, angle, out);
  // Eye sockets sit slightly below the skin line, with a flat brow above. This gives the stern look.
  const dz = (z + 0.2135) / 0.0095;
  if (Math.abs(dz) < 3) {
    const up = (Math.abs(angle) * 180) / Math.PI;
    const side = Math.sign(Math.sin(angle));
    const socket = Math.exp(-dz * dz - ((up - 108) / 13) ** 2);
    const brow = Math.exp(-(((z + 0.216) / 0.012) ** 2) - ((up - 128) / 9) ** 2);
    out.x += side * (brow * 0.0013 - socket * 0.0022);
    out.y += brow * 0.0009;
  }
  return out;
};

const p0: Vec = { x: 0, y: 0, z: 0 };
const p1: Vec = { x: 0, y: 0, z: 0 };
const p2: Vec = { x: 0, y: 0, z: 0 };

/** Point on the folded-wing shell, lifted by `offset` along the surface normal. */
export function shellPoint(z: number, angle: number, offset: number, out: Vec): Vec {
  const e = 0.004;
  section(SHELL, z, angle, p0);
  section(SHELL, z + e, angle, p1);
  section(SHELL, z, angle + e * 10, p2);
  const ax = p1.x - p0.x, ay = p1.y - p0.y, az = p1.z - p0.z;
  const bx = p2.x - p0.x, by = p2.y - p0.y, bz = p2.z - p0.z;
  let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
  const l = Math.hypot(nx, ny, nz) || 1;
  // The normal must point away from the centre line.
  const flip = nx * p0.x + ny * (p0.y - curve(SHELL, 4, z)) < 0 ? -1 : 1;
  nx *= flip / l; ny *= flip / l; nz *= flip / l;
  out.x = p0.x + nx * offset;
  out.y = p0.y + ny * offset;
  out.z = z + nz * offset;
  return out;
}

/** Texture column of the body: the head gets more pixels than the belly. */
const COLUMN: readonly (readonly number[])[] = [[BODY_FRONT, 0], [-0.16, 0.38], [-0.09, 0.55], [BODY_BACK, 1]];
export function bodyColumn(z: number): number {
  let i = 0;
  while (i < COLUMN.length - 2 && z > COLUMN[i + 1]![0]!) i++;
  const [za, sa] = COLUMN[i] as [number, number];
  const [zb, sb] = COLUMN[i + 1] as [number, number];
  return sa + ((z - za) / (zb - za)) * (sb - sa);
}
export function bodyZ(s: number): number {
  let i = 0;
  while (i < COLUMN.length - 2 && s > COLUMN[i + 1]![1]!) i++;
  const [za, sa] = COLUMN[i] as [number, number];
  const [zb, sb] = COLUMN[i + 1] as [number, number];
  return za + ((s - sa) / (sb - sa)) * (zb - za);
}

// ------------------------------------------------------------------ wing (right side, open)

export const WING_Y = 0.028;
export const SHOULDER: Vec = { x: 0.048, y: WING_Y, z: -0.058 };
export const ELBOW: Vec = { x: 0.165, y: WING_Y, z: -0.038 };
export const WRIST: Vec = { x: 0.332, y: WING_Y, z: -0.108 };
export const HAND: Vec = { x: 0.448, y: WING_Y, z: -0.086 };

/** x, leading edge z, rear edge of the coverts z, thickness above, thickness below. */
const WING: readonly (readonly number[])[] = [
  [0.028, -0.082, 0.030, 0.0215, 0.0130],
  [0.060, -0.094, 0.026, 0.0200, 0.0100],
  [0.110, -0.105, 0.018, 0.0175, 0.0065],
  [0.180, -0.115, 0.003, 0.0155, 0.0045],
  [0.250, -0.126, -0.017, 0.0135, 0.0040],
  [0.310, -0.134, -0.039, 0.0115, 0.0036],
  [0.345, -0.133, -0.051, 0.0100, 0.0034],
  [0.390, -0.122, -0.060, 0.0075, 0.0030],
  [0.430, -0.1045, -0.070, 0.0046, 0.0024],
  [0.470, -0.0880, -0.0815, 0.0018, 0.0014],
];
export const WING_IN = 0.028;
export const WING_OUT = 0.470;

export function wingPoint(x: number, v: number, upper: boolean, out: Vec): Vec {
  const lead = curve(WING, 1, x);
  const rear = curve(WING, 2, x) - (upper ? 0 : 0.012);
  // A round nose, the thickest point at a third of the chord, then a long thin rear edge.
  const nose = Math.sqrt(1 - (1 - Math.min(1, v / 0.32)) ** 2);
  const rearFall = 1 - 0.86 * smooth(0.2, 1, v);
  out.x = x;
  out.y = WING_Y + (upper ? 1 : -1) * curve(WING, upper ? 3 : 4, x) * nose * rearFall + (upper ? 0.0016 : -0.0002) * v;
  out.z = lerp(lead, rear, v);
  return out;
}

// ------------------------------------------------------------------ feathers

export interface FeatherSpec {
  /** Bone that carries the feather. */
  parent: 'shoulder' | 'elbow' | 'hand' | 'tail';
  root: Vec;
  /** Direction in the open wing: 0 = outwards along +x, 90 degrees = backwards. Radians. */
  angle: number;
  length: number;
  /** Half width. */
  half: number;
  /** Share of the width in front of the shaft. */
  lead: number;
  /** Row in the texture atlas. */
  slot: number;
  /** Start of the rounding at the tip, 0 to 1. */
  tip: number;
  /** Folded place on the shell: root z, tip z, root angle, tip angle (degrees), lift from the body, half width. */
  fold: [number, number, number, number, number, number];
}

const deg = Math.PI / 180;

export function wingFeathers(): FeatherSpec[] {
  const list: FeatherSpec[] = [];
  // Tertials and inner secondaries lie on top, so they are higher than the outer feathers.
  const tertials = 4;
  for (let i = 0; i < tertials; i++) {
    const k = i / (tertials - 1);
    const x = lerp(0.066, 0.158, k);
    list.push({
      parent: 'shoulder', root: { x, y: WING_Y + 0.0046 - 0.0005 * i, z: lerp(-0.034, -0.056, k) },
      angle: lerp(97, 92, k) * deg, length: lerp(0.094, 0.120, k), half: 0.024, lead: 0.5, slot: 11, tip: 0.62,
      fold: [lerp(-0.010, -0.012, k), lerp(0.186, 0.152, k), lerp(161, 129, k), lerp(160, 123, k), lerp(0.0112, 0.0088, k), 0.0255],
    });
  }
  const secondaries = 10;
  for (let i = 0; i < secondaries; i++) {
    const k = i / (secondaries - 1);
    const x = lerp(0.168, 0.322, k);
    const z = lerp(ELBOW.z, WRIST.z, (x - ELBOW.x) / (WRIST.x - ELBOW.x)) + lerp(-0.012, 0.012, Math.min(1, k * 3));
    const angle = lerp(91, 82, k) * deg;
    const edge = lerp(0.062, 0.046, k ** 1.2);
    list.push({
      parent: 'elbow', root: { x, y: WING_Y + 0.0026 - 0.00035 * i, z },
      angle, length: (edge - z) / Math.sin(angle), half: 0.0165, lead: 0.44, slot: 10, tip: 0.8,
      fold: [lerp(-0.006, -0.020, k), lerp(0.142, 0.098, k), lerp(124, 92, k), lerp(116, 84, k), lerp(0.0082, 0.0040, k), 0.0150],
    });
  }
  const angles = [75, 65.5, 56, 47, 39, 32, 26, 21, 17, 14.5];
  const lengths = [0.149, 0.154, 0.164, 0.179, 0.198, 0.220, 0.244, 0.267, 0.284, 0.283];
  const tips = [0.126, 0.140, 0.156, 0.176, 0.200, 0.232, 0.266, 0.300, 0.328, 0.343];
  for (let i = 0; i < 10; i++) {
    const k = i / 9;
    const along = lerp(0.03, 0.98, k);
    list.push({
      parent: 'hand',
      root: { x: lerp(WRIST.x, HAND.x, along), y: WING_Y - 0.0012 - 0.00035 * i, z: lerp(WRIST.z, HAND.z, along) + 0.006 },
      angle: angles[i]! * deg, length: lengths[i]!, half: lerp(0.0175, 0.0150, k), lead: lerp(0.4, 0.3, k), slot: i, tip: lerp(0.78, 0.66, k),
      fold: [0.010, tips[i]!, lerp(118, 104, k), lerp(128, 136, k), lerp(0.0030, 0.0008, k), 0.0118],
    });
  }
  return list;
}

export const TAIL_BASE: Vec = { x: 0, y: 0.006, z: 0.186 };

/** Right half of the tail, from the middle pair to the outer pair. */
export function tailFeathers(): FeatherSpec[] {
  const list: FeatherSpec[] = [];
  for (let i = 0; i < 6; i++) {
    list.push({
      parent: 'tail', root: { x: 0.003 + 0.0026 * i, y: 0.0078 - 0.0008 * i, z: 0.186 - 0.0015 * i },
      angle: Math.PI / 2, length: 0.150 - 0.0016 * i * i * 0.4, half: 0.0178, lead: 0.5, slot: 12, tip: 0.84,
      fold: [0, 0, 0, 0, 0, 0],
    });
  }
  return list;
}

// ------------------------------------------------------------------ texture atlas (2048 x 1024 units)

export const ATLAS = { width: 2048, height: 1024 } as const;
export const REGION = {
  body: { x: 0, y: 0, w: 1024, h: 512 },
  wingUp: { x: 1024, y: 0, w: 1024, h: 256 },
  wingLow: { x: 1024, y: 256, w: 1024, h: 256 },
  bill: { x: 0, y: 896, w: 256, h: 64 },
  eye: { x: 272, y: 896, w: 64, h: 64 },
  leg: { x: 352, y: 896, w: 256, h: 64 },
  white: { x: 624, y: 896, w: 64, h: 64 },
  mouth: { x: 704, y: 896, w: 64, h: 64 },
  claw: { x: 784, y: 896, w: 64, h: 64 },
  ring: { x: 864, y: 896, w: 64, h: 64 },
} as const;

/** Upper sides are in rows 0 and 1, the matching undersides two rows lower. */
export const FEATHER_SLOT = { w: 256, h: 80, columns: 8, y: 520, under: 176 } as const;
export const slotX = (slot: number) => (slot % FEATHER_SLOT.columns) * FEATHER_SLOT.w;
export const slotY = (slot: number) => FEATHER_SLOT.y + Math.floor(slot / FEATHER_SLOT.columns) * (FEATHER_SLOT.h + 8);
