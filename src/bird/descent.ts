/**
 * The way down. While the player brakes, a ring in front of the gull shows where it will come down, and the gull flies to it
 * from any height. The ring stays where it is on the ground until the player steers it: it swings with a turn, and it goes
 * further away or nearer. It snaps to the top of a street lamp and to the roof of a vehicle.
 */
import { Vector3 } from 'three';
import type { Carrier, SurfaceHit, SurfaceKind, SurfaceProvider, WorldQuery } from '../core/contracts';
import { SLOW, wrapAngle, type Approach, type Controls, type Flight } from './flight';
import { STAND } from './gull/rest';
import { clamp, lerp, smooth } from './gull/shape';

/** The nearest and the furthest first place of the ring, metres. */
const NEAR = 6;
/** The first way down is this many times longer than it is high. */
const LONG = 1.3;
const FIRST = 60;
/** The furthest place that the player can choose, metres, for a bird at the ground. Height adds more. */
const FAR = 30;
/** Speed far away from the ring, m/s, and the time in which the bird slows down in front of it, seconds. */
const PACE = 16;
const SETTLE = 1.1;
/** From this distance the landing curve takes over, metres, when the bird is not faster than this, m/s. */
const ARRIVE = 4.2;
const ARRIVE_SPEED = 9.5;
/** The ring moves slowly at first, for a small step, and quicker when the key stays down: seconds, and radians per second at the end. */
const STEP = 0.25;
const RUN = 1.1;
const SWING = 1.4;
/** While the player moves the ring, the bird waits: it keeps this share of its speed, and nearly all of its height. */
const WAIT = 0.5;
const HANG = 0.15;
/** A bird that comes to a vehicle on the move steps onto it from further away. */
const CATCH = 10;
/** The player pushes a point, and the ring takes the best place near it. The point can be this far from the ring, metres: enough for the edge of a roof. */
const LEASH = 3.5;
/** Between two looks at the place, seconds. A ring that stands still needs fewer. */
const LOOK = 0.05;
const REST = 0.2;
/** The body of the gull on the way, metres, with the room that it wants beside an edge, and the room in front of a wall. */
const BODY = 0.35;
const ROOM = 0.9;
const WALL_ROOM = 1.4;
/**
 * Behind an edge the gull flies to a corner above the place first, and goes down steeply from there: possible heights of the
 * corner, as shares of the height of the bird. From this distance to the corner it turns down, metres.
 */
const OVER = [0, 0.35, 0.7, 1] as const;
const TURN = 1.1;
/**
 * Nearer than the second distance the gull hovers to the ring in any direction, and the ring moves ahead, back, left and right
 * as the gull looks. Further away than the first one it flies in curves, and the ring swings round it. Metres.
 */
const CURVES = 5.5;
const HOVERS = 2.5;
/** A gull can rise this much to the top of a lamp post, metres. */
const RISE = 1.8;

/** A place where a gull can stand. */
export interface Seat {
  /** On the surface, not at the height of the bird. */
  readonly at: Vector3;
  kind: SurfaceKind;
  label: string | undefined;
  carrier: Carrier | null;
  /** Place on the carrier (metres to its right, metres behind its middle) and heading relative to it. */
  side: number;
  back: number;
  yaw: number;
}

export const makeSeat = (): Seat => ({ at: new Vector3(), kind: 'ground', label: undefined, carrier: null, side: 0, back: 0, yaw: 0 });

export interface Places {
  readonly world: WorldQuery;
  readonly surfaces: SurfaceProvider;
}

const probe = new Vector3();
const roofAt = new Vector3();
const normal = new Vector3();

/** The highest surface under a point, with vehicles. The result object is shared: read it at once. */
export function under({ world, surfaces }: Places, x: number, z: number, maxY: number): SurfaceHit {
  const moving = surfaces.surfaceAt(x, z, maxY);
  const fixed = world.surface(x, z, maxY);
  return moving && moving.y > fixed.y ? moving : fixed;
}

