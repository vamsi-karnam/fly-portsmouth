/**
 * The boats of the harbour and the Solent. Every trip is planned before the day starts: the ferries by their published
 * timetables, the ships, tugs, fishing boats and yachts by a plan that only depends on the date. The place of a boat
 * follows from the clock alone, so two players with the same time see the same boats at the same places.
 *
 * The lines follow the ferry lines of OpenStreetMap (ways 360563563, 1886910, 24977316, 134124129, 435482351 and
 * 420041114), moved a little where our quays, pontoons and ships need it. The rules are those of the harbour master:
 * ten knots in the harbour, ships keep to the right in the main channel, and boats under 20 metres enter and leave
 * through the small boat channel on the west side. The names of the companies are not used.
 */
import { isBankHoliday } from '../../core/holidays';
import { Rng } from '../../core/rng';
import { aside, headingAtEnd, Line, STEP, type Leg, type Place } from './lines';
import { boatIn, CAR_FERRY, CATAMARAN, DAWN, DAY, HARBOUR_FERRY, HAYLING, HOVERCRAFT, rotating, season, SHIPS, WEEK, week, type Rota, type Table } from './timetable';

export type BoatKind = 'ferry' | 'bigferry' | 'hovercraft' | 'fishing' | 'patrol' | 'yacht' | 'ship';
export type BoatModel = 'harbourferry' | 'carferry' | 'fastcat' | 'hovercraft' | 'ship' | 'frigate' | 'coaster' | 'tug' | 'trawler' | 'patrol' | 'yacht' | 'launch' | 'moored';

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
  harbourferry: { kind: 'ferry', length: 32, width: 9.6, speed: 5, pull: 0.22, deck: [6.55, 3.7, 9.5, 2.5], lively: 0.35, reach: 6500 },
  carferry: { kind: 'bigferry', length: 77, width: 17, speed: 6.4, pull: 0.1, deck: [15.6, 6.6, 24, 0], lively: 0.08, reach: 10500 },
  fastcat: { kind: 'ferry', length: 40, width: 11.6, speed: 17, pull: 0.25, deck: [7.3, 4.3, 11, 2], lively: 0.25, reach: 8500 },
  hovercraft: { kind: 'hovercraft', length: 24, width: 12.4, speed: 21, pull: 0.8, deck: [5.02, 3.9, 5.5, 2], lively: 0.5, reach: 7900 },
  ship: { kind: 'ship', length: 146, width: 23, speed: 9, pull: 0.06, deck: [23.2, 8.4, 34, 8], lively: 0.03, reach: 16500 },
  frigate: { kind: 'ship', length: 133, width: 16, speed: 9.5, pull: 0.09, deck: [6.5, 6, 9, 51], lively: 0.05, reach: 14500 },
  coaster: { kind: 'ship', length: 88, width: 13.6, speed: 6.6, pull: 0.06, deck: [7.4, 4.6, 21, -7], lively: 0.08, reach: 12000 },
  tug: { kind: 'patrol', length: 27, width: 10, speed: 6, pull: 0.3, deck: [7.6, 1.9, 1.9, -2.6], lively: 0.5, reach: 5500 },
  trawler: { kind: 'fishing', length: 11.5, width: 4, speed: 4.4, pull: 0.35, deck: [3.35, 0.95, 1.1, -1.9], lively: 1, reach: 4200 },
  patrol: { kind: 'patrol', length: 15.5, width: 4.4, speed: 6.5, pull: 0.5, deck: [3.75, 1.2, 1.8, -0.4], lively: 0.8, reach: 4500 },
  yacht: { kind: 'yacht', length: 11, width: 3.5, speed: 2.9, pull: 0.12, deck: [1.62, 0.8, 1.7, 0.2], lively: 0.9, reach: 4800 },
  launch: { kind: 'ferry', length: 9, width: 3.1, speed: 3.6, pull: 0.3, deck: [2.62, 1.15, 2, 0.7], lively: 1, reach: 2800 },
  moored: { kind: 'yacht', length: 9.4, width: 3.1, speed: 0, pull: 1, deck: [1.42, 0.7, 1.4, 0.2], lively: 0.9, reach: 2200 },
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
  frigate: [[7.6, -66.5, 66.5, -2, 6.5], [6.6, -38, 40, 6.5, 12.4], [5.4, -34, -21, 12.4, 17.6], [2.6, -21.5, -15.5, 12.4, 29], [3.4, 8, 17, 12.4, 19.5]],
  coaster: [[6.7, -44, 44, -2, 5.2], [5, -28.5, 14.5, 5.2, 7.4], [6, 24, 38, 5.2, 16.4]],
  tug: [[4.8, -13.5, 13.5, -1.5, 2.6], [3.4, -7.5, 3.2, 2.6, 5], [2.2, -5, -0.3, 5, 7.6]],
  trawler: [[2, -5.7, 5.7, -1, 1.25], [1.05, -3.1, -0.7, 1.25, 3.35]],
  patrol: [[2.2, -7.7, 7.7, -1, 1.6], [1.5, -3.3, 1.9, 1.6, 3.7]],
  yacht: [[1.75, -5.5, 5.5, -1, 1.05], [1.05, -2.7, 1.3, 1.05, 1.62]],
  launch: [[1.5, -4.5, 4.5, -1, 0.95], [1.3, -1.5, 2.9, 2.5, 2.62]],
  moored: [[1.5, -4.7, 4.7, -1, 0.9], [0.9, -2.3, 1.1, 0.9, 1.4]],
};

