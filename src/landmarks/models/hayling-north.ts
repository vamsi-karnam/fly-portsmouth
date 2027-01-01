/** North end of Hayling Island: the bridges at Langstone, the black mill, the halt on the old railway and St Peter's Church. */
import { BRICK, Kit, STONE, TILES, type Model, type P2, type P3, mix } from '../kit';
import { place, STOPS } from '../hayling-places';
import { boarded, broachSpire, brokenWall, headstones, lancet, stationSign, TARRED, WEED } from '../hayling-parts';
import { arch, WHITE } from '../parts';
import { BATH, FLINT, pane, stack } from '../town-parts';

// ---------------------------------------------------------------- Langstone: the road bridge and the feet of the railway bridge
const LANGSTONE = { x: 8930, z: -4310 };

/**
 * The world draws the deck, the parapets and a few columns. This adds the rows of columns that carry the 29 spans:
 * https://oldhampshiremapped.org.uk/hantsgaz/hantsgaz/s0003805.htm . Axis: OpenStreetMap way 11008397. Shape of a row: modelled.
 */
const AXIS: readonly P2[] = [[9085.4, -4226.7], [9071.3, -4263.7], [9024.2, -4388], [8997.3, -4458.6], [8982.2, -4497.9]];
const SPANS = 29;
/** Height of the road at both ends in the game, and how far the deck reaches down. */
const ROAD: readonly [south: number, north: number, depth: number] = [4.3, 4.9, 0.93];

function roadBridge(b: Kit): void {
  const total = AXIS.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - AXIS[i]![0], p[1] - AXIS[i]![1]), 0);
  let at = 0, k = 1;
  for (let i = 0; i + 1 < AXIS.length; i++) {
    const [p, q] = [AXIS[i]!, AXIS[i + 1]!], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const yaw = (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI;
    for (; k < SPANS && (k * total) / SPANS <= at + l; k++) {
      const t = ((k * total) / SPANS - at) / l, y = mix(ROAD[0], ROAD[1], k / SPANS) - ROAD[2];
      b.at(mix(p[0], q[0], t) - LANGSTONE.x, 0, mix(p[1], q[1], t) - LANGSTONE.z, yaw, () => {
        b.solid('Langstone Bridge').paint(0xa9a497).box(0, y - 0.62, 0, 12.6, 0.62, 0.8);
        for (const s of [-4.8, -1.6, 1.6, 4.8]) b.paint(0x9c978a).box(s, 0.9, 0, 0.55, y - 1.5, 0.55, null).paint(WEED).box(s, -3.2, 0, 0.6, 4.1, 0.6, null);
        b.solid(null);
      });
    }
    at += l;
  }
}

/**
 * Concrete feet of the railway bridge of 1867, closed in 1963: middle, length and direction of each one from OpenStreetMap
 * (ways near 591541252), moved 2 m to where the LiDAR survey shows them. Tops: LiDAR, most of them 0.9 to 1.8 m above datum, so high tide covers them.
 */
const FEET: readonly (readonly [x: number, z: number, l?: number, angle?: number])[] = [
  [8834.6, -4428.8], [8834.6, -4422.7], [8834.4, -4416.5], [8834.1, -4410.6], [8833.7, -4404.5], [8833.8, -4398.3], [8833.8, -4386.2], [8833.3, -4380.2],
  [8833.3, -4373.9], [8833.1, -4367.8], [8832.8, -4361.7], [8832.7, -4355.3], [8832.4, -4349.4], [8832.5, -4343.3], [8832.4, -4337.4, 3.8], [8831.8, -4331.2],
  [8831.9, -4325], [8831.6, -4318.8], [8831.7, -4312.8], [8831.4, -4306.5], [8831.2, -4300.4], [8833.6, -4293.8], [8831.9, -4288, 8.6], [8830.7, -4282.3],
  [8829.8, -4259.5], [8829.6, -4253.5], [8829.5, -4247.4], [8829.6, -4241.3], [8829.3, -4235.8], [8828.8, -4230], [8828.6, -4224.1, 4.9], [8828.2, -4218.6, 4.9],
  [8827.9, -4212.7, 4.9], [8827.3, -4206.4, 4.9], [8826.2, -4200.4, 5.4, 4.7], [8825.9, -4194.3, 6.3, 2.6], [8825.4, -4188.3, 4.8], [8824.1, -4182.2, 6.3, 3],
  [8823.3, -4176.3, 6.3, 3], [8822, -4170.3, 5.5, 4.3], [8820.9, -4164.5, 5.5, 7.6], [8820, -4158.4, 5.5, 7.6], [8817.5, -4146.6, 6.7, 9.1], [8815.9, -4140.9, 6.7, 9.8],
  [8814.4, -4134.9, 6.7, 9.8], [8813.2, -4128.7, 6.7, 9.8], [8813.8, -4122.4, 2.3, 20],
];
const SURVEY = { x: 2.1, z: -2.2 };

