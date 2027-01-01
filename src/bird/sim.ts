/**
 * Everything that the bird does, without rendering: flying, landing, standing, riding, floating, snatching, the boundary
 * wind and the rules that keep it out of walls. `Bird` in index.ts adds the model, the camera and the input.
 */
import { Vector3 } from 'three';
import type { Carrier, GameContext, PlayerMode, SnatchTarget, SurfaceHit, SurfaceKind } from '../core/contracts';
import type { GameEvents } from '../core/events';
import { inHayling } from '../core/areas';
import { GROUND } from '../core/city';
import { SPAWN } from '../core/geo';
import { Rng } from '../core/rng';
import { Descent, findSeat, makeSeat, ride, under, type Places, type Seat } from './descent';
import { OVER, patience, threat, type Threat } from './dodge';
import { CRUISE, Flight, makeControls, wrapAngle, type AirState, type Controls } from './flight';
import { STAND, SWIM } from './gull/rest';
import { clamp, clamp01, lerp, smooth } from './gull/shape';
import { LiftField } from './lift';
import { hermite, Swoop } from './swoop';
import { BACK, Feet, PADDLE, RUN, RUSH, WALK, type Step } from './walk';

export type SimContext = Pick<GameContext, 'world' | 'env' | 'life' | 'events' | 'quality' | 'options' | 'city'> & Partial<Pick<GameContext, 'areas'>>;

const STEP = 1 / 60;
const RADIUS = 0.42;
/** The bird sees food up to this distance. Touch players get more help. */
const SNATCH_RANGE = 45;
/** The wind that turns the bird back starts at this distance from the city boundary. */
const EDGE = 120;
/**
 * More room where the area of the game ends at the sea, metres. In the harbours it ends at the council boundary, close to the
 * quays and the low-water line, and a gull must be able to fly out a little and look back.
 */
const SEA_ROOM = 320;
/** Distances behind the boundary where water means that the city ends at the sea here, metres. A beach can be dry for the first ones. */
const OFF_SHORE = [40, 110, 200] as const;
/** Distances to look ahead for walls, as a share of the reach. */
const PROBES = [0.3, 0.6, 1] as const;
/**
 * The search for the roof of a vehicle: distance ahead and to the side, metres. It is generous, because the vehicle moves
 * and a bird that brakes is soon slower than the traffic.
 */
const ROOF_REACH = 15;
const ROOF_STEP = 1.4;
const ROOF_SIDES = [0, 1.1, -1.1] as const;
/** A bird that keeps walking against an edge for so long hops down, seconds, when the fall is not deeper than this, metres. */
const EDGE_WAIT = 0.28;
const HOP = 2.6;
/** How far in front of the edge it comes down. The bonnet of a car needs more room than its side. */
const HOPS = [0.75, 1.3, 1.9] as const;
/** Below this height a sinking bird lands. */
const SKIM_BAND = 1.75;
/** Seconds after the brake in which the bird steps onto a vehicle right in front of it, if the player does not steer the ring. */
const GRAB = 0.4;
/** The keys fly slowly below the first height above streets and roofs, and with full speed above the second one, metres. */
const LOW = 22;
const HIGH = 40;

/** Heading at the start, 340 degrees: HMS Warrior and the dockyard in front, the city on the right, Portsdown Hill behind. */
export const START_YAW = (340 * Math.PI) / 180;

interface Perch {
  kind: SurfaceKind;
  label: string | undefined;
  carrier: Carrier | null;
  /** Place on the carrier (metres to its right, metres behind its middle) and heading relative to it. */
  side: number;
  back: number;
  yaw: number;
  /** The place on the tower where the game starts. */
  spawn: boolean;
  /** Wide and flat enough for a short walk. */
  wide: boolean;
}

export class BirdSim {
  readonly position = new Vector3(SPAWN.x, SPAWN.y + STAND, SPAWN.z);
  readonly velocity = new Vector3();
  readonly flight = new Flight();
  readonly swoop = new Swoop();
  mode: PlayerMode = 'perched';
  yaw = START_YAW;
  pitch = 0;
  roll = 0;
  yawRate = 0;
  speed = 0;
  clearance = 0;
  lift = 0;
  target: SnatchTarget | null = null;
  carrier: Carrier | null = null;
  time = 0;
  /** Above 0 while the bird glides in to a perch, 1 at the touchdown. */
  landing = 0;
  /** True from the contact until the end of the climb. */
  carrying = false;
  /** Walking speed, m/s, and turning on the spot, rad/s, for the model. */
  walk = 0;
  turnRate = 0;
  /** Air against a standing bird on a moving car, m/s. */
  headwind = 0;
  /** 1 right after a bump or a scare, fades in about a second. */
  shock = 0;
  /** A target for tests, used when city life has none. */
  extra: SnatchTarget | null = null;
  /** One more target beside the food. */
  lure: SnatchTarget | null = null;
  hungry = true;
  perchedSince = 0;
  /** The place where the bird comes down, on the surface, while the player brakes and until the touchdown. */
  readonly mark = { on: false, at: new Vector3() };

  private lifts: LiftField | null = null;
  private readonly perch: Perch = { kind: 'roof', label: undefined, carrier: null, side: 0, back: 0, yaw: 0, spawn: true, wide: false };
  private readonly air: AirState = { wind: new Vector3(), rough: 0, lift: 0, room: 50, altitude: 0, low: 0 };
  private readonly controls: Controls = makeControls();
  /** The controls after the help and the wind have changed them. */
  private readonly own: Controls = makeControls();
  private readonly rng = new Rng(77);
  private readonly single: SnatchTarget[] = [];
  private started = false;

  private nextLift = 0;
  private liftTarget = 0;
  private nextEdge = 0;
  private edge = 1000;
  /** 1 over water, 0 over land, with a slow change so that the wind never jumps. */
  private seaward = 0;
  /** Height of the lake under a floating bird. NaN on the sea, which goes up and down. */
  private lake = NaN;
  private overWater = false;
  private readonly inward = new Vector3();
  private edgeEvent = false;
  private nextAvoid = 0;
  private avoidTurn = 0;
  private avoidClimb = 0;
  private avoidBrake = 0;
  private lastBump = -9;
  private badSince = -1;
  private nextTarget = 0;
  private snatchUntil = -1;
  private lowSince = -1;
  private sinkSince = -1;
  private nextPerchCheck = 0;
  private nextLand = 0;
  private walkUntil = 0;
  private nextWalk = 0;
  private lastLaunch = -9;
  /** Speed of the feet that the player asks for, m/s, with a short start and stop. Negative = backwards. */
  private pace = 0;
  /** Seconds of walking against an edge. */
  private brink = 0;
  /** The walking key was up since the bird came here. A key that is still down from the landing does not lead over the next edge. */
  private fresh = false;
  /** A hop from an edge: the arrow keys do not end it. */
  private hopping = false;
  private readonly feet: Feet;
  private readonly places: Places;
  private readonly descent: Descent;
  private readonly found: Seat = makeSeat();
  /** The landing that runs was asked for with the brake, so its ring stays in the picture. */
  private asked = false;
  private speedBefore = CRUISE;

