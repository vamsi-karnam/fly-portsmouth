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

/** Takes these buildings out, each with its rear wing. Their outlines shrink to a point, so they leave no shade on the ground and no shape on the map. */
export function clearWays(region: RegionData): RegionData {
  const { start, xs, zs } = region.rings;
  const clear = (k: number) => {
    region.flags[k]! |= BUILDING_FLAG.landmark;
    const first = start[k]!, end = start[k + 1]!;
    xs.fill(xs[first]!, first, end);
    zs.fill(zs[first]!, first, end);
  };
  for (const list of [ON_TRACK, ON_STREET]) {
    for (const k of list[`${region.i}_${region.j}`] ?? []) {
      clear(k);
      if (k + 1 < region.count && region.flags[k + 1]! & BUILDING_FLAG.wing) clear(k + 1);
    }
  }
  return region;
}
