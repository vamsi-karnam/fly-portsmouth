/**
 * Spinnaker Tower, No. 1 Gunwharf Quays ("the Lipstick"), the Gunwharf Quays water front, the Vulcan Building and the
 * marina.
 *
 * The tower follows the 3D parts that mappers measured for OpenStreetMap. LiDAR shows the widest rib at 83 m above
 * datum, so the part heights get 2.2 m added. The first viewing deck is then at 100 m above the sea, as published.
 */
import { BRICK, GLASS, METAL, Kit, PLATES, RIBBON, SASH, STONE, mix, type Model, type P2, type P3 } from '../kit';
import { along, figure, lampPost, mast, PORTLAND, shift, SLATE, STEEL, unionFlag, WARM, WHITE, yacht } from '../parts';

const TOWER = { x: -69.35, z: 64.43 };
const PURPLE = 0x8a2cff;
/** Pale lilac: what is left of the purple light at the very top. */
const MOON = 0xc9a8ff;
/** Top of the small platform on the spire. The game starts here. */
export const TOWER_TOP = 170.5;
/** Radius of that platform. */
const PLATE = 0.46;

/** Bow: x, height above datum, z, all from the building parts, plus the foot on the quay. */
const BOW_WEST: P3[] = [
  [-46.4, 1.5, 45.4], [-50.4, 9.5, 48.6], [-55.0, 13.6, 52.2], [-58.35, 16.4, 55.0], [-61.45, 20.0, 57.6], [-64.55, 25.6, 60.2], [-67.75, 30.4, 62.8],
  [-70.75, 36.2, 65.2], [-73.55, 41.0, 67.5], [-76.25, 46.8, 69.8], [-79.05, 52.4, 72.0], [-81.25, 56.8, 73.9], [-83.45, 63.3, 75.7],
  [-84.55, 69.3, 76.6], [-85.7, 76.5, 77.5], [-86.35, 83.1, 78.1], [-85.6, 90.6, 77.4], [-84.45, 96.9, 76.5], [-82.65, 102.6, 75.0],
  [-80.25, 108.2, 73.1], [-77.55, 113.7, 70.8], [-74.6, 118.9, 68.5], [-71.6, 123.4, 66.2], [-69.6, 126, 64.8],
];
const BOW_EAST: P3[] = [
  [-76.0, 1.5, 34.9], [-74.6, 9.5, 41.0], [-73.3, 13.6, 46.4], [-72.35, 16.4, 50.3], [-71.45, 20.0, 54.3], [-70.45, 25.6, 58.3], [-69.55, 30.4, 62.3],
  [-68.75, 36.2, 66.0], [-67.95, 41.0, 69.4], [-67.15, 46.8, 72.8], [-66.35, 52.4, 76.3], [-65.65, 56.8, 79.2], [-65.05, 63.3, 81.9],
  [-64.75, 69.3, 83.4], [-64.35, 76.5, 84.9], [-64.15, 83.1, 85.7], [-64.35, 90.6, 84.7], [-64.75, 96.9, 83.2], [-65.25, 102.6, 80.8],
  [-65.95, 108.2, 77.9], [-66.75, 113.7, 74.5], [-67.6, 118.9, 70.8], [-68.45, 123.4, 67.2], [-69.05, 126, 65.0],
];
/** Plan of one concrete shaft, about 6 m across. */
const SHAFT: P2[] = [[-0.6, -2.86], [2.3, -1.96], [2.8, 0.94], [0.6, 2.94], [-2.2, 1.94], [-2.8, -0.96]];
const DECKS = [99.9, 105.5, 111.1, 116.7];
/** Compass headings of the two bows, seen from the axis. */
const WEST = 231.25, EAST = 167.75;

const bowAt = (bow: readonly P3[], y: number): P3 => {
  for (let i = 1; i < bow.length; i++) {
    const [a, c] = [bow[i - 1]!, bow[i]!];
    if (y <= c[1]) {
      const t = (y - a[1]) / (c[1] - a[1]);
      return [mix(a[0], c[0], t) - TOWER.x, y, mix(a[2], c[2], t) - TOWER.z];
    }
  }
  return [0, y, 0];
};

