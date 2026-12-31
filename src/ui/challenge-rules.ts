/** The challenges: what to do, where, and when it counts. Pure logic without screen or scene, so the tests can play them. */
import { MEDALS, type Medal } from './store';

/** x, z, height above sea level, radius. */
export type Spot = readonly [x: number, z: number, y: number, radius: number];

interface Base {
  id: string;
  name: string;
  text: string;
  /** The ring that starts it. */
  start: Spot;
  /** Where the first way goes: x and z. */
  towards: readonly [number, number];
  /** For bronze, silver and gold. In the races a good line at full speed brings silver, gold needs the burst too. */
  seconds: readonly [number, number, number];
}
export type Challenge = Base & (
  /** Fly through all rings, quickly. */
  | { kind: 'rings'; rings: readonly Spot[] }
  /** Take so many snacks, quickly. */
  | { kind: 'snatch'; need: number }
  /** Do one thing without a break, for as long as possible. */
  | { kind: 'streak'; test: 'low' | 'ride'; limit: number }
  /** Carry one thing to the place "towards", quickly. There is no end of the time: somebody waits for it. */
  | { kind: 'deliver' }
);

/** Height for "Skim the Solent", metres. */
export const LOW = 2;

export const CHALLENGES: readonly Challenge[] = [
  {
    id: 'thread', name: 'Thread the Spinnaker', text: 'Low over the harbour and straight between the legs of the tower.',
    kind: 'rings', seconds: [22, 15, 12], start: [-191, 424, 34, 9], towards: [-69, 64],
    // The gap between the legs is 3 m wide and open from 10 to 24 m. The ring before it gives the right line.
    rings: [[-134, 254, 26, 8], [-88.6, 121.3, 19, 6], [-69.35, 64.43, 17, 4]],
  },
  {
    id: 'tour', name: 'Harbour tour', text: 'Past the warships, around the aircraft carrier and back to the tower.',
    kind: 'rings', seconds: [180, 130, 112], start: [-190, 520, 24, 10], towards: [-165, 80],
    rings: [
      [-165, 80, 26, 10], [-205, -235, 22, 10], [-250, -480, 34, 10], [-155, -700, 74, 11], [-430, -1080, 62, 12],
      [-690, -830, 34, 11], [-560, -330, 18, 10], [-330, -60, 14, 10], [-160, 170, 24, 10],
    ],
  },
  {
    id: 'piers', name: 'Pier to pier', text: 'From Clarence Pier along the seafront to South Parade Pier.',
    kind: 'rings', seconds: [120, 85, 71], start: [520, 1290, 20, 10], towards: [720, 1470],
    rings: [
      // Always over the water: the wind at the edge of the game is gentle there.
      [720, 1470, 12, 9], [910, 1690, 18, 9], [1085, 1882, 12, 9], [1250, 2058, 20, 10], [1500, 2062, 12, 9],
      [1770, 2022, 16, 9], [2010, 2008, 10, 9], [2245, 1965, 24, 9],
    ],
  },
  {
    id: 'skim', name: 'Skim the Solent', text: 'Stay below 2 metres over the water. The longest stretch counts.',
    kind: 'streak', test: 'low', seconds: [10, 20, 30], limit: 75, start: [640, 1440, 10, 9], towards: [1100, 1900],
  },
  {
    id: 'chips', name: 'Five-chip dash', text: 'Snatch five snacks around Gunwharf Quays. Fish count too.',
    kind: 'snatch', need: 5, seconds: [120, 90, 60], start: [-20, 171, 16, 9], towards: [60, 135],
  },
  {
    id: 'joyride', name: 'Joyride', text: 'Land on the roof of a moving vehicle and stay there.',
    kind: 'streak', test: 'ride', seconds: [10, 20, 40], limit: 150, start: [1494, 106, 22, 8], towards: [1700, 118],
  },
];

/** True when a high number of seconds is good. */
export const longWins = (c: Challenge): boolean => c.kind === 'streak';
export const beats = (c: Challenge, a: number, b: number): boolean => (longWins(c) ? a > b : a < b);

/** The best medal for a result, or null. */
export function medalFor(c: Challenge, seconds: number): Medal | null {
  const g = c.seconds;
  for (let i = 2; i >= 0; i--) if (longWins(c) ? seconds >= g[i]! : seconds <= g[i]!) return MEDALS[i]!;
  return null;
}

/** What the game measures in one frame. */
export interface Flown {
  dt: number;
  /** Position now and one frame before: x, y, z. */
  at: readonly [number, number, number];
  from: readonly [number, number, number];
  /** Below LOW over water, on the wing. */
  low: boolean;
  riding: boolean;
  /** Snacks taken since the last frame. */
  snacks: number;
}

