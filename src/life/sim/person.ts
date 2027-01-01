/** One person: how they look, where they go and what they do. No rendering here. */
import type { Rng } from '../../core/rng';
import type { Conditions } from './demand';
import type { Crossing } from './network';
import { onShore } from './part';
import type { Slot, Spot } from './spots';
import type { Exit } from './walkways';

export type Stance = 'stand' | 'sit' | 'floor' | 'lie' | 'wheel';
export type Arms =
  | 'free' | 'phone' | 'call' | 'eat' | 'tray' | 'guard' | 'photo' | 'point' | 'shoo' | 'shock' | 'empty' | 'fist' | 'laugh' | 'wave'
  | 'talk' | 'push' | 'pull' | 'umbrella' | 'fish' | 'lead' | 'drink' | 'handlebar' | 'up';
/**
 * walk = along the way, wait = at the kerb, cross = on the road, stay = at a bench, a queue or a bus stop, follow = beside
 * a friend, play = children on a playground, go = straight to a point, chase = to the gull.
 */
export type Mode = 'walk' | 'wait' | 'cross' | 'stay' | 'follow' | 'play' | 'go' | 'chase';
export type Food = 'chips' | 'fish and chips' | 'ice cream' | 'pasty' | 'burger' | 'doughnut' | 'sandwich' | 'kebab';
/** Things in the right hand, and things on the ground that move with a person. */
export type Held = 'phone' | 'cup' | 'pint' | 'umbrella' | 'rod' | 'net' | 'bags' | null;
export type Cart = 'pushchair' | 'wheelchair' | 'mobility' | 'suitcase' | null;
export type Body =
  | 'man' | 'manTee' | 'manWide' | 'manCap' | 'oldMan' | 'lad' | 'ladSummer' | 'woman' | 'womanTee' | 'womanDress' | 'womanCoat'
  | 'nan' | 'lady' | 'girl' | 'child' | 'childCoat' | 'hooded' | 'runner' | 'runnerCold' | 'sailor' | 'warden' | 'manCoat' | 'manBeanie' | 'womanMac';

/** Voices of src/audio: see tools/audio/lines.json. */
export const VOICE = { docker: 0, nan: 1, lad: 2, mum: 3, busdriver: 4, angler: 5, posh: 6, teen: 7, tourist: 8, trader: 9 } as const;

const VOICES: Record<Body, readonly number[]> = {
  man: [VOICE.docker, VOICE.trader], manTee: [VOICE.trader, VOICE.docker], manWide: [VOICE.docker], manCap: [VOICE.trader], oldMan: [VOICE.angler],
  lad: [VOICE.lad], ladSummer: [VOICE.lad], woman: [VOICE.mum], womanTee: [VOICE.mum], womanDress: [VOICE.mum], womanCoat: [VOICE.mum], nan: [VOICE.nan],
  lady: [VOICE.posh], girl: [VOICE.teen], child: [VOICE.teen], childCoat: [VOICE.teen], hooded: [VOICE.lad], runner: [VOICE.lad], runnerCold: [VOICE.mum], sailor: [VOICE.lad],
  warden: [VOICE.trader], manCoat: [VOICE.docker, VOICE.trader], manBeanie: [VOICE.docker], womanMac: [VOICE.mum, VOICE.teen],
};

const UPPER = [0x2b4a6b, 0x7a2f2f, 0x33513f, 0x23262b, 0x8a8378, 0xc9b79a, 0x4d4a66, 0xb8432f, 0xd8d8d2, 0x1f5f74, 0xc79a2e, 0x5b3a55, 0x3c4a3a, 0x6e8aa0] as const;
const BRIGHT = [0xf0ede2, 0xe2715f, 0x5aa3c4, 0xf2c14e, 0x7fb58a, 0xffffff, 0xd98aa6, 0x2f4d77, 0xe9e2c9, 0x4fa59a, 0xc8553d] as const;
/** Coats and waterproofs: mostly quiet colours, and a few that a lifeboat crew would like. */
const COATS = [0x23304a, 0x1f2329, 0x3b4a3c, 0x5a4a3a, 0x8c7a5c, 0x6b2b2f, 0x4c5560, 0x2d5a6b, 0x39343f, 0xb59a6a, 0xc7a22c, 0xa8382c] as const;
const LOWER = [0x23304a, 0x2c3e5c, 0x1f2124, 0x4a4d50, 0x6b5e4a, 0x35506f, 0x8a7a5e, 0x2a2f36] as const;
const SHORTS = [0x6b7a8a, 0xb9a883, 0x2f4058, 0x5f6b52, 0xd9d2bf, 0x24282d] as const;
/** The royal blue of the city on match days: a plain colour without a badge. */
const ROYAL = 0x1f3fa8;

export interface Look {
  body: Body;
  upper: number;
  lower: number;
  /** 0 = light, 1 = very dark. */
  tone: number;
  scale: number;
  voice: number;
}

