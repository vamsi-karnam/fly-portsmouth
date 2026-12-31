/**
 * Arcade flight model of the gull. No rendering and no page access, so the tests can run it.
 *
 * The bird has a speed through the air, a climb rate and a heading. Dives add speed, climbs use it up, turns come from
 * the bank. With no input the bird glides on and loses only a little height, so a new player never falls out of the sky.
 */
import { Vector3 } from 'three';
import { clamp, clamp01, lerp, smooth } from './gull/shape';

export interface Controls {
  /** 0 to 1. */
  forward: number;
  brake: number;
  /** -1 left, 1 right. */
  turn: number;
  /** -1 down, 1 up. */
  climb: number;
  /** On the feet: -1 back, 1 forward. */
  walk: number;
  /** While the bird comes down on the brake: -1 brings the landing ring nearer, 1 moves it further away. */
  reach: number;
  burst: boolean;
  /** Take off (space bar). Forward does the same. */
  go: boolean;
  /** Snatch the target. True for one update only. */
  snatch: boolean;
}

export const makeControls = (): Controls => ({ forward: 0, brake: 0, turn: 0, climb: 0, walk: 0, reach: 0, burst: false, go: false, snatch: false });

export const CRUISE = 16;
export const FAST = 28;
export const BURST = 38;
/** Close above the streets and the roofs the same keys fly slower, so there is time to look and to steer. */
export const LOW_CRUISE = 11;
export const LOW_FAST = 17;
/** Speed of the fluttering flight on the brake. */
export const SLOW = 4;
export const CEILING = 450;
/** Height over a surface where a low bird levels off by itself. */
export const SKIM = 0.95;

const GLIDE_SINK = 0.32;
const CLIMB = 5.4;
const DESCEND = 15.5;

export interface AirState {
  /** Movement of the air, m/s. */
  wind: Vector3;
  /** 0 to 1. */
  rough: number;
  /** Rising air, m/s. */
  lift: number;
  /** Free height below the bird, seen a little ahead. */
  room: number;
  altitude: number;
  /** 1 close above streets and roofs, 0 higher up and over open water. */
  low: number;
}

/** The way down to a chosen place: speed over the ground ahead and to the right, and rate of descent, m/s. A negative descent is a climb. */
export interface Approach {
  flat: number;
  side: number;
  sink: number;
}

/** Critically damped follower: no jumps in speed, no overshoot. state = [value, rate]. */
export function follow(state: Float64Array, target: number, time: number, dt: number): number {
  const w = 2 / time;
  const x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = state[0]! - target;
  const temp = (state[1]! + w * change) * dt;
  state[1] = (state[1]! - w * temp) * e;
  state[0] = target + (change + temp) * e;
  return state[0]!;
}