function railwayFeet(b: Kit): void {
  const label = 'Feet of the old railway bridge';
  FEET.forEach(([x, z, l = 6.3, angle = z < -4300 ? 1.5 : -2], i) => {
    b.at(x + SURVEY.x - LANGSTONE.x, 0, z + SURVEY.z - LANGSTONE.z, angle, () => {
      // Each top has its own wear, always the same one.
      const wear = (k: number): number => 1.15 + (((i * 7 + k * 5) % 11) / 10) * 0.6;
      brokenWall(b, [-l / 2, 0], [l / 2, 0], -3, [wear(0), wear(1), wear(1) - 0.08, wear(2)], 1.5, label);
      if (!b.hi || i % 3) return;
      b.paint(0x38312a);
      for (const s of [-0.3, 0.28]) b.cyl(s * l, 0.5, 0.2, 0.17, 1.3 + ((i * 3) % 5) * 0.16, 6, 0.13);
    });
  });
  // Two taller piers stand at the opening, with the round steel base of the swing span between them.
  for (const [z, top] of [[-4276.9, 4.1], [-4263.8, 4.4]] as const) {
    b.at(8832.2 - LANGSTONE.x, 0, z - LANGSTONE.z, 0, () => brokenWall(b, [-3.9, 0], [3.9, 0], -3.5, [1.7, 1.6, top - 0.2, top, 1.8, 1.5], 1.7, label));
  }
  const [cx, cz] = [8832.4 - LANGSTONE.x, -4270.4 - LANGSTONE.z];
  b.solid(label).paint(0x59402f).cyl(cx, -3.5, cz, 2.6, 4.6, b.hi ? 14 : 8, 2.6, 0x6a4a35).solid(null);
  if (b.hi) b.paint(0x4c372a).cyl(cx, 1.1, cz, 0.7, 0.5, 10).lathe(cx, cz, [[2.72, 0.7], [2.72, 1.14]], 14);
}

/** Semaphore signal of the old line. Place: OpenStreetMap node 4346979007. Height, arm and ladder are modelled on signals of that time. */
function signal(b: Kit): void {
  const stop = place(STOPS, 'signal');
  b.at(stop.x - LANGSTONE.x, 4.42, stop.z - LANGSTONE.z, 0, () => {
    b.solid('Old railway signal').paint(WHITE).cyl(0, 1.2, 0, 0.17, 5.9, b.hi ? 8 : 4, 0.11).paint(TARRED).cyl(0, -0.4, 0, 0.2, 1.6, b.hi ? 8 : 4, 0.18).solid(null);
    b.paint(TARRED).cyl(0, 7.1, 0, 0.15, 0.1, 6).cyl(0, 7.2, 0, 0.05, 0.55, 6, 0.01);
    // The arm stands level: stop. Drivers who come off the bridge see the red side, with the arm to their left as on every British line.
    const arm = (face: number, hex: number, band: number): void => {
      const s = face < 0 ? 1 : -1;
      const plate = (x0: number, x1: number): void => void b.quad([(s > 0 ? x1 : x0), 6.35, face], [(s > 0 ? x0 : x1), 6.35, face], [(s > 0 ? x0 : x1), 6.63, face], [(s > 0 ? x1 : x0), 6.63, face]);
      b.paint(hex);
      plate(1.08, 1.45);
      plate(-0.12, 0.9);
      b.paint(band);
      plate(0.9, 1.08);
    };
    arm(-0.2, 0xb8252b, 0xf3f1ea);
    arm(-0.17, 0xeceae2, 0x25272a);
    if (!b.hi) return;
    b.paint(0x2c2f31).box(-0.24, 6.3, -0.15, 0.3, 0.38, 0.05).paint(0x7a1d22).box(-0.24, 6.36, -0.18, 0.18, 0.2, 0.03);
    b.paint(TARRED).box(0, 5.5, -0.22, 0.24, 0.34, 0.24).bar([0.12, 1, 0.14], [0.12, 6.4, 0.14], 0.03);
    b.paint(0x54585a);
    for (const s of [-0.16, 0.16]) b.bar([s, 0, 0.75], [s, 6.1, 0.24], 0.04);
    for (let i = 1; i < 19; i++) b.bar([-0.16, i * 0.31, mix(0.75, 0.24, (i * 0.31) / 6.1)], [0.16, i * 0.31, mix(0.75, 0.24, (i * 0.31) / 6.1)], 0.03);
  });
}

