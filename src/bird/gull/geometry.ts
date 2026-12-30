/** Builds the gull as one skinned mesh: body, wings with separate feathers, tail, bill, eyes, legs and webbed feet. */
import { BufferAttribute, BufferGeometry, Uint16BufferAttribute } from 'three';
import {
  ATLAS, BODY_BACK, BODY_FRONT, bodyColumn, bodyPoint, bodyZ, clamp01, curve, ELBOW, FEATHER_SLOT, lerp, REGION,
  SHOULDER, shellPoint, slotX, slotY, smooth, TAIL_BASE, tailFeathers, wingFeathers, wingPoint, WING_IN, WING_OUT, WRIST,
  type FeatherSpec, type Vec,
} from './shape';

export interface BoneSpec {
  name: string;
  parent: number;
  at: Vec;
}

/** Bone names and rest positions. All bones are unrotated in the bind pose, so a pose is only a set of rotations. */
export class BoneList {
  readonly specs: BoneSpec[] = [];
  private readonly byName = new Map<string, number>();
  add(name: string, parent: string | null, x: number, y: number, z: number): number {
    const index = this.specs.length;
    this.specs.push({ name, parent: parent === null ? -1 : this.of(parent), at: { x, y, z } });
    this.byName.set(name, index);
    return index;
  }
  of(name: string): number {
    const index = this.byName.get(name);
    if (index === undefined) throw new Error(`no bone ${name}`);
    return index;
  }
}

/** What stays visible in the first-person view. */
const PART = { body: 0, bill: 1, wing: 2 } as const;

interface Vertex {
  p: Vec;
  u: number;
  v: number;
  bones: number[];
  weights: number[];
  fold?: Vec;
  /** -1 left wing, 1 right wing, 0 not a wing. */
  side?: number;
  bend?: number;
  glow?: number;
  under?: number;
  shade?: number;
}

class Builder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly shade: number[] = [];
  readonly skin: number[] = [];
  readonly weight: number[] = [];
  readonly fold: number[] = [];
  readonly foldNor: number[] = [];
  readonly extra: number[] = [];
  readonly part: number[] = [];
  readonly index: number[] = [];
  private partKind = 0;

  get count(): number {
    return this.part.length;
  }

  push(v: Vertex): number {
    const id = this.count;
    this.pos.push(v.p.x, v.p.y, v.p.z);
    this.nor.push(0, 0, 0);
    this.uv.push(v.u / ATLAS.width, v.v / ATLAS.height);
    const s = v.shade ?? 1;
    this.shade.push(s, s, s);
    for (let i = 0; i < 4; i++) {
      this.skin.push(v.bones[i] ?? 0);
      this.weight.push(v.weights[i] ?? 0);
    }
    const f = v.fold ?? v.p;
    this.fold.push(f.x, f.y, f.z);
    this.foldNor.push(0, 0, 0);
    this.extra.push(v.side ?? 0, v.bend ?? 0, v.glow ?? 0, (v.under ?? 0) / ATLAS.height);
    this.part.push(this.partKind);
    return id;
  }

  /** Adds a sheet of nu x nv points. `towards` gives the side that must be the front. */
  sheet(part: number, nu: number, nv: number, wrap: boolean, make: (i: number, j: number) => Vertex, towards: (p: Vec) => Vec): void {
    this.partKind = part;
    const first = this.count;
    const start = this.index.length;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.push(make(i, j));
    const columns = wrap ? nv : nv - 1;
    for (let i = 0; i < nu - 1; i++) {
      for (let j = 0; j < columns; j++) {
        const a = first + i * nv + j;
        const b = first + i * nv + ((j + 1) % nv);
        this.index.push(a, a + nv, b, b, a + nv, b + nv);
      }
    }
    this.finish(first, start, towards);
  }

  begin(part: number): [number, number] {
    this.partKind = part;
    return [this.count, this.index.length];
  }

  /** Smooth normals for one part, for the open and for the folded shape. */
  finish(first: number, start: number, towards: (p: Vec) => Vec): void {
    const { index, pos, nor, fold, foldNor } = this;
    const p: Vec = { x: 0, y: 0, z: 0 };
    let agree = 0;
    const face = (source: number[], out: number[], i: number, count: boolean) => {
      const a = index[i]! * 3, b = index[i + 1]! * 3, c = index[i + 2]! * 3;
      const ux = source[b]! - source[a]!, uy = source[b + 1]! - source[a + 1]!, uz = source[b + 2]! - source[a + 2]!;
      const vx = source[c]! - source[a]!, vy = source[c + 1]! - source[a + 1]!, vz = source[c + 2]! - source[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        out[k]! += nx;
        out[k + 1]! += ny;
        out[k + 2]! += nz;
      }
      if (count) {
        p.x = source[a]!; p.y = source[a + 1]!; p.z = source[a + 2]!;
        const t = towards(p);
        agree += nx * t.x + ny * t.y + nz * t.z;
      }
    };
    for (let i = start; i < index.length; i += 3) face(pos, nor, i, true);
    for (let i = start; i < index.length; i += 3) face(fold, foldNor, i, false);
    const sign = agree < 0 ? -1 : 1;
    if (sign < 0) {
      for (let i = start; i < index.length; i += 3) {
        const t = index[i + 1]!;
        index[i + 1] = index[i + 2]!;
        index[i + 2] = t;
      }
    }
    for (let v = first; v < this.count; v++) {
      for (const list of [nor, foldNor]) {
        const l = Math.hypot(list[v * 3]!, list[v * 3 + 1]!, list[v * 3 + 2]!) || 1;
        for (let k = 0; k < 3; k++) list[v * 3 + k]! *= sign / l;
      }
    }
  }
}

