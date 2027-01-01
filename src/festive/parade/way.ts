/**
 * The Remembrance parade as a timetable: where each person is at each moment. They form up in Hollow Lane, leave at 10:40,
 * walk along Elm Grove to the war memorial in St Mary's Road, keep the two minutes at 11:00, lay the wreaths and walk on to
 * St Mary's Church. Day, start and way, the same in 2022, 2024
 * and 2025: https://www.havant.gov.uk/news/2025/remembrance-sunday-services-and-parades . The pace, the order and the end are an
 * estimate. Nothing here has a memory, so a jump of the clock lands in the right place. No drawing here.
 */
import { WAR_MEMORIAL } from '../../landmarks/hayling-places';

type P2 = readonly [x: number, z: number];
interface Spot { x: number; z: number; yaw: number }

/** The war memorial in the map: https://www.openstreetmap.org/ , "Hayling Island War Memorial". */
export const MEMORIAL = { x: 9201.9, z: 164.9 } as const;
/** The stone itself, in front of the mapped point. */
export const STONE = WAR_MEMORIAL;
/** All times in seconds since 11:00. */
export const LEAVES = -20 * 60, SILENCE = [0, 120] as const, GOES_ON = 8 * 60;
const FORMS_UP = -29 * 60;
/** Metres per second of old and young together. */
export const PACE = 0.98;
/** Metres from one pair to the next, and between the two of a pair. */
const BEHIND = 1.6, BESIDE = 0.9;
/** They walk on the left of the road, but not on the parked cars: metres from its middle. */
const LANE = 0.9;
/** Metres from the start of the way to the first pair when it waits. */
const HEAD = 30;
/** Seconds that each pair walks before it joins the others. */
const JOINS = 34;

/** The middle of the roads, from the road data of the map. */
export const TO_MEMORIAL: readonly P2[] = [
  [9100, 839.2], [9144.2, 834.9], [9176, 831], [9206, 826.1], [9209, 823.2], [9208.1, 796.9], [9206, 772.7], [9202.9, 727.6], [9200.1, 713.8], [9183.8, 635], [9182.6, 616.6],
  [9184.2, 583.6], [9192.3, 498.2], [9195.4, 466.2], [9198.5, 412.8], [9199.7, 375], [9201.1, 319.8], [9205.5, 262.1], [9210.4, 203.4], [9215.4, 164], [9213.4, 155.6], [9208.6, 154.4],
];
/** The road, and then the path through the churchyard to the south door. */
export const TO_CHURCH: readonly P2[] = [
  [9217, 152], [9219.7, 131.2], [9225.8, 94.5], [9235.3, 45.2], [9242.6, -1], [9237.3, -7.7], [9235.5, -11.5], [9240, -37], [9237.5, -42.4], [9231.4, -42.7], [9215.4, -40.6], [9199.7, -36.3], [9196.4, -37.6],
];
/** From this point of the second way they are on the path, which is narrow. */
const PATH_FROM = 4;

