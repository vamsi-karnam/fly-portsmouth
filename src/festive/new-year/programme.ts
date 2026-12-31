/**
 * New Year over the whole city: two minutes of shells from places all over Portsmouth, so there is always something to see
 * above the gull. Like the Bonfire Night show it is a list from a fixed seed. No screen code here.
 *
 * The first shells open at midnight, so their rockets start about five seconds earlier.
 */
import { Rng } from '../../core/rng';
import { FORM, HUES as H, shellOf, span, TRICK, type Fire, type Hue, type Kind } from '../bonfire/programme';
import { NEW_YEAR_SECONDS } from '../calendar';

/** Distance between the places in a row, metres, and the rows from north to south. They follow the outline of the city. */
const GAP = 1250;
const ROWS: readonly (readonly [z: number, from: number, to: number])[] = [
  [-7118, -625, 3125], [-6035, 0, 5000], [-4953, -4375, 5625], [-3870, -3750, 5000], [-2788, -3125, 5625],
  [-1705, -2500, 5000], [-623, -1875, 5625], [460, -1250, 5000], [1543, -625, 3125],
];

export interface Place {
  x: number;
  z: number;
  /** The lamp that takes the light. Neighbours have different ones. */
  lamp: number;
  /** One of the places in between. Its shells have all their stars only near the gull. */
  between: boolean;
}

const line = (from: number, to: number, gap: number, z: number, lamp: number, between: boolean): Place[] =>
  Array.from({ length: Math.round((to - from) / gap) + 1 }, (_, i) => ({ x: from + i * gap, z, lamp: (i + lamp) % 4, between }));

/** Where the rockets start. The first ones light the whole sky up to the horizon. Those in between fill it above the gull. */
export const PLACES: readonly Place[] = [
  ...ROWS.flatMap(([z, from, to], row) => line(from, to, GAP, z, 2 * (row % 2), false)),
  ...ROWS.flatMap(([z, from, to], row) => {
    const next = ROWS[row + 1];
    return [...line(from + GAP / 2, to - GAP / 2, GAP, z, 1, true), ...(next ? line((from + next[1]) / 2, (to + next[2]) / 2, GAP / 2, (z + next[0]) / 2, row + 1, true) : [])];
  }),
];

/** Blocks of stars that this show can need at once, see tests/new-year.test.ts. */
export const CITY_BLOCKS = 832;

/** One effect with the number of its place. */
export type CityFire = Fire & { place: number; lamp: number; between: boolean };

const COLOURS: readonly Hue[] = [H.red, H.blue, H.green, H.lemon, H.pink, H.aqua, H.orange, H.violet];
const BRIGHT: readonly Kind[] = ['peony', 'dahlia', 'chrys', 'peony', 'ring', 'crossette'];
const GOLDEN: readonly Kind[] = ['palm', 'willow', 'crackle', 'palm', 'strobe', 'chrys'];
const MIXED: readonly Kind[] = ['peony', 'palm', 'dahlia', 'crackle', 'ring', 'chrys', 'crossette', 'peony'];
const GOLD: readonly Kind[] = ['palm', 'willow', 'crackle', 'kamuro'];