const UP = () => ({ x: 0, y: 1, z: 0 });
const DOWN = () => ({ x: 0, y: -1, z: 0 });
const vec = (x: number, y: number, z: number): Vec => ({ x, y, z });
const rad = Math.PI / 180;

export function buildBones(): BoneList {
  const bones = new BoneList();
  bones.add('body', null, 0, 0, 0.02);
  bones.add('neck1', 'body', 0, 0.004, -0.09);
  bones.add('neck2', 'neck1', 0, 0.01, -0.14);
  bones.add('head', 'neck2', 0, 0.017, -0.183);
  bones.add('jaw', 'head', 0, 0.0125, -0.236);
  for (const [side, s] of [['L', -1], ['R', 1]] as const) {
    const eye = eyeCentre(s);
    bones.add(`lid${side}`, 'head', eye.x, eye.y, eye.z);
  }
  bones.add('tail', 'body', TAIL_BASE.x, TAIL_BASE.y, TAIL_BASE.z);
  const tail = tailFeathers();
  const wing = wingFeathers();
  for (const [side, s] of [['L', -1], ['R', 1]] as const) {
    tail.forEach((f, i) => bones.add(`tail${side}${i}`, 'tail', f.root.x * s, f.root.y, f.root.z));
    bones.add(`shoulder${side}`, 'body', SHOULDER.x * s, SHOULDER.y, SHOULDER.z);
    bones.add(`elbow${side}`, `shoulder${side}`, ELBOW.x * s, ELBOW.y, ELBOW.z);
    bones.add(`hand${side}`, `elbow${side}`, WRIST.x * s, WRIST.y, WRIST.z);
    wing.forEach((f, i) => bones.add(`feather${side}${i}`, `${f.parent}${side}`, f.root.x * s, f.root.y, f.root.z));
    bones.add(`hip${side}`, 'body', 0.03 * s, -0.036, 0.03);
    bones.add(`ankle${side}`, `hip${side}`, 0.03 * s, -0.104, 0.03);
    bones.add(`foot${side}`, `ankle${side}`, 0.03 * s, -0.166, 0.03);
  }
  return bones;
}

function eyeCentre(side: number): Vec {
  const skin = bodyPoint(-0.2135, 108 * rad, vec(0, 0, 0));
  return vec((skin.x - 0.0036) * side, skin.y - 0.0006, skin.z);
}