function langstone(b: Kit): void {
  roadBridge(b);
  railwayFeet(b);
  signal(b);
}

// ---------------------------------------------------------------- Langstone mill
/**
 * Black round tower mill of four floors without sails, a mill house with a half-hipped clay roof, and a boarded store on brick
 * piers over the tide: conservation area appraisal of Havant Borough Council, https://www.havant.gov.uk/media/7546/download .
 * Outline: OpenStreetMap way 92959603. Heights: LiDAR surface model. Windows are modelled.
 */
const MILL = { x: 9001, z: -4941 };

function mill(b: Kit): void {
  const label = 'Langstone Mill', brickwork = 0xd9d2c4, tile = 0x754838;
  b.solid(label);
  // Mill house. The long roof runs a little north of east.
  b.at(-6, 0, 0.6, 76, () => {
    b.paint(0x8d5a46, BRICK, 0.5).box(0, 0, 0, 7.4, 3.1, 11.4, null).paint(brickwork, BRICK, 0.5).box(0, 3.1, 0, 7.4, 2.4, 11.4, null);
    b.paint(brickwork, BRICK, 0.5).hip(0, 5.5, 0, 7.4, 2.9, 11.4, tile, 0.35);
    for (const s of [-1, 1]) for (const d of [-3.9, -1.2, 1.5, 4.1]) pane(b, s * 3.7, 3.6, d, s * 90, 1.1, 1.3, [3, 2], WHITE);
    pane(b, 0, 3.6, 5.7, 180, 1.3, 1.3, [3, 2], WHITE);
  });
  // Low wing between the house and the tower.
  b.at(3.6, 0, -1.2, 76, () => {
    b.paint(0x8d5a46, BRICK, 0.5).box(0, 0.4, 0, 7, 5, 9.6, null).hip(0, 5.4, 0, 7, 1.5, 9.6, tile, 0.3);
    for (const d of [-2.8, 0, 2.8]) pane(b, 3.5, 3.7, d, 90, 1.5, 1.2, [3, 2], WHITE);
    arch(b, -3.5, 2.9, 1.5, 270, 1.1, 2.1, 0x2f4a44, { rim: [0.14, WHITE] });
  });
  b.paint(0x8d5a46, BRICK, 0.5);
  stack(b, -8.4, 7, 1.2, 0.9, 0.9, 2.4);
  stack(b, 1.2, 5.8, -1.6, 0.8, 0.8, 2.2);
  // Store of black boards, one floor up, above the tide.
  b.at(-3.6, 0, 5.3, 2, () => {
    boarded(b, 0x2b2c2c).box(0, 2.8, 0, 4.4, 2.1, 5.6, null).gable(0, 4.9, 0, 4.4, 1.3, 5.6, tile, 0.3);
    b.paint(0x7d5544, BRICK, 0.5);
    for (const s of [-1.8, 1.8]) for (const d of [-0.6, 2.4]) b.box(s, -1.2, d, 0.7, 4, 0.7);
    pane(b, 0, 3.3, 2.8, 180, 1.4, 1.1, [3, 2], WHITE);
    for (const s of [-1, 1]) pane(b, s * 2.2, 3.4, 0.6, s * 90, 1, 1, [2, 2], WHITE);
  });
  // Tower.
  const [tx, tz] = [9.2, -5.2], n = b.hi ? 20 : 10;
  b.paint(TARRED, BRICK, 0.5).cyl(tx, 2.2, tz, 3.05, 7.7, n, 2.35, null).solid(null);
  b.paint(0xe2dfd5).cyl(tx, 9.85, tz, 2.5, 0.2, n, 2.5, null);
  b.solid(label).paint(0x34383a).dome(tx, 10.05, tz, 2.45, 1.45, n, b.hi ? 5 : 3).solid(null).paint(WHITE).cyl(tx, 11.45, tz, 0.16, 0.5, 6, 0.05);
  // One window on each floor for each side, and each floor a little narrower.
  for (const [i, y] of [3.1, 4.95, 6.75, 8.4].entries()) {
    const r = mix(3.05, 2.35, (y + 0.5 - 2.2) / 7.7) - 0.02;
    for (const yaw of i ? [25, 115, 205, 295] : [115, 295]) {
      const a = (yaw * Math.PI) / 180;
      pane(b, tx + Math.sin(a) * r, y, tz - Math.cos(a) * r, yaw, 0.8, 1, [2, 2], WHITE, 0.5);
    }
  }
}