/** Writes the list place by place, so that a picture can be drawn between two of them. "calm" = fewer and slower shells, and nothing that blinks. */
export function* writing(calm: boolean, ground: (x: number, z: number) => number): Generator<void, CityFire[], void> {
  const list: CityFire[] = [];
  const pace = calm ? 2 : 1;
  for (const [place, { x, z, lamp, between }] of PLACES.entries()) {
    const rng = new Rng(20270101 + place * 7919);
    const y = ground(x, z) + 1;
    let shots = 0;
    const shell = (t: number, kind: Kind, a: Hue, more: Partial<Fire> & { scale?: number; heart?: Hue } = {}, high = rng.range(135, 215)): void => {
      const at = { x: x + rng.range(-330, 330), y: y + high, z: z + rng.range(-330, 330) };
      const from = { x: at.x + rng.range(-24, 24), y, z: at.z + rng.range(-24, 24) };
      const turn = rng.range(0, Math.PI * 2), up = rng.range(0.25, 0.8), l = Math.hypot(1, up);
      const fires = shellOf(t, kind, from, at, a, { scale: rng.range(1.45, 1.95), ...(kind === 'ring' ? { axis: [Math.cos(turn) / l, up / l, Math.sin(turn) / l] } : null), ...more });
      // Every second shell leaves a cloud, and none of those in between. More would hide the sky after a minute.
      const cloud = !between && shots++ % 2 === 0;
      for (const f of fires) {
        if (calm && f.form !== FORM.one) Object.assign(f, { speed: f.speed * 0.8, drag: f.drag * 0.8, fall: f.fall * 0.8, trick: f.trick === TRICK.split ? f.trick : TRICK.none });
        list.push({ ...f, seed: rng.next(), smoke: cloud ? f.smoke : 0, light: f.light * (between ? 0.4 : 0.8), place, lamp, between });
      }
    };
    const pick = (kinds: readonly Kind[], k: number, soft: Partial<Fire> = {}): readonly [Kind, Hue, Partial<Fire> & { heart?: Hue }] => {
      let kind = kinds[(k + place) % kinds.length]!;
      if (calm && kind === 'strobe') kind = 'dahlia';
      const a = GOLD.includes(kind) ? (kind === 'willow' && k % 2 ? H.silver : H.gold) : kind === 'strobe' ? H.white : COLOURS[(k * 3 + place * 5) % 8]!;
      return [kind, a, { ...soft, ...(kind === 'peony' && k % 2 ? { heart: H.white } : null) }];
    };

    // The places in between follow the same three parts, a little lower and closer together in time.
    if (between) {
      const soft = { dim: 2.6 };
      for (let t = rng.range(0.6, 3), k = 0; t < 111.5; t += rng.range(1.7, 2.8) * pace, k++) {
        // One in three goes high, so the sky is not empty above the others.
        shell(t, ...pick(t < 36 ? BRIGHT : t < 64 ? GOLDEN : MIXED, k, t > 104 ? soft : {}), k % 3 === 1 ? rng.range(220, 310) : rng.range(100, 190));
      }
      yield;
      continue;
    }
    // Midnight: the whole sky at once.
    shell(0, place % 3 === 1 ? 'chrys' : 'kamuro', place % 3 === 1 ? H.silver : H.gold, { heart: COLOURS[place % 8] }, 165 + (place % 4) * 12);
    let k = 0;
    // Colours, then gold and silver, then everything.
    for (let t = rng.range(2.5, 6); t < 104; t += rng.range(2.8, 4.4) * pace, k++) {
      shell(t, ...pick(t < 36 ? BRIGHT : t < 64 ? GOLDEN : MIXED, k));
      if (t > 64 && k % 3 === 0) shell(t + 0.15, 'peony', COLOURS[(k + place) % 8]!, { light: 0.5 });
    }
    // The last quarter of a minute: gold behind colours. It overlaps, so the light stays steady.
    const soft = { light: 0.5, dim: 2.6 };
    for (let t = 104 + rng.range(0, 1.6); t < 111; t += rng.range(2.3, 3.2) * pace, k++) shell(t, ...pick(['willow', 'peony', 'chrys', 'peony'], k, soft));
    const last = place % 3 === 0;
    shell(111.8 + rng.range(-0.4, 0.4), last ? 'kamuro' : 'peony', last ? H.gold : COLOURS[(place * 5) % 8]!, { ...soft, stars: 140 }, 200);
    if (!last && !calm) shell(115.6 + rng.range(-0.3, 0.3), 'chrys', H.silver, { ...soft, stars: 100, heart: COLOURS[place % 8] }, 160);
    yield;
  }
  list.sort((p, q) => p.t - q.t);
  return list;
}

/** A shell has all its stars up to the first distance and the fewest from the second one on, metres. */
const RICH = 700, POOR = 2600, FEWEST = 0.12;
/** The same for the places in between, but beyond the last distance they have none: the others are enough at the horizon. */
const FULL = 900, THIN = 1900, LAST = 3600;
/** Beyond this distance nobody misses the rising stars, metres. */
const RISING = 1800;
/** Beyond these distances nobody misses the flash of a burst and its shine on the clouds. */
const SHINES = 2600, SHINES_BETWEEN = 850;
export const shines = ({ between }: Pick<CityFire, 'between'>, far: number): boolean => far < (between ? SHINES_BETWEEN : SHINES);

/** How many of its stars an effect needs at this distance of its place, as a share. */
export function richness({ form, between }: Pick<CityFire, 'form' | 'between'>, far: number): number {
  if (form === FORM.one) return far < (between ? 850 : RISING) ? 1 : 0;
  if (between) return far > LAST ? 0 : Math.max(FEWEST, Math.min(1, (THIN - far) / (THIN - FULL)));
  return Math.max(FEWEST, 1 - (1 - FEWEST) * Math.max(0, (far - RICH) / (POOR - RICH)));
}

/** The whole list at once, for the tests. */
export function writeNewYear(calm = false, ground: (x: number, z: number) => number = () => 4): CityFire[] {
  const work = writing(calm, ground);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** The last spark is dark at this time, seconds after midnight. */
export const lastSpark = (list: readonly Fire[]): number => list.reduce((end, f) => Math.max(end, f.t + span(f)), 0);
export { NEW_YEAR_SECONDS };