export function buildGeometry(bones: BoneList): BufferGeometry {
  const b = new Builder();
  body(b, bones);
  bill(b, bones);
  for (const s of [-1, 1]) {
    eye(b, bones, s);
    wing(b, bones, s);
    leg(b, bones, s);
    const side = s < 0 ? 'L' : 'R';
    tailFeathers().forEach((f, i) => feather(b, f, s, bones.of(`tail${side}${i}`), 0));
  }

  const g = new BufferGeometry();
  const f32 = (list: number[], size: number) => new BufferAttribute(new Float32Array(list), size);
  g.setAttribute('position', f32(b.pos, 3));
  g.setAttribute('normal', f32(b.nor, 3));
  g.setAttribute('uv', f32(b.uv, 2));
  g.setAttribute('color', new BufferAttribute(new Uint8Array(b.shade.map((v) => Math.round(v * 255))), 3, true));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(b.skin, 4));
  g.setAttribute('skinWeight', f32(b.weight, 4));
  g.setAttribute('aFold', f32(b.fold, 3));
  g.setAttribute('aFoldNormal', f32(b.foldNor, 3));
  g.setAttribute('aExtra', f32(b.extra, 4));
  g.setAttribute('aPart', f32(b.part, 1));
  g.setIndex(b.index);
  return g;
}

// ------------------------------------------------------------------ body and head

function body(b: Builder, bones: BoneList): void {
  const ids = ['head', 'neck2', 'neck1', 'body', 'tail'].map((n) => bones.of(n));
  const rings = 58;
  const around = 36;
  b.sheet(PART.body, rings, around, true, (i, j) => {
    const s = i / (rings - 1);
    const z = bodyZ(s);
    const angle = (j / around) * Math.PI * 2;
    const p = bodyPoint(z, angle > Math.PI ? angle - Math.PI * 2 : angle, vec(0, 0, 0));
    // Close the two ends.
    if (i === 0 || i === rings - 1) p.x *= 0.4;
    const head = 1 - smooth(-0.198, -0.166, z);
    const neck2 = 1 - smooth(-0.166, -0.120, z);
    const neck1 = 1 - smooth(-0.122, -0.066, z);
    const tail = smooth(0.165, 0.21, z) * 0.85;
    const w = [head, neck2 - head * neck2, neck1 - neck2 * neck1, 0, tail];
    w[3] = 1 - w[0]! - w[1]! - w[2]! - tail;
    // Four bones per vertex are allowed. Tail and head never meet.
    const from = tail > 0 ? 1 : 0;
    const back = 1 - Math.abs(angle / Math.PI - 1);
    const r = REGION.body;
    const belly = smooth(0.35, 0.05, back) * smooth(-0.02, 0.06, z);
    return {
      p, u: r.x + 1 + s * (r.w - 2), v: r.y + 1 + back * (r.h - 2),
      bones: ids.slice(from, from + 4), weights: w.slice(from, from + 4), shade: 1 - belly * 0.12,
    };
  }, (p) => vec(p.x, p.y - 0.008, 0));
}

/** z, half width, top y, bottom y. */
const UPPER_BILL: readonly (readonly number[])[] = [
  [-0.3066, 0.0007, 0.0078, 0.0050], [-0.3052, 0.0019, 0.0120, 0.0054], [-0.3000, 0.0034, 0.0170, 0.0092], [-0.2920, 0.0046, 0.0208, 0.0122],
  [-0.2800, 0.0056, 0.0233, 0.0136], [-0.2650, 0.0070, 0.0249, 0.0143], [-0.2500, 0.0090, 0.0265, 0.0148], [-0.2380, 0.0104, 0.0280, 0.0150],
];
const LOWER_BILL: readonly (readonly number[])[] = [
  [-0.2992, 0.0008, 0.0104, 0.0084], [-0.2950, 0.0028, 0.0126, 0.0066], [-0.2865, 0.0041, 0.0142, 0.0040], [-0.2790, 0.0049, 0.0148, 0.0033],
  [-0.2650, 0.0061, 0.0153, 0.0044], [-0.2500, 0.0080, 0.0157, 0.0054], [-0.2380, 0.0094, 0.0160, 0.0062],
];