  /** Landing curve: start, start tangent, seat, end tangent. */
  private readonly l0 = new Vector3();
  private readonly lm0 = new Vector3();
  private readonly l1 = new Vector3();
  private readonly lm1 = new Vector3();
  private landSeconds = 1;
  /** Heading at the end of the landing, for a jump to a chosen place. NaN = as it comes. */
  private landYaw = NaN;

  private readonly v1 = new Vector3();
  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();
  private readonly n = new Vector3();
  private readonly before = new Vector3();
  /** Last position in free air. */
  private readonly good = new Vector3(SPAWN.x, SPAWN.y + STAND, SPAWN.z);

  private readonly takeoffMessage: { reason: 'input' | 'shooed' | 'shaken' } = { reason: 'input' };
  private readonly bumpMessage = { speed: 0 };
  private readonly dodgeMessage: GameEvents['player:dodge'] = { source: null! };

  constructor(private readonly ctx: SimContext) {
    this.places = {
      get world() {
        return ctx.world;
      },
      get surfaces() {
        return ctx.life.surfaces;
      },
    };
    this.descent = new Descent(this.places);
    this.feet = new Feet(ctx, (x, z) => {
      const distance = ctx.world.boundaryDistance(x, z);
      return distance + (this.atSea(x, z, distance) ? SEA_ROOM : 0);
    });
  }

  /** On its feet or on the water, also in the middle of a hop: the arrow keys walk. At the start on the tower they still mean "go". */
  get afoot(): boolean {
    if (this.mode === 'flying') return this.hopping && this.landing > 0;
    return (this.mode === 'perched' || this.mode === 'riding' || this.mode === 'floating') && !this.perch.spawn;
  }

  /** Runs the simulation. Large steps are cut into small ones, so slow devices fly the same way. */
  update(dt: number, controls: Controls): void {
    if (!this.started) this.place();
    if (!(dt > 0)) return;
    const steps = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    copyControls(this.controls, controls);
    for (let i = 0; i < steps; i++) {
      this.step(dt / steps, this.controls);
      this.controls.snatch = false;
      this.controls.go = false;
    }
  }

  private newLifts(): LiftField {
    const { city, areas } = this.ctx, lifts = new LiftField(city ?? null);
    areas?.whenHere((hayling) => lifts.add(hayling));
    return lifts;
  }

  private place(): void {
    this.started = true;
    this.lifts = this.newLifts();
    const { at, yaw } = this.ctx.options;
    if (yaw !== null) this.yaw = (yaw * Math.PI) / 180;
    const { areas } = this.ctx;
    const island = at && areas && !areas.open && inHayling(at[0], at[2]);
    // A start on Hayling Island waits on the tower until the island is there.
    if (island) void areas.wake().then(() => this.teleport(at[0], at[1], at[2], this.yaw), (error: unknown) => console.warn(error));
    if (at && !island) this.teleport(at[0], at[1], at[2], this.yaw);
    else {
      this.position.set(SPAWN.x, this.spawnHeight() + STAND, SPAWN.z);
      this.settle('roof', this.perch.label, null);
      this.perch.spawn = true;
      this.perch.wide = false;
    }
  }

  /** The tower is a landmark that can arrive later than the bird. Until then the known height is used. */
  private spawnHeight(): number {
    const hit = this.ctx.world.surface(SPAWN.x, SPAWN.z, SPAWN.y + 12);
    if (hit.y < 150) return SPAWN.y;
    this.perch.label = hit.label;
    return hit.y;
  }

  // ------------------------------------------------------------------ public actions

  launch(reason: 'input' | 'shooed' | 'shaken', yaw = this.yaw): void {
    if (this.mode !== 'perched' && this.mode !== 'riding' && this.mode !== 'floating') return;
    const p = this.position;
    const fromWater = this.mode === 'floating';
    const carried = this.carrier ? this.velocity.length() : 0;
    // Is the ground far below in front of the bird? Then it tips over the edge.
    const ahead = this.ctx.world.surface(p.x + Math.sin(this.yaw) * 5, p.z - Math.cos(this.yaw) * 5, p.y).y;
    const fall = reason !== 'shooed' && p.y - ahead > 26;
    if (reason !== 'input') this.shock = 1;
    this.flight.launch(yaw, fall, 5.5 + carried, reason === 'input' ? 1 : 1.35);
    p.y += 0.12;
    this.mode = 'flying';
    this.carrier = null;
    this.perch.carrier = null;
    this.perch.spawn = false;
    this.landing = 0;
    this.walk = this.pace = this.turnRate = this.headwind = 0;
    this.lastLaunch = this.time;
    this.lowSince = this.sinkSince = -1;
    this.takeoffMessage.reason = reason;
    this.ctx.events.emit('player:takeoff', this.takeoffMessage);
    if (fromWater) this.ctx.events.emit('player:splash', { at: p.clone() });
  }

  teleport(x: number, y: number, z: number, yaw = this.yaw): void {
    this.started = true;
    this.lifts ??= this.newLifts();
    const { y: top, kind, label } = this.ctx.world.surface(x, z, y + 0.6);
    this.yaw = wrapAngle(yaw);
    this.pitch = this.roll = this.yawRate = 0;
    this.landing = 0;
    this.carrier = this.perch.carrier = null;
    this.carrying = false;
    this.target = null;
    this.edge = 1000;
    this.nextEdge = 0;
    // The larger room over the sea counts from the first moment, or the wind turns the bird away from a fort out there.
    this.overWater = this.atSea(x, z, this.ctx.world.boundaryDistance(x, z));
    this.seaward = this.overWater ? 1 : 0;
    this.badSince = -1;
    this.perch.spawn = false;
    this.position.set(x, Math.max(y, top + (kind === 'water' ? SWIM : STAND)), z);
    if (y - top < 0.5) {
      this.position.y = top + (kind === 'water' ? SWIM : STAND);
      this.settle(kind, label, null);
      return;
    }
    this.mode = 'flying';
    this.velocity.set(Math.sin(yaw) * CRUISE, 0, -Math.cos(yaw) * CRUISE);
    this.flight.resume(this.velocity, this.yaw);
    this.good.copy(this.position);
    this.lastLaunch = this.time;
  }

  /** A scene leads the bird: everything that was going on ends here. */
  hold(): void {
    this.target = null;
    this.carrier = this.perch.carrier = null;
    this.perch.spawn = false;
    this.carrying = false;
    this.landing = 0;
    this.walk = this.pace = this.turnRate = this.headwind = this.yawRate = this.shock = 0;
    this.snatchUntil = -1;
    this.velocity.set(0, 0, 0);
    this.mode = 'perched';
  }

