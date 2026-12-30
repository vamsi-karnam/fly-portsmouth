/** Jumps of the gull for the map and the challenges, and texts for the way to a place. */
import type { GameContext } from '../core/contracts';
import type { LandmarkInfo } from '../landmarks/catalogue';
import { clamp, distanceText } from './dom';

export const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;

/** Heading from one place to another, radians, 0 = north, clockwise. */
export const heading = (dx: number, dz: number): number => Math.atan2(dx, -dz);

/** "1.2 km to the north-east". */
export function wayText(dx: number, dz: number): string {
  const way = WAYS[(Math.round((heading(dx, dz) / Math.PI) * 4) + 8) % 8]!;
  return `${distanceText(Math.hypot(dx, dz))} to the ${way}`;
}

/** What another part asks a panel to show when it opens: a place on the map, a card in the album. The panel takes it. */
export const wish: { place: LandmarkInfo | null; card: LandmarkInfo | null } = { place: null, card: null };

/** The gull can leave the city boundary by about 200 m over the sea. A part of that, so the edge is wide enough to see from. */
const SEA_ROOM = 50;

/**
 * Distance from which a landmark counts as seen. The sea forts stand outside the area of the game, so there the distance
 * reaches back to the place where the gull has to turn round.
 */
export const sightRadius = (l: LandmarkInfo, boundaryDistance: number): number => l.radius + Math.max(0, -boundaryDistance - SEA_ROOM);

/** Puts the gull in the air a little away from a place, with the place in front of it. */
export function flyTo(ctx: GameContext, l: { x: number; z: number; radius: number }): void {
  const { world, player } = ctx;
  const top = world.surface(l.x, l.z).y;
  const edge = world.boundaryDistance(l.x, l.z);
  const away = edge < 0 ? -edge + 40 : clamp(l.radius * 0.6, 50, 180);
  let best = -Infinity;
  let spot = { x: l.x, y: top + 40, z: l.z + away };
  const here = heading(player.position.x - l.x, player.position.z - l.z);
  for (let i = 0; i < 16; i++) {
    const a = here + (i * Math.PI) / 8;
    const x = l.x + Math.sin(a) * away;
    const z = l.z - Math.cos(a) * away;
    const floor = world.surface(x, z).y;
    // Inside the city, over low ground, and near to the side from which the player comes.
    const good = Math.min(60, world.boundaryDistance(x, z)) - floor * 1.5 - Math.min(i, 16 - i) * 2;
    if (good > best) {
      best = good;
      // Houses that are not loaded yet can stand here, so the gull keeps well above the ground.
      spot = { x, y: Math.max(floor + 32, Math.min(top + 6, 150)), z };
    }
  }
  player.teleport(spot.x, spot.y, spot.z, heading(l.x - spot.x, l.z - spot.z));
}