function bill(b: Builder, bones: BoneList): void {
  const r = REGION.bill;
  const around = 16;
  for (const [table, bone, row] of [[UPPER_BILL, 'head', 0], [LOWER_BILL, 'jaw', 1]] as const) {
    const z0 = table[0]![0]!;
    const z1 = table[table.length - 1]![0]!;
    const rings = 18;
    b.sheet(PART.bill, rings, around, true, (i, j) => {
      const z = lerp(z0, z1, (i / (rings - 1)) ** 1.35);
      const angle = (j / around) * Math.PI * 2;
      const top = curve(table, 2, z);
      const bottom = curve(table, 3, z);
      const s = Math.sin(angle);
      const c = Math.cos(angle);
      const half = curve(table, 1, z) * (i === 0 ? 0.3 : 1);
      const flat = (top - bottom) / 2;
      // The cutting edges are flat, the outer edges are round.
      const inner = row === 0 ? c > 0 : c < 0;
      const y = (top + bottom) / 2 - Math.sign(c) * Math.abs(c) ** (inner ? 0.2 : 0.85) * flat;
      const up = 1 - Math.abs(angle / Math.PI - 1);
      return {
        p: vec(half * Math.sign(s) * Math.abs(s) ** 0.8, y, z),
        u: r.x + 2 + ((z + 0.238) / -0.0686) * (r.w - 4), v: r.y + row * 32 + 1 + up * 30,
        bones: [bones.of(bone)], weights: [1],
      };
    }, (p) => vec(p.x, p.y - (curve(table, 2, p.z) + curve(table, 3, p.z)) / 2, 0));
  }
}

function eye(b: Builder, bones: BoneList, side: number): void {
  const c = eyeCentre(side);
  const head = bones.of('head');
  const lid = bones.of(side < 0 ? 'lidL' : 'lidR');
  const radius = 0.0067;
  // Gulls look sideways and a little forwards.
  const axis = norm(vec(0.93 * side, 0.12, -0.3));
  const right = norm(cross(vec(0, 1, 0), axis));
  const up = cross(axis, right);
  const at = (r: number, away: number, around: number, scale = 1): Vec => {
    const s = Math.sin(away) * r;
    const k = Math.cos(away) * r * scale;
    return vec(
      c.x + axis.x * k + (right.x * Math.cos(around) + up.x * Math.sin(around)) * s,
      c.y + axis.y * k + (right.y * Math.cos(around) + up.y * Math.sin(around)) * s,
      c.z + axis.z * k + (right.z * Math.cos(around) + up.z * Math.sin(around)) * s,
    );
  };
  const out = (p: Vec) => vec(p.x - c.x, p.y - c.y, p.z - c.z);
  const e = REGION.eye;
  b.sheet(PART.body, 9, 20, true, (i, j) => {
    const away = (i / 8) * 1.65;
    const around = (j / 20) * Math.PI * 2;
    const r = (away / 1.65) * 0.49;
    return {
      p: at(radius, Math.max(0.0001, away), around), u: e.x + (0.5 + Math.cos(around) * r) * e.w, v: e.y + (0.5 - Math.sin(around) * r) * e.h,
      bones: [head], weights: [1],
    };
  }, out);
  // Yellow-orange ring of bare skin around the eye.
  const ring = REGION.ring;
  b.sheet(PART.body, 20 + 1, 7, true, (i, j) => {
    const around = (i / 20) * Math.PI * 2;
    const t = (j / 7) * Math.PI * 2;
    return {
      p: at(radius * 1.0 + Math.cos(t) * 0.0009, 1.02 + Math.sin(t) * 0.16, around),
      u: ring.x + 32, v: ring.y + 32, bones: [head], weights: [1],
    };
  }, out);
  // Upper lid: closes for a blink. At rest it covers the top of the eye like a stern brow.
  b.sheet(PART.body, 7, 15, false, (i, j) => {
    const lat = (i / 6) * 1.5;
    const lon = (j / 14) * Math.PI;
    const k = Math.sin(lat) * radius * 1.1;
    return {
      p: vec(c.x + side * Math.sin(lon) * k, c.y + Math.cos(lat) * radius * 1.1, c.z + Math.cos(lon) * k),
      u: REGION.white.x + 32, v: REGION.white.y + 32, bones: [lid], weights: [1], shade: 0.93,
    };
  }, out);
}