  /** To a place on the ground a few metres away: the landing curve without a flight. A gull in the air can do it too. */
  jump(x: number, z: number, down = false): boolean {
    const air = this.mode === 'flying';
    if (this.mode !== 'perched' && !(down && this.mode === 'riding') && (!air || this.landing > 0)) return false;
    const p = this.position;
    const { y, kind, label } = this.ctx.world.surface(x, z, down ? p.y - STAND : p.y + 1);
    const dx = x - p.x, dz = z - p.z;
    const way = Math.hypot(dx, dz);
    if ((kind === 'water' && !down) || way < 0.05) return false;
    this.l0.copy(p);
    this.l1.set(x, y + (kind === 'water' ? SWIM : STAND), z);
    this.landSeconds = clamp(0.35 + way / 5 + (down ? (p.y - y) * 0.12 : 0), 0.5, 1.5);
    this.landYaw = Math.atan2(dx, -dz);
    // Down from an edge the bird first goes out over it and then falls.
    if (!air) this.velocity.set(dx, 0, dz).multiplyScalar((down ? 1.9 : 0.8) / this.landSeconds).setY(down ? 1.6 : 2.4);
    this.target = null;
    this.lm0.copy(this.velocity).multiplyScalar(this.landSeconds);
    this.perch.kind = kind;
    this.perch.label = label;
    this.perch.carrier = this.carrier = null;
    this.perch.spawn = false;
    this.walk = this.pace = this.turnRate = 0;
    this.hopping = down;
    this.asked = false;
    this.mode = 'flying';
    this.lastLaunch = this.time;
    this.landing = 1e-4;
    return true;
  }

  impulse(v: Vector3): void {
    if (this.mode === 'flying') this.flight.push.add(v);
    else if (v.lengthSq() > 9 && this.mode !== 'swooping' && this.mode !== 'returning') {
      this.launch('shaken');
      this.flight.push.add(v);
    }
  }

  // ------------------------------------------------------------------ out of the way of vehicles

  /** A vehicle is about to hit the standing or floating bird: up and to the side, at the last moment. */
  private escape(danger: Threat): void {
    const { yaw, side, top, source } = danger;
    // Keep the view when that way is safe. Never fly towards the vehicle or across its way.
    let heading = this.yaw;
    const relative = wrapAngle(heading - yaw);
    if (Math.cos(relative) < -0.2) heading = yaw + side * 1.3;
    else if (Math.cos(relative) < 0.6 && Math.sin(relative) * side < 0) heading = yaw - relative;
    const height = clamp(top - this.position.y, 0.5, 4.5);
    this.launch('shaken', wrapAngle(heading));
    this.flight.push.set(Math.cos(yaw) * side * 3.6, 0.8 + height * 0.85, Math.sin(yaw) * side * 3.6);
    this.dodgeMessage.source = source;
    this.ctx.events.emit('player:dodge', this.dodgeMessage);
  }

  /** A low flight goes over a vehicle, never through it. */
  private hop(): void {
    const f = this.flight;
    if (this.clearance > 6 && f.climbRate > -4) return;
    const danger = threat(this.ctx.life.vehicles, this.position, this.velocity, RADIUS, 0.9);
    if (!danger) return;
    const climb = (danger.top + OVER - this.position.y) / Math.max(0.12, danger.time);
    if (climb > f.climbRate) f.climbRate = Math.min(9, climb);
  }

  // ------------------------------------------------------------------ one step