function spinnaker(b: Kit): void {
  const { hi } = b;
  const label = 'Spinnaker Tower';
  // Twin shafts: 5.1 m from the axis at the ground, one body from about 80 m, then a slim spire.
  const shaftAt = (side: number, y: number): P2[] => {
    const t = Math.min(1, y / 112);
    const off = mix(1.06, 0.2, t) * side;
    const s = mix(1.1, 0.86, t);
    return SHAFT.map(([px, pz]) => [px * s + 4.72 * off, pz * s + 1.6 * off]);
  };
  const levels = hi ? [-3, 8, 16, 24, 32, 42, 52, 62, 72, 84, 98, 112] : [-3, 20, 45, 75, 112];
  b.paint(STEEL, PLATES, 3, 6).light(PURPLE, 1.12, 5, 120, 0.3);
  for (const side of [-1, 1]) {
    b.loft(levels.map((y) => shaftAt(side, y).reverse().map((p): P3 => [p[0], y, p[1]])));
    for (let y = -2; y < 98; y += 14) b.block(shaftAt(side, y + 7), y, y + 14, label);
  }
  // Spire, concave like the real one.
  const spire: P2[] = [[96, 1.42], [112, 1.16], [122, 0.88], [132, 0.62], [143, 0.42], [154, 0.27], [165, 0.15], [167.2, 0.12]];
  b.light(PURPLE, 0.36, 96, 170, 0.12).loft(spire.map(([y, s]) => SHAFT.map(([px, pz]): P3 => [px * s * 1.12, y, pz * s * 0.86]).reverse()));
  for (let i = 0; i + 1 < spire.length; i++) {
    const s = (spire[i]![1] + spire[i + 1]![1]) / 2;
    b.block(SHAFT.map(([px, pz]) => [px * s * 1.12, pz * s * 0.86]), spire[i]![0], spire[i + 1]![0], label);
  }
  // Lamp cage, then a slim mast with a small round grating. The gull stands on the grating at the start of the game,
  // so it is seen from one metre away: thin plate, tube rim, brackets, a lightning rod on one side.
  b.dark().paint(0x3a3f44).cyl(0, 167.2, 0, 0.36, 0.08, hi ? 14 : 6).cyl(0, 168.4, 0, 0.36, 0.08, hi ? 14 : 6);
  if (hi) for (const [px, pz] of Kit.ring(0, 0, 0.33, 6)) b.bar([px, 167.2, pz], [px, 168.45, pz], 0.035);
  b.light(0xff2618, 1.5).paint(0x9a2014).cyl(0, 167.28, 0, 0.17, 1.12, hi ? 10 : 5);
  // The red lamp shines up at the grating. A little lilac light on top lets the gull find its feet at night.
  b.light(0xff3020, 0.5, 168.5, 170.4, 0.2).paint(0xbfc6ca, METAL, 0.12).cyl(0, 168.48, 0, 0.13, TOWER_TOP - 168.6, hi ? 12 : 5, 0.075);
  b.light(MOON, 0.24).solid(null).paint(0xaab2b7, METAL, 0.09).cyl(0, TOWER_TOP - 0.035, 0, PLATE, 0.035, hi ? 28 : 8).cap(Kit.ring(0, 0, PLATE, hi ? 28 : 8), TOWER_TOP - 0.035, true);
  b.block(Kit.ring(0, 0, PLATE, 10), TOWER_TOP - 0.3, TOWER_TOP, label).block(Kit.ring(0, 0, 0.14, 6), 167.2, TOWER_TOP - 0.3, label);
  if (hi) {
    const rim = (r: number, y: number, thick: number, n = 28) => {
      const ring = Kit.ring(0, 0, r, n).map(([px, pz]): P3 => [px, y, pz]);
      b.tube([...ring, ring[0]!], thick, 6);
    };
    b.light(MOON, 0.36).paint(0x7f898f);
    rim(PLATE, TOWER_TOP - 0.018, 0.024);
    rim(0.13, TOWER_TOP - 0.62, 0.022, 14);
    b.light(0xff3020, 0.34);
    for (const [px, pz] of Kit.ring(0, 0, 1, 6)) b.bar([px * 0.1, TOWER_TOP - 0.62, pz * 0.1], [px * (PLATE - 0.04), TOWER_TOP - 0.045, pz * (PLATE - 0.04)], 0.022, 0.03);
    // Bolts, clamp and copper rod.
    b.light(MOON, 0.24);
    for (const [px, pz] of Kit.ring(0, 0, PLATE - 0.07, 12)) b.paint(0x5d666b).cyl(px, TOWER_TOP, pz, 0.012, 0.008, 6);
    const [rx, rz] = [0.94 * PLATE, 0.34 * PLATE];
    b.paint(0x4d565b).box(rx, TOWER_TOP - 0.09, rz, 0.06, 0.16, 0.06).paint(0x94694a).cyl(rx, TOWER_TOP - 0.05, rz, 0.011, 0.98, 6, 0.004).ball(rx, TOWER_TOP + 0.5, rz, 0.018, 6);
    b.paint(0x24282c).tube([[rx, TOWER_TOP - 0.05, rz], [rx * 0.8, TOWER_TOP - 0.25, rz * 0.8], [rx * 0.3, TOWER_TOP - 0.62, rz * 0.3], [0.1, TOWER_TOP - 1.2, 0.03]], 0.008, 4);
  }
  b.dark().lamp(0, 168.1, 0, 7, 0xff2618).lamp(0, 168.1, 0, 2.5, 0xffb0a0);

  // Gap between the legs: cross links that hold the lift shaft.
  for (const y of [24, 45, 62, 78]) b.paint(STEEL).light(PURPLE, 0.7).at(0, y, 0, 108.7, () => b.box(0, 0, 0, 1.6, 0.6, mix(7, 4, y / 90)).box(0, 1.6, 0, 1.6, 0.25, mix(7, 4, y / 90)));

  // The two steel bows. The section is deep at the foot and slim at the belly.
  for (const [bow, heading] of [[BOW_WEST, WEST], [BOW_EAST, EAST]] as const) {
    const sin = Math.sin((heading * Math.PI) / 180), cos = -Math.cos((heading * Math.PI) / 180);
    const picks = hi ? bow : bow.filter((_, i) => i % 2 === 0 || i === bow.length - 1);
    const sections = picks.map((p, i): P3[] => {
      const [q0, q1] = [picks[Math.max(0, i - 1)]!, picks[Math.min(picks.length - 1, i + 1)]!];
      const run = (q1[0] - q0[0]) * sin + (q1[2] - q0[2]) * cos;
      const l = Math.hypot(run, q1[1] - q0[1]) || 1;
      // Normal of the bow inside its own vertical plane.
      const [nr, ny] = [(q1[1] - q0[1]) / l, -run / l];
      const deep = p[1] < 40 ? mix(3.1, 1.35, Math.max(0, p[1] - 4) / 36) : p[1] < 100 ? 1.2 : mix(1.2, 0.85, (p[1] - 100) / 26);
      const wide = 1.08;
      const c = (s: number, t: number): P3 => [p[0] - TOWER.x + sin * nr * deep * t - cos * wide * s, Math.max(-3, p[1] + ny * deep * t), p[2] - TOWER.z + cos * nr * deep * t + sin * wide * s];
      return [c(-1, 1), c(1, 1), c(1, -1), c(-1, -1)];
    });
    b.paint(0xf4f6f7, PLATES, 3, 5).light(PURPLE, 1.36, 5, 125, 0.4).loft(sections);
    for (let i = 0; i + 1 < bow.length; i++) {
      const [p, q] = [bow[i]!, bow[i + 1]!];
      const pad = 0.7;
      const [ax, az, bx, bz] = [p[0] - TOWER.x - sin * pad, p[2] - TOWER.z - cos * pad, q[0] - TOWER.x + sin * pad, q[2] - TOWER.z + cos * pad];
      const flip = (bx - ax) * sin + (bz - az) * cos < 0 ? -1 : 1;
      const [sx, sz] = [sin * pad * (1 - flip), cos * pad * (1 - flip)];
      b.block([[ax + sx - cos, az + sz + sin], [ax + sx + cos, az + sz - sin], [bx - sx + cos, bz - sz - sin], [bx - sx - cos, bz - sz + sin]],
        Math.min(p[1], q[1]) - 0.8, Math.max(p[1], q[1]) + 0.5, label);
    }
  }

  // Curved ribs and struts make the sail.
  const arc = (r: number, y: number, n: number): P3[] => Array.from({ length: n + 1 }, (_, i) => {
    const a = (mix(WEST, EAST, i / n) * Math.PI) / 180;
    return [Math.sin(a) * r, y, -Math.cos(a) * r];
  });
  for (let i = 0; i < 8; i++) {
    const y = 55 + i * 5.6;
    const [w, e] = [bowAt(BOW_WEST, y), bowAt(BOW_EAST, y)];
    const r = (Math.hypot(w[0], w[2]) + Math.hypot(e[0], e[2])) / 2;
    const n = hi ? 12 : 5;
    const ring = (radius: number, h: number) => arc(radius, h, n);
    const [oa, ob, ia, ib] = [ring(r + 0.55, y - 0.36), ring(r + 0.55, y + 0.36), ring(r - 0.75, y - 0.36), ring(r - 0.75, y + 0.36)];
    b.paint(0xf4f6f7).light(PURPLE, 1.1, 50, 105, 0.7);
    for (let k = 0; k < n; k++) {
      b.quad(oa[k]!, oa[k + 1]!, ob[k + 1]!, ob[k]!).quad(ib[k]!, ob[k]!, ob[k + 1]!, ib[k + 1]!).quad(oa[k]!, ia[k]!, ia[k + 1]!, oa[k + 1]!).quad(ia[k + 1]!, ia[k]!, ib[k]!, ib[k + 1]!);
    }
    const path = arc(r + 0.55, 0, 5), inner = arc(r - 0.75, 0, 5);
    for (let k = 0; k < 5; k++) b.block([path[k]!, path[k + 1]!, inner[k + 1]!, inner[k]!].map((p): P2 => [p[0], p[2]]), y - 0.28, y + 0.28, label);
    for (const [p, side] of [[w, -1], [e, 1]] as const) {
      const plan = shaftAt(side, y);
      const end: P3 = [plan.reduce((s, q) => s + q[0], 0) / 6, y + 0.9, plan.reduce((s, q) => s + q[1], 0) / 6];
      b.tube([p, end], 0.3, hi ? 7 : 3);
    }
  }

  // Viewing decks: three glass storeys between the bows, under a white dish.
  const head = (r0: number, y0: number, r1: number, y1: number) => b.lathe(0, 0, [[r0, y0], [r1, y1]], hi ? 14 : 6, { from: -WEST, to: -EAST });
  b.paint(WHITE).light(PURPLE, 0.9);
  head(5, 95.2, 13.5, 97.6);
  head(13.5, 97.6, 17.9, DECKS[0]!);
  const radius = [17.9, 15.6, 12.7, 8.6];
  for (let i = 0; i < 3; i++) {
    const [r0, r1, y0, y1] = [radius[i]!, radius[i + 1]!, DECKS[i]!, DECKS[i + 1]!];
    const inner = r0 - 0.7;
    b.paint(WHITE).light(PURPLE, 0.7).lathe(0, 0, [[r0, y0], [r0 + 0.1, y0 + 0.55], [inner, y0 + 0.6]], hi ? 14 : 6, { from: -WEST, to: -EAST });
    b.dark().paint(0x1f6f6a, GLASS, 1.6, 5.4);
    head(inner, y0 + 0.55, r1 - 0.1, y1);
    const wedge = arc(r0, 0, 6).map((p): P2 => [p[0], p[2]]);
    b.block([[0, 0], ...wedge], y0 - (i ? 0 : 4), y1 - 1.4, label);
  }
  // Open sky deck: mesh roof and rail.
  b.paint(0xdfe6e8).light(PURPLE, 0.6);
  for (const p of arc(8.4, DECKS[3]!, 5)) b.bar(p, [p[0] * 0.4, DECKS[3]! + 3.6, p[2] * 0.4], 0.14);
  b.paint(WHITE).cap([[0, 0], ...arc(8.6, 0, 8).map((p): P2 => [p[0], p[2]])], DECKS[3]! + 0.1);
  // End walls of the glass storeys, next to the bows.
  for (const [heading, s] of [[WEST, 1], [EAST, -1]] as const) {
    const [sx, sz] = [Math.sin((heading * Math.PI) / 180), -Math.cos((heading * Math.PI) / 180)];
    for (let i = 0; i < 3; i++) {
      const [r0, r1, y0, y1] = [radius[i]! - 0.8, radius[i + 1]! - 0.2, DECKS[i]! + 0.3, DECKS[i + 1]!];
      const q: [P3, P3, P3, P3] = [[sx * 2, y0, sz * 2], [sx * r0, y0, sz * r0], [sx * r1, y1, sz * r1], [sx * 2, y1, sz * 2]];
      b.paint(0x1f6f6a, GLASS, 2, 5.4).dark();
      if (s > 0) b.quad(q[1], q[0], q[3], q[2]);
      else b.quad(q[0], q[1], q[2], q[3]);
    }
  }
  for (const p of [bowAt(BOW_WEST, 119), bowAt(BOW_EAST, 119)]) b.lamp(p[0], p[1] + 1.6, p[2], 7, 0xff1408);
  for (const i of [0, 1, 2]) b.lamp(-3.4, DECKS[i]! + 3, 13 - i * 2.5, 9, 0xbfe8ff);

  // Visitor centre and restaurant: a round glass building with a white roof ring, half of it over the water.
  const [cx, cz] = [-1.2, 3.2];
  const back: P2[] = shift([[-58.9, 42.3], [-56.2, 43.8], [-53.6, 45.8], [-51.2, 48.1], [-57.2, 53.1], [-54.8, 57.8], [-57, 66], [-82, 66], [-79.5, 58.4], [-76.8, 50.3], [-71.9, 48.2], [-73.7, 40.4], [-70.5, 40], [-67.1, 40.1], [-63.9, 40.6], [-61.3, 41.3]], TOWER.x, TOWER.z);
  b.solid(label).dark().paint(0x8d8a80, STONE).cyl(cx, -4, cz, 13.2, 8.8, hi ? 28 : 12).paint(0x3d6f72, GLASS, 1.8, 3.6).cyl(cx, 4.8, cz, 13.1, 4.2, hi ? 28 : 12, 13.1, 0xc6c8c4);
  b.paint(0x477a7c, GLASS, 2, 3.6).prism(back, 4.4, 9.4, 0xc6c8c4);
  b.paint(WHITE).light(PURPLE, 0.9).cyl(cx, 9, cz, 14.2, 0.75, hi ? 28 : 12, 14.2, 0xb9bbb6).solid(null);
  b.dark().paint(0xb8c4c8);
  b.rail([...Kit.ring(cx, cz, 13.9, 22), Kit.ring(cx, cz, 13.9, 22)[0]!].map((p): P3 => [p[0], 9.75, p[1]]), 1.15, 2, 0.03);
  for (const [px, pz] of Kit.ring(cx, cz, 13.7, 10)) b.lamp(px, 10.2, pz, 5, PURPLE);
  if (hi) for (const [px, pz] of Kit.ring(cx, cz, 13, 16)) b.paint(0x5c5650).dark().cyl(px, -5, pz, 0.45, 8, 6, 0.45, null);
}