/** Chooses the best place near a point. `from` and `heading` = the bird. False: there is no room for a gull. */
export function findSeat(places: Places, from: Vector3, heading: number, x: number, z: number, maxY: number, seat: Seat): boolean {
  const { world } = places;
  let best = -Infinity;
  for (let i = 0; i < 17; i++) {
    // The point itself, then a small and a large ring around it.
    const ring = i === 0 ? 0 : i < 9 ? 1.1 : 2.6;
    const a = (i * Math.PI) / 4 + (i > 8 ? 0.39 : 0);
    const cx = x + Math.cos(a) * ring;
    const cz = z + Math.sin(a) * ring;
    const { y, kind, label, carrier } = under(places, cx, cz, maxY);
    let score = -ring * 0.55 - Math.abs(y - (from.y - 1)) * 0.08;
    if (kind === 'prop') score += 2.6;
    else if (kind === 'vehicle' || kind === 'boat') score += 2.2;
    else if (kind === 'water') score -= 1.6;
    else {
      // A flat seat is better than a slope.
      const side = world.surface(cx + 0.35, cz, y + 0.4).y;
      const side2 = world.surface(cx, cz + 0.35, y + 0.4).y;
      score += (kind === 'roof' ? 0.5 : 0) - Math.min(1.2, (Math.abs(side - y) + Math.abs(side2 - y)) * 0.8);
    }
    if (score <= best) continue;
    // The body must have free air at the seat.
    if (kind !== 'water' && !carrier && world.collide(probe.set(cx, y + 0.5, cz), 0.3, normal)) continue;
    if (carrier) {
      const roof = carrier.roof(roofAt);
      if (!roof) continue;
      const ox = cx - roofAt.x, oz = cz - roofAt.z;
      const cos = Math.cos(roof.yaw), sin = Math.sin(roof.yaw);
      seat.side = clamp(ox * cos + oz * sin, -carrier.half.x * 0.55, carrier.half.x * 0.55);
      seat.back = clamp(-ox * sin + oz * cos, -carrier.half.z * 0.6, carrier.half.z * 0.6);
      // Gulls stand head to wind, so the bird faces the way the vehicle goes.
      const relative = wrapAngle(heading - roof.yaw);
      seat.yaw = Math.abs(relative) < 2.2 ? relative * 0.25 : Math.PI;
    }
    best = score;
    seat.kind = kind;
    seat.label = label;
    seat.carrier = carrier ?? null;
    seat.at.set(cx, y, cz);
  }
  return best > -Infinity;
}

/** Writes the place of a seat on its vehicle, on the surface. False when the vehicle is gone. */
export function ride({ surfaces }: Places, { carrier, side, back }: Pick<Seat, 'carrier' | 'side' | 'back'>, out: Vector3): { yaw: number; speed: number } | false {
  const roof = carrier!.roof(out);
  if (!roof) return false;
  const cos = Math.cos(roof.yaw), sin = Math.sin(roof.yaw);
  out.x += side * cos - back * sin;
  out.z += side * sin + back * cos;
  // On a slope one end of a long roof is higher than its middle.
  const top = surfaces.surfaceAt(out.x, out.z, out.y + 0.6);
  if (top?.carrier?.id === carrier!.id && out.y - top.y < 0.6) out.y = top.y;
  return roof;
}

/** Counts the seconds for which a control stays on one side. */
const held = (time: number, input: number, dt: number): number => (Math.abs(input) < 0.06 ? 0 : input * time < 0 ? Math.sign(input) * dt : time + Math.sign(input) * dt);
const quickly = (time: number): number => smooth(STEP, RUN, Math.abs(time)) ** 2;

/** The way that a bird needs to slow down on the brake, metres. */
export const stopWay = (speed: number): number => (speed > 16 ? (speed * speed - 256) / 44 + 7.8 : Math.max(0, speed - SLOW) * 0.65);

export class Descent {
  on = false;
  readonly seat = makeSeat();
  /** What the flight model follows. */
  readonly course: Approach = { flat: 0, side: 0, sink: 0 };
  /** Seconds since the brake. */
  time = 0;
  /** True when the player has moved the ring by hand. */
  steered = false;
  /** The bird is near enough and slow enough for the landing curve. */
  arrived = false;