export interface Taste {
  cold: boolean;
  hot: boolean;
  wet: boolean;
  /** Share of the people in a coat or jacket: from the temperature, and more of them after sunset. */
  coats: number;
  /** Near the naval base, near the football ground on a match day, on the sea front, close to the pubs at night. */
  navy: boolean;
  match: boolean;
  shore: boolean;
  night: boolean;
}

export function taste(c: Conditions, x: number, z: number): Taste {
  const saturday = c.weekday === 6 && c.hours > 11.5 && c.hours < 18.5;
  const feels = c.temperature - Math.min(4, c.wind * 0.3) - (1 - c.daylight) * 3.5;
  return {
    coats: Math.min(0.94, Math.max(c.rain > 0.25 ? 0.7 : 0, (15.5 - feels) / 7)),
    cold: c.temperature < 11 || (c.temperature < 14 && c.wind > 8), hot: c.temperature > 18.5 && c.rain < 0.2, wet: c.rain > 0.25,
    navy: Math.hypot(x - 260, z + 330) < 620, match: saturday && Math.hypot(x - 2950, z - 250) < 1500, shore: onShore(x, z), night: c.daylight < 0.15,
  };
}

/** Picks a body and clothes. "as" forces an age group. */
export function dress(rng: Rng, t: Taste, as: 'any' | 'child' | 'parent' | 'angler' | 'old' | 'young' = 'any'): Look {
  const r = rng.next();
  const woman = rng.chance(0.5);
  let body: Body;
  const coat = rng.next() < t.coats;
  if (as === 'child') body = coat || t.cold ? 'childCoat' : 'child';
  else if (as === 'angler') body = r < 0.6 ? 'oldMan' : r < 0.8 ? (coat ? 'manBeanie' : 'manCap') : coat ? 'hooded' : 'manWide';
  else if (as === 'old' || (as === 'any' && r < 0.2 && !t.night)) body = woman ? (coat ? 'womanCoat' : rng.chance(0.75) ? 'nan' : 'lady') : 'oldMan';
  else if (as === 'any' && t.navy && r < 0.36) body = 'sailor';
  else if (as === 'young' || (as === 'any' && r > 0.72)) body = coat ? (woman ? 'womanMac' : 'hooded') : woman ? 'girl' : t.hot ? 'ladSummer' : 'lad';
  else if (woman) body = coat ? (rng.chance(0.5) ? 'womanCoat' : 'womanMac') : t.hot ? (rng.chance(0.55) ? 'womanDress' : 'womanTee') : 'woman';
  else body = coat ? (rng.chance(t.wet ? 0.45 : 0.15) ? 'hooded' : rng.chance(t.cold ? 0.5 : 0.15) ? 'manBeanie' : 'manCoat') : t.hot ? (rng.chance(0.7) ? 'manTee' : 'manWide') : rng.chance(0.2) ? 'manWide' : rng.chance(0.35) ? 'manCap' : 'man';
  const small = body === 'child' || body === 'childCoat';
  const tall = small ? rng.range(0.6, 0.78) : body === 'girl' ? rng.range(0.88, 0.96) : body === 'nan' || body === 'lady' ? rng.range(0.89, 0.95) : body === 'womanCoat' && as === 'old' ? rng.range(0.88, 0.94) : woman ? rng.range(0.92, 1) : rng.range(0.97, 1.09);
  let upper: number = rng.pick(small || (t.hot && !coat) ? BRIGHT : coat ? COATS : UPPER);
  let lower: number = rng.pick(body === 'manTee' || body === 'womanTee' || body === 'ladSummer' || body === 'child' ? SHORTS : LOWER);
  if (body === 'sailor') {
    upper = t.hot ? 0xf4f4f0 : 0x16203a;
    lower = 0x16203a;
  } else if (rng.next() < (t.match ? 0.42 : 0.025) && !small) upper = ROYAL;
  const k = rng.next();
  return { body, upper, lower, tone: k < 0.8 ? k * 0.3 : 0.3 + (k - 0.8) * 3.4, scale: tall, voice: body === 'womanCoat' && as === 'old' ? VOICE.nan : rng.pick(VOICES[body]) };
}

/** Running clothes: bright tops, and brighter ones in the dark. In the cold with long sleeves and tights. */
const SPORT = [0xe2715f, 0x2f4d77, 0xf2f04e, 0x4fa59a, 0xf0ede2, 0xd9486e, 0x5a4a9c] as const;
const SAFE = [0xe6f03a, 0xff7a2e, 0xf2f04e, 0xf0ede2] as const;
export function sportswear(rng: Rng, t: Taste): Look {
  const woman = rng.chance(0.46), cold = rng.next() < t.coats;
  const body: Body = woman ? (cold ? 'runnerCold' : 'womanTee') : cold ? 'man' : 'runner';
  const { tone } = dress(rng, t, 'young');
  return {
    body, tone, upper: rng.pick(t.night || (t.wet && rng.chance(0.5)) ? SAFE : SPORT), lower: rng.pick([0x202328, 0x202328, 0x2a3148] as const),
    scale: woman ? rng.range(0.91, 0.98) : rng.range(0.97, 1.06), voice: woman ? VOICE.mum : VOICE.lad,
  };
}