type Way = readonly (readonly [number, number])[];
/** A trip that somebody plans for one day: which side it leaves, seconds after midnight, and which boat. */
type Start = readonly [side: 0 | 1, at: number, boat?: number];
interface Craft {
  model: BoatModel;
  boats: number;
  /** Who gives way: a craft with a higher number waits until the way is free. */
  rank: number;
  /** From our side to the other side and back. Without "back" the trip ends where it began. */
  out: readonly Leg[];
  back?: readonly Leg[];
  /** Speed on the open sea, m/s, and the published crossing in minutes: the trip takes exactly this time from berth to berth. */
  cruise?: number;
  takes?: number;
  /** Further berths beside the first one, on each side. */
  berths?: readonly [ours: readonly (readonly [number, number])[], theirs: readonly (readonly [number, number])[]];
  /** A waiting berth on our side with its own way in and out, for the time when two boats are here. */
  aside?: readonly [out: readonly Leg[], back: readonly Leg[]];
  /** Shortest stop, seconds, and the longest wait at the berth for a free way. */
  turn: number;
  patience: number;
  table?: Table;
  /** The times of "back" are arrivals. */
  arrivals?: boolean;
  plan?: (rng: Rng, day: Today) => Start[];
  hull: readonly number[];
  second: number;
}
/** What the plan of a day knows: weekday from Monday = 0, first and last hour of daylight, warm half of the year. */
interface Today { weekday: number; light: readonly [number, number]; warm: boolean; ships: Trip[] }

const GREEN = 0x1f6b4c, WHITE = 0xf1f2ee, NAVY = 0x1e3557, GREY = 0x9aa5aa;
const HOUR = 3600;
/** Main channel from the yard to the sea and back: ships keep to the right. The ends lie far outside, in the haze. */
const SEAWARD: Way = [[-120, -1625], [-260, -1540], [-390, -1390], [-455, -1250], [-474, -1080], [-470, -700], [-420, -300], [-360, 40], [-290, 380], [-222, 590], [-90, 880], [10, 1120], [26, 1250], [8, 1360], [-60, 1620], [-20, 2100], [230, 2700], [600, 3400], [2600, 6400], [6128, 12219], [9100, 17120]];
const HOMEWARD: Way = [[9450, 16900], [6500, 12000], [2750, 6480], [860, 3540], [400, 2700], [130, 2140], [50, 1700], [108, 1400], [128, 1250], [106, 1120], [0, 880], [-158, 560], [-212, 390], [-300, 40], [-380, -300], [-424, -700], [-430, -1080], [-412, -1250], [-345, -1380], [-225, -1500]];
/** Small boat channel on the west side of the entrance, between the harbour and the buoy off Southsea. */
const SMALL_OUT: Way = [[-458, 285], [-424, 350], [-358, 442], [-300, 530], [-262, 612], [-230, 704], [-190, 806], [-140, 968], [-112, 1108], [-94, 1260], [-88, 1420]];
const SMALL_IN: Way = [[-58, 1430], [-72, 1262], [-92, 1100], [-122, 958], [-174, 796], [-215, 696], [-248, 604], [-284, 520], [-342, 430], [-404, 342], [-434, 285]];

/** Car ferry between the turning place off the old town and the island. */
const CAR_OUT: Way = [[-245, 440], [-236, 490], [-200, 606], [-90, 850], [16, 1085], [62, 1190], [68, 1232], [62, 1270], [32, 1385], [-22, 1590], [-92, 1832], [-140, 1945], [-209, 2020], [-790, 2557], [-1384, 3117], [-1996, 3428], [-2746, 3811], [-4287, 4668], [-5786, 5524], [-6490, 5990], [-6850, 6360]];
const CAR_BACK: Way = [[-6850, 6360], [-6440, 6038], [-5726, 5590], [-4227, 4734], [-2686, 3877], [-1936, 3494], [-1324, 3183], [-730, 2623], [-149, 2086], [-78, 1985], [-30, 1850], [38, 1540], [88, 1345], [106, 1270], [110, 1232], [102, 1180], [54, 1070], [-46, 850], [-164, 590], [-204, 480], [-214, 430]];

/** Loops along the sea front of the two fishing boats of the Camber. */
const FISHING: Craft = {
  model: 'trawler', boats: 2, rank: 6, berths: [[[-30, 19]], [[-30, 19]]], turn: 900, patience: 1500, hull: [0x2b5f9e, 0x9c2f2a], second: 0xe8862a,
  out: [
    { p: [[112, 548], [122, 520], [130, 488], [129, 456], [118, 430], [96, 412], [42, 404], [0, 404], [-28, 396], [-39, 380], [-45, 362], [-62, 346], [-94, 328], [-150, 288], [-250, 226], [-350, 206], [-430, 226], ...SMALL_OUT, [-60, 1560], [60, 1680], [300, 1770], [700, 1880], [1180, 2230], [1500, 2330], [2050, 2300], [2520, 2180], [3000, 2120]], stop: 900 },
    { p: [[3000, 2120], [3060, 2180], [3010, 2260], [2500, 2380], [1900, 2480], [1300, 2420], [760, 2060], [300, 1900], [40, 1790], [-50, 1660], [-62, 1540], ...SMALL_IN, [-425, 232], [-360, 190], [-250, 200], [-140, 264], [-86, 316], [-60, 340], [-43, 360], [-37, 380], [-24, 397], [4, 408], [44, 409], [98, 413], [122, 432], [134, 456], [134.5, 488], [126, 522], [112, 548]] },
  ],
  plan: (rng) => [[0, rng.range(4.2, 5.6) * HOUR, 0], [0, rng.range(5.8, 7.2) * HOUR, 1], [0, rng.range(9, 11) * HOUR, 0], [0, rng.range(11.5, 13) * HOUR, 1], [0, rng.range(14, 15.5) * HOUR, 0], [0, rng.range(16, 18) * HOUR, 1]],
};
/** Yachts with a mooring in the upper harbour that go to the west of the Solent for the day. */
const cruise = (x: number, z: number, far: number, hull: number, second: number): Craft => ({
  model: 'yacht', boats: 1, rank: 7, turn: 1800, patience: 1500, hull: [hull], second,
  out: [{ p: [[x, z], [x + 40, z + 60], [-690, -1120], [-590, -880], [-560, -640], [-545, -380], [-520, -100], [-486, 130], ...SMALL_OUT, [-130, 1600], [-250, 1820], [-480, 2080], [-1000, 2480], [-1700, 2900], [-3000, 3600], [-4300 - far, 4250 + far * 0.6]] }],
  back: [{ p: [[-4300 - far, 4250 + far * 0.6], [-4270 - far, 4160 + far * 0.6], [-3000, 3470], [-1700, 2780], [-980, 2360], [-440, 1980], [-190, 1760], [-90, 1580], ...SMALL_IN, [-466, 120], [-498, -100], [-524, -380], [-538, -640], [-566, -890], [-664, -1140], [x + 60, z + 45], [x + 22, z - 14], [x, z]] }],
  plan: (rng, { light: [dawn, dusk], warm, weekday }) => {
    if (!rng.chance(warm ? 0.85 : weekday > 4 ? 0.5 : 0.25)) return [];
    const out = rng.range(dawn + 1, dawn + 4), back = Math.max(out + 3, rng.range(dusk - 4, dusk - 1.4));
    return [[0, out * HOUR], [1, back * HOUR]];
  },
});