  /** The ring from the bird: distance and direction. */
  private far = 0;
  private way = 0;
  private next = 0;
  /** The place is chosen and nobody moves it. */
  private still = false;
  /** Height of the corner above the seat, metres. More than 0 when an edge is in the way. */
  private over = 0;
  /** The way to this seat is chosen. */
  private planned = false;
  /** The player pushes the ring now. */
  private pushed = false;
  /** Seconds for which the player pushes the ring to the side and along, with the sign of the direction. */
  private sideways = 0;
  private along = 0;
  /** How fast the player swings the ring round the bird, as a share of the most. The bird leans into it. */
  private swing = 0;
  /** 1 when the gull hovers to a ring that is near, 0 when it flies in a curve. */
  private near = 0;
  /** 1 while the player moves the ring, fades after it. */
  private busy = 0;

  constructor(private readonly places: Places) {}

  begin(p: Vector3, f: Flight, clearance: number): void {
    this.on = true;
    this.steered = this.arrived = this.still = false;
    this.time = this.next = this.sideways = this.along = this.busy = this.over = this.near = 0;
    this.planned = this.pushed = false;
    this.way = f.yaw;
    // A little more than the bird needs, so the ring does not have to move on by itself.
    this.far = clamp(Math.max(stopWay(f.airspeed) + 2.5 + Math.min(2.5, clearance * 0.12) + Math.max(0, f.airspeed - 20) * 0.25, clearance * LONG), NEAR, FIRST);
    this.look(p, f);
  }

  end(): void {
    this.on = false;
  }

  /** The turn that takes the bird to the ring, for its bank. */
  turn(yaw: number): number {
    return this.far > 1.5 ? clamp(wrapAngle(this.way - yaw) * 2.8 + this.swing * 0.55, -1, 1) * (1 - this.near) : 0;
  }

