/**
 * The front of the old police station on Highland Road, Eastney: 259 Highland Road, built in 1932, red brick with a stone
 * porch in the middle. The building itself comes from the map data and is flats now. This part stands before its door: the
 * porch with columns and a clock, two brick planters, a step and a blue lamp. In the game the police are still there.
 *
 * Frame: z = 0 is the wall with the door, -z points to the street, +x to the right for somebody who comes out.
 */
import { BRICK, CLOCK, GLASS, PLAIN, STONE, type Kit, type Model } from '../kit';
import { DEEP, PLANTER, STATION } from '../police-place';

const STONE_COLOUR = 0xd6ccb4;
const BAND = 0xe2d9c4;
const RED = 0x8f4a38;
const IRON = 0x20252a;
/** Of the two flanks of the porch: from the opening to the outer edge, metres from the middle. */
const INNER = 1.75, OUTER = 4.1;
/** Under the beam with the name. It hides a balcony of the flats, which the map data has right above the door. */
const CEILING = 2.24;

export const models: Model[] = [
  {
    id: 'police-station', x: STATION.x, z: STATION.z, size: 6,
    build: (b) => void b.solid('Police station').at(0, STATION.ground, 0, (STATION.yaw * 180) / Math.PI, () => porch(b)).solid(null),
  },
];

function porch(b: Kit): void {
  const flank = (OUTER + INNER) / 2, wide = OUTER - INNER;
  // It reaches into the wall, so no gap shows on the uneven ground or behind it.
  const box = (x: number, y: number, w: number, h: number, deep = DEEP, back = 0.3) => b.box(x, y, (back - deep) / 2, w, h, deep + back);
  /** The same with its lower side, for a part that people see from below. */
  const slab = (w: number, y: number, h: number, deep: number) => {
    box(0, y, w, h, deep);
    b.cap([[-w / 2, 0], [w / 2, 0], [w / 2, -deep], [-w / 2, -deep]], y, true);
  };
  b.paint(STONE_COLOUR, STONE, 1.05, 0.42).light(0xffd9a0, 0.5, 0, 3, 0.15);
  for (const s of [-1, 1]) box(s * flank, -0.4, wide, CEILING + 0.4);
  // The board with the name lies on this beam. passport-things.ts draws it, because a kit has no letters.
  b.paint(STONE_COLOUR).light(0xffd9a0, 0.34);
  slab(OUTER * 2, CEILING, 3.35 - CEILING, DEEP);
  b.paint(BAND);
  slab(OUTER * 2 + 0.3, 3.35, 0.2, DEEP + 0.15);

  entrance(b);

  // Upper floor: two columns before a window.
  b.light(0xffd9a0, 0.2).paint(STONE_COLOUR, STONE, 1.05, 0.42);
  for (const s of [-1, 1]) box(s * flank, 3.55, wide, 1.95, DEEP - 0.08);
  slab(OUTER * 2, 5.4, 0.5, DEEP - 0.02);
  b.paint(BAND);
  slab(OUTER * 2 + 0.35, 5.9, 0.18, DEEP + 0.17);
  b.paint(STONE_COLOUR);
  box(0, 6.08, OUTER * 2 - 0.2, 0.42, DEEP - 0.12, 0.8);
  b.paint(0x2c3238, PLAIN).box(0, 3.55, -0.62, INNER * 2, 1.9, 0.1).paint(0xdfe4e6, GLASS, 0.82, 0.86).quad([1.45, 3.75, -0.69], [-1.45, 3.75, -0.69], [-1.45, 5.3, -0.69], [1.45, 5.3, -0.69]);
  b.paint(BAND);
  for (const s of [-1, 1]) {
    b.cyl(s * 0.72, 3.67, -1.1, 0.17, 1.6, b.hi ? 14 : 6, 0.145);
    if (b.hi) b.box(s * 0.72, 3.55, -1.1, 0.42, 0.12, 0.42).box(s * 0.72, 5.27, -1.1, 0.42, 0.13, 0.42);
  }

  // The clock hangs out over the street and has a face on both sides.
  b.paint(0x23272b).bar([0, 5.6, -DEEP], [0, 5.6, -DEEP - 0.75], 0.07).box(0, 5.2, -DEEP - 0.75, 0.26, 0.8, 0.8);
  b.light(0xfff0cc, 0.8);
  for (const s of [-90, 90]) b.at(0, 5.6, -DEEP - 0.75, s, () => b.paint(0xf6f2e6, CLOCK).quad([0.33, -0.33, -0.145], [-0.33, -0.33, -0.145], [-0.33, 0.33, -0.145], [0.33, 0.33, -0.145], [-1, -1, 1, 1]));
  b.dark();

  // Step and planters. The gull likes the corner of the left one.
  b.light(0xffd9a0, 0.3).paint(0xb9b2a2, STONE, 1.2, 0.6).box(0, -0.4, -DEEP - 0.35, 4.2, 0.52, 1.1);
  for (const s of [-1, 1]) {
    const x = s * (PLANTER.x + PLANTER.wide / 2);
    b.paint(RED, BRICK, 0.225, 0.075).box(x, -0.4, -DEEP - PLANTER.deep / 2, PLANTER.wide, PLANTER.high + 0.32, PLANTER.deep, 0x4a3b2c);
    b.paint(BAND);
    const edge = 0.17, mid = -DEEP - PLANTER.deep / 2, top = PLANTER.high - 0.08;
    for (const e of [-1, 1]) {
      b.box(x, top, mid + e * (PLANTER.deep / 2 - edge / 2), PLANTER.wide + 0.08, 0.08, edge + 0.04);
      b.box(x + e * (PLANTER.wide / 2 - edge / 2), top, mid, edge + 0.04, 0.08, PLANTER.deep + 0.08);
    }
    if (b.hi) {
      b.solid(null);
      for (let i = 0; i < 7; i++) b.paint([0x3f5a2c, 0x4d6b33, 0x59763c][i % 3]!).ball(x + s * 0.12 + ((i * 0.37) % 1 - 0.5) * (PLANTER.wide - 0.95), top + 0.1 + (i % 2) * 0.06, mid + ((i * 0.61) % 1 - 0.5) * 0.4, 0.2 + (i % 3) * 0.035, 8);
      b.solid('Police station');
    }
  }

  // The blue lamp of a police station, on a bracket at the right side of the door.
  b.solid(null).at(LAMP.x, LAMP.y, -DEEP, 0, () => {
    const z = -0.4, low = 0.085, high = 0.125, n = b.hi ? 8 : 5;
    b.paint(IRON).bar([0, 0.42, 0.02], [0, 0.42, z], 0.035).bar([0, 0.12, 0.02], [0, 0.42, -0.24], 0.022).box(0, 0.05, -0.012, 0.09, 0.46, 0.03);
    b.cyl(0, 0.17, z, high + 0.03, 0.03, n).cyl(0, 0.2, z, high + 0.02, 0.13, n, 0.035).cyl(0, 0.33, z, 0.022, 0.09, 6).cyl(0, -0.17, z, low + 0.012, 0.03, n).cyl(0, -0.2, z, 0.03, 0.03, 6);
    if (b.hi) for (let i = 0; i < 4; i++) {
      const c = Math.cos((i / 4) * Math.PI * 2 + 0.39), s = Math.sin((i / 4) * Math.PI * 2 + 0.39);
      b.bar([c * (low + 0.004), -0.15, z + s * (low + 0.004)], [c * (high + 0.004), 0.18, z + s * (high + 0.004)], 0.014);
    }
    b.light(0x1650ff, 2.1).paint(0x2459cc).cyl(0, -0.15, z, low, 0.32, b.hi ? 16 : 5, high).dark();
    b.lamp(0, 0.03, z, 0.62, 0x2f6bff);
  }).solid('Police station');
}

