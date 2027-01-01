/** South of Hayling Island: St Mary's Church, the war memorial, the COPP Memorial, trail boards, the last station and the piles at Black Point. */
import { Kit, STONE, type Model, type P2, type P3 } from '../kit';
import { BOARDS, place, STOPS, WAR_MEMORIAL } from '../hayling-places';
import { broachSpire, GREY_METAL, headstones, lancet, stationSign, TARRED, trailBoard, TURF, WEED } from '../hayling-parts';
import { arch, DARK, leanTo, WHITE } from '../parts';
import { BATH, buttress, gothic } from '../town-parts';

// ---------------------------------------------------------------- St Mary's Church, South Hayling
/**
 * Mainly 13th century, rubble stone, steep tiles, tower of two stages over the east bay of the nave with a shingled broach spire,
 * timber south porch: list entry text, https://www.thewrennreport.co.uk/building/E60000248-ab72478e-2cfa-42be-a95d-dd75aa901894/church-of-st-mary .
 * Outline: OpenStreetMap way 92889804. Heights of roofs, tower and spire: LiDAR surface model. Windows after photographs.
 */
const MARY = { x: 9205, z: -48.6 };
const RUBBLE = 0xa59c86;

function stMarys(b: Kit): void {
  const label = 'St Mary’s Church', g = 7.9, old = 0x6a5344, red = 0x7c4c3c;
  const stone = (): Kit => b.paint(RUBBLE, STONE, 0.7);
  b.solid(label);
  // x runs along the church. West end at -18.6, tower from -1.2 to 5.6, east end at 19.2.
  const [west, tower, east, half] = [-18.6, 2.2, 19.2, 3.7];
  const nave = tower - 3.4 - west;
  stone().box(west + nave / 2, g - 1, 0, nave, 16.1 - g, half * 2, null);
  b.at(west + nave / 2, 0, 0, 90, () => {
    stone().gable(0, 15.1, 0, half * 2, 4.5, nave, old, 0.3);
    // Aisles under long lean-to roofs. In this frame +x is south.
    for (const s of [-1, 1]) {
      stone();
      leanTo(b, s * 7.2, s * half, g - 1, 10.5, 13.5, -nave / 2 + 0.2, nave / 2, old);
    }
  });
  for (let i = 0; i < 4; i++) {
    const x = west + 3 + i * 4.3;
    for (const s of [-1, 1]) {
      if (b.hi) lancet(b, x, 13.75, s * half, s > 0 ? 180 : 0, 0.7, 1.2);
      if (i !== 2) for (const d of [-0.36, 0.36]) lancet(b, x + d, g + 0.75, s * 7.2, s > 0 ? 180 : 0, 0.42, 1.6);
    }
  }
  // West front: large window over a small door, two tall buttresses, a pair of lancets in each aisle.
  gothic(b, west, 11.3, 0, 270, 3.1, 5.3, 4);
  arch(b, west, g, 0, 270, 1.7, 2.8, 0x3b2a1f, { pointed: true, rim: [0.32, BATH] });
  for (const s of [-1, 1]) {
    stone();
    buttress(b, west, g - 0.8, s * 3.1, 270, 0.95, 1.2, 8);
    for (const d of [-0.42, 0.42]) lancet(b, west, g + 1.2, s * 5.3 + d, 270, 0.5, 1.9);
  }
  // Tower and spire.
  stone().box(tower, g - 1, 0, 6.8, 22 - g + 1, 6.8, null);
  b.paint(BATH).box(tower, 18.9, 0, 7, 0.22, 7);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.at(tower, 0, 0, i * 90, () => lancet(b, s * 1.2, 19.5, -3.4, 0, 0.55, 1.75));
  broachSpire(b, tower, 21.85, 0, 3.85, 9.2, 0x77736a, label);
  // Chancel with its five tall lancets in the east wall.
  const [c0, ch] = [5.4, 4.15];
  stone().box((c0 + east) / 2, g - 1, 0, east - c0, 13 - g + 1, ch * 2, null);
  b.at((c0 + east) / 2, 0, 0, 90, () => stone().gable(0, 13, 0, ch * 2, 5.6, east - c0, red, 0.3));
  for (const [i, h] of [5.3, 6.2, 7, 6.2, 5.3].entries()) lancet(b, east, g + 1.9, (i - 2) * 1.15, 90, 0.62, h);
  for (const s of [-1, 1]) {
    stone();
    buttress(b, east, g - 0.8, s * 3.75, 90, 0.9, 1, 6);
    for (const x of [9.2, 12.6, 16]) if (s > 0 || x > 13) lancet(b, x, g + 1.5, s * ch, s > 0 ? 180 : 0, 0.55, 3);
  }
  // Vestry on the north side, and a porch of timber on the south side with a smaller one opposite.
  b.at(9.9, 0, -6.4, 0, () => {
    stone().box(0, g - 1, 0, 4.9, 3.4, 5.2, null).gable(0, g + 2.4, 0, 4.9, 2, 5.2, red, 0.25);
    for (const d of [-0.38, 0.38]) lancet(b, d, g + 0.8, -2.6, 0, 0.42, 1.6);
  });
  for (const [x, z, yaw, out] of [[-8.7, 9.2, 180, 4], [-8.2, -8.4, 0, 2.6]] as const) {
    b.at(x, 0, z, yaw, () => {
      stone();
      for (const s of [-1.8, 1.8]) b.box(s, g - 0.7, 0, 0.35, 1.7, out);
      b.paint(0x5b4534);
      for (const s of [-1.8, 1.8]) for (const d of [-0.45, 0, 0.45]) b.box(s, g + 1, d * out, 0.2, 1.4, 0.2);
      b.paint(0x5b4534).gable(0, g + 2.35, 0, 4, 2.1, out, red, 0.3);
      arch(b, 0, g, out / 2 - 0.02, 0, 1.5, 2.5, 0x3a2b20, { pointed: true, rim: [0.25, BATH] });
    });
  }
  b.solid(null);
  if (b.hi) b.paint(BATH).box(east, 18.5, 0, 0.2, 1, 0.2).box(east, 19, 0, 0.2, 0.18, 0.7);
  const rows: P2[] = [];
  for (let i = 0; i < 24; i++) rows.push([-17 + (i % 8) * 4.3 + ((i * 5) % 4) * 0.4, 15.6 + Math.floor(i / 8) * 3.2 + ((i * 3) % 5) * 0.2]);
  for (let i = 0; i < 8; i++) rows.push([22.5 + (i % 2) * 2.6, -7 + i * 1.5]);
  headstones(b, rows, () => 7.95);
}

