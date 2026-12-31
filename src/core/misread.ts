import { BUILDING_FLAG, type RegionData } from './city';

/**
 * Outlines that stand on a running line: the LiDAR survey saw parked trains, platform roofs and the viaduct at The Hard as
 * houses. The railway (src/rail) draws the real things there. Square of the city, then the numbers of its buildings.
 * Made with the rule "an estimated outline, crossed by a track, and higher than the rails"; tests/rail.test.ts checks it.
 */
export const ON_TRACK: Readonly<Record<string, readonly number[]>> = {
  '-1_-3': [342], '-2_-3': [395], '-2_-4': [297], '-3_-4': [222, 226],
  '0_-1': [1581, 1704, 1705, 1706, 1736, 2577, 2578, 2579, 2580, 2581, 2582, 2583, 2584, 2585, 2586, 2587, 2588, 2589, 2601, 5211, 5212, 5215, 5216,
    5217, 5218, 5221, 5222, 5223, 5246, 5247, 5248, 5249, 5250, 5251, 5252, 5253, 5256, 5258],
  '0_0': [22], '1_-1': [1418, 13833, 13836, 13837], '1_-3': [1738, 5503, 5504],
};

/**
 * Outlines that stand on a street, in the same form. The survey saw the raised lanes of the motorways, the ramps of road bridges
 * and a few lorries as houses, and some real houses made room for a street after 2020. The rule: an outline that is
 * an estimate or has walls lower than a van, with a fifth or more of its ground on the way of the vehicles. tests/misread.test.ts finds them again and compares.
 */
export const ON_STREET: Readonly<Record<string, readonly number[]>> = {
  '-1_-3': [1705, 1706, 1716, 1717], '-1_0': [26, 789, 790],
  '0_-1': [317, 441, 627, 628, 822, 1458, 2650, 2651, 2652, 2654, 2655, 3298, 3299, 3300, 3301, 3525, 3526],
  '0_-2': [178, 746, 765, 1357, 1358, 1359, 1360], '0_-3': [632, 633], '0_0': [542, 546, 1577, 3386, 5760], '1_-1': [17788, 21119, 21120],
  '1_-2': [1069, 8348, 8349, 8350, 8351, 8352, 8353, 8354, 8355, 8356, 8358, 8360, 8362, 8364, 8365, 8367],
  '1_-3': [484, 485, 487, 606, 609, 1409, 5544, 5897], '1_0': [5843, 6897], '2_-3': [435, 918, 2406, 2408, 3543, 4671, 4672, 4673, 4674],
  '2_-1': [103], '2_0': [1005],
};

/**
 * Crowns of trees that the survey took for houses, where its own layer of plants has a gap. The first one that a player found stood on the
 * pavement in front of Brunel House, on the very place of a mapped tree. The rule: an estimated outline without a real building beside it,
 * and a surface so rough that more than 60 % of it leaves a plane of three by three metres by over 0.7 m. In real roofs that is 14 %, in known crowns 84 %.
 * Each one was looked at in the heights of the survey; stair towers and the like stay. After a new build of the city the numbers must be made again.
 */
export const ON_TREE: Readonly<Record<string, readonly number[]>> = {
  '-1_-1': [739],
  '-1_-3': [2052],
  '-1_0': [29],
  '0_-1': [195, 328, 398, 610, 849, 960, 1251, 1504, 1580, 1602, 2383, 2384, 2393, 2598, 2599, 2600, 2602, 2603, 2630, 2631, 2724, 3486, 3487,
    3537, 3538, 3967, 4261, 4807, 5127, 5142, 5143, 5144, 5171, 5172, 5224, 5513, 5515, 5574],
  '0_-2': [492, 683, 1341, 1342, 1374, 4375, 4377, 4391, 5452],
  '0_-3': [442, 1898, 1900, 1903, 1905],
  '0_0': [73, 657, 1011, 2635, 3182, 3183, 3278, 3387, 3431, 3724, 5042, 5043, 5044, 5045, 5049, 5050, 5051, 5466, 5468, 5673, 5815, 6399, 6633,
    7071, 7073, 7411, 7413, 8083],
  '1_-1': [10622],
  '1_-2': [1412, 1525, 1750, 2071, 3411, 3428, 3604, 3730, 7904, 9778, 9794, 9848, 9850, 11925],
  '1_-3': [482, 1223, 1444, 1574, 1732, 1736, 2161, 3849, 3851, 3853, 3854, 3855, 3858, 3859, 3861, 3863, 3865, 3867, 3912, 3913, 3914, 3915, 5538,
    5540, 5542, 5543, 5550, 5551, 5893, 5895, 5899, 5900, 7472, 7474, 8292, 8294, 8667, 8719, 9022, 9095, 9396, 9400, 9402, 9404, 9405],
  '1_-4': [834],
  '1_0': [309, 342, 376, 380, 1960, 4609, 4610, 4611, 6308, 6310, 6895, 6896, 6898, 6899, 7656, 17842, 17843, 21850],
  '2_-3': [917, 1975, 2450, 2454, 2455, 4406, 4449, 4604, 4606, 4662, 4669, 4670, 4678, 4680, 4682],
  '2_0': [42, 201],
};