  /**
   * One step before the flight model moves the bird. It also turns the bird to the ring. `blown` = the wind at the edge of the
   * city turns the bird back, so the ring goes with the bird: nobody can reach a place against that wind.
   */
  update(dt: number, p: Vector3, f: Flight, c: Controls, blown = false): void {
    this.time += dt;
    const { seat, course } = this;
    let dx = seat.at.x, dz = seat.at.z;
    // On a vehicle the ring drives along.
    let drive = 0;
    const roof = seat.carrier && ride(this.places, seat, seat.at);
    if (roof) drive = roof.speed * Math.cos(roof.yaw - this.way);
    else if (seat.carrier) {
      seat.carrier = null;
      this.still = false;
    }
    dx = seat.at.x - p.x;
    dz = seat.at.z - p.z;

    this.sideways = held(this.sideways, c.turn, dt);
    this.along = held(this.along, c.reach, dt);
    const steers = this.along !== 0 || this.sideways !== 0;
    if (steers) this.steered = true;
    this.swing = blown ? 0 : c.turn * lerp(0.1, 1, quickly(this.sideways));
    this.busy += ((steers ? 1 : 0) - this.busy) * (1 - Math.exp(-dt * (steers ? 12 : 5)));
    if (blown) {
      this.still = false;
      this.way = f.yaw;
      this.far -= Math.max(0, f.velocity.x * Math.sin(this.way) - f.velocity.z * Math.cos(this.way)) * dt;
    } else if (this.still && !steers) {
      this.far = Math.hypot(dx, dz);
      if (this.far > 0.8) this.way = Math.atan2(dx, -dz);
    } else {
      // The free ring: fixed to the ground, and moved by the player. On a vehicle it is fixed to the vehicle.
      if (this.still && !this.pushed) this.follow(p);
      this.still = false;
      const sin = Math.sin(this.way), cos = Math.cos(this.way), { x, z } = f.velocity;
      const ahead = this.way - wrapAngle(this.way - f.yaw) * this.near, slow = 3 + this.far * 0.06;
      const side = c.turn * lerp(slow, Math.max(5, SWING * this.far), quickly(this.sideways)), along = c.reach * lerp(slow, 5 + this.far * 0.6, quickly(this.along));
      const right = sin * this.far + (drive * sin - x + Math.cos(ahead) * side + Math.sin(ahead) * along) * dt;
      const back = -cos * this.far + (-drive * cos - z + Math.sin(ahead) * side - Math.cos(ahead) * along) * dt;
      this.far = Math.hypot(right, back);
      if (this.far > 0.05) this.way = Math.atan2(right, -back);
    }
    this.pushed = steers;
    const height = p.y - seat.at.y;
    // A ring that the bird cannot stop at moves on.
    const flat = Math.hypot(f.velocity.x, f.velocity.z);
    const least = roof ? 0 : stopWay(flat) * 0.92;
    let off = wrapAngle(this.way - f.yaw);
    if (this.far < least && Math.abs(off) < 1.2) {
      this.far = least;
      this.still = false;
    }
    this.far = Math.min(this.far, Math.max(FAR + height * 2, 20));
    // A moving vehicle needs the whole flight. Every other ring that is near waits for the bird.
    this.near = roof ? 0 : smooth(CURVES, HOVERS, this.far);
    if (Math.abs(off) > 1.9 && this.far > (roof ? 0.8 : CURVES)) {
      this.way = f.yaw;
      this.far = Math.max(1, least);
      this.still = false;
    } else if (this.far > 1.2) f.yaw = wrapAngle(f.yaw + clamp(off * 4, -1.5, 1.5) * (1 - this.near * Math.max(this.busy, 0.5)) * dt);

    this.next -= dt;
    if (this.next <= 0) {
      this.next = this.still ? REST : LOOK;
      this.look(p, f);
    }

    // Along the straight line to a point just above the seat, slower and slower.
    dx = seat.at.x - p.x;
    dz = seat.at.z - p.z;
    const level = Math.hypot(dx, dz);
    if (level < TURN) this.over = 0;
    const drop = p.y - seat.at.y - STAND - 0.4 - this.over;
    const line = Math.max(0.1, Math.hypot(level, drop));
    const speed = clamp(line / SETTLE, this.over ? 2 : SLOW, PACE);
    const flight = ((speed * level) / line) * lerp(1, WAIT, this.busy);
    off = level > 0.1 ? wrapAngle(Math.atan2(dx, -dz) - f.yaw) : 0;
    course.flat = this.near ? flight * lerp(1, Math.cos(off), this.near) : Math.max(0, flight + drive);
    course.side = flight * Math.sin(off) * this.near;
    course.sink = ((speed * drop) / line) * lerp(1, HANG, this.busy);
    if (Math.abs(drive) > 1.5) this.arrived = line < CATCH && drop < 6;
    else this.arrived = !this.over && f.airspeed < ARRIVE_SPEED && line < (this.busy > 0.5 ? 1.5 : Math.max(ARRIVE, f.airspeed * 0.7));
  }

  /** Puts the ring onto a real place: a lamp, a vehicle, a roof, the ground or the water. */
  private look(p: Vector3, f: Flight): void {
    const { places, seat } = this;
    const maxY = p.y + 0.3;
    if (this.still) {
      if (seat.carrier || (seat.kind === 'prop' && this.free(p))) return;
      const hit = under(places, seat.at.x, seat.at.z, maxY);
      if (Math.abs(hit.y - seat.at.y) < 0.4) {
        if (hit.kind === 'water') seat.at.y = hit.y;
        if (this.free(p)) return;
      }
      this.far = Math.hypot(seat.at.x - p.x, seat.at.z - p.z);
    }
    const sx = Math.sin(this.way), sz = -Math.cos(this.way);
    this.choose(p, f, p.x + sx * this.far, p.z + sz * this.far, maxY);
    if (!this.free(p)) {
      // Something is in the way. Its top is a good place. In front of a wall the ring stays in front.
      const { x, z } = probe;
      const top = normal.y > 0.7;
      this.choose(p, f, top ? x : x - sx * WALL_ROOM, top ? z : z - sz * WALL_ROOM, maxY);
      if (!this.pushed) this.follow(p);
    }
    if (this.pushed) this.leash(p);
    this.still = true;
  }