const CRAFTS: readonly Craft[] = [
  {
    // Large ferry to France and Spain, at the berth of the port.
    model: 'ship', boats: 2, rank: 0, turn: 900, patience: 1200, table: SHIPS, arrivals: true, hull: [NAVY, 0x24506b], second: WHITE,
    out: [
      { p: [[760, -1728], [690, -1716], [600, -1702], [500, -1694], [420, -1692]], astern: true, stop: 1 },
      { p: [[420, -1692], [230, -1690], [40, -1668], ...SEAWARD] },
    ],
    back: [{ p: [...HOMEWARD, [-90, -1585], [70, -1640], [230, -1654], [420, -1672], [600, -1700], [690, -1716], [760, -1728]] }],
  },
  {
    // Naval ship from the jetty on the north side of the yard: out for a day of exercises, back in the afternoon.
    model: 'frigate', boats: 1, rank: 1, turn: 3600, patience: 5400, hull: [GREY], second: 0x6d777c,
    out: [
      { p: [[522.8, -1529.6], [440, -1556], [340, -1596], [240, -1640], [150, -1662]], astern: true, stop: 1 },
      { p: [[150, -1662], [40, -1650], ...SEAWARD] },
    ],
    back: [{ p: [...HOMEWARD, [-90, -1580], [60, -1632], [200, -1640], [330, -1606], [430, -1560], [522.8, -1529.6]] }],
    plan: (rng, { weekday }) => (rng.chance(weekday < 5 ? 0.65 : 0.2) ? [[0, rng.range(8.6, 11.5) * HOUR], [1, rng.range(15, 18) * HOUR]] : []),
  },
  {
    // Small cargo ship with fruit for the long quay on the east side of the port.
    model: 'coaster', boats: 1, rank: 1, turn: 3 * HOUR, patience: 5400, hull: [0x2c5a46], second: WHITE,
    out: [
      { p: [[1124.5, -1504], [1128, -1541], [1120, -1580], [1095, -1613], [1060, -1632], [1010, -1622]], astern: true, stop: 1 },
      { p: [[1010, -1624], [900, -1600], [790, -1588], [680, -1604], [540, -1656], [420, -1666], [230, -1680], [40, -1662], ...SEAWARD] },
    ],
    back: [{ p: [...HOMEWARD, [-90, -1585], [70, -1640], [230, -1656], [400, -1652], [560, -1628], [680, -1594], [800, -1588], [900, -1606], [980, -1630], [1058, -1638], [1094, -1615], [1120, -1580], [1128, -1541], [1124.5, -1504]] }],
    plan: (rng) => {
      if (!rng.chance(0.6)) return [];
      const arrives = rng.range(5.5, 13.5);
      return [[1, arrives * HOUR], [0, (arrives + rng.range(4.5, 7)) * HOUR]];
    },
  },
  {
    // Car ferry to the Isle of Wight. It has two equal ends and never turns round.
    model: 'carferry', boats: 3, rank: 2, turn: 480, patience: 600, table: CAR_FERRY, hull: [WHITE], second: 0x27466f, cruise: 4.8, takes: 44,
    berths: [[], [[-26, 14], [-52, 28]]],
    out: [{ p: [[8, 361.5], [-22, 356], [-52, 342], [-112, 321], [-150, 314], [-187, 318], [-215, 335], [-233, 364], [-243, 400], ...CAR_OUT] }],
    back: [{ p: [...CAR_BACK, [-212, 390], [-203, 352], [-187, 327], [-152, 313], [-112, 317], [-52, 340], [-22, 355.5], [8, 361.5]], astern: true }],
    // Along the sea wall north of the ramp.
    aside: [
      [{ p: [[-67, 279], [-82, 244], [-96, 225], [-112, 214], [-143, 203], [-178, 210], [-208, 250], [-226, 320], [-243, 400], ...CAR_OUT] }],
      [{ p: [...CAR_BACK, [-214, 380], [-212, 330], [-207, 280], [-197, 236], [-174, 206], [-143, 202], [-112, 214], [-96, 225], [-82, 244], [-67, 279]], astern: true }],
    ],
  },
  {
    // Fast catamaran from the station pier to Ryde.
    model: 'fastcat', boats: 2, rank: 3, turn: 150, patience: 420, table: CATAMARAN, hull: [WHITE], second: NAVY, cruise: 8.6, takes: 21,
    berths: [[[-15, 2.8]], [[-16, 0]]],
    out: [
      { p: [[-126.4, -19], [-122.5, 6], [-121, 28], [-134, 66]], astern: true, stop: 1 },
      { p: [[-134, 66], [-142, 110], [-168, 170], [-206, 270], [-232, 350], [-242, 420], [-235, 500], [-196, 612], [-90, 848], [14, 1070], [56, 1170], [66, 1240], [54, 1310], [14, 1500], [-80, 1880], [-160, 2060], [-1200, 3230], [-3440, 5800], [-3560, 6080], [-3590, 6275]] },
    ],
    back: [{ p: [[-3590, 6275], [-3588, 6330], [-3560, 6352], [-3530, 6330], [-3524, 6270], [-3516, 5950], [-3400, 5700], [-1208, 3179], [-70, 2044], [-5, 1937], [66, 1623], [112, 1395], [134, 1264], [126, 1179], [-24, 880], [-156, 590], [-196, 480], [-206, 400], [-188, 300], [-156, 170], [-134, 105], [-122, 75], [-118, 50], [-118.7, 30], [-121.6, 9], [-126.4, -19]] }],
  },
  {
    // Hovercraft from the beach at Southsea to the beach at Ryde. It turns on the spot on its pad.
    model: 'hovercraft', boats: 1, rank: 4, turn: 120, patience: 300, table: HOVERCRAFT, hull: [WHITE], second: 0x23509c, cruise: 15.5, takes: 9.7,
    out: [{ p: [[545, 1243], [520, 1277], [440, 1388], [-3362, 6644], [-3440, 6790], [-3492, 6947], [-3514, 7060]] }],
    back: [{ p: [[-3514, 7060], [-3480, 6930], [-3420, 6780], [-3330, 6660], [460, 1400], [524, 1281], [545, 1243]] }],
  },
  {
    // Harbour ferry between The Hard and Gosport, green and white.
    model: 'harbourferry', boats: 1, rank: 5, turn: 55, patience: 170, table: HARBOUR_FERRY, hull: [GREEN], second: WHITE, takes: 4,
    out: [
      { p: [[-129, -106.3], [-163.5, -100.2], [-198, -94], [-222, -92]], astern: true, stop: 1 },
      { p: [[-222, -92], [-264, -80], [-332, -46], [-430, 8], [-520, 48], [-564, 70], [-584, 92], [-589.6, 116], [-592, 140], [-594, 161]] },
    ],
    back: [{ p: [[-594, 161], [-596.7, 188], [-599.4, 215], [-594, 238], [-572, 251], [-540, 244], [-500, 214], [-430, 160], [-340, 80], [-282, 6], [-252, -44], [-226, -78], [-198, -93.6], [-163.5, -100.2], [-129, -106.3]] }],
  },
  {
    // Harbour tug from the north wall of the yard. It meets the ships in the entrance and goes with them.
    model: 'tug', boats: 1, rank: 5, turn: 240, patience: 900, hull: [0x24282b], second: 0xc99a35,
    out: [{ p: [[-225, -1215], [-270, -1229], [-380, -1230], [-440, -1150], [-452, -1000], [-448, -700], [-398, -300], [-338, 40], [-265, 380], [-196, 590], [-64, 880], [36, 1120], [60, 1250], [80, 1335], [118, 1350], [148, 1290], [146, 1200], [122, 1100], [-2, 880], [-104, 690], [-170, 560], [-204, 390], [-280, 40], [-352, -300], [-395, -700], [-400, -1000], [-385, -1180], [-320, -1250], [-262, -1229], [-225, -1215]] }],
    // It needs about thirteen minutes to the entrance.
    plan: (_, { ships }) => ships.map((s): Start => [0, s.start - s.day * DAY + (s.line.gate[0] - 700) + (s.side ? 0 : 120)]),
  },
  {
    // Harbour patrol, from the naval base round the harbour.
    model: 'patrol', boats: 1, rank: 6, turn: 900, patience: 1200, hull: [0x2a3440], second: WHITE,
    out: [{ p: [[-322, -520], [-318, -470], [-345, -380], [-400, -200], [-440, 60], [-420, 300], [-330, 480], [-180, 640], [-60, 760], [20, 960], [50, 1130], [20, 1230], [-50, 1220], [-110, 1090], [-160, 860], [-250, 620], [-320, 420], [-350, 180], [-330, -60], [-300, -300], [-306, -440], [-322, -520]] }],
    plan: (rng) => Array.from({ length: 9 }, (_, i): Start => [0, (4.5 + i * 2.6 + rng.range(-0.8, 0.8)) * HOUR]),
  },
  {
    // Small passenger boat across the mouth of Langstone Harbour.
    model: 'launch', boats: 1, rank: 7, turn: 60, patience: 120, table: HAYLING, hull: [WHITE], second: 0x2c6d8a, takes: 3,
    out: [{ p: [[5486, -128], [5560, -122], [5660, -108], [5750, -97], [5784, -93]] }],
    back: [{ p: [[5784, -93], [5745, -88], [5650, -98], [5550, -112], [5486, -128]] }],
  },
  FISHING,
  cruise(-832, -1352, 0, WHITE, 0xf4f2ea), cruise(-868, -1310, 180, 0x20365c, 0xc8442e), cruise(-1012, -1802, 360, WHITE, 0x2b5aa0), cruise(-1000, -1716, 540, 0xf4efe0, 0xf4f2ea),
];