export class Way {
  private readonly at: number[] = [0];
  constructor(readonly points: readonly P2[]) {
    for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  get long(): number {
    return this.at[this.at.length - 1]!;
  }
  /** Metres along the way to one of its points. */
  to(i: number): number {
    return this.at[i]!;
  }
  /** A place so many metres along the way and to the left of it. Before its start the way goes on straight. */
  place(s: number, left: number, out: Spot): void {
    // The mean of two places makes round corners.
    this.raw(s - 1.1, out);
    const { x, z, yaw } = out;
    this.raw(s + 1.1, out);
    const y = yaw + Math.atan2(Math.sin(out.yaw - yaw), Math.cos(out.yaw - yaw)) / 2;
    out.x = (x + out.x) / 2 - Math.cos(y) * left;
    out.z = (z + out.z) / 2 - Math.sin(y) * left;
    out.yaw = y;
  }
  private raw(s: number, out: Spot): void {
    let i = 1;
    while (i < this.at.length - 1 && s > this.at[i]!) i++;
    const a = this.points[i - 1]!, b = this.points[i]!, k = (s - this.at[i - 1]!) / (this.at[i]! - this.at[i - 1]!);
    out.x = a[0] + (b[0] - a[0]) * k;
    out.z = a[1] + (b[1] - a[1]) * k;
    out.yaw = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
  }
}

export interface Marcher extends Spot {
  /** m/s. */
  speed: number;
  /** Metres walked, for the steps. */
  walked: number;
  /** How much of the person is there, 0 to 1. */
  here: number;
  /** The head is down for the silence. */
  bowed: boolean;
  /** Carries a wreath. */
  wreath: boolean;
}
export const marcher = (): Marcher => ({ x: 0, z: 0, yaw: 0, speed: 0, walked: 0, here: 0, bowed: false, wreath: false });

const smooth = (k: number): number => k * k * (3 - 2 * k);
const share = (v: number): number => Math.min(1, Math.max(0, v));
/** From one heading to another by the shorter way. */
const towards = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** The wreath layers: seconds after 11:00 of the first one, from one to the next, until the wreath lies there, and how long each stands at the stone. */
const FIRST_WREATH = 150, NEXT_WREATH = 34, LAID = 7.5, STANDS = 8;

export class Parade {
  readonly there = new Way(TO_MEMORIAL);
  readonly on = new Way(TO_CHURCH);
  /** Where each one stands at the memorial. The first two carry the flags. */
  readonly spots: Spot[] = [];
  /** The people who carry a wreath. */
  readonly layers: readonly number[];
  /** The order in which they leave. */
  private readonly leaving: number[] = [];
  private readonly from: Spot = { x: 0, z: 0, yaw: 0 };

  constructor(readonly count: number) {
    // Rows in front of the stone, which looks to the road. The two with the flags stand on both sides of it.
    const places: P2[] = [];
    for (let row = 0; places.length < count - 2; row++) for (let i = 0; i < 7 && places.length < count - 2; i++) places.push([STONE.x + 1.2 + (i - 3) * 1.3 + (row & 1 ? 0.55 : 0), 156.7 - row * 1.35]);
    // They come from the road, so the first ones go to the far places.
    const far = ([x, z]: P2) => Math.hypot(x - 9210, z - 155);
    places.sort((a, b) => far(b) - far(a));
    // The left one of a pair goes to the left, so that nobody crosses the way of the other.
    for (let i = 1; i < places.length; i += 2) if (places[i - 1]![1] < places[i]![1]) [places[i - 1], places[i]] = [places[i]!, places[i - 1]!];
    this.spots.push({ x: STONE.x + 2.9, z: 160.4, yaw: -2.4 }, { x: STONE.x - 2.6, z: 160.4, yaw: 2.4 });
    for (const [x, z] of places) this.spots.push({ x, z, yaw: Math.PI });
    this.spots.map((_, i) => i).sort((a, b) => this.toRoad(a) - this.toRoad(b)).forEach((who, place) => (this.leaving[who] = place));
    this.layers = this.spots.map((_, i) => i).filter((i) => i > 1 && this.spots[i]!.z > 156).slice(0, 5);
  }

  /** The flags lead the way to the church too. */
  private toRoad(i: number): number {
    return i < 2 ? i - 2 : Math.hypot(this.spots[i]!.x - 9215.6, this.spots[i]!.z - 152);
  }

  /** Seconds after 11:00 when this wreath lies at the stone, and its place in the row. */
  wreath(n: number): { from: number; x: number; z: number } {
    return { from: FIRST_WREATH + n * NEXT_WREATH + LAID, x: STONE.x + (n - (this.layers.length - 1) / 2) * 0.52, z: STONE.z - 1.02 };
  }