export const wrapAngle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class Flight {
  /** Movement over the ground, m/s. */
  readonly velocity = new Vector3();
  /** Extra movement from gusts, bumps and the boundary. Fades by itself. */
  readonly push = new Vector3();
  airspeed = 0;
  yaw = 0;
  yawRate = 0;
  /** Speed over the ground without the wind, ahead and to the right, m/s. */
  private flat = CRUISE;
  private side = 0;
  pitch = 0;
  /** Values for the animation, 0 to 1. */
  power = 0;
  tuck = 0;
  soar = 0;
  hover = 0;
  /** Breath for the burst, 0 to 1. */
  stamina = 1;
  bursting = false;

  private readonly climbState = new Float64Array(2);
  private readonly rollState = new Float64Array(2);
  private readonly pitchState = new Float64Array(2);
  /** Seconds of free fall that are left after a jump from a high place. */
  private drop = 0;
  /** Seconds of hard flapping that are left after a start from the ground. */
  private boost = 0;
  private boostClimb = 0;
  private clock = 0;
  private flapUntil = 0;
  private nextFlap = 6;

  get climbRate(): number {
    return this.climbState[0]!;
  }
  set climbRate(v: number) {
    this.climbState[0] = v;
    this.climbState[1] = 0;
  }
  get roll(): number {
    return this.rollState[0]!;
  }
  get dropping(): boolean {
    return this.drop > 0;
  }

  /** Continue from any movement, for example after a landing was cancelled or a swoop ended. */
  resume(velocity: Vector3, yaw: number, roll = 0): void {
    this.velocity.copy(velocity);
    this.push.set(0, 0, 0);
    this.airspeed = Math.max(4, velocity.length());
    this.climbRate = velocity.y;
    this.yaw = yaw;
    this.rollState[0] = roll;
    this.rollState[1] = 0;
    this.pitchState[0] = Math.atan2(velocity.y, Math.hypot(velocity.x, velocity.z) || 1);
    this.pitchState[1] = 0;
    this.drop = this.boost = 0;
  }

  /** Jump into the air. `fall` = the ground is far below, so the bird tips over the edge and picks up speed. */
  launch(yaw: number, fall: boolean, forwardSpeed: number, strength = 1): void {
    this.yaw = yaw;
    this.airspeed = Math.max(5.5, forwardSpeed);
    this.climbRate = fall ? 2.3 : 3.2 * strength;
    this.rollState.fill(0);
    this.pitchState[0] = fall ? 0.2 : 0.45;
    this.pitchState[1] = 0;
    this.push.set(0, 0, 0);
    this.drop = fall ? 1.6 : 0;
    this.boost = fall ? 0 : 1.1;
    this.boostClimb = 3.7 * strength;
    this.nextFlap = this.clock + 5;
  }

  step(dt: number, c: Controls, air: AirState, approach: Approach | null = null): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    const up = Math.max(0, c.climb);
    const down = Math.max(0, -c.climb);

    // ---- burst
    if (c.burst && c.brake < 0.3 && (this.bursting ? this.stamina > 0 : this.stamina > 0.25)) {
      this.bursting = true;
      this.stamina = Math.max(0, this.stamina - dt / 3.4);
    } else {
      this.bursting = false;
      this.stamina = Math.min(1, this.stamina + dt / 6);
    }

    // ---- speed
    let want = lerp(lerp(CRUISE, LOW_CRUISE, air.low), lerp(FAST, LOW_FAST, air.low), c.forward);
    if (this.bursting) want = Math.max(want + 6, BURST);
    // A climb with flapping wings is slow flight. The burst makes it quicker.
    want = lerp(want, Math.min(want, this.bursting ? 22 : 16.5), up);
    want = lerp(want, SLOW, c.brake);
    const v = this.airspeed;
    const slope = clamp(this.climbRate / Math.max(v, 6), -1, 1);
    // Speed from a dive stays for the dive and for the climb after it. In level flight it is gone two seconds later.
    const keep = lerp(0.95, 2.8, Math.max(up, smooth(-3, -9, this.climbRate)));
    let push = (want - v) / (v < want ? 1.25 : c.brake > 0.1 ? 0.55 : keep);
    push = clamp(push, -22, this.bursting ? 16 : 9);
    if (!approach) this.airspeed = clamp(v + (push - 9.81 * slope * 0.62) * dt, 3, 54);

    // ---- climb and descent
    const quick = smooth(5, 14, this.airspeed);
    const thin = 1 - smooth(CEILING - 55, CEILING - 5, air.altitude);
    let climb = -GLIDE_SINK * (1 - c.brake * 0.4);
    if (up > 0) {
      // Speed from a dive turns back into height.
      const zoom = Math.max(0, this.airspeed - 19) * 0.42;
      climb = lerp(climb, (CLIMB * lerp(0.55, 1, quick) + (this.bursting ? 3.2 : 0) + zoom) * thin, up);
    } else if (down > 0) {
      const dive = DESCEND + 1.8 * c.forward + (this.bursting ? 8 : 0);
      climb = lerp(climb, -lerp(2.6, dive, quick), down);
    }
    if (approach) climb = -approach.sink;
    if (air.altitude > CEILING) climb = Math.min(climb, -1 - (air.altitude - CEILING) * 0.2);

    if (this.drop > 0) {
      this.drop -= dt * (up > 0.3 ? 2.6 : 1);
      this.climbState[0]! -= 9.6 * dt;
      this.climbState[1] = -9.6;
      this.airspeed += 7 * dt;
    } else {
      if (this.boost > 0) {
        this.boost -= dt;
        climb = Math.max(climb, this.boostClimb);
      }
      follow(this.climbState, climb, approach ? 0.36 : climb > this.climbRate ? 0.5 : 0.62, dt);
    }

    // Level off before the ground, faster when it comes nearer. The bird then skims over the surface.
    const room = air.room - SKIM;
    const least = room > 0 ? -room * 1.45 : Math.min(3.5, -room * 3.2);
    if (this.climbRate < least) {
      this.climbState[0] = least;
      this.climbState[1] = 0;
      this.drop = 0;
    }

    // ---- turn: the bank comes first, the turn follows from it
    const bank = c.turn * lerp(0.62, 0.98, smooth(7, 20, this.airspeed));
    follow(this.rollState, bank, 0.30, dt);
    const agility = this.airspeed < 16 ? lerp(2.2, 1.42, smooth(5, 16, this.airspeed)) : lerp(1.42, 0.86, smooth(16, 42, this.airspeed));
    this.yawRate = clamp(this.roll / 0.98, -1.2, 1.2) * agility * lerp(1.5, 1, quick);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);

    // ---- movement over the ground
    if (approach) {
      // On the way down to a place the wings hold the bird, so the speed over the ground does not come from the dive.
      const more = approach.flat - this.flat;
      this.flat += clamp(more / (more > 0 ? 0.5 : 0.55), -22, 9) * dt;
      this.side += (approach.side - this.side) * (1 - Math.exp(-dt / 0.45));
      this.airspeed = Math.max(3, Math.hypot(this.flat, this.side, this.climbRate));
    } else {
      this.flat = Math.sqrt(Math.max(this.airspeed ** 2 - this.climbRate ** 2, (this.airspeed * 0.35) ** 2));
      this.side *= Math.exp(-dt / 0.45);
    }
    const { flat, side } = this;
    const lift = air.lift * thin * smooth(0.2, 2.5, air.room);
    this.push.multiplyScalar(Math.exp(-dt / 1.1));
    // Buildings and the ground slow the wind down. A bird on the brake holds its place.
    const drift = 0.36 * lerp(0.25, 1, smooth(0, 60, air.room)) * (1 - 0.6 * c.brake);
    this.velocity.set(
      Math.sin(this.yaw) * flat + Math.cos(this.yaw) * side + air.wind.x * drift + this.push.x,
      this.climbRate + lift + this.push.y,
      -Math.cos(this.yaw) * flat + Math.sin(this.yaw) * side + air.wind.z * drift + this.push.z,
    );

    // ---- attitude and wing work for the model
    this.hover = smooth(9, 5, this.airspeed);
    const path = Math.atan2(this.climbRate + lift * 0.4, Math.max(flat, 4));
    // On the way down to a place the gull stands on its wings: the body stays nearly level, however steep the way is.
    follow(this.pitchState, clamp(path * (approach ? 0.28 : 0.9), -1.05, 0.75) + this.hover * (approach ? 0.35 : 0.55) + c.brake * 0.16, 0.24, dt);
    this.pitch = this.pitchState[0]!;
    this.tuck = approach ? 0 : this.drop > 0 ? smooth(1.5, 1.1, this.drop) : smooth(-6, -14, this.climbRate) * smooth(15, 25, this.airspeed) * lerp(0.75, 1, down);
    this.soar = smooth(0.35, 1.3, lift) * (1 - up) * (1 - c.brake) * (1 - this.tuck);

    let work = 0.52 * c.forward * smooth(-4, -0.5, this.climbRate) + 0.35 * clamp01((want - v) / 8) * (1 - down);
    work = Math.max(work, up * lerp(0.95, 0.62, c.forward * 0.4), this.hover * (down > 0 ? 0.7 : 0.92), this.bursting ? 1 : 0, this.boost > 0 ? 1 : 0);
    if (work < 0.12 && this.tuck < 0.1 && this.soar < 0.3) {
      // A few relaxed beats now and then: gulls mix flapping and gliding.
      if (this.clock > this.nextFlap) {
        this.flapUntil = this.clock + 1.25;
        this.nextFlap = this.clock + 6.5 + (this.clock % 3.1);
      }
      work = this.clock < this.flapUntil ? 0.36 : 0;
    }
    if (this.drop > 0) work = 0;
    this.power += (work - this.power) * (1 - Math.exp(-dt * 7));
    if (this.power < 0.004) this.power = 0;
  }
}