export const isChild = (b: Body): boolean => b === 'child' || b === 'childCoat';

export class Person {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** The same one step earlier, for smooth drawing. */
  lastX = 0;
  lastY = 0;
  lastZ = 0;
  lastYaw = 0;
  /** Speed now, m/s, and the speed over the ground for the traffic. */
  v = 0;
  vx = 0;
  vz = 0;
  /** Metres walked, for the legs. */
  walked = 0;
  /** Jump height, metres. */
  hop = 0;
  shown = 1;
  leaving = false;

  mode: Mode = 'walk';
  stance: Stance = 'stand';
  /** Height of the seat above the feet. */
  seat = 0;
  /** What the arms do when nothing special happens. */
  habit: Arms = 'free';
  /** A reaction on top of the habit, and how long it lasts. */
  act: Arms | null = null;
  actLeft = 0;
  /** Reactions that follow: one after the other. */
  readonly script: { arms: Arms; for: number; say?: 'snatched' | 'shoo' | 'splat' | 'startled' | 'wanted' }[] = [];
  /** Looks at the gull or at another point while "gaze" is above 0. */
  gaze = 0;
  gazeX = 0;
  gazeZ = 0;

  food: Food | null = null;
  /** Unique for each portion. */
  foodId = 0;
  foodLeft = 0;
  held: Held = null;
  cart: Cart = null;
  cartColour = 0;
  dog = false;
  umbrella = false;
  /** Out for a run: does not stop for a chat, a snack or a bench. */
  jogs = false;
  /** Muck on the clothes, 0 to 1. */
  splat = 0;

  // The way.
  edge = 0;
  side: 1 | -1 = 1;
  dir: 1 | -1 = 1;
  at = 0;
  readonly lane: number;
  /** Way points: x, z, distance along the edge. */
  readonly path: number[] = [];
  corner = 0;
  part = 0;
  /** What comes at the end of the way points. */
  next: Exit | null = null;
  kerb: { crossing: Crossing | null; at: number } | null = null;
  /** Cross the edge soon, close to the junction. */
  crossSoon = false;
  waited = 0;
  crossing: Crossing | null = null;

  leader: Person | null = null;
  readonly friends: Person[] = [];
  /** Place beside the leader: metres to the side and behind, and where that is now. */
  gapSide = 0;
  gapBack = 0;
  besideX = 0;
  besideZ = 0;
  /** No room beside the leader: walks behind. */
  behind = false;
  /** On the way round a vehicle: which way along its ends and its sides, and for how long that counts. */
  roundEnd: -1 | 0 | 1 = 0;
  roundSide: -1 | 0 | 1 = 0;
  roundIn = 0;
  /** From this place it is so many metres to the nearest wall, and seconds against a wall. */
  freeX = Infinity;
  freeY = 0;
  freeZ = 0;
  free = 0;
  bump = 0;
  /** Seconds before a vehicle that stands in the way; below 0 it squeezes past. */
  jam = 0;
  /** Ways that began and ended near one place, one after the other. */
  turns = 0;
  turnX = Infinity;
  turnZ = 0;
  /** What the person did before the chase. */
  before: Mode = 'walk';
  /** Stands on a road although this is no crossing: some junctions leave no other way. The traffic must know. */
  road = false;
  /** One step more and it is on a road with cars. */
  kerbside = false;
  /** Seconds until the warden looks again for a straight way to the gull. */
  sight = 0;
  /** On the way to the door of a bus. */
  boards = false;
  spot: Spot | null = null;
  slot: Slot | null = null;
  stay = 0;
  /** Seconds until this person may bother about the gull again. */
  patience = 0;
  /** Loves gulls: takes a picture instead of shooing. */
  readonly kind: boolean;
  readonly brave: number;
  idle = 0;
  /** The gull warden always walks towards this point. */
  goal: { x: number; z: number } | null = null;

  constructor(readonly id: number, public look: Look, public pace: number, readonly seed: number) {
    this.lane = (seed * 7.77) % 1;
    this.kind = (seed * 31.7) % 1 < 0.22;
    this.brave = (seed * 53.3) % 1;
  }

  get arms(): Arms {
    return this.act ?? this.habit;
  }

  /** Runs a list of reactions. */
  react(...script: Person['script']): void {
    this.script.length = 0;
    this.script.push(...script);
    this.act = null;
    this.actLeft = 0;
  }
  get busy(): boolean {
    return this.act !== null || this.script.length > 0;
  }
}