// ---------------------------------------------------------------- North Hayling halt
/** Sign for the small station that stood here until 1963. Nothing of it is left, so the sign and its colours are modelled. */
const HALT = place(STOPS, 'halt');

// ---------------------------------------------------------------- St Peter's, Northney
/**
 * About 1140: https://hayling.co.uk/?p=4653 . Flint walls, steep tiled roofs, timber porches, and a turret with shingled sides
 * and spire over the east bay of the nave: list entry text, https://www.thewrennreport.co.uk/building/E60000248-25c6007a-e358-4231-8dab-b658110d1db6/church-of-st-peter .
 * Outline: OpenStreetMap way 866713541. Roof heights: LiDAR surface model. Windows after photographs.
 */
const PETER = { x: 10083, z: -3202 };

function stPeters(b: Kit): void {
  const label = 'St Peter’s Church', tile = 0x7d5140, old = 0x6b6155, render = 0xcfc7b4, g = 4.6, ridgeZ = -0.5;
  const dz = (z: number): number => z + 3202, dx = (x: number): number => x - 10083;
  b.solid(label);
  // Nave: the south roof comes down much lower than the north one.
  const [w, e] = [dx(10074.2), dx(10091.5)], [n, s] = [dz(-3206.8), dz(-3195.2)];
  b.paint(FLINT, STONE, 0.7).box((w + e) / 2, 3.6, (n + s) / 2, e - w, 3.9, s - n, null);
  for (const [x, yaw] of [[w, 270], [e, 90]] as const) {
    const wall: P3[] = [[x, 7.5, s], [x, 7.5, n], [x, 8.9, n], [x, 13.1, ridgeZ]];
    if (yaw === 90) b.tri(wall[0]!, wall[1]!, wall[3]!).tri(wall[1]!, wall[2]!, wall[3]!);
    else b.tri(wall[1]!, wall[0]!, wall[3]!).tri(wall[2]!, wall[1]!, wall[3]!);
  }
  b.wall([e, n], [w, n], 7.5, 8.9);
  b.paint(old, TILES);
  b.quad([w - 0.3, 7.2, s + 0.35], [e + 0.3, 7.2, s + 0.35], [e + 0.3, 13.2, ridgeZ], [w - 0.3, 13.2, ridgeZ]);
  b.quad([e + 0.3, 8.6, n - 0.3], [w - 0.3, 8.6, n - 0.3], [w - 0.3, 13.2, ridgeZ], [e + 0.3, 13.2, ridgeZ]);
  for (const [f, t] of [[0.72, 9.4], [0.4, 11.4], [0.08, 13.2]] as const) b.block([[w, mix(ridgeZ, s, f)], [e, mix(ridgeZ, s, f)], [e, mix(ridgeZ, n, f)], [w, mix(ridgeZ, n, f)]], 7, t);
  // Chancel, lower, to the east.
  b.at(dx(10094), 0, dz(-3202.4), 0, () => {
    b.paint(render, STONE, 0.9).box(0, 3.6, 0, 6, 3.8, 5.5, null);
    b.at(0, 0, 0, 90, () => b.paint(render, STONE, 0.9).gable(0, 7.4, 0, 5.5, 3.5, 6, tile, 0.3));
    for (const [i, h] of [2.5, 3.1, 2.5].entries()) lancet(b, 3, g + 1, -1.3 + i * 1.3, 90, 0.55, h);
    for (const q of [-1, 1]) lancet(b, 0.5, g + 1, q * 2.75, q > 0 ? 180 : 0, 0.5, 1.7);
  });
  // North chapel with a tall gable: pale plaster below, hung tiles above.
  b.at(dx(10087.4), 0, dz(-3207), 0, () => {
    b.paint(render).box(0, 3.5, 0, 6.3, 5, 6.6, null).paint(0x6f5345, TILES, 0.5, 0.3).gable(0, 8.5, 0.4, 6.3, 4.1, 7.4, tile, 0.35);
    lancet(b, 0, g + 1.1, -3.3, 0, 0.6, 2);
    lancet(b, 3.15, g + 1.2, -0.8, 90, 0.55, 1.8);
  });
  // Timber porches, north and south.
  for (const [x, z, yaw] of [[10082, -3207.6, 0], [10081.6, -3194.4, 180]] as const) {
    b.at(dx(x), 0, dz(z), yaw, () => {
      b.paint(0x8a8577, STONE, 0.6);
      for (const q of [-1.4, 1.4]) b.box(q, g - 0.7, 0, 0.3, 1.5, 2.9);
      b.paint(0x54402f);
      for (const q of [-1.4, 1.4]) for (const d of [-1.3, 0, 1.3]) b.box(q, g + 0.7, d, 0.18, 1.3, 0.18);
      b.paint(0x54402f).gable(0, g + 1.95, 0, 3.1, 1.75, 2.9, tile, 0.3);
      arch(b, 0, g, 1.38, 0, 1.3, 2.3, 0x3a2b20, { rim: [0.2, BATH] });
      if (b.hi) b.paint(0x54402f).bar([-1.5, g + 2.05, -1.5], [1.5, g + 2.05, -1.5], 0.2);
    });
  }
  // Windows of the nave and steps of stone at its west end.
  for (const x of [10076.7, 10077.4, 10086.1, 10086.8]) lancet(b, dx(x), g + 0.9, s, 180, 0.42, 1.6);
  lancet(b, dx(10078), g + 1.5, n, 0, 0.5, 1.9);
  // Round hall of flint at the west end, newer than the church.
  const [hx, hz] = [dx(10070.2), dz(-3200.5)], sides = b.hi ? 20 : 10;
  b.paint(FLINT, STONE, 0.7).cyl(hx, 3.7, hz, 6.05, 3.1, sides, 6.05, null).paint(old, TILES).cyl(hx, 6.65, hz, 6.5, 3.05, sides, 0.7);
  for (const yaw of [195, 240, 285, 330]) {
    const a = (yaw * Math.PI) / 180;
    pane(b, hx + Math.sin(a) * 6.04, g + 0.75, hz - Math.cos(a) * 6.04, yaw, 1.5, 1.2, [3, 1], WHITE);
  }
  // Bell turret: shingled sides with louvres, then the spire.
  const [tx, tz] = [dx(10088.6), ridgeZ];
  b.paint(0x6a655a, TILES, 0.45, 0.3).box(tx, 11.6, tz, 2.7, 3, 2.7, null).solid(null);
  if (b.hi) {
    for (let i = 0; i < 4; i++) {
      b.at(tx, 13.35, tz, i * 90, () => {
        b.paint(0x2a2825).quad([0.85, 0, -1.37], [-0.85, 0, -1.37], [-0.85, 1, -1.37], [0.85, 1, -1.37]).paint(0x75705f);
        for (let k = 0; k < 4; k++) b.box(0, 0.08 + k * 0.25, -1.4, 1.7, 0.07, 0.08);
      });
    }
  }
  broachSpire(b, tx, 14.55, tz, 1.62, 3.9, 0x6b6a5b, label);
  headstones(b, [[-16, 12], [-13.4, 13], [-9, 11.6], [-6.2, 13.4], [-3, 11], [2.4, 11.8], [4.9, 13.6], [7.4, 11.4], [10, 12.6], [-19, 15.4], [-11, 16], [-1, 15.8], [6, 16.4]], () => 4.75);
}