/** Harbour ferries that are not in use, on the west side of the pontoon: place and heading. */
const SPARE: readonly [number, number, number][] = [[-614.6, 135, 5.6], [-619.6, 186, 5.6]];
/** Moored yachts: the middle of each group, half size, number. They swing with the wind. */
const MOORINGS: readonly [x: number, z: number, halfX: number, halfZ: number, n: number][] = [
  [-900, -1560, 120, 190, 14], [-1180, -2060, 150, 150, 12], [5190, 60, 70, 110, 12], [5240, -520, 60, 190, 10],
];
/** Fishing boats at the quays of the Camber: place and heading in degrees. */
const CAMBER: readonly [number, number, number][] = [[144, 450, 12], [141, 484, 190], [58, 578, 150], [48, 594, 330], [-39, 436, 4]];
/** Places that every sailing line keeps away from: the forts. */
const ROCKS: readonly [number, number, number][] = [[640, 2840, 190], [2537.6, 5087.2, 230], [974.8, 6293.4, 230]];

/** One planned trip. Times are seconds of the local clock, counted from the first day of 1970. */
export interface Trip {
  readonly boat: Boat;
  readonly line: Line;
  readonly side: 0 | 1;
  /** Number of the day on which the day of the boats began. */
  readonly day: number;
  /** Time in the timetable. A boat leaves later when a larger one is in the way. */
  readonly due: number;
  start: number;
  end: number;
  /** Seconds of the line that are already behind the boat at the start: it only lies at the end. */
  gone?: number;
}