  private step(dt: number, c: Controls): void {
    this.time += dt;
    this.shock = Math.max(0, this.shock - dt * 1.1);
    const yawBefore = this.yaw;
    if (this.mode === 'flying') {
      if (this.landing > 0) this.stepLanding(dt, c);
      else this.stepFlying(dt, c);
    } else if (this.mode === 'swooping' || this.mode === 'returning') this.stepSwoop(dt);
    else this.stepPerched(dt, c);

    const p = this.position;
    const v = this.velocity;
    if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z + this.yaw)) {
      // Never let a broken number reach the camera.
      this.teleport(this.good.x, this.good.y + 5, this.good.z, Number.isFinite(yawBefore) ? yawBefore : START_YAW);
    }
    if (this.time >= this.nextTarget) {
      this.nextTarget = this.time + 0.1;
      if (this.mode !== 'swooping' && this.mode !== 'returning') this.findTarget();
    }
    // A press just before the crosshair appears still counts. A second press in the swoop must not start it again.
    if (this.mode === 'swooping' || this.mode === 'returning') this.snatchUntil = -1;
    else if (c.snatch) this.snatchUntil = this.time + 0.5;
    if (this.time < this.snatchUntil && this.target && this.landing === 0) {
      this.snatchUntil = -1;
      this.beginSwoop();
    }
    this.speed = Math.hypot(v.x, v.z);
    this.show();
  }

  private show(): void {
    const { mark, descent } = this;
    if (this.mode !== 'flying') descent.end();
    const lands = this.landing > 0 && this.asked;
    mark.on = descent.on || lands;
    if (lands) mark.at.copy(this.l1).setY(this.l1.y - (this.perch.kind === 'water' ? SWIM : STAND));
    else if (descent.on) mark.at.copy(descent.seat.at);
  }

  /** The highest surface under a point, with vehicles. The result object is shared: read it at once. */
  private under(x: number, z: number, maxY: number): SurfaceHit {
    return under(this.places, x, z, maxY);
  }

  private stepFlying(dt: number, c: Controls): void {
    const { world, env } = this.ctx;
    const p = this.position;
    const f = this.flight;
    const v = this.velocity;

    // ---- the air around the bird
    const { y: below, kind } = this.under(p.x, p.z, p.y + 0.3);
    const next = world.surface(p.x + v.x * 0.45, p.z + v.z * 0.45, p.y + 0.4).y;
    this.clearance = p.y - below;
    const room = p.y - Math.max(below, next);
    if (this.time >= this.nextLift) {
      this.nextLift = this.time + 0.2;
      this.liftTarget = this.lifts!.at(p.x, p.y, p.z, world, env);
    }
    this.lift += (this.liftTarget - this.lift) * (1 - Math.exp(-dt * 2.2));
    this.air.wind.copy(env.wind);
    this.air.lift = this.lift;
    // At the start of a drop the edge is still under the feet. It must not hold the bird up.
    this.air.room = f.dropping && this.time - this.lastLaunch < 0.65 ? 40 : room;
    this.air.altitude = p.y;
    this.air.rough = clamp01(env.gust / 22);
    // Open water has nothing to steer around, so a low flight there keeps its speed.
    const low = kind === 'water' ? 0 : smooth(HIGH, LOW, this.clearance);
    this.air.low += (low - this.air.low) * (1 - Math.exp(-dt / 0.8));

    // ---- help and wind that change the controls
    const own = copyControls(this.own, c);
    const { descent } = this;
    if (c.brake > 0.4 && c.forward < 0.3 && this.time - this.lastLaunch > 1.4 && this.edge >= 60) {
      if (!descent.on) descent.begin(p, f, this.clearance);
      const blown = this.edge < EDGE;
      descent.update(dt, p, f, c, blown);
      if (!blown) own.turn = descent.turn(f.yaw);
      own.climb = 0;
    } else descent.end();
    // The way to the ring is free. Only a bird that is still fast needs the help.
    if (!descent.on || f.airspeed > 15) this.avoid(own, c);
    this.boundary(dt, own);
    if (!descent.on || !descent.seat.carrier) this.hop();
    f.step(dt, own, this.air, descent.on ? descent.course : null);
    // Light buffeting. The bird moves, the view stays calm.
    const rough = this.air.rough * smooth(3, 25, room);
    f.push.x += Math.sin(this.time * 2.7) * rough * dt * 2.4;
    f.push.y += Math.sin(this.time * 3.9 + 1) * rough * dt * 2.8;
    f.push.z += Math.cos(this.time * 2.2) * rough * dt * 2.4;

    v.copy(f.velocity);
    p.addScaledVector(v, dt);
    this.yaw = f.yaw;
    this.pitch = f.pitch;
    this.roll = f.roll;
    this.yawRate = f.yawRate;

    this.contact(dt, own);
    if (this.mode !== 'flying' || this.landing > 0) return;
    if (descent.on) this.comeDown();
    else this.tryLanding(c);
  }

  /** Pushes a sphere out of the city, the boats and the sides of tall vehicles. The normal is in "n". */
  private solid(p: Vector3, radius: number): boolean {
    const fixed = this.ctx.world.collide(p, radius, this.n);
    const moving = this.ctx.life.surfaces.collide?.(p, radius, this.v3) ?? false;
    if (moving) this.n.copy(this.v3);
    return fixed || moving;
  }

  /** Pushes the bird out of solid things and gives a small bounce. */
  private contact(dt: number, c: Controls): void {
    const { world, life } = this.ctx;
    const p = this.position;
    const f = this.flight;
    this.v1.copy(p);
    let hit = this.solid(p, RADIUS);
    // Vehicles are not in the static world. Stay above their roofs.
    const roof = life.surfaces.surfaceAt(p.x, p.z, p.y + 1.4);
    if (roof && roof.kind !== 'water' && p.y < roof.y + RADIUS) {
      p.y = roof.y + RADIUS;
      if (!hit) this.n.set(0, 1, 0);
      hit = true;
    }
    if (!hit) {
      this.badSince = -1;
      if (this.clearance > 1.5) this.good.copy(p);
      return;
    }
    const into = -this.velocity.dot(this.n);
    if (this.n.y > 0.7) {
      // Floor or roof. A slow bird lands, a fast one skips off.
      if (f.airspeed < 9.5 && c.forward < 0.3 && c.climb <= 0.1 && this.time - this.lastLaunch > 1.2) {
        this.beginLanding(p.x, p.z, p.y + 0.3);
        if (this.landing > 0) return;
      }
      if (f.climbRate < 0) f.climbRate = Math.min(1.6, -f.climbRate * 0.25);
      if (into > 5) this.bump(into);
    } else if (into > 0.2) {
      const flat = Math.hypot(this.n.x, this.n.z) || 1;
      const nx = this.n.x / flat, nz = this.n.z / flat;
      const dx = Math.sin(f.yaw), dz = -Math.cos(f.yaw);
      const facing = dx * nx + dz * nz;
      if (facing < -0.05) {
        // Turn the heading along the wall, and a little away from it.
        const k = -facing * 1.3;
        const turned = wrapAngle(Math.atan2(dx + nx * k, -(dz + nz * k)) - f.yaw);
        f.yaw = wrapAngle(f.yaw + turned * Math.min(1, dt * (8 + into)));
        f.airspeed = Math.max(5, f.airspeed * (1 - clamp01(-facing) * Math.min(0.5, into * 0.03)));
      }
      const back = Math.min(7, 1.4 + into * 0.32);
      f.push.x += nx * back;
      f.push.z += nz * back;
      f.push.clampLength(0, 16);
      if (into > 3.5) this.bump(into);
    }
    // Contact for a full second, or a big correction, means that the bird is caught inside something.
    if (this.badSince < 0) this.badSince = this.time;
    const caught = this.time - this.badSince > 1 && this.n.y < 0.7;
    if (caught || this.v1.distanceTo(p) > 6 || p.y < world.groundHeight(p.x, p.z) - 0.5) this.rescue();
  }

  private bump(speed: number): void {
    if (this.time - this.lastBump < 0.6) return;
    this.lastBump = this.time;
    this.shock = Math.max(this.shock, clamp01(speed / 18));
    this.bumpMessage.speed = speed;
    this.ctx.events.emit('player:bump', this.bumpMessage);
  }

  /** Moves the bird straight up into free air. */
  private rescue(): void {
    const top = this.ctx.world.surface(this.position.x, this.position.z).y;
    this.position.y = Math.max(this.position.y, top + 3);
    this.flight.climbRate = 2;
    this.flight.push.set(0, 0, 0);
    this.badSince = -1;
  }

  // ------------------------------------------------------------------ assistance

  /** Looks ahead for walls. The help is weaker when the player steers. */
  private avoid(own: Controls, c: Controls): void {
    const f = this.flight;
    if (this.time >= this.nextAvoid) {
      this.nextAvoid = this.time + 0.1;
      this.avoidTurn = this.avoidClimb = this.avoidBrake = 0;
      if (f.airspeed > 6 && this.clearance < 90) this.look(c, clamp(f.airspeed * 0.95, 7, 26));
    }
    const free = 1 - Math.abs(c.turn);
    own.turn = clamp(own.turn + this.avoidTurn * free, -1, 1);
    if (c.climb > -0.3) own.climb = Math.max(own.climb, this.avoidClimb * 0.9);
    own.brake = Math.max(own.brake, this.avoidBrake * free);
  }

  private look(c: Controls, reach: number): void {
    const yaw = this.flight.yaw;
    const front = this.blocked(yaw, reach);
    if (front === 'free') return;
    if (front === 'top') {
      this.avoidClimb = 1;
      return;
    }
    const right = this.blocked(yaw + 0.62, reach) === 'free';
    const left = this.blocked(yaw - 0.62, reach) === 'free';
    if (right || left) {
      this.avoidTurn = right && left ? (c.turn < 0 ? -1 : 1) : right ? 1 : -1;
      return;
    }
    // A dead end: slow down, climb and take the wider side.
    this.avoidTurn = this.blocked(yaw + 1.3, reach * 0.8) === 'free' ? 1 : this.blocked(yaw - 1.3, reach * 0.8) === 'free' ? -1 : 0;
    this.avoidBrake = 0.45;
    this.avoidClimb = 0.8;
  }

  private blocked(yaw: number, reach: number): 'free' | 'top' | 'wall' {
    const from = this.position;
    const dx = Math.sin(yaw), dz = -Math.cos(yaw);
    for (const k of PROBES) {
      const probe = this.v2.set(from.x + dx * reach * k, from.y, from.z + dz * reach * k);
      if (!this.ctx.world.collide(probe, 0.55, this.n)) continue;
      if (this.n.y <= 0.7) return 'wall';
      // A roof or a slope that rises above the flight path. The level-off rule deals with everything lower.
      if (probe.y - from.y > 0.25) return 'top';
    }
    return 'free';
  }

  /** The direction into the city, from the nearest part of the boundary. */
  private findInward(x: number, z: number): void {
    const { world } = this.ctx, e = 9;
    const gx = world.boundaryDistance(x + e, z) - world.boundaryDistance(x - e, z);
    const gz = world.boundaryDistance(x, z + e) - world.boundaryDistance(x, z - e);
    const l = Math.hypot(gx, gz);
    if (l > 0.01) this.inward.set(gx / l, 0, gz / l);
  }

  /** True over water, and on the last land before the sea. */
  private atSea(x: number, z: number, distance: number): boolean {
    const { world } = this.ctx;
    // A lake is no sea: behind the hill in the north the city ends on land.
    const sea = (px: number, pz: number) => world.isWater(px, pz) && world.groundType(px, pz) !== GROUND.lake;
    if (sea(x, z)) return true;
    if (distance > EDGE + 60) return false;
    this.findInward(x, z);
    const { inward } = this, out = Math.max(0, distance);
    return OFF_SHORE.some((d) => sea(x - inward.x * (out + d), z - inward.z * (out + d)));
  }

  /** At the edge of the city a strong wind turns the bird back. It never feels like a wall. */
  private boundary(dt: number, own: Controls): void {
    const { world } = this.ctx;
    const p = this.position;
    this.seaward += ((this.overWater ? 1 : 0) - this.seaward) * (1 - Math.exp(-dt * (this.overWater ? 1.6 : 0.3)));
    if (this.time >= this.nextEdge) {
      const distance = world.boundaryDistance(p.x, p.z);
      this.overWater = this.atSea(p.x, p.z, distance);
      this.edge = distance + SEA_ROOM * this.seaward;
      // Near the line the answer changes quickly, also where the sea gives more room.
      this.nextEdge = this.time + (Math.min(this.edge, distance + 60) < 260 ? 0.12 : clamp((Math.min(this.edge, distance + 60) - 200) / 60, 0.2, 3));
      if (this.edge < EDGE + 20) this.findInward(p.x, p.z);
      else if (this.edge > EDGE + 50) this.edgeEvent = false;
    }
    if (this.edge >= EDGE || this.inward.lengthSq() < 0.5) return;
    const k = smooth(EDGE, 12, this.edge);
    const f = this.flight;
    const away = wrapAngle(Math.atan2(this.inward.x, -this.inward.z) - f.yaw);
    if (Math.abs(away) > 0.7 || k > 0.75) {
      if (!this.edgeEvent) {
        this.edgeEvent = true;
        this.ctx.events.emit('player:boundary', {});
      }
      own.turn = lerp(own.turn, clamp(away * 1.8, -1, 1), clamp01(0.45 + k * 1.6));
    }
    // The wind grows until it beats the quickest bird.
    f.push.addScaledVector(this.inward, dt * (4 * smooth(EDGE, EDGE - 25, this.edge) + 40 * k));
    f.push.y += dt * k * 3 * Math.sin(this.time * 6);
  }

  // ------------------------------------------------------------------ landing

  /** On the brake: to the ring, or onto a vehicle that is right in front. */
  private comeDown(): void {
    const { descent } = this;
    if (descent.arrived) {
      this.landOn(descent.seat);
      this.asked = true;
      return;
    }
    if (this.time < this.nextLand || descent.steered || descent.time > GRAB) return;
    this.nextLand = this.time + 0.08;
    this.catchRoof();
  }

  /** A vehicle close below: match its speed and step onto the roof. */
  private catchRoof(): boolean {
    const p = this.position;
    const dx = Math.sin(this.flight.yaw), dz = -Math.cos(this.flight.yaw);
    for (let lead = 0; lead < ROOF_REACH && this.clearance < 14; lead += ROOF_STEP) {
      for (const side of ROOF_SIDES) {
        const x = p.x + dx * lead - dz * side, z = p.z + dz * lead + dx * side;
        const roof = this.ctx.life.surfaces.surfaceAt(x, z, p.y + 1.2);
        // Near the vehicle the bird must be above the roof. From further away it can still rise a little.
        if (!roof?.carrier || p.y - roof.y > 8 || p.y - roof.y < 0.5 - lead * 0.2) continue;
        this.beginLanding(x, z, p.y + 1.2);
        if (this.landing > 0) return (this.asked = true);
      }
    }
    return false;
  }

  private tryLanding(c: Controls): void {
    const f = this.flight;
    const p = this.position;
    if (this.time < this.nextLand || this.time - this.lastLaunch < 1.4 || this.edge < 60) return;
    this.nextLand = this.time + 0.08;
    if (c.forward > 0.3 || c.climb > 0.2 || this.avoidTurn !== 0) {
      this.lowSince = this.sinkSince = -1;
      return;
    }
    const sinking = c.climb < -0.3;
    const dx = Math.sin(f.yaw), dz = -Math.cos(f.yaw);
    if (sinking && this.catchRoof()) return;
    const sinksLow = sinking && this.clearance < SKIM_BAND;
    const glidesLow = !sinking && c.brake < 0.1 && Math.abs(c.turn) < 0.2 && this.clearance < 3;
    this.sinkSince = sinksLow ? (this.sinkSince < 0 ? this.time : this.sinkSince) : -1;
    this.lowSince = glidesLow ? (this.lowSince < 0 ? this.time : this.lowSince) : -1;
    if ((sinksLow && this.time - this.sinkSince > 0.35) || (glidesLow && this.time - this.lowSince > 2.2)) {
      const lead = clamp(f.airspeed * 0.75, 1, 14);
      this.beginLanding(p.x + dx * lead, p.z + dz * lead, p.y + 0.3);
    }
  }

  /** Chooses the best place near a point and starts the glide to it. */
  private beginLanding(x: number, z: number, maxY: number): void {
    if (findSeat(this.places, this.position, this.yaw, x, z, maxY, this.found)) this.landOn(this.found);
  }

  /** Starts the glide to a seat. */
  private landOn(seat: Seat): void {
    const perch = this.perch;
    perch.kind = seat.kind;
    perch.label = seat.label;
    perch.carrier = seat.carrier;
    perch.side = seat.side;
    perch.back = seat.back;
    perch.yaw = seat.yaw;
    this.l1.copy(seat.at).setY(seat.at.y + (seat.kind === 'water' ? SWIM : STAND));
    this.l0.copy(this.position);
    const way = this.l0.distanceTo(this.l1);
    this.landSeconds = clamp(way / Math.max(2.4, this.velocity.length() * 0.52), 0.55, 2.4);
    if (perch.carrier) {
      // The roof drives away from the bird or towards it. Only the difference of the speeds counts.
      const roof = perch.carrier.roof(this.v2);
      const away = roof ? roof.speed * Math.cos(roof.yaw - this.yaw) : 0;
      this.landSeconds = clamp(way / Math.max(5, this.velocity.length() * 0.8 - away), 0.7, 2.4);
    }
    this.lm0.copy(this.velocity).multiplyScalar(this.landSeconds);
    this.landing = 1e-4;
    this.hopping = this.asked = false;
    this.landYaw = NaN;
    perch.spawn = false;
    this.lowSince = this.sinkSince = -1;
  }

  /** Writes the place of the bird on its carrier. */
  private seat(out: Vector3): { yaw: number; speed: number } | false {
    const roof = ride(this.places, this.perch, out);
    if (!roof) return false;
    out.y += STAND;
    return roof;
  }

  private stepLanding(dt: number, c: Controls): void {
    const p = this.position;
    if (!this.perch.carrier && threat(this.ctx.life.vehicles, p, this.velocity, STAND, 0.6)) {
      // The place on the road is not free any more.
      this.abortLanding();
      this.hop();
      return;
    }
    this.before.copy(p);
    let yaw = Number.isNaN(this.landYaw) ? this.yaw : this.landYaw;
    // Arrive with a small drop, along the flight direction or with the movement of the vehicle.
    this.lm1.set(Math.sin(this.yaw) * 0.9, -0.9, -Math.cos(this.yaw) * 0.9);
    if (this.perch.carrier) {
      const roof = this.seat(this.l1);
      if (!roof) {
        this.abortLanding();
        return;
      }
      yaw = roof.yaw + this.perch.yaw;
      this.lm1.set(Math.sin(roof.yaw) * roof.speed, -0.8, -Math.cos(roof.yaw) * roof.speed);
    }
    this.lm1.multiplyScalar(this.landSeconds);
    this.landing = Math.min(1, this.landing + dt / this.landSeconds);
    hermite(this.l0, this.lm0, this.l1, this.lm1, this.landing, p);
    this.velocity.copy(p).sub(this.before).divideScalar(dt);
    if (this.landing < 0.8 && !this.hopping && this.solid(p, 0.2) && this.n.y < 0.7) {
      // A wall is in the way: give up and fly on. The way of a hop was looked at before it began.
      this.abortLanding();
      return;
    }
    this.yaw = wrapAngle(this.yaw + wrapAngle(yaw - this.yaw) * (1 - Math.exp(-dt * 5)));
    this.roll *= Math.exp(-dt * 5);
    this.yawRate = 0;
    this.pitch += (0.62 * smooth(0.1, 0.7, this.landing) - this.pitch) * (1 - Math.exp(-dt * 7));
    this.clearance = Math.max(0, p.y - this.l1.y + STAND);
    this.lift *= Math.exp(-dt * 3);
    // With the brake the arrow keys move the ring, so they do not mean "up".
    if ((c.forward > 0.3 || (c.climb > 0.3 && c.brake < 0.4 && !this.hopping) || c.go) && this.landing < 0.92) {
      this.abortLanding();
      return;
    }
    if (this.landing >= 1) {
      const { kind, label, carrier } = this.perch;
      this.settle(kind, label, carrier);
      if (kind === 'water') this.ctx.events.emit('player:splash', { at: p.clone() });
      this.ctx.events.emit('player:perch', { x: p.x, y: p.y, z: p.z, label, carrier: carrier ?? undefined });
    }
  }

  private abortLanding(): void {
    this.landing = 0;
    this.hopping = false;
    this.velocity.clampLength(6, 30);
    this.flight.resume(this.velocity, this.yaw, this.roll);
    this.lastLaunch = this.time;
  }

  // ------------------------------------------------------------------ on a perch

  private settle(kind: SurfaceKind, label: string | undefined, carrier: Carrier | null): void {
    this.perch.kind = kind;
    this.perch.label = label;
    this.perch.carrier = carrier;
    this.perch.wide = kind === 'ground' || kind === 'roof';
    this.carrier = carrier;
    this.mode = carrier ? 'riding' : kind === 'water' ? 'floating' : 'perched';
    this.landing = 0;
    this.velocity.set(0, 0, 0);
    this.pitch = this.roll = this.yawRate = 0;
    this.clearance = 0;
    this.flight.airspeed = 0;
    this.flight.power = 0;
    this.perchedSince = this.time;
    // On water the first look comes at once: it tells a lake from the sea.
    this.nextPerchCheck = kind === 'water' ? -1 : this.time + 0.4;
    this.nextWalk = this.time + this.rng.range(7, 14);
    this.walkUntil = 0;
    this.pace = this.brink = 0;
    this.fresh = this.hopping = false;
    this.feet.reset();
  }

  private stepPerched(dt: number, c: Controls): void {
    const { world, env } = this.ctx;
    const p = this.position;
    const perch = this.perch;
    if (!perch.carrier) {
      const { vehicles, boats } = this.ctx.life;
      const danger = this.mode === 'floating' ? threat(boats, p, this.velocity, SWIM, 1.6) : threat(vehicles, p, this.velocity, STAND, patience);
      if (danger) {
        this.escape(danger);
        return;
      }
    }
    this.lift = 0;
    this.edge = 1000;
    this.turnRate += (c.turn * 2.3 - this.turnRate) * (1 - Math.exp(-dt * 12));
    if (Math.abs(this.turnRate) < 0.02) this.turnRate = 0;
    this.yaw = wrapAngle(this.yaw + this.turnRate * dt);
    this.walk = 0;
    this.hurry(dt, c);

    if (perch.carrier) {
      this.before.copy(p);
      const roof = this.seat(p);
      if (!roof || p.distanceToSquared(this.before) > 400) {
        // The vehicle is gone, or it moved to another place at once.
        p.copy(this.before);
        this.launch('shaken');
        return;
      }
      perch.yaw = wrapAngle(perch.yaw + this.turnRate * dt);
      this.yaw = wrapAngle(roof.yaw + perch.yaw);
      this.velocity.set(Math.sin(roof.yaw) * roof.speed, 0, -Math.cos(roof.yaw) * roof.speed);
      this.headwind += (roof.speed - this.headwind) * (1 - Math.exp(-dt * 3));
      if (this.pace) this.tread(dt, roof);
    } else if (this.mode === 'floating') {
      this.velocity.set(env.wind.x * 0.02, 0, env.wind.z * 0.02);
      p.addScaledVector(this.velocity, dt);
      if (this.pace && this.paddle(dt)) return;
      if (this.time > this.nextPerchCheck) {
        this.nextPerchCheck = this.time + 0.5;
        const { y, kind, label } = world.surface(p.x, p.z, p.y + 0.6);
        if (kind !== 'water') {
          // The tide went out, or the bird drifted onto the beach.
          p.y = y + STAND;
          this.settle(kind, label, null);
          return;
        }
        this.lake = Math.abs(y - env.tide) > 0.05 ? y : NaN;
      }
      const level = (Number.isNaN(this.lake) ? env.tide : this.lake) + SWIM + Math.sin(this.time * 1.5) * 0.018 + Math.sin(this.time * 2.3 + 1) * 0.01;
      // A bird that walks in from the beach goes down with the ground.
      p.y = Math.max(level, p.y - dt * 2);
    } else {
      this.velocity.set(0, 0, 0);
      if (!this.pace && this.time > this.nextPerchCheck) {
        this.nextPerchCheck = this.time + 0.5;
        // Details of the city can arrive after the bird. Follow small changes of the surface, never a large fall.
        const top = perch.spawn ? this.spawnHeight() : world.surface(p.x, p.z, p.y + 0.35).y;
        const change = top + STAND - p.y;
        if (Math.abs(change) > 0.01 && (change > -2.5 || perch.spawn)) p.y += change;
        else if (change <= -2.5) {
          this.launch('shaken');
          return;
        }
      }
      if (this.pace) this.tread(dt, null);
      else if (perch.wide && !perch.spawn) this.stroll(dt, c);
    }
    // On the tower at the start each key means "go": new players try every one.
    if (c.forward > 0.2 || c.go || (perch.spawn && Math.abs(c.climb) > 0.2)) this.launch('input');
  }

  /** The speed that the player asks for. */
  private hurry(dt: number, c: Controls): void {
    const swims = this.mode === 'floating';
    const most = c.walk < 0 ? BACK : c.burst ? (swims ? RUSH : RUN) : swims ? PADDLE : WALK;
    const want = this.afoot ? c.walk * most : 0;
    if (Math.abs(want) < 0.05) this.fresh = true;
    this.pace += (want - this.pace) * (1 - Math.exp(-dt * 9));
    if (Math.abs(this.pace) < 0.03 && Math.abs(want) < 0.05) this.pace = 0;
    // The few steps that it takes by itself come after a rest.
    if (this.pace) {
      this.walkUntil = 0;
      this.nextWalk = Math.max(this.nextWalk, this.time + 7);
    }
  }

  /** Walks on the ground, on a roof or on something that drives. `roof` = the movement of the carrier. */
  private tread(dt: number, roof: { yaw: number; speed: number } | null): void {
    const { feet, perch } = this, p = this.position;
    const back = Math.sign(this.pace), dx = Math.sin(this.yaw) * back, dz = -Math.cos(this.yaw) * back;
    let step = feet.step(p, p.y - STAND, dx, dz, Math.abs(this.pace) * dt);
    // From a roof the bird steps only onto its neighbour, or onto a platform or a quay when nothing moves.
    if (roof && step === 'free' && feet.carrier !== perch.carrier && !feet.carrier && roof.speed > 0.4) step = 'edge';
    if (step !== 'free') {
      this.stop(step, dt, dx, dz, roof);
      return;
    }
    this.brink = 0;
    const way = Math.hypot(feet.x - p.x, feet.z - p.z);
    this.walk = (way / dt) * back;
    if (feet.carrier) {
      this.board(feet.carrier, feet.x, feet.z, feet.kind);
      return;
    }
    if (roof) this.moveTo(feet.kind, feet.label);
    this.velocity.set((feet.x - p.x) / dt, 0, (feet.z - p.z) / dt);
    p.x = feet.x;
    p.z = feet.z;
    p.y += clamp(feet.y + STAND - p.y, -3 * dt, 2.5 * dt);
    perch.kind = feet.kind;
    perch.label = feet.label;
    perch.wide = feet.kind === 'ground' || feet.kind === 'roof';
  }

  /** The feet cannot go on: a wall, a deep edge, the water or the end of the city. */
  private stop(step: Step, dt: number, dx: number, dz: number, roof: { speed: number } | null): void {
    const { feet } = this, p = this.position, foot = p.y - STAND;
    if (step === 'water') {
      // In from the beach. The pace stays.
      p.x = feet.x;
      p.z = feet.z;
      this.moveTo('water', feet.label);
      return;
    }
    if (step === 'border' && !this.edgeEvent) {
      this.edgeEvent = true;
      this.ctx.events.emit('player:boundary', {});
    }
    if (step !== 'edge' || !this.fresh || this.pace < WALK * 0.6 || (roof && roof.speed > 0.4)) {
      this.brink = 0;
      return;
    }
    this.brink += dt;
    if (this.brink < EDGE_WAIT) return;
    this.brink = 0;
    for (const ahead of HOPS) if (feet.below(p, foot, dx, dz, ahead, HOP) && this.jump(p.x + dx * ahead, p.z + dz * ahead, true)) return;
  }

  /** Paddles. True when the bird walks out of the water with this step. */
  private paddle(dt: number): boolean {
    const { feet } = this, p = this.position;
    const back = Math.sign(this.pace), dx = Math.sin(this.yaw) * back, dz = -Math.cos(this.yaw) * back;
    const step = feet.swim(p, p.y - SWIM, dx, dz, Math.abs(this.pace) * dt);
    if (step === 'border') this.stop(step, dt, dx, dz, null);
    if (step === 'wall' || step === 'border') return false;
    this.velocity.set((feet.x - p.x) / dt, 0, (feet.z - p.z) / dt);
    p.x = feet.x;
    p.z = feet.z;
    if (step === 'water') return false;
    this.moveTo(feet.kind, feet.label);
    return true;
  }

  /** On another kind of ground now, in the middle of a walk. */
  private moveTo(kind: SurfaceKind, label: string | undefined): void {
    const { pace } = this;
    this.settle(kind, label, null);
    this.pace = pace;
    this.fresh = true;
  }

  /** Takes a place on a vehicle or a boat: the same one, or the next one that the feet reach. */
  private board(carrier: Carrier, x: number, z: number, kind: SurfaceKind): void {
    const { perch } = this;
    const roof = carrier.roof(this.v2);
    if (!roof) return;
    const ox = x - this.v2.x, oz = z - this.v2.z, cos = Math.cos(roof.yaw), sin = Math.sin(roof.yaw);
    if (carrier !== perch.carrier) {
      const { pace } = this;
      this.settle(kind, undefined, carrier);
      this.pace = pace;
      this.fresh = true;
    }
    perch.side = ox * cos + oz * sin;
    perch.back = -ox * sin + oz * cos;
    perch.yaw = wrapAngle(this.yaw - roof.yaw);
    this.seat(this.position);
  }

  /** After a while on open ground the bird takes a few steps by itself. */
  private stroll(dt: number, c: Controls): void {
    if (this.time > this.nextWalk) {
      this.walkUntil = this.time + this.rng.range(0.9, 2.4);
      this.nextWalk = this.walkUntil + this.rng.range(5, 15);
    }
    if (this.time > this.walkUntil || Math.abs(c.turn) > 0.1) return;
    const { world } = this.ctx;
    const p = this.position;
    const dx = Math.sin(this.yaw), dz = -Math.cos(this.yaw);
    const { y, kind } = world.surface(p.x + dx * 0.4, p.z + dz * 0.4, p.y + 0.2);
    const flat = Math.abs(y + STAND - p.y) < 0.09 && kind !== 'water';
    if (!flat || world.collide(this.v2.set(p.x + dx * 0.4, p.y + 0.35, p.z + dz * 0.4), 0.25, this.n)) {
      this.walkUntil = 0;
      return;
    }
    this.walk = 0.34;
    p.x += dx * this.walk * dt;
    p.z += dz * this.walk * dt;
    p.y += clamp(world.surface(p.x, p.z, p.y + 0.2).y + STAND - p.y, -0.2 * dt, 0.2 * dt);
  }

  // ------------------------------------------------------------------ snatch

  private findTarget(): void {
    const { life, quality, world } = this.ctx;
    const p = this.position;
    const range = SNATCH_RANGE * (quality.touch ? 1.15 : 1);
    const cone = Math.cos(quality.touch ? 1.05 : 0.78);
    const old = this.target;
    let best: SnatchTarget | null = null;
    let second: SnatchTarget | null = null;
    let bestScore = Infinity;
    let secondScore = Infinity;
    if (this.hungry && this.landing === 0 && this.time - this.lastLaunch > 0.8 && !this.perch.spawn) {
      let list = life.targets(p.x, p.z, range);
      if (!list.length && this.extra) {
        this.single[0] = this.extra;
        list = this.single;
      }
      const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      for (let i = this.lure ? -1 : 0; i < list.length; i++) {
        const t = i < 0 ? this.lure! : list[i]!;
        if (!t.position(this.v1)) continue;
        const dx = this.v1.x - p.x, dy = this.v1.y - p.y, dz = this.v1.z - p.z;
        const distance = Math.hypot(dx, dy, dz);
        if (distance > range || distance < 2.5 || dy > 3) continue;
        const flat = Math.hypot(dx, dz);
        const facing = flat < 3 ? 1 : (dx * fx + dz * fz) / flat;
        if (facing < cone) continue;
        // Near and in the middle wins. The old target keeps a small advantage, so the crosshair does not jump.
        const score = (distance + 6) * (1 + 1.6 * (1 - facing)) * (old && t.id === old.id ? 0.72 : 1) * (i < 0 ? 0.3 : 1);
        if (score < bestScore) {
          second = best;
          secondScore = bestScore;
          best = t;
          bestScore = score;
        } else if (score < secondScore) {
          second = t;
          secondScore = score;
        }
      }
    }
    // Show only food that the bird can reach without hitting a wall.
    const from = this.mode === 'flying' ? this.velocity : this.v2.set(0, 2, 0);
    if (best && this.swoop.plan(world, p, from, this.yaw, best)) this.target = best;
    else if (second && this.swoop.plan(world, p, from, this.yaw, second)) this.target = second;
    else this.target = null;
  }

  private beginSwoop(): void {
    const target = this.target!;
    const flying = this.mode === 'flying';
    const from = flying ? this.velocity : this.v2.set(0, 2.5, 0);
    if (!this.swoop.plan(this.ctx.world, this.position, from, this.yaw, target)) {
      this.target = null;
      return;
    }
    this.speedBefore = flying ? clamp(this.flight.airspeed, 13, 30) : 14;
    this.swoop.begin(this.position.y + (flying ? 0 : 4));
    this.carrier = this.perch.carrier = null;
    this.walk = this.pace = this.turnRate = this.headwind = 0;
    this.mode = 'swooping';
    this.ctx.events.emit('snatch:start', { target });
  }

  private stepSwoop(dt: number): void {
    const { world, events } = this.ctx;
    const p = this.position;
    const s = this.swoop;
    const what = s.step(dt, p, this.velocity);
    // The curve is planned through free air, but the target can move. Slide along anything solid.
    if (!(s.phase === 'dive' && s.s > 0.8)) this.solid(p, 0.3);
    this.steer(dt);
    this.clearance = p.y - this.under(p.x, p.z, p.y + 0.3).y;
    if (what === 'contact') {
      const target = s.target!;
      s.success = target.position(this.v1) && target.grab();
      this.carrying = s.success && target.kind !== 'thing';
      s.planClimb(world, p, this.speedBefore);
      this.mode = 'returning';
      this.target = null;
      if (target.kind === 'fish') events.emit('player:splash', { at: p.clone() });
      events.emit('snatch:contact', { target, success: s.success });
    } else if (what === 'end') {
      const v = this.velocity;
      p.y = s.altitude;
      this.mode = 'flying';
      this.carrying = false;
      const yaw = Math.hypot(v.x, v.z) > 1 ? Math.atan2(v.x, -v.z) : this.yaw;
      v.set(Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(this.speedBefore);
      this.flight.resume(v, yaw, this.roll);
      this.lastLaunch = this.time;
      this.edge = 1000;
      this.nextEdge = 0;
      // Only food goes down the throat.
      events.emit('snatch:end', { success: s.success && s.target?.kind !== 'thing' });
    }
  }

  /** Attitude from the movement along the curve. */
  private steer(dt: number): void {
    const v = this.velocity;
    const flat = Math.hypot(v.x, v.z);
    if (flat > 1.5) {
      const turn = wrapAngle(Math.atan2(v.x, -v.z) - this.yaw);
      const step = turn * (1 - Math.exp(-dt * 11));
      this.yaw = wrapAngle(this.yaw + step);
      this.yawRate += (clamp(step / dt, -4, 4) - this.yawRate) * (1 - Math.exp(-dt * 9));
    }
    this.roll += (clamp(this.yawRate * 0.62, -1.25, 1.25) - this.roll) * (1 - Math.exp(-dt * 7));
    this.pitch += (clamp(Math.atan2(v.y, Math.max(flat, 3)), -1.15, 0.95) - this.pitch) * (1 - Math.exp(-dt * 10));
  }
}

function copyControls(out: Controls, c: Controls): Controls {
  out.forward = c.forward;
  out.brake = c.brake;
  out.turn = c.turn;
  out.climb = c.climb;
  out.walk = c.walk;
  out.reach = c.reach;
  out.burst = c.burst;
  out.go = c.go;
  out.snatch = c.snatch;
  return out;
}