  /** Writes the place of one person at a moment. */
  at(i: number, s: number, out: Marcher): void {
    out.bowed = s > SILENCE[0] - 3 && s < SILENCE[1];
    out.here = 1;
    if (s < GOES_ON - 60) this.toStone(i, s, out);
    else this.toChurch(i, s, out);
  }

  private toStone(i: number, s: number, out: Marcher): void {
    const { from, there } = this, spot = this.spots[i]!, pair = i >> 1, left = LANE + (i & 1 ? -0.5 : 0.5) * BESIDE, begins = pair * BEHIND - HEAD, end = there.long;
    out.wreath = this.layers.includes(i);
    // One pair after the other comes along the lane and waits. At the start all of them go together.
    const meets = FORMS_UP + 25 + pair * 21 + (i & 1) * 6, waits = s < LEAVES, gone = waits ? Math.min(0, (s - meets) * PACE) : (s - LEAVES) * PACE, along = gone - begins;
    if (waits) out.here = share((s - meets + JOINS) / 4);
    if (along < end) {
      there.place(along, left, out);
      out.speed = waits && gone === 0 ? 0 : PACE;
      out.walked = gone + JOINS;
      return;
    }
    there.place(end, left, from);
    const far = Math.hypot(spot.x - from.x, spot.z - from.z), k = Math.min(1, (along - end) / far);
    this.step(from, spot, k, out);
    out.walked = end + begins + far * k + JOINS;
    out.speed = k < 1 ? PACE : 0;
    if (out.wreath) this.lay(this.layers.indexOf(i), spot, s, out);
  }

  /** In pairs again, the nearest to the road first. */
  private toChurch(i: number, s: number, out: Marcher): void {
    const { from, on } = this, spot = this.spots[i]!, place = this.leaving[i]!, side = (place & 1 ? -0.5 : 0.5) * BESIDE;
    on.place(0, LANE + side, from);
    const far = Math.hypot(spot.x - from.x, spot.z - from.z), joins = GOES_ON + 16 + (place >> 1) * (BEHIND / PACE), along = (s - joins) * PACE;
    out.wreath = false;
    if (along < 0) {
      const k = Math.max(0, 1 + along / far);
      this.step(spot, from, k, out);
      out.yaw = towards(spot.yaw, out.yaw, share(k / 0.1));
      out.speed = k > 0 ? PACE : 0;
      out.walked = far * k;
      return;
    }
    const narrow = smooth(share((along - on.to(PATH_FROM) + 8) / 8));
    on.place(Math.min(along, on.long), (LANE + side) * (1 - narrow) + side * 0.8 * narrow, out);
    out.walked = far + along;
    out.speed = PACE;
    out.here = share((on.long - along) / 1.6);
  }

  /** Straight from one place to the next, and at the end of it into the new heading. */
  private step(a: Spot, b: Spot, k: number, out: Marcher): void {
    out.x = a.x + (b.x - a.x) * k;
    out.z = a.z + (b.z - a.z) * k;
    out.yaw = k <= 0 ? a.yaw : towards(Math.atan2(b.x - a.x, -(b.z - a.z)), b.yaw, share((k - 0.9) / 0.1));
  }

  /** Forward to the stone, a moment of quiet there, and back to the place. */
  private lay(n: number, spot: Spot, s: number, out: Marcher): void {
    const t = s - FIRST_WREATH - n * NEXT_WREATH;
    if (t < 0) return;
    const { from, x } = this.wreath(n), stone: Spot = { x, z: STONE.z - 1.65, yaw: Math.PI }, far = Math.hypot(x - spot.x, stone.z - spot.z), walk = far / 0.9;
    out.wreath = s < from;
    const back = t > walk + STANDS, k = smooth(share((back ? t - walk - STANDS : t) / walk));
    if (back) this.step(stone, spot, k, out);
    else this.step(spot, stone, k, out);
    out.walked += far * (back ? 1 + k : k);
    out.speed = k > 0 && k < 1 ? 0.9 : 0;
    out.bowed = !back && t > walk + 2 && t < walk + STANDS - 1;
  }
}