// ---------------------------------------------------------------- COPP Memorial
/**
 * One rough, pointed stone of Cornish granite on a planted mound, with a round badge near the top and a plaque on the slope,
 * unveiled on 27 September 2012: https://www.openstreetmap.org/node/2767116840 and https://vertikal.net/en/news/story/15556/memorial-for-secret-team .
 * Sources give 2 m and 3.7 m for the stone, and photographs show more than 2 m. So 3.3 m above the mound is modelled, like the mound.
 */
const COPP = { x: 9144.4, z: 1292.4 };

function copp(b: Kit): void {
  const g = 5.3, top = 6.95, label = 'COPP Memorial', n = b.hi ? 20 : 9;
  b.paint(TURF).lathe(0, 0, [[5.6, g - 0.35], [4.1, g + 0.5], [2.4, g + 1.2], [1.1, top], [0.01, top + 0.05]], n);
  for (const [r, y] of [[4.4, g + 0.35], [3.2, g + 0.9], [1.7, g + 1.45]] as const) b.block(Kit.ring(0, 0, r, 8), g - 0.5, y, label);
  // Rough edges of the stone: one cross section for each height, always the same.
  const face = b.hi ? 9 : 6;
  const ring = (k: number, y: number, rx: number, rz: number): P3[] => Array.from({ length: face }, (_, i) => {
    const a = -(i / face) * Math.PI * 2, rough = 0.86 + (((i * 17 + k * 11) % 9) / 9) * 0.26;
    return [Math.sin(a) * rx * rough + k * 0.02, top - 0.15 + y, -Math.cos(a) * rz * rough];
  });
  b.paint(0xb7a692).loft([ring(0, 0, 0.86, 0.66), ring(1, 0.7, 0.84, 0.62), ring(2, 1.4, 0.7, 0.55), ring(3, 2.1, 0.56, 0.46), ring(4, 2.8, 0.4, 0.33), ring(5, 3.3, 0.22, 0.2), ring(6, 3.45, 0.05, 0.05)]);
  b.block(Kit.ring(0, 0, 0.7, 6), top - 0.3, top + 1.7, label).block(Kit.ring(0, 0, 0.38, 6), top + 1.7, top + 3.28, label);
  if (!b.hi) return;
  // Stones at the foot.
  b.paint(0x9b9284);
  for (let i = 0; i < 16; i++) {
    const a = i * 0.393, r = 0.95 + ((i * 7) % 5) * 0.08;
    b.ball(Math.sin(a) * r, top - 0.02, Math.cos(a) * r, 0.13 + ((i * 3) % 4) * 0.025, 5);
  }
  // Round badge on the north side, which the path passes, and the plaque on the slope below.
  b.at(0.04, top + 2.05, -0.5, 0, () => {
    b.paint(0x8d7d6c).at(0, 0, 0, 0, () => b.cyl(0, -0.1, 0, 0.21, 0.14, 14), -90).paint(0xc4b5a2).at(0, 0, -0.02, 0, () => b.cyl(0, -0.08, 0, 0.15, 0.13, 14), -90);
  }, 9);
  b.at(0, g + 0.72, -3.55, 0, () => b.paint(0xb9b7b2).box(0, 0, 0, 1, 0.1, 0.62).paint(0x55534f).box(0, 0.101, -0.17, 0.5, 0.005, 0.07).box(0, 0.101, 0, 0.8, 0.005, 0.035).box(0, 0.101, 0.1, 0.8, 0.005, 0.035).box(0, 0.101, 0.2, 0.6, 0.005, 0.035), -25);
  // Three poppy wreaths below the plaque.
  for (const s of [-0.5, 0.05, 0.6]) {
    b.at(s, g + 0.47, -4.15, 0, () => {
      b.paint(0x2f4a2b).cyl(0, 0, 0, 0.19, 0.05, 10).paint(0xb3202a);
      for (let i = 0; i < 8; i++) b.ball(Math.sin(i * 0.785) * 0.15, 0.06, Math.cos(i * 0.785) * 0.15, 0.045, 5);
    }, -22);
  }
}

