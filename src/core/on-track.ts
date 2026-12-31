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

/** Hides these buildings in the same way as those that a landmark model replaces. */
export function clearTracks(region: RegionData): RegionData {
  for (const k of ON_TRACK[`${region.i}_${region.j}`] ?? []) region.flags[k]! |= BUILDING_FLAG.landmark;
  return region;
}
