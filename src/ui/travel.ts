/** Jumps of the gull for the map and the challenges, and texts for the way to a place. */
import { inHayling } from '../core/areas';
import type { GameContext } from '../core/contracts';
import type { LandmarkInfo } from '../landmarks/catalogue';
import JUMPS from './jumps.json';
import { clamp, distanceText } from './numbers';
import type { Ui } from './ui';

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

/**
 * Places to jump to for each landmark: distance and height above the sea in metres, and the free directions as 16 bits
 * (bit 0 = the gull stands north of the landmark, then clockwise). tests/jumps.test.ts finds them with the whole city, which
 * is not loaded yet when the gull jumps, and proves for each of them that the postcard comes.
 */
const PLACES: Partial<Record<string, readonly number[]>> = JUMPS;

export interface Jump {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** The place `away` metres from a landmark in one of 16 directions, with the landmark ahead. */
export function placeAt(l: { x: number; z: number }, away: number, y: number, direction: number): Jump {
  const a = (direction * Math.PI) / 8;
  return { x: l.x + Math.sin(a) * away, y, z: l.z - Math.cos(a) * away, yaw: a + Math.PI };
}

/** The known jump that is nearest to the side from which the player comes. */
export function knownJump(l: { id?: string; x: number; z: number }, from: { x: number; z: number }): Jump | null {
  const known = PLACES[l.id ?? ''];
  if (!known) return null;
  const [away = 0, y = 0, free = 0] = known;
  const here = (heading(from.x - l.x, from.z - l.z) * 8) / Math.PI;
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < 16; i++) {
    const turn = Math.abs(((((i - here) % 16) + 24) % 16) - 8);
    if ((free >> i) & 1 && turn < least) {
      best = i;
      least = turn;
    }
  }
  return best < 0 ? null : placeAt(l, away, y, best);
}

/** The longest wait for Hayling Island before a jump, seconds. */
const PATIENCE = 30;
/** Counts the jumps, so that a late answer does not move a gull that has gone elsewhere. */
let jumps = 0;

/** Does "go" when the place is in the world: at once in Portsmouth, and after a moment when Hayling Island must load first. */
export function reach({ ctx, hud }: Pick<Ui, 'ctx' | 'hud'>, x: number, z: number, go: () => void): void {
  const mine = ++jumps;
  if (ctx.areas.open || !inHayling(x, z)) return go();
  hud.toast('Hayling Island is loading. This takes a few seconds.', PATIENCE + 1, 'One moment');
  const late = new Promise<never>((_, fail) => setTimeout(() => fail(new Error('too late')), PATIENCE * 1000));
  Promise.race([ctx.areas.wake(), late]).then(() => {
    if (mine !== jumps) return;
    hud.hush();
    go();
  }, () => mine === jumps && hud.toast('Hayling Island did not load. Check your connection and try again.', 6));
}

/** Puts the gull in the air a little away from a place, with the place in front of it. */
export function flyTo(ui: Pick<Ui, 'ctx' | 'hud'>, l: { id?: string; x: number; z: number; radius: number }): void {
  reach(ui, l.x, l.z, () => jumpTo(ui.ctx, l));
}

function jumpTo(ctx: GameContext, l: { id?: string; x: number; z: number; radius: number }): void {
  const { world, player } = ctx;
  const known = knownJump(l, player.position);
  if (known) return player.teleport(known.x, known.y, known.z, known.yaw);
  const top = world.surface(l.x, l.z).y;
  const away = clamp(l.radius * 0.6, 50, 180);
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