// ---------------------------------------------------------------- the war memorial
/**
 * The map knows the place of the memorial, but not its form, and nobody has published one that we may use. So this is a plain
 * pillar of pale stone on two steps, without names and without a cross.
 */
function warMemorial(b: Kit): void {
  const g = 7;
  b.solid('War memorial').paint(0xb9b3a4, STONE, 0.7);
  for (const [w, h, y] of [[1.7, 0.38, -0.2], [1.25, 0.2, 0.18], [0.72, 0.5, 0.38], [0.5, 1.55, 0.88], [0.62, 0.1, 2.43]] as const) b.box(0, g + y, 0, w, h, w);
  b.solid(null);
}

// ---------------------------------------------------------------- the end of the line
/** The goods shed from about 1901 is a theatre now: https://www.hiads.org.uk/about-us/our-history . The sign is modelled, the trail does end here. */
const LAST = place(STOPS, 'last-station');

function lastStation(b: Kit): void {
  stationSign(b, 0, 6.08, 0, 270, ['END OF THE', 'HAYLING BILLY', 'TRAIL'], 0x2f5b43, 0xf1eedf);
  const board = place(BOARDS, 'station');
  trailBoard(b, board.x - LAST.x, 6.23, board.z - LAST.z, board.yaw);
}

// ---------------------------------------------------------------- Chichester Harbour
/**
 * Two black piles that mark the landing at Black Point: OpenStreetMap nodes 9157611320 and 9157611321. They are real and small,
 * and the view goes over the harbour mouth to East Head and north to Thorney Island. Height and bands are modelled.
 */
const POINT = { x: 11965.7, z: 842 };

function blackPoint(b: Kit): void {
  for (const [x, z, h, ground] of [[-2.8, -0.5, 4.1, 2.89], [2.9, 0.4, 4.5, 3.04]] as const) {
    b.solid('Black pile at Black Point').paint(WEED).cyl(x, ground - 2.5, z, 0.24, 2.8, b.hi ? 9 : 5, 0.24, null).paint(TARRED).cyl(x, ground + 0.3, z, 0.24, h - 0.3, b.hi ? 9 : 5, 0.2).solid(null);
    if (!b.hi) continue;
    b.paint(GREY_METAL).cyl(x, ground + h - 0.35, z, 0.235, 0.12, 9).cyl(x, ground + 1.1, z, 0.25, 0.1, 9);
    b.paint(WHITE).cyl(x, ground + h, z, 0.12, 0.05, 8);
    for (let i = 0; i < 5; i++) b.paint(DARK).box(x, ground + 0.9 + i * 0.45, z + 0.24, 0.3, 0.04, 0.1);
  }
}

const INN = place(BOARDS, 'inn'), EASTOKE = place(BOARDS, 'eastoke'), STONE_BOARD = place(BOARDS, 'copp');

export const models: Model[] = [
  { id: 'st-marys-hayling', ...MARY, size: 24, build: stMarys },
  {
    id: 'copp-memorial', ...COPP, size: 9,
    build: (b) => {
      copp(b);
      trailBoard(b, STONE_BOARD.x - COPP.x, 5.18, STONE_BOARD.z - COPP.z, STONE_BOARD.yaw);
    },
  },
  { id: 'hayling-war-memorial', ...WAR_MEMORIAL, size: 3, build: warMemorial },
  { id: 'trail-board-inn', x: INN.x, z: INN.z, size: 3, build: (b) => trailBoard(b, 0, 4.73, 0, INN.yaw) },
  { id: 'trail-board-eastoke', x: EASTOKE.x, z: EASTOKE.z, size: 3, build: (b) => trailBoard(b, 0, 5.5, 0, EASTOKE.yaw) },
  { id: 'hayling-last-station', x: LAST.x, z: LAST.z, size: 12, build: lastStation },
  { id: 'chichester-harbour', ...POINT, size: 6, build: blackPoint },
];