/** The trees themselves, where the game had none so close: x, z and height, metres. */
export const CROWNS: Readonly<Record<string, readonly number[]>> = {
  '-1_-1': [-134, -902, 9],
  '-1_-3': [-588, -5412, 10],
  '-1_0': [-43, 612, 7],
  '0_-1': [1774, -1508, 9, 1770, -1514, 9, 1348, -870, 8, 1354, -870, 8, 48, -236, 10, 918, -212, 10, 920, -216, 9, 1328, -1716, 13, 142, -48, 7,
    376, -2, 16, 1394, -1694, 12, 864, -166, 12, 858, -166, 12, 1434, -706, 10, 614, -338, 12, 1848, -1928, 12, 1424, -1540, 9, 1374, -768, 14,
    1378, -772, 12, 145, -129, 12, 452, -22, 12, 594, -78, 15, 1110, -310, 11, 1106, -310, 10, 1130, -198, 16],
  '0_-2': [462, -2082, 5, 1844, -3098, 16, 932, -2344, 13, 546, -2088, 15, 764, -2658, 14, 956, -2372, 13, 530, -2066, 13],
  '0_-3': [514, -4984, 10, 506, -4990, 10, 818, -5126, 13, 648, -5360, 7],
  '0_0': [1343, 1221, 7, 206, 432, 11, 366, 0, 16, 1378, 340, 14, 1374, 340, 9, 598, 560, 14, 712, 198, 10, 1239, 1779, 14, 846, 320, 15,
    1574, 1514, 12, 958, 998, 16, 64, 514, 13, 58, 490, 13, 64, 488, 12, 36, 494, 12, 48, 492, 12, 1366, 144, 12, 1782, 614, 13],
  '1_-1': [2032, -646, 16],
  '1_-2': [2796, -3888, 15, 3180, -3720, 11, 3858, -3162, 14, 2754, -3412, 16, 3702, -2744, 10, 3018, -2848, 12, 2710, -3920, 13, 3520, -3596, 14, 2844, -3648, 16],
  '1_-3': [2580, -5852, 11, 3680, -4996, 16, 2566, -4870, 10, 3466, -4200, 12, 3644, -4342, 10, 3542, -4922, 11, 2928, -4294, 16, 2522, -4816, 16,
    2382, -4312, 14, 3816, -4296, 9, 2410, -4926, 12, 2528, -4826, 14, 2510, -4784, 16, 2620, -4032, 13, 2272, -4854, 16, 2374, -4314, 13,
    3876, -4292, 12, 3870, -4286, 11, 2564, -4968, 16, 2562, -4982, 11, 2924, -4426, 16, 3952, -4288, 12, 2198, -4936, 16, 2222, -4900, 16,
    2218, -4906, 13, 2244, -4880, 16, 2422, -4346, 12, 2554, -4146, 14, 3938, -4288, 12],
  '1_-4': [2090, -6086, 11],
  '1_0': [3916, 20, 16, 3907, 28, 15, 2618, 1120, 13, 3934, 132, 11, 3474, 214, 13, 3930, 164, 15, 3930, 172, 15, 2938, 136, 12, 2944, 138, 10, 3242, 440, 9, 3240, 446, 7,
    3420, 184, 16],
  '2_-3': [5502, -4928, 8, 5510, -4934, 8, 4559, -5167, 16, 5636, -5044, 9, 5624, -5174, 11, 5686, -5090, 8, 4128, -4434, 10, 5010, -4478, 10, 5138, -5280, 9, 4334, -4424, 9,
    5354, -5322, 15],
  '2_0': [4256, 280, 12],
};

/** Puts these trees to the others of the square. */
function plant(region: RegionData, more: readonly number[]): void {
  const { count, x, z, height, kind } = region.trees, n = more.length / 3;
  const longer = (from: Float32Array, axis: number) => {
    const out = new Float32Array(count + n);
    out.set(from);
    for (let i = 0; i < n; i++) out[count + i] = more[i * 3 + axis]!;
    return out;
  };
  // Kind 0 is a tree with leaves.
  const kinds = new Uint8Array(count + n);
  kinds.set(kind);
  region.trees = { count: count + n, x: longer(x, 0), z: longer(z, 1), height: longer(height, 2), kind: kinds };
}

/** Takes these buildings out, each with its rear wing. Their outlines shrink to a point, so they leave no shade on the ground and no shape on the map. Trees come where a tree was meant. */
export function clearWays(region: RegionData): RegionData {
  const { start, xs, zs } = region.rings;
  const clear = (k: number) => {
    region.flags[k]! |= BUILDING_FLAG.landmark;
    const first = start[k]!, end = start[k + 1]!;
    xs.fill(xs[first]!, first, end);
    zs.fill(zs[first]!, first, end);
  };
  for (const list of [ON_TRACK, ON_STREET, ON_TREE]) {
    for (const k of list[`${region.i}_${region.j}`] ?? []) {
      clear(k);
      if (k + 1 < region.count && region.flags[k + 1]! & BUILDING_FLAG.wing) clear(k + 1);
    }
  }
  const more = CROWNS[`${region.i}_${region.j}`];
  if (more) plant(region, more);
  return region;
}