const LIPSTICK = { x: 279.6, z: 74.9 };
function lipstick(b: Kit): void {
  const ring = shift([[274.6, 66.2], [268.3, 71.1], [263.2, 78.3], [262.8, 81.3], [263.6, 82.7], [267.3, 85.1], [275, 86.2], [285.8, 84.6], [292.2, 81], [295.9, 76.2], [296.7, 72.1], [296.2, 67.8], [294.9, 65.4], [291.9, 63.7], [283, 63]], LIPSTICK.x, LIPSTICK.z);
  // Smooth the footprint, then cut the top at a slant like a lipstick: 78 m in the west, 97 m in the east.
  const round: P2[] = [];
  const steps = b.hi ? 3 : 1;
  ring.forEach((p, i) => {
    const [o, q, r] = [ring[(i + ring.length - 1) % ring.length]!, ring[(i + 1) % ring.length]!, ring[(i + 2) % ring.length]!];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, u = t * t, v = u * t;
      const f = (n: 0 | 1) => 0.5 * (2 * p[n] + (q[n] - o[n]) * t + (2 * o[n] - 5 * p[n] + 4 * q[n] - r[n]) * u + (3 * p[n] - o[n] - 3 * q[n] + r[n]) * v);
      round.push([f(0), f(1)]);
    }
  });
  const top = (x: number) => mix(78, 97.2, Math.min(1, Math.max(0, (x + 16) / 32)));
  const label = 'No. 1 Gunwharf Quays';
  const n = round.length;
  let u = 0;
  for (let i = 0; i < n; i++) {
    const [p, q] = [round[i]!, round[(i + 1) % n]!];
    const w = Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.7;
    const [h0, h1] = [top(p[0]), top(q[0])];
    b.dark().paint(0x5b80a0, GLASS);
    b.quad([p[0], 2, p[1]], [q[0], 2, q[1]], [q[0], h1 - 4, q[1]], [p[0], h0 - 4, p[1]], [u, 0, u + w, (h0 + h1) / 6 - 2]);
    // Open white frame around the garden on the roof.
    b.paint(WHITE).light(0x9ec8ff, 1.6);
    for (const [y0, y1] of [[-4, -3.4], [-0.6, 0]] as P2[]) {
      b.quad([p[0], h0 + y0, p[1]], [q[0], h1 + y0, q[1]], [q[0], h1 + y1, q[1]], [p[0], h0 + y1, p[1]]);
      b.quad([q[0], h1 + y0, q[1]], [p[0], h0 + y0, p[1]], [p[0], h0 + y1, p[1]], [q[0], h1 + y1, q[1]]);
    }
    b.bar([p[0], h0 - 3.6, p[1]], [p[0], h0 - 0.2, p[1]], 0.35);
    u += w;
  }
  // The roof follows the slant.
  b.dark().paint(0xc9ccc9);
  for (let i = 1; i + 1 < n; i++) {
    const v = (p: P2): P3 => [p[0], top(p[0]) - 3.9, p[1]];
    b.tri(v(round[0]!), v(round[i]!), v(round[i + 1]!));
  }
  b.solid(label).paint(0xb9bfc2, METAL, 1.2).cyl(5, 80, 0, 4, 9, 12).cyl(-6, 74, 1.5, 3, 5, 12).solid(null);
  // White-panelled flank with ribbon windows on the north-east side, up to two thirds.
  const flank = round.filter(([x, z]) => x > 1 && z < -1);
  for (let i = 0; i + 1 < flank.length; i++) {
    const [p, q] = [flank[i]!, flank[i + 1]!];
    const o = (r: P2, k: number): P2 => [r[0] * k, r[1] * k];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 9) b.paint(0xe6e8e6, RIBBON, 2.6, 2.95).wall(o(p, 1.05), o(q, 1.05), 2, 62).paint(0xdfe1df).quad([p[0] * 1.05, 62, p[1] * 1.05], [q[0] * 1.05, 62, q[1] * 1.05], [q[0] * 0.98, 62.2, q[1] * 0.98], [p[0] * 0.98, 62.2, p[1] * 0.98]);
  }
  // Solids in slices, because the top is slanted.
  for (let k = 0; k < 6; k++) {
    const [x0, x1] = [mix(-17, 17, k / 6), mix(-17, 17, (k + 1) / 6)];
    const mid = round.filter(([x]) => x >= x0 - 1.5 && x <= x1 + 1.5).map((p) => p[1]);
    if (mid.length) b.block([[x0, Math.max(...mid)], [x1, Math.max(...mid)], [x1, Math.min(...mid)], [x0, Math.min(...mid)]], 2, top((x0 + x1) / 2), label);
  }
  // Two-storey base.
  b.dark().paint(0x4d5a62, GLASS, 3, 4).prism(round.map(([x, z]) => [x * 1.1, z * 1.12]), 2, 8, 0xb9bbb6);
  b.lamp(12, 98, -2, 6, 0xff2618);
}