export class Boat {
  readonly kind: BoatKind;
  readonly info: BoatInfo;
  readonly pose = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Speed, m/s, and acceleration, m/s2. */
  v = 0;
  a = 0;
  /** The clock of all boats. */
  time = 0;
  /** Trips of yesterday, today and tomorrow. */
  trips: readonly Trip[] = [];
  /** A yacht that sails round and round has a closed line and no trips. */
  loop: Line | null = null;
  phase = 0;
  /** Goes on trips or sails. Other boats lie at a mooring or at a quay. */
  moves = true;
  /** In the harbour and not at sea: a yacht in bad weather or at night. "wants" becomes true or false at once, "away" when nobody looks. */
  away = false;
  wants = true;
  /** The clock was moved: the boat fades out here and comes back at its new place. */
  veil = false;
  /** Has just appeared at another place. */
  fresh = false;
  /** Out of service: nobody on board, few lights. */
  laid = false;
  /** A boat at a mooring points into the wind. */
  swings = false;
  private at = 0;

  constructor(readonly id: number, readonly model: BoatModel, readonly hull: number, readonly second: number) {
    this.info = BOATS[model];
    this.kind = this.info.kind;
  }

  /** Where the boat is "ahead" seconds later (or earlier: for the wake). Returns the speed there. */
  place(ahead: number, out: Place): number {
    return this.placeAt(this.time + ahead, out);
  }

  placeAt(time: number, out: Place): number {
    if (this.loop) return this.loop.read(time + this.phase, out);
    const t = this.trip(time);
    if (t) return t.line.read(time - t.start + (t.gone ?? 0), out);
    out.x = this.pose.x;
    out.z = this.pose.z;
    out.yaw = this.pose.yaw;
    return 0;
  }

  /** The trip at this time, or the last one before it. Before the first trip it is the first one. */
  trip(time: number): Trip | null {
    const { trips } = this;
    if (!trips.length) return null;
    let i = Math.min(this.at, trips.length - 1);
    while (i + 1 < trips.length && trips[i + 1]!.start <= time) i++;
    while (i > 0 && trips[i]!.start > time) i--;
    this.at = i;
    return trips[i]!;
  }

