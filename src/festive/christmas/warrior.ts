/**
 * HMS Warrior: about 1,000 lights on the fore mast and its yards make the shape of a Christmas tree, with a star of 2.5 m
 * on the top. The pictures show the tree from ahead. The strings to the deck in front of and behind the mast are an estimate:
 * without them the tree would be a single line for a gull that comes from Gunwharf Quays. https://shapingportsmouth.co.uk/hms-warriors-tree-mendous-lights-make-a-festive-return/
 * The colour is not in the source: warm white is an estimate.
 */
import { mix, type P3 } from '../../landmarks/kit';
import { type Decor, WHITE } from './decor';
import type { Place } from './place';

/** Fore mast of the model in landmarks/models/dockyard.ts: place along the ship, thickness, and [height, length] of the yards. */
const MAST = { z: -33, r: 0.52, top: 51.5 };
export const YARDS = [[22.5, 31], [33.5, 23], [43.5, 15.5], [48.5, 10.5]] as const;

function build(b: Decor): void {
  b.at(0, 0, 0, 63.8, () => {
    // The upper mast stands in front of the lower one.
    const head = MAST.z - MAST.r * 2.5;
    const star: P3 = [0, MAST.top + 1.6, head];
    const front = MAST.z - MAST.r * 2.4 - 0.7;
    const line = (p: P3, q: P3, n: number, sag = 0) => b.string(p, q, sag, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / n, WHITE, { size: 0.55, wire: 0x3a362e });
    // Along each yard, then lines from yard to yard: the outline and the inside of the tree.
    YARDS.forEach(([y, length], i) => {
      line([-length / 2, y + 0.35, front], [length / 2, y + 0.35, front], Math.round(length * 2.4));
      const [y1, l1] = YARDS[i + 1] ?? [MAST.top + 0.6, 0.6];
      const n = [7, 5, 5, 3][i]!;
      for (let k = 0; k < n; k++) {
        const t = (k / (n - 1)) * 2 - 1;
        const [p, q]: [P3, P3] = [[(t * length) / 2, y + 0.35, front], [(t * l1) / 2, y1 - 0.1, front]];
        line(p, q, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) * (Math.abs(t) === 1 ? 2.2 : 1.05)));
      }
    });
    // The lowest branches: from the ends of the lower yard to the rail on both sides, and a trunk of light.
    for (const s of [-1, 1]) {
      // From the top to the deck along the ship, as the stays go.
      for (const [reach, n] of [[13.5, 74], [8.6, 38], [4, 34]] as const) line([s * 0.35, MAST.top - 0.6, head + s * 0.5], [0, 9.4, MAST.z + s * reach], n);
      line([(s * YARDS[0][1]) / 2, YARDS[0][0] + 0.2, front], [s * 6.5, 9.2, front + 1], 34);
      line([s * 7.5, YARDS[0][0] + 0.2, front], [s * 3, 9.2, front + 1], 20);
    }
    line([0, 9, front], [0, YARDS[0][0], front], 26);
    // Star with a frame of steel, seen from both sides of the harbour and from the shore.
    b.star(...star, 1.25, 0xfff0c4, 0, 3.4, 0.3).star(...star, 1.25, 0xfff0c4, 90, 3.4, 0.3);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2, corner = i % 4 === 0 ? 1.28 : i % 4 === 2 ? 0.55 : 0.88;
      b.bulb(Math.sin(a) * corner, star[1] + Math.cos(a) * corner, head - 0.15, 0xfff2d0, { size: 0.55 }).bulb(0, star[1] + Math.cos(a) * corner, head + Math.sin(a) * corner, 0xfff2d0, { size: 0.55 });
    }
    b.bulb(...star, 0xffe2a0, { size: 9 }).bulb(0, mix(22, 48, 0.3), head, 0xffc98a, { size: 30 });
    b.block([[-0.5, head + 0.5], [0.5, head + 0.5], [0.5, head - 0.5], [-0.5, head - 0.5]], MAST.top, star[1] + 1.2, 'Star of HMS Warrior');
  });
}

export const warrior: Place = { id: 'hms-warrior', x: -128.5, z: -230.6, size: 75, water: true, parts: [build] };