const QUAYS = { x: 30, z: 40 };
function quays(b: Kit): void {
  const { hi } = b;
  const s = (ring: P2[]) => shift(ring, QUAYS.x, QUAYS.z);
  const label = 'Gunwharf Quays';
  const block = (ring: P2[], top: number, wall: number, pat: number, cu: number, cv: number, roof = 0xb4b6b3) => {
    const r = s(ring);
    b.solid(label).paint(wall, pat, cu, cv).prism(r, 3, top, roof).solid(null);
    // Parapet line.
    if (hi) for (let i = 0; i < r.length; i++) {
      const [p, q] = [r[i]!, r[(i + 1) % r.length]!];
      b.paint(0xd9d6cc).bar([p[0], top + 0.25, p[1]], [q[0], top + 0.25, q[1]], 0.4, 0.5);
    }
  };
  const plant = (x: number, z: number, y: number, w: number, d: number, h = 2.2, yaw = 38) => b.paint(0x9da3a5, METAL, 0.8).at(x - QUAYS.x, y, z - QUAYS.z, yaw, () => b.box(0, 0, 0, w, h, d));
  // Blocks from the LiDAR surface. Brick with shop windows, roofs of pale membrane.
  block([[-49.6, -39.8], [-28.9, -47.6], [19, -62.6], [26, -58], [9, -36], [-25, 5], [-40, -4], [-60, -19], [-56, -21.4], [-43.2, -35]], 15.2, 0xa9634a, SASH, 3.4, 3.6);
  block([[-80.1, 8.5], [-71.8, -2.3], [-67, 1], [-58, -10], [-28, 9], [-38, 24], [-33, 31], [-42.7, 43], [-55.7, 34], [-62.8, 31.3], [-70.6, 30.8], [-79.7, 32.7], [-81.6, 24.8], [-75.7, 17.4], [-78.3, 15.3]], 18, 0xb0694e, SASH, 3.4, 3.8);
  block([[-12, 8], [15, -33], [50, -7], [60, 3], [40, 30], [32, 43]], 20, 0xb98a68, RIBBON, 3.4, 4.2);
  block([[28, -60], [32, -69], [50, -61], [85, -48], [110, -32], [84, 2], [68, -5], [24, -38]], 21, 0x9b5a45, BRICK, 1, 1);
  block([[98, 2], [122, -19], [134, -34], [174, -3.6], [127, 38], [116, 30]], 19.5, 0xa9634a, SASH, 3.6, 3.8);
  block([[49, 64], [73, 81.6], [110.4, 32.5], [152, 69], [130, 88], [102.5, 91], [49, 109.8], [30, 92]], 17, 0xa35c46, SASH, 3.6, 4);
  block([[132.4, 29.8], [146, 20], [163.4, 18.6], [196, 43.8], [216, 36.4], [243.6, 37.2], [241.6, 55.7], [222, 58.6], [211.6, 61.3], [202.7, 66.5], [194.5, 76.9]], 20, 0xa9634a, SASH, 3.2, 3.3);
  for (const [x, z, y, w, d] of [[-10, -25, 15.2, 6, 14], [30, 0, 20, 5, 22], [20, 20, 20, 7, 8], [62, -30, 21, 6, 24], [130, 5, 19.5, 8, 12], [70, 88, 17, 6, 10], [120, 62, 17, 7, 9], [214, 48, 20, 7, 7], [-55, 15, 18, 6, 9]] as const) plant(x, z, y, w, d);
  // Solar panels on the big roofs.
  if (hi) for (const [x, z, y] of [[40, -46, 21.1], [80, -28, 21.1], [130, -8, 19.6]] as const) {
    b.at(x - QUAYS.x, y, z - QUAYS.z, 37, () => {
      for (let i = -3; i < 4; i++) b.paint(0x26334a, PLATES, 1, 1.6).quad([-9, 0.1, i * 3 + 1.1], [9, 0.1, i * 3 + 1.1], [9, 0.8, i * 3 - 1.1], [-9, 0.8, i * 3 - 1.1]);
    });
  }
  // Round-nosed restaurant block at the mouth of the canal, glass below, white band above.
  const nose = s([[49, 109.8], [54.8, 127.2], [46.9, 130.1], [36, 127.5], [29.2, 126.3], [23.6, 122.8], [19.9, 116.8], [19.1, 110.4], [22.2, 102], [30, 92]]);
  b.solid(label).paint(0x5f7d86, GLASS, 2.4, 3.8).prism(nose, 3, 15, WHITE).paint(WHITE).prism(nose.map(([x, z]) => [x * 1.03, (z - 74) * 1.05 + 74]), 14.6, 15.6, 0xc4c6c2).paint(0xa8624a, SASH, 3, 3.4).prism(s([[34, 100], [44, 103], [48, 116], [38, 121], [28, 114]]), 15.6, 18.6, 0xb4b6b3).solid(null);
  // Long canal building: round end and high top floor.
  b.solid(label).paint(0xa35c46, SASH, 3.2, 3.6).prism(s([[102.5, 91], [150, 72], [157.3, 71.5], [163.8, 75.8], [165.8, 81.8], [159.2, 89], [127.5, 101.3], [108, 107.1]]), 3, 20, 0xa7a9a5).solid(null);

  // Water front: glass and balconies under a row of white canopy sails with masts and stays.
  b.at(-20 - QUAYS.x, 0, 82 - QUAYS.z, 38.6, () => {
    // Local x runs along the front, local -z points into the building.
    const L = 65, bays = 8, w = L / bays;
    b.solid(label).paint(0x5f7d86, GLASS, 2.6, 4).box(0, 3, -19, L, 13, 34, 0xc9cbc8).solid(null);
    for (const y of [8.2, 12.4]) b.solid(label).paint(WHITE).box(0, y, 0.5, L, 0.35, 6).solid(null).paint(0xc4ccd0).rail([[-L / 2, y + 0.35, 3.4], [L / 2, y + 0.35, 3.4]], 1.05, 2.2, 0.03);
    for (let i = 0; i < bays; i++) {
      const x = -L / 2 + (i + 0.5) * w;
      b.solid(label).paint(WHITE).light(WARM, 0.7).gable(x, 16.6, -13, w - 0.1, 3.4, 38, 0xf4f4f0, 0, METAL).solid(null);
      // Folded front edge that throws the zigzag shadow.
      b.quad([x - w / 2, 16.2, 6], [x, 19.6, 6], [x, 20.1, 6], [x - w / 2, 16.7, 6]).quad([x, 19.6, 6], [x + w / 2, 16.2, 6], [x + w / 2, 16.7, 6], [x, 20.1, 6]);
      b.lamp(x, 11.6, 3, 5, WARM).lamp(x, 7.4, 3, 5, WARM);
    }
    for (let i = 0; i <= bays; i++) {
      const x = -L / 2 + i * w;
      b.dark();
      mast(b, x, 3.5, 6.6, 23.5, 0.2);
      for (const k of [-1, 1]) if (hi && i + k >= 0 && i + k <= bays) b.line([x, 26.5, 6.6], [x + k * w * 0.5, 20, 6], 0xd0d4d6);
      b.line([x, 26.5, 6.6], [x, 19, -8], 0xd0d4d6);
    }
    // Tables under umbrellas.
    if (hi) for (let i = 0; i < 11; i++) {
      const x = -29 + i * 5.8;
      b.paint([0xb8322a, 0xf0ede2, 0x24496b, 0xe0a030][i % 4]!).cyl(x, 6.2, 10, 1.7, 0.8, 8, 0.05).paint(0x8a8d90).cyl(x, 4.6, 10, 0.05, 2, 4);
    }
  });
  // White lamp masts and flags along the quay.
  for (const [x, z] of along([[-44, 70], [2, 110], [16, 126]], 13)) {
    b.dark();
    lampPost(b, x - QUAYS.x, 4.6, z - QUAYS.z, 8, 0xfff0d8, 0xeef0f0);
  }
  mast(b, -48 - QUAYS.x, 4.6, 74 - QUAYS.z, 19, 0.16);
  b.flag(-47.9 - QUAYS.x, 19.6, 74 - QUAYS.z, 5, 2.6, 60, unionFlag);
  mast(b, -34 - QUAYS.x, 4.6, 86 - QUAYS.z, 15, 0.13);
  b.flag(-33.9 - QUAYS.x, 16, 86 - QUAYS.z, 3.6, 2, 60, (_, v) => (v > 0.5 ? 0x1b2f73 : 0xe8b23a));

  // Figureheads: HMS Marlborough on the south quay, HMS Vernon at the canal.
  for (const [x, z, yaw, coat] of [[-43.1, 206.6, 300, 0x1d3556], [67.4, 139.8, 330, 0xe9e4d6]] as const) {
    b.at(x - QUAYS.x, 4.4, z - QUAYS.z, yaw, () => {
      b.solid('Ship’s figurehead').paint(WHITE, STONE).box(0, 0, 0.6, 2.6, 1, 4).solid(null);
      b.paint(0x202326).loft([[[-0.8, 1, 2.2], [0.8, 1, 2.2], [0.8, 1.9, 2.4], [-0.8, 1.9, 2.4]], [[-0.9, 1, 0.2], [0.9, 1, 0.2], [0.8, 3, 0.4], [-0.8, 3, 0.4]], [[-0.5, 1.5, -0.9], [0.5, 1.5, -0.9], [0.5, 3.1, -0.6], [-0.5, 3.1, -0.6]]].map((r) => r as P3[]), { caps: true });
      b.paint(0xa13a2c).lathe(0, 0, [[0.75, 1.9], [1.05, 2.4], [0.72, 3.0]], hi ? 10 : 5).paint(coat).lathe(0, 0, [[0.72, 3.0], [0.82, 3.7], [0.62, 4.3], [0.24, 4.5]], hi ? 10 : 5);
      b.paint(0xd9a62e).lathe(0, 0, [[0.84, 3.6], [0.86, 3.75]], hi ? 10 : 5).paint(0xf0e4d4).ball(0, 4.95, -0.08, 0.42, 9).paint(0x1c1a19).ball(0, 5.08, 0.16, 0.5, 9);
      b.solid('Ship’s figurehead').block([[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], 1, 5.5).solid(null);
    });
  }
  if (hi) figure(b, -50.6 - QUAYS.x, 5, 77.4 - QUAYS.z, 200, 2.3);
}

const VULCAN = { x: 99.8, z: 234.4 };
function vulcan(b: Kit): void {
  const label = 'The Vulcan Building';
  const wall = 0xa78d68;
  b.at(0, 0, 0, -20.2, () => {
    b.solid(label).dark();
    b.paint(wall, SASH, 3.3, 3.5).box(0, 2.8, 0, 15.4, 11.2, 76).gable(0, 14, 0, 15.4, 4.4, 75, SLATE, 0.5);
    for (const z of [30.3, -30.3]) {
      b.paint(wall, SASH, 3.3, 3.5).box(-22.6, 2.8, z, 32.4, 11.2, 15.4);
      b.at(-22.8, 14, z, 90, () => b.gable(0, 0, 0, 15.4, 4.4, 32.4, SLATE, 0.5));
    }
    // Pedimented centre with a clock on all sides and a white cupola.
    b.paint(wall, SASH, 3.2, 3.5).box(0, 2.8, 0, 18.4, 12, 15).at(0, 14.8, 0, 90, () => b.gable(0, 0, 0, 15, 3.8, 18.4, SLATE, 0.5));
    b.light(WARM, 1.4).paint(PORTLAND, STONE).box(0, 16, 0, 4.8, 5.6, 4.8);
    for (let i = 0; i < 4; i++) b.at(0, 19.7, 0, i * 90, () => b.paint(0xdedbd0, 7).quad([-1.5, -1.5, 2.46], [1.5, -1.5, 2.46], [1.5, 1.5, 2.46], [-1.5, 1.5, 2.46], [-1, -1, 1, 1]));
    b.paint(WHITE).cyl(0, 21.6, 0, 2.7, 0.4, 8);
    for (const [x, z] of Kit.ring(0, 0, 1.9, 8)) b.cyl(x, 22, z, 0.2, 3.4, 5);
    b.cyl(0, 25.4, 0, 2.4, 0.4, 8).paint(0x7fa394).dome(0, 25.8, 0, 2.1, 2.2, 10, 4).paint(0xd9a62e).cyl(0, 28, 0, 0.06, 3.4, 4).ball(0, 29.4, 0, 0.3, 6);
    b.solid(null).lamp(0, 23.6, 0, 7, WARM);
  });
}

/** Floating pontoons and yachts. */
function marina(b: Kit): void {
  const walks: [P2, P2][] = [[[-92, 100], [-46, 204]], [[-60, 118], [-8, 96]], [[-70, 142], [2, 112]], [[-58, 168], [12, 138]]];
  for (const [p, q] of walks) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const yaw = (Math.atan2(q[0] - p[0], -(q[1] - p[1])) * 180) / Math.PI;
    b.at((p[0] + q[0]) / 2 + 40, 0, (p[1] + q[1]) / 2 - 140, yaw, () => {
      b.solid('Marina pontoon').paint(0x9a8f7c).box(0, -0.4, 0, 2.4, 0.9, len).solid(null);
      if (p[0] < -90) return;
      const n = Math.floor(len / 7.6);
      for (let i = 0; i < n; i++) {
        const z = -len / 2 + 5 + i * 7.6;
        const size = 9.5 + ((i * 37) % 5);
        yacht(b, size * 0.5 + 1.8, z, i % 2 ? 90 : -90, size, [WHITE, 0x22345c, WHITE, 0xe9e2cf][i % 4]);
        if (i % 3 !== 1) yacht(b, -size * 0.45 - 1.8, z, i % 3 ? 90 : -90, size * 0.9, [0xf6f6f2, WHITE, 0x7a2230][i % 3]);
      }
    });
  }
}

export const models: Model[] = [
  { id: 'spinnaker-tower', ...TOWER, size: 90, build: spinnaker },
  { id: 'lipstick', ...LIPSTICK, size: 60, build: lipstick },
  { id: 'gunwharf-quays', ...QUAYS, size: 150, build: quays },
  { id: 'vulcan-building', ...VULCAN, size: 50, build: vulcan },
  { id: 'gunwharf-marina', x: -40, z: 140, size: 60, floats: true, build: marina },
];