// ------------------------------------------------------------------ wings

const HAND_START = (WRIST.x - WING_IN) / (WING_OUT - WING_IN);

function wing(b: Builder, bones: BoneList, side: number): void {
  const name = side < 0 ? 'L' : 'R';
  const ids = ['body', `shoulder${name}`, `elbow${name}`, `hand${name}`].map((n) => bones.of(n));
  const nu = 34;
  const nv = 11;
  for (const upper of [true, false]) {
    const region = upper ? REGION.wingUp : REGION.wingLow;
    b.sheet(PART.wing, nu, nv, false, (i, j) => {
      const u = i / (nu - 1);
      const v = (j / (nv - 1)) ** 1.5;
      const x = lerp(WING_IN, WING_OUT, u);
      const p = wingPoint(x, v, upper, vec(0, 0, 0));
      const hand = smooth(WRIST.x - 0.026, WRIST.x + 0.026, x);
      const elbow = smooth(ELBOW.x - 0.03, ELBOW.x + 0.03, x);
      const shoulder = smooth(0.036, 0.088, x);
      p.x *= side;

      // Folded: the root slides under the back, the wrist comes to the breast side, the hand hides under the coverts.
      const down = Math.min(1, u / HAND_START);
      const beyond = clamp01((u - HAND_START) / (1 - HAND_START));
      const angle = lerp(173, 84, down ** 0.92) * rad;
      const front = lerp(-0.066, -0.080, smooth(0, 0.5, down)) + 0.026 * smooth(0.55, 1, down) + 0.085 * beyond;
      const back = lerp(0.052, 0.046, down) - 0.030 * smooth(0.6, 1, down) + 0.055 * beyond;
      const puff = Math.sin(Math.PI * Math.min(1, v * 1.02) ** 0.5);
      const edge = smooth(1.0, 0.72, down);
      const lift = upper
        ? 0.0010 + (puff * (0.004 + 0.008 * edge) + 0.0105 * smooth(0.25, 1, v) * (0.35 + 0.65 * edge)) * smooth(-0.02, 0.2, down) - 0.004 * beyond
        : 0.0008;
      const fold = shellPoint(lerp(front, back, v), angle, lift, vec(0, 0, 0));
      fold.x *= side;
      return {
        p, fold, side, u: region.x + 1 + u * (region.w - 2), v: region.y + 2 + v * (region.h - 4),
        bones: ids, weights: [1 - shoulder, shoulder * (1 - elbow), elbow * (1 - hand), hand],
        glow: 0.15 * v, shade: upper ? 1 : 0.8 + 0.2 * smooth(0.03, 0.12, x),
      };
    }, upper ? UP : DOWN);
  }
  wingFeathers().forEach((f, i) => feather(b, f, side, bones.of(`feather${name}${i}`), side));
}

