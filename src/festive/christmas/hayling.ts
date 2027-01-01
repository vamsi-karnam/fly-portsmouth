/**
 * Christmas at Hayling Island: strings of lights over the two shopping streets of Mengham, and the Tree of Light, an old
 * yew in the churchyard of St Peter's in Northney. The strings are an estimate: only the lights of the village centre and
 * their first day have a source (https://content.govdelivery.com/accounts/UKHAVANT/bulletins/3f9caeb).
 */
import type { P3 } from '../../landmarks/kit';
import { PARTY, WARM, WHITE } from './decor';
import type { Place } from './place';

/** Both ends of each string were measured on the walls of the city model, in Elm Grove and then in Mengham Road. */
const STRINGS: readonly (readonly [x0: number, z0: number, x1: number, z1: number])[] = [
  [9192.7, 733.6, 9212.4, 731.8], [9195.6, 747.6, 9212.7, 746], [9196.9, 761.7, 9214.4, 760.1], [9198.5, 781.4, 9216.8, 780.3],
  [9231, 817.6, 9231.7, 836.1], [9242, 815.4, 9242.7, 836], [9258.4, 813.4, 9259.2, 836], [9269.5, 815.5, 9270.2, 836.3], [9286, 815.3, 9286.7, 836.4],
];
/** Under the gutters, and over the roof of a bus, metres. */
const HIGH = 5.5;

const MENGHAM = { x: 9225, z: 790 }, YEW = { x: 10_072.5, z: -3211.8 };

/** Turns of the string of lights round the yew, and its bulbs. */
const TURNS = 11, BULBS = 460;
/** The crown of the yew model: from this height to that one above the ground, and its widest radius, metres. */
const CROWN = { from: 2.6, to: 11.2, wide: 4.5 } as const;

export const hayling: readonly Place[] = [
  {
    id: 'mengham', ...MENGHAM, size: 75,
    parts: [(b) => {
      b.foot = b.floor(0, 0);
      STRINGS.forEach(([x0, z0, x1, z1], k) => {
        const [ax, az, cx, cz] = [x0 - MENGHAM.x, z0 - MENGHAM.z, x1 - MENGHAM.x, z1 - MENGHAM.z];
        const a: P3 = [ax, b.floor(ax, az) + HIGH, az], c: P3 = [cx, b.floor(cx, cz) + HIGH, cz], up = (p: P3): P3 => [p[0], p[1] + 0.22, p[2]];
        b.string(a, c, 0.55, 0.45, k & 1 ? [WHITE] : PARTY, { size: 0.4, wire: 0x22262a }).string(up(a), up(c), 0.25, 0.34, WARM, { size: 0.26, wire: 0x22262a });
      });
    }],
  },
  {
    // "Tree of Light", https://www.achurchnearyou.com/church/16737/ . The register of old yews has one tree in this churchyard, so it is this one.
    id: 'tree-of-light', ...YEW, size: 8,
    parts: [(b) => {
      const ground = (b.foot = b.floor(0, 0));
      for (let i = 0; i < BULBS; i++) {
        const t = ((i + 0.5) / BULBS) ** 0.86, a = t * TURNS * Math.PI * 2, e = (t - 0.22) / 0.82;
        // The crown is no smooth egg, and nobody hangs lights with a ruler.
        const r = CROWN.wide * Math.sqrt(Math.max(0.02, 1 - e * e)) * (1 + 0.05 * Math.sin(a * 3.7)) + 0.12, y = ground + CROWN.from + (CROWN.to - CROWN.from) * t + 0.3 * Math.sin(a * 2.3);
        b.bulb(Math.cos(a) * r, y, Math.sin(a) * r, WARM, { size: 0.42, day: 0.15 });
      }
      b.pool(0, 0, 7.5, WARM, 0.3);
    }],
  },
];
