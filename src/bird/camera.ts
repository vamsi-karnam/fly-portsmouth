/** Third-person and first-person cameras, with a smooth change between them. */
import { Euler, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { ViewMode, WorldQuery } from '../core/contracts';
import { follow, wrapAngle } from './flight';
import { clamp, clamp01, lerp, smooth } from './gull/shape';
import type { BirdSim } from './sim';

/**
 * What the camera tries when a wall is behind the bird: a turn to the side and an extra downwards angle. A little higher
 * comes first, then the view from the side, which is only for a bird that sits. From far above is the last choice, because
 * the picture then shows nothing but the floor.
 */
const TRIES = [
  [0, 0], [0, 0.38], [0.7, 0], [-0.7, 0], [0.7, 0.38], [-0.7, 0.38], [1.1, 0], [-1.1, 0], [1.1, 0.38], [-1.1, 0.38], [0, 0.8], [0, 1.2],
] as const;
const PROBE = 0.24;
/** The landing ring lies this much above the gull in the picture, radians, and the camera never looks down more steeply than this for it. */
const OVER_BIRD = 0.3;
const STEEPEST = 1.12;
/** Its own eyes can look down more steeply. */
const EYES = 1.32;
/**
 * Many flat roofs have a low wall along their edge. It is drawn only, so the camera leaves room for it by itself: the line
 * of view passes this far above the roof where the roof ends, metres.
 */
const LEDGE = 1.15;
/** A place where the floor falls by more than this in one step is the edge of a roof, metres. */
const DROP = 1.5;

export class BirdCamera {
  /** 0 = third person, 1 = first person. */
  blend = 0;
  /** 1 on the title screen, runs to 0 after the start. */
  intro = 1;
  /** 1 = there is something to see in the sky, so the view goes up a little. */
  gaze = 0;
  /** How many times wider the lens for the wings is in the first-person view. */
  wide = 1;

  private readonly yaw = new Float64Array(2);
  private readonly pitch = new Float64Array(2);
  private readonly distance = new Float64Array([2.4, 0]);
  private readonly lift = new Float64Array(2);
  private readonly turn = new Float64Array(2);
  private readonly fov = new Float64Array(2);
  private readonly aim = new Float64Array(2);
  private readonly side = new Float64Array(2);
  private readonly down = new Float64Array([0.2, 0]);
  private readonly eyePitch = new Float64Array(2);
  private readonly up = new Float64Array(2);
  private readonly eyeRoll = new Float64Array(2);
  private free = 3;
  /** Seconds until the view goes back to the side of a bird that has walked. */
  private walked = 0;
  /** Height of the roof under a bird that sits on it or flies just above it, if the roof has a wall along its edge. */
  private roof = NaN;
  private baseFov = 62;
  private lastFov = -1;
  private fresh = true;
  private time = 0;
  private readonly lastPosition = new Vector3();

  private readonly pivot = new Vector3();
  private readonly direction = new Vector3();
  private readonly probe = new Vector3();
  private readonly normal = new Vector3();
  private readonly thirdPosition = new Vector3();
  private readonly thirdTurn = new Quaternion();
  private readonly firstPosition = new Vector3();
  private readonly firstTurn = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  /** Attitude of the first-person view without the free look, for the bill and the wings. */
  readonly headTurn = new Quaternion();

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Next frame starts without lag, for example after a teleport. */
  cut(): void {
    this.fresh = true;
  }

  /**
   * dt is real time, so the view also settles while the game is paused. `look` is the free look of the player,
   * `calm` is true when the player asked for less motion.
   */
  update(dt: number, sim: BirdSim, view: ViewMode, world: WorldQuery, look: { yaw: number; pitch: number; zoom: number }, started: boolean, calm: boolean): void {
    this.time += dt;
    const camera = this.camera;
    // Another part of the game sets the base field of view when the window changes.
    if (camera.fov !== this.lastFov) this.baseFov = camera.fov;
    if (this.lastPosition.distanceToSquared(sim.position) > 900) this.fresh = true;
    this.lastPosition.copy(sim.position);
    if (this.fresh) {
      this.fresh = false;
      this.yaw[0] = sim.yaw;
      this.pitch[0] = sim.pitch;
      this.yaw[1] = this.pitch[1] = this.lift[0] = this.lift[1] = this.turn[0] = this.turn[1] = this.aim[0] = this.aim[1] = 0;
      this.side.fill(0);
      this.eyePitch[0] = sim.pitch * 0.5;
      this.eyeRoll.fill(0);
      this.free = 9;
    }
    const target = view === 'first' ? 1 : 0;
    this.blend = calm ? target : clamp01(this.blend + Math.sign(target - this.blend) * Math.min(dt / 0.55, Math.abs(target - this.blend)));
    if (started) this.intro = calm ? 0 : Math.max(0, this.intro - dt / 1.8);

    this.third(dt, sim, world, look, calm);
    this.first(dt, sim, world, look, calm);

    const k = smooth(0, 1, this.blend);
    camera.position.lerpVectors(this.thirdPosition, this.firstPosition, k);
    camera.quaternion.slerpQuaternions(this.thirdTurn, this.firstTurn, k);
    const swoop = sim.mode === 'swooping' ? 1 : sim.mode === 'returning' ? 0.4 : 0;
    const wide = (smooth(17, 42, sim.flight.airspeed) * 9 + swoop * 5 - this.intro * 12) * (calm ? 0.25 : 1);
    follow(this.fov, wide, 0.5, dt);
    camera.fov = this.lastFov = clamp(this.baseFov + this.fov[0]!, 30, 96);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // The wings are drawn as if the picture were 150 degrees wide, which is near to what a gull sees.
    this.wide = Math.max(1, 3.73 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect));
  }

  private third(dt: number, sim: BirdSim, world: WorldQuery, look: { yaw: number; pitch: number; zoom: number }, calm: boolean): void {
    const air = sim.mode === 'flying' || sim.mode === 'swooping' || sim.mode === 'returning';
    const diving = sim.mode === 'swooping';
    // Yaw follows with a soft lag, so the bird leans into the turn before the view does.
    this.yaw[0] = sim.yaw + wrapAngle(this.yaw[0]! - sim.yaw);
    this.walked = Math.abs(sim.walk) > 0.4 || (this.walked > 0 && sim.turnRate) ? 3 : air ? 0 : Math.max(0, this.walked - dt);
    const walks = this.walked > 0;
    follow(this.yaw, sim.yaw, air ? (diving ? 0.26 : 0.34) : walks ? 0.5 : 0.75, dt);
    follow(this.pitch, air ? sim.pitch - sim.flight.hover * 0.5 : 0, diving ? 0.2 : 0.42, dt);
    follow(this.aim, clamp(sim.yawRate * 0.13, -0.24, 0.24) * (calm ? 0.4 : 1), 0.45, dt);

    const portrait = this.camera.aspect < 1 ? 1.32 : 1;
    const speed = sim.flight.airspeed;
    const near = air ? 2.05 + speed * 0.018 - (diving ? 0.35 : 0) : 1.75;
    follow(this.distance, lerp(near, 1.62, this.intro) * portrait * look.zoom, 0.5, dt);

    const show = smooth(0, 1, this.intro);
    // Title screen: a slow half circle around the bird, with the harbour behind it.
    const drift = calm ? 0 : Math.sin(this.time * 0.12) * 0.22;
    // A bird that sits is seen a little from the side, so its face is in the picture. One that walks needs the way ahead.
    follow(this.side, air ? 0 : walks ? 0.1 : 0.5, walks ? 0.6 : 0.8, dt);
    let yaw = this.yaw[0]! + look.yaw + lerp(this.side[0]!, 0.95 + drift, show);
    // In a dive the camera rises more than the bird tips, so the wings are not seen from their edge.
    const pitch = this.pitch[0]!;
    // Not on the way down to a place, where the ground counts.
    follow(this.up, sim.mark.on ? 0 : this.gaze, 1.4, dt);
    const up = this.up[0]!;
    let down = (air ? 0.42 - 0.14 * up : 0.2) - pitch * (pitch < 0 ? (diving ? 1.15 : 0.85) : 0.5);
    // The place where the gull will land stays in the picture, just above its back.
    down = lerp(down, Math.max(down, Math.min(STEEPEST, steepness(sim) + OVER_BIRD)), 1 - smooth(0.25, 0.9, sim.landing)) - look.pitch;
    follow(this.down, down, look.pitch ? 0.12 : diving ? 0.16 : sim.mark.on ? 0.3 : 0.4, dt);
    down = lerp(this.down[0]!, 0.1, show);

    this.pivot.copy(sim.position);
    this.pivot.y += lerp(0.2, 0.12, show);
    const under = world.surface(sim.position.x, sim.position.z, sim.position.y + 0.3);
    // The wall is drawn only and stops nobody, so the search below does not find it by itself.
    this.roof = under.wall && this.pivot.y - under.y < LEDGE ? under.y : NaN;
    const wanted = this.distance[0]!;
    let lift = 0;
    let free = 0;
    // A player who looks around keeps the direction of the view.
    const held = look.yaw ? this.turn[0]! : 0;
    let turn = held;
    const sign = this.turn[0]! < -0.05 ? -1 : 1;
    for (const [side, extra] of TRIES) {
      if (side && (sim.mode !== 'perched' || look.yaw)) continue;
      const room = this.clear(world, yaw + held + side * sign, down + extra, wanted);
      if (room > free + 0.3) {
        free = room;
        lift = extra;
        turn = held + side * sign;
      }
      if (free > wanted * 0.8) break;
    }
    follow(this.lift, lift, 0.35, dt);
    follow(this.turn, turn, 0.6, dt);
    yaw += this.turn[0]!;
    // Check again with the smoothed angle: come closer at once, go back slowly.
    const angle = clamp(down + this.lift[0]!, -1.2, 1.5);
    free = Math.max(0.5, this.clear(world, yaw, angle, wanted));
    this.free = free < this.free ? lerp(this.free, free, 1 - Math.exp(-dt * 26)) : Math.min(free, this.free + dt * 2.6);
    const d = Math.min(wanted, this.free);

    this.point(yaw, angle, this.direction);
    this.thirdPosition.copy(this.pivot).addScaledVector(this.direction, -d);
    if (world.collide(this.thirdPosition, 0.2, this.normal) && this.thirdPosition.distanceTo(this.pivot) > 6) this.thirdPosition.copy(this.pivot);
    if (sim.shock > 0 && !calm) {
      const shake = sim.shock * sim.shock * 0.05;
      this.thirdPosition.x += Math.sin(this.time * 61) * shake;
      this.thirdPosition.y += Math.sin(this.time * 53 + 1) * shake;
    }
    let lookYaw = yaw + this.aim[0]!;
    // Look over the bird and not at it: the way ahead fills the picture.
    let lookPitch = -angle + lerp((air ? 0.17 : 0.1) + 0.05 * up, 0, smooth(0.5, 1.1, angle));
    if (diving) {
      // Keep the food in the picture during the dive.
      const s = sim.swoop;
      const dx = s.aim.x - this.thirdPosition.x, dy = s.aim.y - this.thirdPosition.y, dz = s.aim.z - this.thirdPosition.z;
      const k = 0.5 * smooth(0, 0.3, s.s);
      lookYaw += wrapAngle(Math.atan2(dx, -dz) - lookYaw) * k;
      lookPitch += (Math.atan2(dy, Math.hypot(dx, dz)) - lookPitch) * k;
    }
    this.euler.set(clamp(lookPitch, -1.5, 1.5), -lookYaw, calm ? 0 : -sim.roll * 0.13);
    this.thirdTurn.setFromEuler(this.euler);
  }

  private first(dt: number, sim: BirdSim, world: WorldQuery, look: { yaw: number; pitch: number }, calm: boolean): void {
    let yaw = sim.yaw;
    let pitch = clamp(sim.pitch - sim.flight.hover * 0.5, -1.1, 0.8) * 0.72 - 0.05 + 0.14 * this.up[0]!;
    if (sim.mode === 'swooping') {
      const s = sim.swoop;
      const dx = s.aim.x - sim.position.x, dy = s.aim.y - sim.position.y, dz = s.aim.z - sim.position.z;
      const flat = Math.hypot(dx, dz);
      const k = smooth(0, 0.35, s.s) * smooth(1.5, 5, Math.hypot(flat, dy));
      yaw += wrapAngle(Math.atan2(dx, -dz) - yaw) * k * 0.7;
      pitch += (Math.atan2(dy, flat) - pitch) * k;
    }
    if (sim.mark.on) pitch = lerp(Math.min(pitch, 0.04 - Math.min(EYES, steepness(sim))), pitch, smooth(0.25, 0.9, sim.landing));
    follow(this.eyePitch, pitch, calm ? 0.34 : sim.mark.on ? 0.28 : 0.2, dt);
    follow(this.eyeRoll, calm ? 0 : sim.roll * 0.36, 0.25, dt);
    this.euler.set(this.eyePitch[0]!, -yaw, -this.eyeRoll[0]!);
    this.headTurn.setFromEuler(this.euler);
    this.euler.set(clamp(this.eyePitch[0]! + look.pitch, -1.5, 1.4), -(yaw + look.yaw), -this.eyeRoll[0]!);
    this.firstTurn.setFromEuler(this.euler);
    const perched = sim.mode === 'perched' || sim.mode === 'riding' || sim.mode === 'floating';
    this.firstPosition.copy(sim.position);
    this.firstPosition.x += Math.sin(sim.yaw) * (perched ? 0.12 : 0.2);
    this.firstPosition.z -= Math.cos(sim.yaw) * (perched ? 0.12 : 0.2);
    this.firstPosition.y += perched ? 0.17 : 0.05;
    // The bill can dip into the water, the eye stays above it.
    if (sim.clearance < 1) {
      const floor = world.surface(this.firstPosition.x, this.firstPosition.z, sim.position.y + 0.6).y + 0.16;
      this.firstPosition.y = Math.max(this.firstPosition.y, floor);
    }
  }

  /** Unit vector of the view direction. `down` is positive when the camera looks down. */
  private point(yaw: number, down: number, out: Vector3): Vector3 {
    const c = Math.cos(down);
    return out.set(Math.sin(yaw) * c, -Math.sin(down), -Math.cos(yaw) * c);
  }

  /** Free distance from the bird backwards to the camera. */
  private clear(world: WorldQuery, yaw: number, down: number, wanted: number): number {
    this.point(yaw, clamp(down, -1.2, 1.5), this.direction);
    const steps = Math.ceil(wanted / 0.3);
    let floor = this.roof;
    for (let i = 1; i <= steps; i++) {
      const d = (i / steps) * wanted;
      if (floor === floor) {
        // One step ahead, because the wall stands on the inner side of the edge.
        this.probe.copy(this.pivot).addScaledVector(this.direction, -d - 0.4);
        const next = world.surface(this.probe.x, this.probe.z, this.roof + 0.3).y;
        if (floor - next > DROP && this.pivot.y - this.direction.y * d < floor + LEDGE) return ((i - 1) / steps) * wanted;
        floor = next;
      }
      this.probe.copy(this.pivot).addScaledVector(this.direction, -d);
      if (world.collide(this.probe, PROBE, this.normal)) return ((i - 1) / steps) * wanted;
    }
    return wanted;
  }
}

/** The angle down to the place where the bird will land, radians. -1 without such a place. */
function steepness({ mark, position: p }: BirdSim): number {
  return mark.on ? Math.atan2(p.y - mark.at.y, Math.max(1.5, Math.hypot(mark.at.x - p.x, mark.at.z - p.z))) : -1;
}