/** One thin feather with a curved surface. Upper and lower side use different rows of the atlas. */
function feather(b: Builder, f: FeatherSpec, side: number, bone: number, wingSide: number): void {
  const rows = 11;
  const columns = 5;
  const dx = Math.cos(f.angle), dz = Math.sin(f.angle);
  const px = Math.sin(f.angle), pz = -Math.cos(f.angle);
  const x0 = slotX(f.slot);
  const y0 = slotY(f.slot);
  b.sheet(wingSide ? PART.wing : PART.body, rows, columns, false, (i, j) => {
    const q = i / (rows - 1);
    const t = 1 - (1 - q) ** 1.35;
    const c = (j / (columns - 1)) * 2 - 1;
    const round = t > f.tip ? Math.sqrt(Math.max(0, 1 - ((t - f.tip) / (1 - f.tip)) ** 2)) : 1;
    const width = lerp(0.42, 1, smooth(0, 0.3, t)) * Math.max(round, 0.02) * 2 * f.half;
    const across = c < 0 ? c * f.lead : c * (1 - f.lead);
    const along = t * f.length;
    const arch = -0.09 * f.half * 2 * c * c - 0.028 * f.length * t * t;
    const p = vec(
      (f.root.x + dx * along - px * across * width) * side,
      f.root.y + arch,
      f.root.z + dz * along - pz * across * width,
    );
    let fold = p;
    if (wingSide) {
      const [z0, z1, a0, a1, lift, half] = f.fold;
      const z = lerp(z0, z1, t);
      const radius = Math.max(0.013, 0.062 - 0.05 * smooth(0.02, 0.3, z));
      const w = lerp(0.6, 1, smooth(0, 0.25, t)) * Math.max(round, 0.02) * half;
      fold = shellPoint(z, (lerp(a0, a1, t) + ((c * w) / radius) / rad) * rad, lift + c * 0.0009 - 0.0016 * t, vec(0, 0, 0));
      fold.x *= side;
    }
    return {
      p, fold, side: wingSide, bones: [bone], weights: [1],
      u: x0 + 2 + t * (FEATHER_SLOT.w - 4), v: y0 + 3 + ((c + 1) / 2) * (FEATHER_SLOT.h - 6), under: FEATHER_SLOT.under,
      bend: wingSide ? t * t * f.length : 0, glow: wingSide ? smooth(0.1, 0.45, t) : 0.7 * smooth(0.2, 0.6, t), shade: lerp(0.82, 1, smooth(0, 0.35, t)),
    };
  }, UP);
}

// ------------------------------------------------------------------ legs