  /** Seconds since the last trip and until the next one. Both are 0 under way. */
  rest(time: number): { since: number; until: number } {
    pause.since = pause.until = Infinity;
    const t = this.trip(time);
    if (this.loop) pause.since = pause.until = 0;
    else if (t) {
      if (time < t.start) pause.until = t.start - time;
      else if (time < t.end) pause.since = pause.until = 0;
      else {
        pause.since = time - t.end;
        pause.until = (this.trips[this.at + 1]?.start ?? Infinity) - time;
      }
    }
    return pause;
  }
}
const pause = { since: 0, until: 0 };
/** Number of the day of the boats, which begins at three o'clock in the night. */
const dayOf = (now: number): number => Math.floor((now - DAWN) / DAY);
/** Month * 100 + day of the month, from the number of the day. */
function dateOf(day: number): number {
  const date = new Date(day * DAY * 1000);
  return (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}
/** Which week of its table a service uses on a day. */
const weekOf = (table: Table, day: number, evenClosed = false): number => season(table, dateOf(day), evenClosed, table.holiday !== undefined && isBankHoliday(new Date(day * DAY * 1000)));
const p: Place = { x: 0, z: 0, yaw: 0 }, q: Place = { x: 0, z: 0, yaw: 0 };

/** True when two hulls touch, or come closer than "gap". */
export function meets(a: { x: number; z: number; yaw: number }, ai: BoatInfo, b: { x: number; z: number; yaw: number }, bi: BoatInfo, gap = 4): boolean {
  const dx = a.x - b.x, dz = a.z - b.z, same = Math.abs(Math.cos(a.yaw - b.yaw)), across = Math.abs(Math.sin(a.yaw - b.yaw));
  return inside(dx, dz, b.yaw, bi, ai, same, across, gap) && inside(dx, dz, a.yaw, ai, bi, same, across, gap);
}
/** The second hull reaches into the box around the first one, seen along the sides of the first one. */
function inside(dx: number, dz: number, yaw: number, one: BoatInfo, two: BoatInfo, same: number, across: number, gap: number): boolean {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.abs(dx * c + dz * s) < (one.width + across * two.length + same * two.width) / 2 + gap
    && Math.abs(-dx * s + dz * c) < (one.length + same * two.length + across * two.width) / 2 + gap * 2;
}

/** Place on the table of a line, "k" = steps after the start. */
function onTable(l: Line, k: number, out: Place): void {
  const i = Math.max(0, Math.min(l.gx.length - 2, Math.floor(k))), f = Math.max(0, Math.min(1, k - i));
  out.x = l.gx[i]! + (l.gx[i + 1]! - l.gx[i]!) * f;
  out.z = l.gz[i]! + (l.gz[i + 1]! - l.gz[i]!) * f;
  out.yaw = l.ga[f > 0.5 ? i + 1 : i]!;
}

/** True when the boats of two trips come too close to each other. */
function clash(a: Trip, start: number, b: Trip): boolean {
  const to = Math.min(start + a.line.duration, b.end);
  const ai = a.boat.info, bi = b.boat.info, gap = 5 + 0.04 * Math.max(ai.length, bi.length);
  const reach = (ai.length + bi.length) / 2 + 40, pace = ai.speed + bi.speed;
  for (let t = Math.max(start, b.start); t < to; ) {
    onTable(a.line, (t - start) / STEP, p);
    onTable(b.line, (t - b.start) / STEP, q);
    const far = Math.hypot(p.x - q.x, p.z - q.z) - reach;
    if (far > 0) {
      t += Math.max(STEP, far / pace);
      continue;
    }
    if (meets(p, ai, q, bi, gap)) return true;
    t += STEP;
  }
  return false;
}

/** A gap of the clock that is longer than this is not made up by a little more speed, seconds. */
const LEAP = 6;
/** Time for the boats to fade out, seconds. */
const FADE = 0.8;
/** Trips that are planned in one frame, while the next day is prepared. */
const PER_FRAME = 3;

export class Boats {
  readonly all: Boat[] = [];
  /** Boats that move now: for the sound. */
  readonly moving: Boat[] = [];
  /** Trips that could not wait long enough: for the tests. */
  forced = 0;
  private time = 0;
  private last = 0;
  private hidden = 0;
  private leaping = false;
  private yachts = 0;
  private day = NaN;
  private readonly fleets = new Map<Craft, Boat[]>();
  private readonly lines = new Map<Craft, Map<number, Line>>();
  private readonly rotas = new Map<Craft, Map<number, Rota>>();
  private readonly days = new Map<number, Trip[]>();
  private work: { day: number; steps: Generator<void, Trip[]> } | null = null;

  /** "sea" says if a place is always covered with water. Call prepare() before the first update. */
  constructor(private readonly sea: (x: number, z: number) => boolean) {}

  /** "now" = seconds of the local clock since 1970. */
  *prepare(now: number): Generator<void> {
    // Far from the numbers of the vehicles: the sound keeps both in one list.
    let id = 900001;
    for (const c of CRAFTS) {
      const boats = Array.from({ length: c.boats }, (_, i) => new Boat(id++, c.model, c.hull[i % c.hull.length]!, c.second));
      this.fleets.set(c, boats);
      this.lines.set(c, new Map());
      this.rotas.set(c, new Map());
      this.all.push(...boats);
      // Where they lie when they have nothing to do.
      for (const [i, b] of boats.entries()) {
        const theirs = c.table && c.back && (c.berths?.[1].length ?? 0) >= i;
        (theirs ? this.line(c, 1, i, 0) : this.line(c, 0, c.table ? 0 : i, 0)).read(-1, b.pose);
        yield;
      }
      // The way back, which the plan needs too.
      if (c.table) this.line(c, 1, 0, 0);
      yield;
    }
    for (const [x, z, a] of SPARE) this.lay(id++, 'harbourferry', x, z, (a * Math.PI) / 180, GREEN, WHITE).laid = true;
    id = yield* this.sails(id);
    yield;
    yield* this.moor(id);
    const day = dayOf(now);
    for (const d of [day, day - 1, day + 1]) {
      const steps = this.plan(d);
      for (let r = steps.next(); ; r = steps.next()) {
        if (r.done) { this.days.set(d, r.value); break; }
        yield;
      }
    }
    this.open(day);
    this.time = this.last = now;
  }

  private lay(id: number, model: BoatModel, x: number, z: number, yaw: number, hull: number, second: number): Boat {
    const b = new Boat(id, model, hull, second);
    b.pose.x = x;
    b.pose.z = z;
    b.pose.yaw = yaw;
    b.moves = false;
    this.all.push(b);
    return b;
  }

  /** Yachts that sail round marks between the sea front and the forts, away from the ways of the ferries and ships. */
  private *sails(id: number): Generator<void, number> {
    const rng = new Rng(4177), { sea } = this;
    const ways = [...this.lines.values()].flatMap((m) => [...m.values()]);
    const clear = (x: number, z: number): boolean => {
      if (!sea(x, z) || ROCKS.some(([rx, rz, far]) => Math.hypot(x - rx, z - rz) < far * 0.6)) return false;
      for (const l of ways) for (let i = 0; i < l.gx.length; i += 5) if (Math.abs(l.gx[i]! - x) < 100 && Math.abs(l.gz[i]! - z) < 100) return false;
      for (const b of this.all) if (b.loop) for (let i = 0; i < b.loop.gx.length; i += 3) if (Math.abs(b.loop.gx[i]! - x) < 22 && Math.abs(b.loop.gz[i]! - z) < 22) return false;
      return true;
    };
    for (let i = 0, tries = 0; i < 10 && tries < 400; tries++) {
      yield;
      const [cx, cz] = i < 4 ? [rng.range(900, 3800), rng.range(2500, 3300)] : i < 7 ? [rng.range(-1300, 200), rng.range(3000, 5200)] : [rng.range(1700, 4600), rng.range(3000, 4900)];
      const n = 5 + rng.int(3), start = rng.next() * 6.283, r = rng.range(260, i < 4 ? 420 : 640);
      const points: [number, number][] = [];
      for (let k = 0; k < n; k++) {
        const a = start + (k / n) * Math.PI * 2, d = r * rng.range(0.55, 1.1);
        points.push([cx + Math.cos(a) * d * 1.5, cz + Math.sin(a) * d * 0.55]);
      }
      points.push(points[0]!, points[1]!);
      // Closed line: from the middle of the first piece round to the same place.
      const mid: [number, number] = [(points[0]![0] + points[1]![0]) / 2, (points[0]![1] + points[1]![1]) / 2];
      const line = new Line([{ p: [mid, ...points.slice(1, -1), mid] }], BOATS.yacht, true);
      let free = true;
      for (let k = 0; k < line.gx.length && free; k += 6) {
        if (k % 90 === 0) yield;
        free = clear(line.gx[k]!, line.gz[k]!);
      }
      if (!free) continue;
      const b = new Boat(id++, 'yacht', [WHITE, WHITE, 0x20365c, 0xf4efe0, 0x7a2230][i % 5]!, i % 4 === 1 ? 0xc8442e : i % 4 === 2 ? 0x2b5aa0 : 0xf4f2ea);
      b.loop = line;
      b.phase = rng.next() * line.duration;
      this.all.push(b);
      this.yachts++;
      i++;
    }
    return id;
  }

  private *moor(id: number): Generator<void> {
    const rng = new Rng(9203), { sea } = this;
    const ways = CRAFTS.filter((c) => c.model === 'yacht').flatMap((c) => [...this.lines.get(c)!.values(), this.line(c, 1, 0, 0)]);
    for (const [x, z, hx, hz, n] of MOORINGS) {
      yield;
      for (let i = 0, tries = 0; i < n && tries < n * 9; tries++) {
        const px = x + rng.range(-hx, hx), pz = z + rng.range(-hz, hz);
        if (!sea(px, pz) || !sea(px + 9, pz) || !sea(px - 9, pz) || !sea(px, pz + 9) || !sea(px, pz - 9)) continue;
        if (this.all.some((o) => !o.loop && Math.hypot(o.pose.x - px, o.pose.z - pz) < 21)) continue;
        // Not on the way of a yacht that comes home.
        if (ways.some((l) => l.gx.some((lx, k) => Math.abs(lx - px) < 11 && Math.abs(l.gz[k]! - pz) < 11))) continue;
        this.lay(id++, rng.chance(0.18) ? 'trawler' : 'moored', px, pz, 0, rng.pick([WHITE, WHITE, WHITE, 0x20365c, 0xf0e6cf, 0x7a2230, 0x2f6b55]), rng.pick([0x2f4d77, 0xf4f2ea, 0x6b2b2f])).swings = true;
        i++;
      }
    }
    for (const [x, z, a] of CAMBER) this.lay(id++, 'trawler', x, z, (a * Math.PI) / 180, rng.pick([0x2b5f9e, 0x9c2f2a, 0x2f6b55, 0xd8d3c4, 0x33383d]), rng.pick([0xe8862a, 0xe9d9a0, WHITE]));
  }

  // ---------------------------------------------------------------- the plan of a day

  private line(c: Craft, side: 0 | 1, from: number, to: number): Line {
    const known = this.lines.get(c)!, key = side * 64 + from * 8 + to;
    let l = known.get(key);
    if (!l) {
      const info = c.cruise ? { ...BOATS[c.model], speed: c.cruise } : BOATS[c.model];
      // Our berth number 1 can have its own way.
      const own = c.aside && (side ? to : from) === 1 ? c.aside : null;
      const legs = own ? own[side] : side ? c.back! : c.out, other = own ? own[side ? 0 : 1] : side ? c.out : c.back ?? c.out;
      const [ours, theirs] = c.berths ?? [[], []];
      // A place far out at sea needs no berth.
      const at = (s: 0 | 1, k: number) => (s ? theirs : ours)[k - 1] ?? ([0, 0] as const);
      known.set(key, (l = new Line(aside(legs, at(side, from), at(side ? 0 : 1, to), Math.min(250, info.length * 6)), info, false, headingAtEnd(other, info), c.takes)));
    }
    return l;
  }

  private rota(c: Craft, which: number): Rota {
    const steps = this.rotates(c, which);
    let r = steps.next();
    while (!r.done) r = steps.next();
    return r.value;
  }

  /** The weekly plan of a service in one season. It is made only once, in small steps. */
  private *rotates(c: Craft, which: number): Generator<void, Rota> {
    const known = this.rotas.get(c)!;
    let r = known.get(which);
    if (!r) {
      const cross = [this.line(c, 0, 0, 0).duration, this.line(c, 1, 0, 0).duration] as const;
      const list = week(c.table!, which).map((d) => (c.arrivals && d.side ? { ...d, at: (d.at - cross[1] + WEEK) % WEEK } : d)).sort((a, b) => a.at - b.at);
      const [ours, theirs] = c.berths ?? [[], []];
      yield;
      known.set(which, (r = yield* rotating(list, c.boats, cross, c.turn, [ours.length + (c.aside ? 2 : 1), c.arrivals ? c.boats : theirs.length + 1])));
    }
    return r;
  }

  /** All trips that begin between three o'clock on this day and three o'clock on the next one. */
  private *plan(day: number): Generator<void, Trip[]> {
    const done: Trip[] = [];
    const date = new Date(day * DAY * 1000), month = date.getUTCMonth() + 1, monday = (day + 3) % 7;
    const summer = Math.sin(((month * 30.4 + date.getUTCDate() - 111) / 365) * Math.PI * 2), warm = month > 3 && month < 11;
    const noon = 12.1 + (warm ? 1 : 0), half = 6.1 + 2.2 * summer;
    const today: Today = { weekday: monday, light: [noon - half, noon + half], warm, ships: [] };
    let n = 0;
    for (const [k, c] of CRAFTS.entries()) {
      const boats = this.fleets.get(c)!;
      const trips: Trip[] = [];
      const add = (boat: Boat, side: 0 | 1, due: number, line: Line) => void trips.push({ boat, line, side, day, due, start: due, end: due + line.duration });
      if (c.table) {
        const which = weekOf(c.table, day);
        // open() needs these at once.
        yield* this.rotates(c, weekOf(c.table, day, true));
        for (const i of boats.keys()) {
          this.home(c, i, day);
          yield;
        }
        const rota = which < 0 ? null : yield* this.rotates(c, which), lines = this.lines.get(c)!;
        for (const r of rota?.runs ?? []) {
          const at = (r.at - monday * DAY + WEEK) % WEEK;
          // The first hours of the next day belong to this one.
          const week = Math.floor((day + 3 + Math.floor(at / DAY)) / 7);
          if (at < DAWN || at >= DAY + DAWN) continue;
          const known = lines.size;
          add(boats[boatIn(rota!, r.boat, week)]!, r.side, day * DAY + at, this.line(c, r.side, r.from, r.to));
          if (lines.size > known) yield;
        }
      } else for (const [side, at, boat] of c.plan!(new Rng(day * 131 + k * 7919 + 17), today)) add(boats[boat ?? 0]!, side, day * DAY + at, this.line(c, side, boat ?? 0, boat ?? 0));
      trips.sort((a, b) => a.due - b.due);
      const before = new Map<Boat, Trip>();
      for (const t of trips) {
        this.settle(t, c, before.get(t.boat), done);
        before.set(t.boat, t);
        done.push(t);
        if (c.rank === 1) today.ships.push(t);
        if (++n % 4 === 0) yield;
      }
    }
    return done;
  }

  /** The boat waits at its berth until its whole way is free. */
  private settle(t: Trip, c: Craft, before: Trip | undefined, done: readonly Trip[]): void {
    const first = Math.max(t.due, before ? before.end + c.turn : 0), step = c.rank < 2 ? 60 : 15;
    const near = done.filter((o) => o.boat !== t.boat && o.end > first && o.start < first + c.patience + t.line.duration);
    let start = first;
    for (; start <= first + c.patience; start += step) {
      const s = start;
      if (!near.some((o) => (c.rank < 2 && o.boat.info.kind === 'ship' && this.together(t, s, o)) || clash(t, s, o))) break;
    }
    if (start > first + c.patience) {
      this.forced++;
      start = first;
    }
    t.start = start;
    t.end = start + t.line.duration;
  }

  /** Two large ships never meet in the narrow entrance, and there is some time between them. */
  private together(a: Trip, start: number, b: Trip): boolean {
    const [a0, a1] = a.line.gate, [b0, b1] = b.line.gate;
    return start + a0 < b.start + b1 + 900 && b.start + b0 < start + a1 + 900;
  }

  private open(day: number): void {
    this.day = day;
    for (const d of this.days.keys()) if (Math.abs(d - day) > 1) this.days.delete(d);
    for (const b of this.all) if (b.moves && !b.loop) b.trips = [];
    const lists = new Map<Boat, Trip[]>();
    for (const d of [day - 1, day, day + 1]) for (const t of this.days.get(d) ?? []) {
      const list = lists.get(t.boat);
      if (list) list.push(t);
      else lists.set(t.boat, [t]);
    }
    // With another timetable the boats begin the day at other berths. In the evening before nobody knows about that.
    for (const [c, boats] of this.fleets) if (c.table) for (const d of [day - 1, day, day + 1]) {
      if (d >= day && weekOf(c.table, d) === weekOf(c.table, d - 1)) continue;
      boats.forEach((boat, i) => {
        const line = this.home(c, i, d), start = d * DAY + DAWN;
        const lies: Trip = { boat, line, side: 0, day: d, due: start, start, end: start, gone: line.duration };
        const list = lists.get(boat);
        if (list) list.push(lies);
        else lists.set(boat, [lies]);
      });
    }
    for (const [b, list] of lists) b.trips = list.sort((x, y) => x.start - y.start || x.end - y.end);
  }

  /** The last trip of a boat before the start of this day. */
  private home(c: Craft, boat: number, day: number): Line {
    const monday = (day + 3) % 7, now = Math.floor((day + 3) / 7), rota = this.rota(c, weekOf(c.table!, day, true));
    let k = boat;
    for (let back = 0; back < 6; back++) {
      k = rota.swap.findIndex((_, i) => boatIn(rota, i, now - back) === boat);
      const r = rota.runs.filter((o) => o.boat === k && (back || o.at < monday * DAY + DAWN)).pop();
      if (r) return this.line(c, r.side, r.from, r.to);
    }
    const [side, berth] = rota.idle[k]!;
    return this.line(c, side ? 0 : 1, 0, berth);
  }

  /** Makes sure that today is planned, and prepares the days beside it a little in each frame. */
  private calendar(now: number): void {
    const day = dayOf(now);
    if (day !== this.day) {
      this.planned(day, Infinity);
      this.open(day);
    }
    const next = this.days.has(day + 1) ? day - 1 : day + 1;
    if (!this.days.has(next) && this.planned(next, PER_FRAME)) this.open(day);
  }

  /** Works on the plan of a day. Returns true when it is complete. */
  private planned(day: number, steps: number): boolean {
    if (this.days.has(day)) return true;
    if (this.work?.day !== day) this.work = { day, steps: this.plan(day) };
    for (let i = 0; i < steps; i++) {
      const r = this.work.steps.next();
      if (!r.done) continue;
      this.days.set(day, r.value);
      this.work = null;
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- one frame

  /**
   * "now" = local clock in seconds since 1970. "sail" is 0 when nobody goes sailing: at night, in rain, fog or a gale.
   * When the clock is moved, the boats do not race: they fade out here and in again at their new places.
   */
  update(dt: number, now: number, windYaw: number, sail: number, warping = false): void {
    const real = Math.max(0, Math.min(0.5, now - this.last));
    this.last = now;
    if (dt > 0) {
      const gap = now - this.time;
      this.leaping ||= warping || Math.abs(gap) > LEAP;
      // A small difference disappears with a little more or less speed.
      this.time += this.leaping ? Math.min(real, dt) : real * (1 + Math.max(-0.02, Math.min(0.02, gap * 0.02)));
    }
    if (this.leaping && dt > 0) {
      for (const b of this.all) {
        if (!b.moves || b.veil) continue;
        b.placeAt(now, p);
        b.veil = Math.hypot(p.x - b.pose.x, p.z - b.pose.z) > 3;
      }
      this.hidden += dt;
      // Another day needs its plan first: some more frames.
      if (this.hidden >= FADE && !warping && this.planned(dayOf(now), PER_FRAME * 4)) {
        this.leaping = false;
        this.hidden = 0;
        this.time = now;
        for (const b of this.all) {
          if (b.loop) b.away = !b.wants;
          b.fresh = b.veil;
          b.veil = false;
        }
      }
    } else if (!this.leaping) this.calendar(this.time);
    this.moving.length = 0;
    let n = 0;
    for (const b of this.all) {
      if (!b.moves) {
        if (b.swings) b.pose.yaw = windYaw + 0.12 * Math.sin(this.time * 0.05 + b.id * 2.4) + 0.08 * Math.sin(b.id * 7.7);
        continue;
      }
      b.time = this.time;
      if (b.loop) b.wants = ++n <= Math.round(this.yachts * sail);
      const v = b.placeAt(this.time, p);
      if (Math.hypot(p.x - b.pose.x, p.z - b.pose.z) > 3 + v * real * 1.5) b.fresh = true;
      if (dt > 0) {
        b.a += (Math.max(-3, Math.min(3, (v - b.v) / dt)) - b.a) * Math.min(1, dt * 2);
        b.v = v;
        const { since, until } = b.rest(this.time);
        b.laid = since > 900 && until > 1500;
        // From one plan to another a boat can change its berth: once a week in the night at most. It fades out before that.
        if (!this.leaping) {
          b.veil = until > 0 && until < FADE;
          if (b.veil) {
            b.placeAt(this.time + until + 0.001, q);
            b.veil = Math.hypot(q.x - p.x, q.z - p.z) > 3;
          }
        }
      }
      b.pose.x = p.x;
      b.pose.z = p.z;
      b.pose.yaw = p.yaw;
      if (b.v > 0.05 && !b.away) this.moving.push(b);
    }
  }
}

/**
 * Seconds of the local clock since 1970. "hours" only has whole seconds, so it gives the time zone and the instant gives
 * the rest: the boats need a clock that runs smoothly.
 */
export function wallClock(now: Date, hours: number): number {
  const s = now.getTime() / 1000;
  let zone = Math.round((hours * 3600 - (s % DAY)) / 900) * 900;
  if (zone > DAY / 2) zone -= DAY;
  if (zone < -DAY / 2) zone += DAY;
  return s + zone;
}
