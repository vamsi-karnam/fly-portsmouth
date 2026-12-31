/**
 * The challenge "The lost passport": where it lies, when the gull notices it, what stands in it, and when it is handed over.
 * It is a surprise: until it has been found once, no list and no number in the game speaks of it. No screen code here.
 */
import { beforeDoor, PLANTER, DEEP } from '../landmarks/police-place';
import type { Challenge } from './challenge-rules';
import { inPicture, openView } from './poster-rule';
import type { Progress } from './store';

type Point = readonly [x: number, y: number, z: number];

/** The front door of Brunel House, 42 The Hard, on the wall. "yaw" is the way out of the door. */
export const HOME = { x: 161.52, z: -133.75, yaw: -2.1288 } as const;
/** Here it lies: on the paving in front of the house, two metres from the door. "turn" is the way its spine points. */
export const LIES = { x: 160.75, z: -131.72, turn: 0.5 } as const;
/** From the list of challenges the gull starts here, with the passport in front of it. */
export const START = { x: LIES.x + Math.sin(HOME.yaw + 0.5) * 3.4, z: LIES.z - Math.cos(HOME.yaw + 0.5) * 3.4, yaw: HOME.yaw + 0.5 + Math.PI } as const;

/** Middle of the ring on the pavement before the police station, and its size, metres. */
export const RING = { ...beforeDoor(0, 3.9), radius: 1.5 } as const;
/** The places of the scene: the gull sits on the corner of a planter, the officer stands beside it on the step. */
export const PERCH = { ...beforeDoor(PLANTER.x + 0.12, DEEP + PLANTER.deep - 0.12), up: PLANTER.high } as const;

/**
 * The way is 3.4 km. Flown with the keys: 143 to 146 s straight there without a burst, 124 to 126 s with it, and 187 s with
 * a lot of wandering and a slow landing.
 */
export const LOST: Challenge = {
  id: 'passport', name: 'The lost passport', text: 'Somebody has lost a passport on The Hard. Carry it to the police station on Highland Road.',
  kind: 'deliver', seconds: [300, 200, 155], start: [LIES.x, LIES.z, 4, 1], towards: [RING.x, RING.z],
};

/** The challenge is in the list and in the numbers only after the first find. */
export const known = (progress: Pick<Progress, 'passport'>): readonly Challenge[] => (progress.passport ? [LOST] : []);

// ------------------------------------------------------------------ to find it

/** A gull that sits, or that is low, sees it from here, metres. */
export const NEAR = 6;
/** Seconds of looking before the words come. */
export const LOOK = 0.5;
/** From this distance the beak simply takes it, metres. */
export const TOUCH = 1.5;
/** A gull in the air can dive at it from here, metres. Further away it stays a surprise. */
export const DIVE = 18;

export const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Is it on the screen, with nothing in between? sx and sy are -1 to 1. */
export const visible = (sx: number, sy: number, ahead: boolean, eye: Point, at: Point, surface: (x: number, z: number) => number): boolean =>
  inPicture(sx, sy, ahead) && openView(eye, [at[0], at[1] + 0.15, at[2]], surface);

/** How long the gull has looked at it. */
export class Look {
  /** Seconds in the picture without a break. */
  time = 0;
  /** Seconds since it was last in the picture. */
  gone = Infinity;

  step(dt: number, seen: boolean): void {
    this.time = seen ? this.time + dt : 0;
    this.gone = seen ? 0 : this.gone + dt;
  }

  /** The words can come. */
  get noticed(): boolean {
    return this.time >= LOOK - 1e-6;
  }

  /** The player knows what the gull stands on, although it may be below the edge of the picture now. */
  get fresh(): boolean {
    return this.gone < 4;
  }

  forget(): void {
    this.time = 0;
    this.gone = Infinity;
  }
}

// ------------------------------------------------------------------ to hand it over

/** A gull that lands this near to the middle of the ring has arrived, metres. */
export const ARRIVE = 5;
/** A low and slow pass also counts, with the snatch key: distance, height above the pavement and speed. */
export const PASS = { reach: 11, high: 7, speed: 15 } as const;

export function handover(gull: { x: number; z: number; up: number; speed: number; sits: boolean }): 'lands' | 'passes' | null {
  const d = Math.hypot(gull.x - RING.x, gull.z - RING.z);
  if (gull.sits) return d <= ARRIVE && gull.up < 3 ? 'lands' : null;
  return d <= PASS.reach && gull.up <= PASS.high && gull.speed <= PASS.speed ? 'passes' : null;
}

// ------------------------------------------------------------------ the page

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Everything in it is invented: a state that does not exist (UTO is the example of the international standard for passports), a
 * number of zeros, and a last day that no calendar has: 32 June, ten years after the second of July on which it was issued.
 */
export const PAGE = {
  state: 'UTOPIA', code: 'UTO', surname: 'RAO', given: 'A', name: 'A RAO', nationality: 'UTOPIA', number: '000000000',
  born: '27 DEC 1999', place: 'SOMEWHERE NICE', issued: '02 JUL 2019', expires: '32 JUN 2029', word: 'SPECIMEN',
} as const;

/** True for a day that exists. */
export function realDate(text: string): boolean {
  const [day, month, year] = text.split(' ');
  const m = MONTHS.indexOf(month ?? '');
  const date = new Date(Date.UTC(Number(year), m, Number(day)));
  return m >= 0 && date.getUTCMonth() === m && date.getUTCDate() === Number(day);
}

/** 991227 for "27 DEC 1999". */
const short = (text: string): string => {
  const [day, month, year] = text.split(' ') as [string, string, string];
  return year.slice(2) + String(MONTHS.indexOf(month) + 1).padStart(2, '0') + day;
};
const fill = (text: string): string => text.slice(0, 44).padEnd(44, '<');

/** The two lines for machines. Where a real one has its check digits there is only filler, so no reader would take it. */
export function machineLines(): [string, string] {
  const { code, surname, given, number, born, expires, word } = PAGE;
  return [
    fill(`P<${code}${surname}<<${given}<<<${word}<<<${word}`),
    fill(`${number}<${code}${short(born)}<X${short(expires)}<NOT<A<REAL<ONE`),
  ];
}