/** Heading at each ring of a way: the middle of the way in and the way out. Radians, 0 = north, clockwise. */
export function headings(way: readonly Spot[]): number[] {
  return way.map(([x, z], i) => {
    const a = way[Math.max(0, i - 1)]!, b = way[Math.min(way.length - 1, i + 1)]!;
    const unit = (dx: number, dz: number) => {
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l] as const;
    };
    const [ax, az] = unit(x - a[0], z - a[1]), [bx, bz] = unit(b[0] - x, b[1] - z);
    return Math.atan2((i ? ax : 0) + (i < way.length - 1 ? bx : 0), -((i ? az : 0) + (i < way.length - 1 ? bz : 0)));
  });
}

/** Did the way of this frame go through the ring? Both directions count. A wing over the edge is still inside. */
export function through(ring: Spot, heading: number, from: Flown['from'], at: Flown['at']): boolean {
  const nx = Math.sin(heading), nz = -Math.cos(heading);
  const side = (p: Flown['at']) => (p[0] - ring[0]) * nx + (p[2] - ring[1]) * nz;
  const a = side(from), b = side(at);
  if (a === b || a * b > 0) return false;
  const t = a / (a - b);
  const mix = (i: 0 | 1 | 2) => from[i] + (at[i] - from[i]) * t;
  return Math.hypot(mix(0) - ring[0], mix(1) - ring[2], mix(2) - ring[1]) <= ring[3] + 0.6;
}

/** One attempt, from the start ring to the end. */
export class Run {
  time = 0;
  /** Rings passed or snacks taken. */
  count = 0;
  /** Seconds without a break now, and the best of this attempt. */
  streak = 0;
  best = 0;
  over = false;
  private readonly turns: number[];

  constructor(readonly c: Challenge) {
    this.turns = c.kind === 'rings' ? headings([c.start, ...c.rings]).slice(1) : [];
  }

  /** The attempt ends when no medal is possible any more. */
  get limit(): number {
    return this.c.kind === 'streak' ? this.c.limit : this.c.kind === 'deliver' ? Infinity : this.c.seconds[0];
  }

  get need(): number {
    return this.c.kind === 'rings' ? this.c.rings.length : this.c.kind === 'snatch' ? this.c.need : this.c.kind === 'deliver' ? 1 : 0;
  }

  /** The number that goes into the record: seconds. Infinity when it was not finished. */
  get result(): number {
    if (this.c.kind === 'streak') return Math.min(this.best, this.limit);
    return this.count >= this.need ? this.time : Infinity;
  }

  get medal(): Medal | null {
    return medalFor(this.c, this.result);
  }

  /** The medal that the player is flying for now: the best one that is still possible, or the next longer stretch. */
  get aim(): Medal | null {
    const g = this.c.seconds;
    if (longWins(this.c)) return MEDALS.find((_, i) => this.best < g[i]!) ?? null;
    return medalFor(this.c, this.time);
  }

  heading(i: number): number {
    return this.turns[i] ?? 0;
  }

  /** The thing is at its place: the clock stops. */
  deliver(): void {
    if (this.c.kind !== 'deliver' || this.over) return;
    this.count = 1;
    this.over = true;
  }

  /** Returns true when this frame brought a ring or a snack. */
  step(f: Flown): boolean {
    if (this.over || f.dt <= 0) return false;
    this.time += f.dt;
    const { c } = this;
    let good = false;
    if (c.kind === 'rings') {
      const ring = c.rings[this.count];
      if (ring && through(ring, this.heading(this.count), f.from, f.at)) {
        this.count++;
        good = true;
      }
    } else if (c.kind === 'snatch') {
      good = f.snacks > 0;
      this.count = Math.min(c.need, this.count + f.snacks);
    } else if (c.kind === 'streak') {
      const on = c.test === 'low' ? f.low : f.riding;
      // A gold stretch that ends cannot get better in this attempt.
      if (!on && this.streak >= c.seconds[2]) this.over = true;
      this.streak = on ? this.streak + f.dt : 0;
      this.best = Math.max(this.best, this.streak);
    }
    if ((this.need && this.count >= this.need) || this.time >= this.limit) this.over = true;
    return good;
  }
}

/** "1:07" for a clock, "1:07.4" for a result. */
export function lapText(seconds: number, tenths = false): string {
  const s = tenths ? Math.round(seconds * 10) / 10 : Math.floor(seconds);
  const rest = s % 60;
  return `${Math.floor(s / 60)}:${rest < 10 ? '0' : ''}${tenths ? rest.toFixed(1) : rest}`;
}
/** A result or a goal in the words of its challenge. */
export const resultText = (c: Challenge, seconds: number, tenths = true): string =>
  longWins(c) ? `${tenths ? seconds.toFixed(1) : seconds} s` : lapText(seconds, tenths);