function leg(b: Builder, bones: BoneList, side: number): void {
  const name = side < 0 ? 'L' : 'R';
  const [trunk, hip, ankle, foot] = ['body', `hip${name}`, `ankle${name}`, `foot${name}`].map((n) => bones.of(n)) as [number, number, number, number];
  const x = 0.03 * side;
  const z = 0.03;
  const skin = REGION.leg;
  const white = REGION.white;
  // y, radius across, radius along z, z offset
  const thigh: readonly (readonly number[])[] = [
    [-0.0960, 0.0044, 0.0050, 0.0008], [-0.0890, 0.0066, 0.0084, 0.0004], [-0.0780, 0.0118, 0.0168, -0.0015], [-0.0640, 0.0195, 0.0285, -0.0050],
    [-0.0460, 0.0250, 0.0390, -0.0060], [-0.0220, 0.0230, 0.0370, -0.0050],
  ];
  b.sheet(PART.body, 10, 14, true, (i, j) => {
    const y = lerp(-0.096, -0.022, i / 9);
    const a = (j / 14) * Math.PI * 2;
    const root = smooth(-0.082, -0.04, y);
    return {
      p: vec(x + Math.cos(a) * curve(thigh, 1, y), y, z + curve(thigh, 3, y) + Math.sin(a) * curve(thigh, 2, y)),
      u: white.x + 32, v: white.y + 32, bones: [hip, trunk], weights: [1 - root, root], shade: 0.93,
    };
  }, (p) => vec(p.x - x, 0, p.z - z));
  // The skin of the thigh takes the light of the belly at its root, so the join does not show as an edge.
  for (let v = b.count - 140; v < b.count; v++) {
    const k = smooth(-0.088, -0.058, b.pos[v * 3 + 1]!);
    const n = norm(vec(lerp(b.nor[v * 3]!, b.pos[v * 3]! * 9, k), lerp(b.nor[v * 3 + 1]!, -0.85, k), lerp(b.nor[v * 3 + 2]!, 0.05, k)));
    for (const list of [b.nor, b.foldNor]) list.splice(v * 3, 3, n.x, n.y, n.z);
  }
  const shank: readonly (readonly number[])[] = [
    [-0.1680, 0.0046, 0.0050], [-0.1600, 0.0032, 0.0038], [-0.1400, 0.0030, 0.0037], [-0.1160, 0.0032, 0.0040], [-0.1040, 0.0046, 0.0052], [-0.0940, 0.0036, 0.0042], [-0.0800, 0.0036, 0.0042],
  ];
  b.sheet(PART.body, 13, 9, true, (i, j) => {
    const y = lerp(-0.168, -0.08, i / 12);
    const a = (j / 9) * Math.PI * 2;
    const knee = smooth(-0.112, -0.096, y);
    return {
      p: vec(x + Math.cos(a) * curve(shank, 1, y), y, z + Math.sin(a) * curve(shank, 2, y)),
      u: skin.x + 4 + ((y + 0.168) / 0.088) * (skin.w - 8), v: skin.y + 4 + Math.abs((j / 9) * 2 - 1) * 50, bones: [ankle, hip], weights: [1 - knee, knee],
    };
  }, (p) => vec(p.x - x, 0, p.z - z));

  // Three front toes joined by webs. The front edge of each web curves in between the toes.
  const y = -0.1665;
  const spread = 31 * rad;
  const lengths = [0.050, 0.057, 0.046];
  const reach = (a: number) => {
    const k = (a + 1) % 1;
    const l = a < 0 ? lerp(lengths[0]!, lengths[1]!, k) : lerp(lengths[1]!, lengths[2]!, a >= 1 ? 1 : k);
    return l * (1 - 0.2 * Math.sin(Math.PI * (a >= 1 ? 0 : k)) ** 0.8);
  };
  b.sheet(PART.body, 6, 17, false, (i, j) => {
    const r = (i / 5) * 0.985;
    const a = (j / 16) * 2 - 1;
    const angle = a * spread * side * 0.98;
    const d = reach(a) * r;
    const toe = Math.abs(Math.sin(a * Math.PI));
    return {
      p: vec(x + Math.sin(angle) * d, y + 0.0026 * (1 - r) + 0.0004 - 0.0008 * toe, z - Math.cos(angle) * d),
      u: skin.x + 30 + r * 200, v: skin.y + 6 + ((a + 1) / 2) * 50, bones: [foot], weights: [1], glow: 0.6, shade: lerp(0.8, 0.94, toe),
    };
  }, UP);
  for (let toe = 0; toe < 4; toe++) {
    const back = toe === 3;
    const angle = back ? Math.PI * 0.92 * side : (toe - 1) * spread * side;
    const length = back ? 0.010 : lengths[toe]!;
    const dirX = Math.sin(angle), dirZ = -Math.cos(angle);
    const claw = back ? 0.004 : 0.006;
    b.sheet(PART.body, 7, 6, true, (i, j) => {
      const t = i / 6;
      const a = (j / 6) * Math.PI * 2;
      const along = t * (length + claw);
      const isClaw = along > length - 0.0005;
      const r = i === 6 ? 0.0002 : isClaw ? 0.0013 : lerp(0.0032, 0.0021, t) + 0.0004 * Math.cos(t * 14);
      const drop = isClaw ? 0.0012 : 0;
      return {
        p: vec(
          x + dirX * along + Math.cos(a) * r * -dirZ,
          y + 0.0022 + Math.sin(a) * r - drop + (back ? 0.004 * (1 - t) : 0),
          z + dirZ * along + Math.cos(a) * r * dirX,
        ),
        u: isClaw ? REGION.claw.x + 32 : skin.x + 30 + t * 200, v: isClaw ? REGION.claw.y + 32 : skin.y + 32, bones: [foot], weights: [1],
      };
    }, (p) => {
      const k = (p.x - x) * dirX + (p.z - z) * dirZ;
      return vec(p.x - x - dirX * k, p.y - y - 0.0022, p.z - z - dirZ * k);
    });
  }
}

function cross(a: Vec, b: Vec): Vec {
  return vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
function norm(a: Vec): Vec {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return vec(a.x / l, a.y / l, a.z / l);
}

export { BODY_BACK, BODY_FRONT, bodyColumn };