/**
 * The yew north-west of the church: hollow, 4.93 m round, its middle trunk sawn off high up and big limbs beside it:
 * https://www.ancient-yew.org/userfiles/file/North%20Hayling%202019.pdf . Crown of 10 m and height of 12.5 m: LiDAR. The limbs are modelled.
 */
function yew(b: Kit): void {
  const ground = 4.05;
  b.at(0, ground, 0, 0, () => {
    const bark = 0x5d4536;
    b.solid('Old yew').paint(bark).cyl(0, -0.4, 0, 0.95, 3.4, b.hi ? 9 : 5, 0.72, null).solid(null);
    if (b.hi) b.paint(0x17120f).quad([0.28, 0, -0.93], [-0.22, 0, -0.93], [-0.1, 1.5, -0.84], [0.14, 1.5, -0.84]);
    const limbs: readonly (readonly [number, number, number])[] = [[1.5, 6.8, 0.7], [-1.6, 7.4, 0.3], [0.3, 6.4, -1.7], [-0.4, 7, 1.7]];
    b.paint(bark).cyl(0, 2.8, 0, 0.55, 2.6, b.hi ? 7 : 4, 0.45);
    for (const [x, y, z] of limbs) b.tube([[x * 0.2, 2.1, z * 0.2], [x * 0.8, 4.2, z * 0.8], [x * 1.1, y, z * 1.1]], (t) => mix(0.42, 0.16, t), b.hi ? 6 : 3);
    // Dark clumps, wide at the bottom, with sprays of needles that break the outline.
    const greens = [0x4d6c3c, 0x42603a, 0x587844, 0x486639];
    const clumps = b.hi ? 64 : 15;
    for (let i = 0; i < clumps; i++) {
      const t = (i + 0.5) / clumps, a = i * 2.39996, y = 2.5 + t * 8.2;
      const reach = (b.hi ? 3.9 : 3.3) * Math.sqrt(Math.max(0.03, 1 - Math.pow((t - 0.22) / 0.82, 2))) * (0.82 + ((i * 7) % 5) * 0.07);
      const r = (b.hi ? 1.05 : 1.9) * (1 - t * 0.3) + ((i * 3) % 4) * 0.12;
      b.paint(greens[i % 4]!);
      tuft(b, Math.sin(a) * reach, y + 0.7, Math.cos(a) * reach, r, i);
    }
    b.block(Kit.ring(0, 0, 3.8, 8), 2.6, 8, 'Old yew');
    b.block(Kit.ring(0, 0, 2.2, 8), 8, 11.3, 'Old yew');
  });
}

