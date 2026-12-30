/**
 * The scripted snatch: a curve down to the target, the contact, and a curve back up to the first height.
 * Both parts are cubic Hermite curves. The end of the first one is the live target position, so it follows a walking person.
 */
import { Vector3 } from 'three';
import type { SnatchTarget, WorldQuery } from '../core/contracts';
import { clamp, smooth } from './gull/shape';

/** The bill is this far in front of the body centre. */
export const REACH = 0.3;

/** Headings that the way back tries, relative to the dive, in radians. */
const EXITS = [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.8, -1.8, 2.5, -2.5] as const;
const REACHES = [1, 0.6, 0.32] as const;
/** Extra height at the start of the dive, to come over a wall. */
const ARCS = [0, 9, 20] as const;

export function hermite(p0: Vector3, m0: Vector3, p1: Vector3, m1: Vector3, s: number, out: Vector3): Vector3 {
  const s2 = s * s;
  const s3 = s2 * s;
  const a = 2 * s3 - 3 * s2 + 1;
  const b = s3 - 2 * s2 + s;
  const c = 3 * s2 - 2 * s3;
  const d = s3 - s2;
  return out.set(
    a * p0.x + b * m0.x + c * p1.x + d * m1.x,
    a * p0.y + b * m0.y + c * p1.y + d * m1.y,
    a * p0.z + b * m0.z + c * p1.z + d * m1.z,
  );
}

export class Swoop {
  phase: 'dive' | 'climb' = 'dive';
  /** 0 to 1 in the current phase. */
  s = 0;
  /** Seconds since the start. */
  t = 0;
  diveSeconds = 1.3;
  climbSeconds = 2.2;
  target: SnatchTarget | null = null;
  success = false;
  /** Height that the bird must reach again. */
  altitude = 0;
  /** Where the food is now. */
  readonly aim = new Vector3();

  private readonly p0 = new Vector3();
  private readonly m0 = new Vector3();
  private readonly p1 = new Vector3();
  private readonly m1 = new Vector3();
  private readonly contactVelocity = new Vector3();
  private readonly heading = new Vector3();
  private readonly probe = new Vector3();
  private readonly normal = new Vector3();
  private readonly last = new Vector3();

  /**
   * Prepares the dive. Returns false when walls are in the way.
   * `from` and `velocity` are the movement of the bird now.
   */
  plan(world: WorldQuery, from: Vector3, velocity: Vector3, yaw: number, target: SnatchTarget): boolean {
    this.phase = 'dive';
    if (!target.position(this.aim)) return false;
    this.target = target;
    this.p0.copy(from);
    this.heading.set(this.aim.x - from.x, 0, this.aim.z - from.z);
    const flat = this.heading.length();
    if (flat < 2) this.heading.set(Math.sin(yaw), 0, -Math.cos(yaw));
    else this.heading.divideScalar(flat);
    const distance = from.distanceTo(this.aim);
    this.diveSeconds = clamp(0.4 + distance / 31, 1.05, 1.75);
    this.contactVelocity.copy(this.heading).multiplyScalar(clamp((flat / this.diveSeconds) * 1.25, 8, 23));
    this.contactVelocity.y = 1.4;
    this.contactPoint(this.p1);
    this.m1.copy(this.contactVelocity).multiplyScalar(this.diveSeconds);
    for (const arc of ARCS) {
      this.m0.copy(velocity).multiplyScalar(this.diveSeconds);
      this.m0.y += arc;
      // The last part is close to people and their benches, which the static world does not know.
      if (this.clear(world, 0.86, 11, 0.32)) return true;
    }
    return false;
  }

  begin(altitude: number): void {
    this.phase = 'dive';
    this.s = 0;
    this.t = 0;
    this.success = false;
    this.altitude = altitude;
  }

  private contactPoint(out: Vector3): Vector3 {
    return out.copy(this.aim).addScaledVector(this.heading, -REACH).setY(this.aim.y + (this.target?.kind === 'fish' ? 0.12 : 0.05));
  }

  /** Call at the moment of contact. Finds a free way up to the first height. */
  planClimb(world: WorldQuery, from: Vector3, endSpeed: number): void {
    this.phase = 'climb';
    this.s = 0;
    const rise = this.altitude - from.y;
    this.climbSeconds = clamp(1.75 + Math.abs(rise) / 28, 1.95, 2.7);
    this.p0.copy(from);
    this.m0.copy(this.contactVelocity).multiplyScalar(this.climbSeconds);
    const speed = this.contactVelocity.length();
    const base = Math.atan2(this.heading.x, -this.heading.z);
    for (const reach of REACHES) {
      for (const turn of EXITS) {
        const yaw = base + turn;
        const run = clamp(((speed + endSpeed) / 2) * this.climbSeconds * 0.86, 14, 52) * reach * (1 - 0.1 * Math.abs(turn));
        this.p1.set(from.x + Math.sin(yaw) * run, this.altitude, from.z - Math.cos(yaw) * run);
        this.m1.set(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(endSpeed * this.climbSeconds * Math.max(0.5, reach));
        if (this.clear(world, 1, 14, 0.55)) return;
      }
    }
    // Boxed in: go up in a short curve. The caller still pushes the bird out of walls.
    this.p1.set(from.x + this.heading.x * 9, this.altitude, from.z + this.heading.z * 9);
    this.m1.copy(this.heading).multiplyScalar(12);
  }

  private clear(world: WorldQuery, until: number, samples: number, radius: number): boolean {
    for (let i = 1; i <= samples; i++) {
      const s = (i / samples) * until;
      hermite(this.p0, this.m0, this.p1, this.m1, s, this.probe);
      // The way up starts at the water or next to a table. There the full size would find contact at once.
      const r = this.phase === 'climb' ? radius * clamp(0.15 + s * 3, 0, 1) : radius;
      if (world.collide(this.probe, r, this.normal)) return false;
    }
    return true;
  }

  /** Moves along the curve. Writes the position and velocity. Returns what happened in this step. */
  step(dt: number, position: Vector3, velocity: Vector3): 'fly' | 'contact' | 'end' {
    this.last.copy(position);
    this.t += dt;
    const before = this.s;
    const seconds = this.phase === 'dive' ? this.diveSeconds : this.climbSeconds;
    if (this.phase === 'dive') {
      if (this.target?.position(this.aim)) this.contactPoint(this.p1);
    }
    this.s = Math.min(1, this.s + dt / seconds);
    hermite(this.p0, this.m0, this.p1, this.m1, this.s, position);
    // The last step of a curve is shorter than the frame.
    const used = (this.s - before) * seconds;
    if (used > 1e-4) velocity.copy(position).sub(this.last).divideScalar(used);
    if (this.s < 1) return 'fly';
    return this.phase === 'dive' ? 'contact' : 'end';
  }

  /** Wing work for the model: a beat to roll in, wings tucked in the dive, open at the contact, hard beats in the climb. */
  shape(out: { power: number; tuck: number; flare: number }): void {
    const s = this.s;
    if (this.phase === 'dive') {
      out.power = 0.8 * smooth(0.16, 0.04, s);
      out.tuck = smooth(0.08, 0.32, s) * smooth(0.93, 0.76, s);
      out.flare = 0.5 * smooth(0.8, 0.97, s);
    } else {
      out.power = smooth(0.03, 0.14, s) * (1 - 0.65 * smooth(0.7, 1, s));
      out.tuck = 0;
      out.flare = 0.5 * smooth(0.16, 0.02, s);
    }
  }
}