  private choose(p: Vector3, f: Flight, x: number, z: number, maxY: number): void {
    const { places, seat } = this;
    this.planned = false;
    const snap = clamp(1 + this.far * 0.05, 1.3, 2.4);
    if (places.world.nearestPerch?.(x, z, snap, maxY + RISE, seat.at)) {
      seat.kind = 'prop';
      seat.label = undefined;
      seat.carrier = null;
      return;
    }
    const found = findSeat(places, p, f.yaw, x, z, maxY, seat);
    if (found && seat.carrier) return;
    // The point itself, so that the ring goes exactly where the player moves it. Only a slope, a wall or water sends it aside.
    const { world } = places;
    const { y, kind, label } = under(places, x, z, maxY);
    const level = Math.abs(world.surface(x + 0.35, z, y + 0.4).y - y) + Math.abs(world.surface(x, z + 0.35, y + 0.4).y - y) < 0.35;
    if (found && kind !== seat.kind && (kind === 'water' || !level)) return;
    if (found && kind !== 'water' && (!level || world.collide(probe.set(x, y + 0.5, z), 0.3, normal))) return;
    // Without any room, for example in a narrow gap, the landing curve gives up by itself if it must.
    seat.at.set(x, y, z);
    seat.kind = kind;
    seat.label = label;
    seat.carrier = null;
  }

  /** The polar place of the ring from its seat. */
  private follow(p: Vector3): void {
    const dx = this.seat.at.x - p.x, dz = this.seat.at.z - p.z;
    this.far = Math.hypot(dx, dz);
    if (this.far > 0.8) this.way = Math.atan2(dx, -dz);
  }

  /** The point that the player pushes stays near the ring. */
  private leash(p: Vector3): void {
    const { at } = this.seat;
    const x = p.x + Math.sin(this.way) * this.far - at.x, z = p.z - Math.cos(this.way) * this.far - at.z, away = Math.hypot(x, z);
    if (away <= LEASH) return;
    const dx = at.x + (x / away) * LEASH - p.x, dz = at.z + (z / away) * LEASH - p.z;
    this.far = Math.hypot(dx, dz);
    if (this.far > 0.8) this.way = Math.atan2(dx, -dz);
  }

  /**
   * Is there a free way from the bird to the seat, straight or over an edge? It writes the way to `over`. If not, `probe` is the
   * place where the straight way ends and `normal` the side that was hit.
   */
  private free(p: Vector3): boolean {
    const { at } = this.seat;
    const end = at.y + 0.6, height = Math.max(0, p.y - end);
    if (this.planned && this.open(p.x, p.y, p.z, at.x, end + this.over, at.z, BODY)) return true;
    this.planned = true;
    // With some room at first, so that the bird does not have to change its way at the edge.
    for (const room of [ROOM, BODY]) {
      for (const share of OVER) {
        const over = height * share;
        if (share && (over < 1 || !this.open(at.x, end + over, at.z, at.x, end, at.z, BODY))) continue;
        if (!this.open(p.x, p.y, p.z, at.x, end + over, at.z, room)) continue;
        this.over = over;
        return true;
      }
    }
    this.over = 0;
    this.planned = false;
    return this.open(p.x, p.y, p.z, at.x, end, at.z, BODY);
  }

  /** Is the line between two points free? If not, `probe` and `normal` say where not. */
  private open(ax: number, ay: number, az: number, bx: number, by: number, bz: number, room: number): boolean {
    const length = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.min(64, Math.ceil(length / 1.1));
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      if ((1 - k) * length < 0.9) break;
      const x = lerp(ax, bx, k), z = lerp(az, bz, k);
      if (!this.places.world.collide(probe.set(x, lerp(ay, by, k), z), room, normal)) continue;
      probe.set(x, 0, z);
      return false;
    }
    return true;
  }
}