/** Rough ball of needles: eight sides, every corner pushed in or out. */
function tuft(b: Kit, x: number, y: number, z: number, r: number, seed: number): void {
  const n = b.hi ? 7 : 5, rough = (i: number, k: number): number => 0.78 + ((((i % n) * 13 + k * 29 + seed * 17) % 10) / 10) * 0.42;
  const ring = (k: number, radius: number, up: number): P3[] => Array.from({ length: n }, (_, i) => {
    const a = -((i + k * 0.5) / n) * Math.PI * 2, q = r * radius * rough(i, k);
    return [x + Math.sin(a) * q, y + r * up * (0.9 + rough(i, k + 3) * 0.1), z - Math.cos(a) * q];
  });
  b.loft([ring(0, 0.12, -0.75), ring(1, 0.9, -0.4), ring(2, 1, 0.15), ring(3, 0.62, 0.68), ring(4, 0.08, 0.92)], { smooth: true });
  if (!b.hi) return;
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996 + seed, up = ((i * 7) % 16) / 10 - 0.6, out = Math.sqrt(Math.max(0.1, 1 - up * up * 0.7));
    const at = (turn: number, far: number, high: number): P3 => [x + Math.sin(a + turn) * r * out * far, y + r * up + high, z - Math.cos(a + turn) * r * out * far];
    const [p, q, tip] = [at(-0.24, 0.8, 0.06), at(0.24, 0.8, -0.06), at(0.05, 1.42, 0.1 - ((i * 5) % 7) * 0.07)];
    b.tri(p, q, tip).tri(q, p, tip);
  }
}

const YEW = { x: 10072.5, z: -3211.8 };

export const models: Model[] = [
  { id: 'langstone-bridge', ...LANGSTONE, size: 170, build: langstone },
  { id: 'langstone-mill', ...MILL, size: 20, build: mill },
  { id: 'hayling-halt', x: HALT.x, z: HALT.z, size: 3, build: (b) => stationSign(b, 0, 2.9, 0, 88, ['NORTH HAYLING', 'HALT'], 0x2f5b43, 0xf1eedf) },
  { id: 'st-peters-northney', ...PETER, size: 20, build: stPeters },
  { id: 'northney-yew', ...YEW, size: 8, build: yew },
];