/** Inside the porch: a floor of stone, the double door with glass above it, and a warm lamp under the ceiling. */
function entrance(b: Kit): void {
  const back = -0.16, half = 0.92, head = 1.98;
  b.light(0xffd9a0, 0.75).paint(0xb9b2a2, STONE, 0.7, 0.7).box(0, -0.4, -DEEP / 2 + 0.1, INNER * 2, 0.52, DEEP + 0.2);
  b.paint(0xe6dfce).box(0, 0.1, back / 2 + 0.05, INNER * 2, CEILING, -back + 0.1);
  const z = back - 0.05;
  b.paint(0xf1ede2);
  for (const s of [-1, 1]) b.box(s * (half + 0.07), 0.12, back - 0.04, 0.14, CEILING - 0.14, 0.14);
  b.box(0, head, back - 0.04, half * 2, 0.08, 0.12);
  b.paint(0x1f3a5c).box(0, 0.12, z + 0.02, half * 2, head - 0.12, 0.08);
  const front = z - 0.025;
  for (const s of [-1, 1]) {
    const x = s * half * 0.5;
    const pane = (y0: number, y1: number, w: number, at = front) => b.quad([x + w, y0, at], [x - w, y0, at], [x - w, y1, at], [x + w, y1, at]);
    b.light(0xffd9a0, 0.75).paint(0x16293f);
    pane(0.3, 0.92, 0.3);
    b.light(0xffd694, 1.5).paint(0x9fb4bd);
    pane(1.06, 1.82, 0.3);
    pane(head + 0.09, CEILING - 0.02, half * 0.48, back - 0.05);
    b.light(0xffd9a0, 0.75).paint(0xc9a24a).box(s * 0.09, 0.86, front - 0.02, 0.03, 0.34, 0.05);
  }
  b.paint(0x1f3a5c).box(0, 0.12, front, 0.03, head - 0.12, 0.03);
  b.light(0xfff0d0, 2).paint(0xfff6e2).box(0, CEILING - 0.07, -0.85, 0.34, 0.09, 0.34).lamp(0, CEILING - 0.1, -0.85, 0.6, 0xffdfa8);
}

const LAMP = { x: 2.45, y: 1.78 } as const;
