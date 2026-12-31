import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BirdCamera } from '../src/bird/camera';
import { CRUISE, FAST, LOW_FAST, makeControls, type Controls } from '../src/bird/flight';
import { STAND } from '../src/bird/gull/rest';
import { BODY_BACK, BODY_FRONT, bodyPoint, HAND, wingFeathers } from '../src/bird/gull/shape';
import { buildBones, buildGeometry } from '../src/bird/gull/geometry';
import { LiftField } from '../src/bird/lift';
import { BirdInput } from '../src/bird/input';
import { BirdSim, type SimContext } from '../src/bird/sim';
import type { Carrier, SnatchTarget, SoundSource, SurfaceHit, WorldQuery } from '../src/core/contracts';
import { EventBus, type GameEvents } from '../src/core/events';
import { SPAWN } from '../src/core/geo';

interface Box {
  x0: number; x1: number; z0: number; z1: number; top: number; kind?: SurfaceHit['kind']; wall?: number;
}

const GROUND = 3;
const HALF = 2000;
const TOWER: Box = { x0: SPAWN.x - 3, x1: SPAWN.x + 3, z0: SPAWN.z - 3, z1: SPAWN.z + 3, top: 170 };

/** Flat land with boxes, water where x is above 600, and a square boundary. */
class TestWorld implements WorldQuery {
  ready = true;
  private readonly hit: SurfaceHit = { y: 0, kind: 'ground' };
  constructor(readonly boxes: Box[] = [TOWER]) {}
  groundHeight = (x: number): number => (x > 600 ? -6 : GROUND);
  isWater = (x: number): boolean => x > 600;
  groundType = (): number => 1;
  surface(x: number, z: number, maxY = Infinity): SurfaceHit {
    const h = this.hit;
    h.y = this.isWater(x) ? 0 : GROUND;
    h.kind = this.isWater(x) ? 'water' : 'ground';
    h.wall = 0;
    for (const b of this.boxes) {
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.top <= maxY && b.top > h.y) {
        h.y = b.top;
        h.kind = b.kind ?? 'roof';
        h.wall = b.wall;
      }
    }
    return h;
  }
  collide(p: Vector3, r: number, n: Vector3): boolean {
    let contact = false;
    n.set(0, 0, 0);
    for (const b of this.boxes) {
      if (b.kind === 'prop' || p.y - r > b.top || p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
      const push = [p.x - (b.x0 - r), b.x1 + r - p.x, p.z - (b.z0 - r), b.z1 + r - p.z, b.top + r - p.y];
      const k = push.indexOf(Math.min(...push));
      if (k === 0) (p.x = b.x0 - r), (n.x -= 1);
      if (k === 1) (p.x = b.x1 + r), (n.x += 1);
      if (k === 2) (p.z = b.z0 - r), (n.z -= 1);
      if (k === 3) (p.z = b.z1 + r), (n.z += 1);
      if (k === 4) (p.y = b.top + r), (n.y += 1);
      contact = true;
    }
    const floor = (this.isWater(p.x) ? 0 : GROUND) + r;
    if (p.y < floor) {
      p.y = floor;
      n.y += 1;
      contact = true;
    }
    if (contact) n.normalize();
    return contact;
  }
  boundaryDistance = (x: number, z: number): number => HALF - Math.max(Math.abs(x), Math.abs(z));
}

interface Rig {
  sim: BirdSim;
  log: (keyof GameEvents)[];
  context: SimContext;
  targets: SnatchTarget[];
  run(seconds: number, controls?: Partial<Controls>, dt?: number, each?: (sim: BirdSim) => void): void;
}

function rig(options: { at?: [number, number, number]; yaw?: number; world?: TestWorld; wind?: [number, number]; carrier?: Carrier; vehicles?: SoundSource[]; boats?: SoundSource[] } = {}): Rig {
  const events = new EventBus();
  const log: (keyof GameEvents)[] = [];
  for (const name of ['player:takeoff', 'player:perch', 'player:boundary', 'player:bump', 'player:splash', 'snatch:start', 'snatch:contact', 'snatch:end', 'player:dodge'] as const) {
    events.on(name, () => log.push(name));
  }
  const targets: SnatchTarget[] = [];
  const roof = new Vector3();
  const context = {
    events, city: null, world: options.world ?? new TestWorld(),
    env: {
      wind: new Vector3(options.wind?.[0] ?? 0, 0, options.wind?.[1] ?? 0), gust: 0, cloudCover: 1, sunElevation: 20, rain: 0, tide: 0, now: new Date(0),
    },
    quality: { touch: false },
    options: { at: options.at ?? null, yaw: options.yaw ?? null, debug: false },
    life: {
      targets: () => targets,
      vehicles: options.vehicles,
      boats: options.boats,
      surfaces: {
        surfaceAt(x: number, z: number, maxY: number) {
          const c = options.carrier;
          if (!c || !c.roof(roof)) return null;
          if (Math.abs(x - roof.x) > c.half.x || Math.abs(z - roof.z) > c.half.z || roof.y > maxY) return null;
          return { y: roof.y, kind: 'vehicle' as const, carrier: c };
        },
      },
      stats: { people: 0, vehicles: 0, boats: 0 }, bustle: 0, wanted: 0,
    },
  } as unknown as SimContext;
  const sim = new BirdSim(context);
  sim.update(0, makeControls());
  const run: Rig['run'] = (seconds, controls = {}, dt = 1 / 60, each) => {
    const c = { ...makeControls(), ...controls };
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      sim.update(dt, c);
      c.snatch = c.go = false;
      each?.(sim);
    }
  };
  return { sim, log, context, targets, run };
}

const walker = (start: Vector3, speed: Vector3, sim: () => BirdSim, kind: SnatchTarget['kind'] = 'food'): SnatchTarget & { grabs: number; at: Vector3 } => {
  const t = {
    id: 7, kind, label: 'chips', grabs: 0, at: new Vector3(),
    position(out: Vector3) {
      t.at.copy(start).addScaledVector(speed, sim().time);
      out.copy(t.at);
      return true;
    },
    grab: () => (t.grabs++, true),
    carryMesh: () => null,
  };
  return t;
};

interface Road { id: number; kind: string; pose: { x: number; y: number; z: number; yaw: number }; v: number; a: number; info: { length: number; width: number; height: number } }

/** A vehicle that drives in a straight line. Call "drive" before each step of the bird. */
const vehicle = (kind: 'hatch' | 'van' | 'bus' | 'doubledecker' | 'bicycle', x: number, z: number, yaw: number, v: number, a = 0): Road & { drive(dt: number): void; carrier: Carrier } => {
  const [length, width, height] = { hatch: [4, 1.76, 1.47], van: [5.4, 2, 2.35], bus: [11.4, 2.5, 3.05], doubledecker: [10.9, 2.5, 4.3], bicycle: [1.78, 0.56, 1.75] }[kind] as [number, number, number];
  const pose = { x, y: GROUND, z, yaw };
  const own = {
    id: 1, kind, pose, v, a, info: { length, width, height },
    drive(dt: number) {
      own.v = Math.max(0, own.v + own.a * dt);
      pose.x += Math.sin(yaw) * own.v * dt;
      pose.z -= Math.cos(yaw) * own.v * dt;
    },
    carrier: { id: 1, kind: 'car' as const, half: { x: width * 0.36, z: length * 0.3 }, roof: (out: Vector3) => (out.set(pose.x, pose.y + height, pose.z), { yaw, speed: own.v }) },
  };
  return own;
};
/** True when the middle of the bird is inside the body of the vehicle. */
const inside = (p: Vector3, { pose, info }: Road): boolean => {
  const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), dx = p.x - pose.x, dz = p.z - pose.z;
  return p.y < pose.y + info.height && Math.abs(dx * s - dz * c) < info.length / 2 && Math.abs(dx * c + dz * s) < info.width / 2;
};

describe('flight from the tower', () => {
  it('starts on the top of the tower and waits for the player', () => {
    const { sim, run } = rig();
    run(3);
    expect(sim.mode).toBe('perched');
    expect(sim.position.y).toBeCloseTo(170 + STAND, 2);
  });

  it('drops off the edge in a satisfying way and then flies level by itself', () => {
    const { sim, run, log } = rig();
    run(0.1, { forward: 1 });
    expect(log).toEqual(['player:takeoff']);
    let lowest = Infinity;
    run(6, { forward: 1 }, 1 / 60, (s) => (lowest = Math.min(lowest, s.position.y)));
    expect(170 - lowest).toBeGreaterThan(8);
    expect(170 - lowest).toBeLessThan(35);
    expect(Math.abs(sim.velocity.y)).toBeLessThan(1);
    expect(sim.speed).toBeGreaterThan(24);
  });

  it('reaches road level in about 12 to 15 seconds and levels off above it', () => {
    const { sim, run } = rig();
    let t = 0;
    let arrival = 0;
    run(20, { climb: -1, forward: 1 }, 1 / 60, (s) => {
      t += 1 / 60;
      if (!arrival && s.clearance < 2.5 && t > 1) arrival = t;
    });
    // The bird is on the way at once: "down" alone does not start the flight, "forward" does.
    expect(arrival).toBeGreaterThan(10.5);
    expect(arrival).toBeLessThan(15);
    expect(sim.position.y).toBeGreaterThan(GROUND + 0.5);
    expect(sim.mode).toBe('flying');
  });

  it('climbs back to the tower top in about 30 to 40 seconds', () => {
    const { sim, run } = rig({ at: [0, GROUND + 4, 500], yaw: 0 });
    let t = 0;
    let arrival = 0;
    run(45, { climb: 1 }, 1 / 60, (s) => {
      t += 1 / 60;
      if (!arrival && s.position.y > 170) arrival = t;
    });
    expect(arrival).toBeGreaterThan(28);
    expect(arrival).toBeLessThan(40);
    expect(sim.flight.airspeed).toBeLessThan(20);
  });
});

describe('flight feel', () => {
  it('glides with no input and loses only a little height', () => {
    const { sim, run } = rig({ at: [0, 80, 900], yaw: 0 });
    run(20);
    expect(80 - sim.position.y).toBeGreaterThan(2);
    expect(80 - sim.position.y).toBeLessThan(12);
    expect(sim.speed).toBeGreaterThan(CRUISE - 2);
  });

  it('flies fast with forward and with the burst, faster in a dive', () => {
    const fast = rig({ at: [0, 200, 1500], yaw: 0 });
    fast.run(8, { forward: 1 });
    expect(fast.sim.flight.airspeed).toBeGreaterThan(FAST - 2);
    fast.run(3, { forward: 1, climb: -1 });
    expect(fast.sim.flight.airspeed).toBeGreaterThan(FAST + 1);
    const burst = rig({ at: [0, 200, 1500], yaw: 0 });
    burst.run(2.5, { forward: 1, burst: true });
    expect(burst.sim.flight.airspeed).toBeGreaterThan(33);
  });

  it('flies slower close above the streets, with full speed higher up, over water and with the burst', () => {
    const speed = (at: [number, number, number], controls: Partial<Controls>, seconds = 7) => {
      const { sim, run } = rig({ at, yaw: 0 });
      // The height stays the same, so only the keys and the place count.
      run(seconds, controls, 1 / 60, (s) => void (s.position.y = at[1]));
      return sim.flight.airspeed;
    };
    expect(speed([0, GROUND + 15, 1500], { forward: 1 })).toBeCloseTo(LOW_FAST, 0);
    expect(speed([0, GROUND + 15, 1500], {})).toBeLessThan(13);
    expect(speed([0, GROUND + 60, 1500], { forward: 1 })).toBeGreaterThan(FAST - 1);
    expect(speed([900, 5, 1500], { forward: 1 })).toBeGreaterThan(FAST - 1);
    expect(speed([0, GROUND + 15, 1500], { forward: 1, burst: true }, 2.5)).toBeGreaterThan(30);
  });

  it('loses the speed of a dive about two seconds after it, and keeps it for a climb', () => {
    const dive = () => {
      const r = rig({ at: [0, 330, 1500], yaw: 0 });
      r.run(9, { forward: 1, climb: -1 });
      expect(r.sim.flight.airspeed).toBeGreaterThan(33);
      return r;
    };
    const level = dive();
    level.run(2.4);
    expect(level.sim.flight.airspeed).toBeLessThan(20);
    const up = dive(), { y } = up.sim.position;
    up.run(2.4, { climb: 1 });
    expect(up.sim.position.y - y).toBeGreaterThan(10);
  });

  it('turns in a radius that fits the streets', () => {
    for (const [controls, limit] of [[{}, 15], [{ forward: 1 }, 32], [{ brake: 1 }, 8]] as const) {
      const { sim, run } = rig({ at: [0, 200, 0], yaw: 0 });
      run(5, controls);
      run(1.5, { ...controls, turn: 1 });
      let turned = 0;
      let way = 0;
      let last = sim.yaw;
      run(3, { ...controls, turn: 1 }, 1 / 60, (s) => {
        turned += Math.abs(Math.atan2(Math.sin(s.yaw - last), Math.cos(s.yaw - last)));
        last = s.yaw;
        way += s.speed / 60;
      });
      expect(sim.roll).toBeGreaterThan(0.3);
      expect(way / turned).toBeLessThan(limit);
      expect(way / turned).toBeGreaterThan(0.8);
    }
  });

  it('stays below the ceiling', () => {
    const { sim, run } = rig({ at: [0, 400, 0], yaw: 0 });
    let top = 0;
    run(40, { climb: 1, turn: 0.6, burst: true }, 1 / 60, (s) => (top = Math.max(top, s.position.y)));
    expect(top).toBeLessThan(455);
    expect(sim.position.y).toBeGreaterThan(395);
  });

  it('drifts gently with the wind', () => {
    const { sim, run } = rig({ at: [0, 150, 500], yaw: 0, wind: [12, 0] });
    run(5);
    expect(sim.position.x).toBeGreaterThan(10);
    expect(sim.position.x).toBeLessThan(30);
  });
});

describe('boundary', () => {
  it('turns the bird back with one message per event, also at full speed', () => {
    for (const forward of [0, 1]) {
      const { sim, run, log, context } = rig({ at: [0, 60, -1500], yaw: 0 });
      let nearest = Infinity;
      run(45, { forward, burst: forward === 1 }, 1 / 60, (s) => (nearest = Math.min(nearest, context.world.boundaryDistance(s.position.x, s.position.z))));
      expect(nearest).toBeGreaterThan(-5);
      expect(nearest).toBeLessThan(125);
      expect(log.filter((e) => e === 'player:boundary').length).toBeGreaterThanOrEqual(1);
      expect(log.filter((e) => e === 'player:boundary').length).toBeLessThanOrEqual(forward ? 2 : 1);
      expect(context.world.boundaryDistance(sim.position.x, sim.position.z)).toBeGreaterThan(20);
    }
  });

  it('gives more room over the sea, and turns the bird back there too', () => {
    const { run, log, context } = rig({ at: [1500, 60, 0], yaw: 90 });
    let nearest = Infinity;
    run(45, { forward: 1 }, 1 / 60, (s) => (nearest = Math.min(nearest, context.world.boundaryDistance(s.position.x, s.position.z))));
    expect(nearest).toBeLessThan(-150);
    expect(nearest).toBeGreaterThan(-330);
    expect(log.filter((e) => e === 'player:boundary').length).toBeGreaterThanOrEqual(1);
  });
});

describe('snatch', () => {
  const flyTo = (kind: SnatchTarget['kind'], altitude: number, ahead: number, speed = new Vector3(0.9, 0, 0.4)) => {
    const r = rig({ at: [100, altitude, 300], yaw: 0 });
    const t = walker(new Vector3(100 + 4, GROUND + 1.2, 300 - 16 - ahead), speed, () => r.sim, kind);
    r.targets.push(t);
    r.run(1);
    return { ...r, t };
  };

  it('dives to a moving person, touches the food and returns to the first height', () => {
    for (const altitude of [9, 20, 36]) {
      const { sim, run, log, t } = flyTo('food', altitude, 22);
      expect(sim.target?.id).toBe(7);
      const height = sim.position.y;
      let touch = Infinity;
      let seconds = 0;
      let done = 0;
      const bill = new Vector3();
      run(1 / 60, { snatch: true });
      expect(sim.mode).toBe('swooping');
      run(6, {}, 1 / 60, (s) => {
        seconds += 1 / 60;
        if (s.mode === 'swooping' || log.at(-1) === 'snatch:contact') touch = Math.min(touch, bill.copy(s.position).distanceTo(t.at));
        if (!done && log.includes('snatch:end')) {
          done = seconds;
          expect(Math.abs(s.position.y - height)).toBeLessThan(1);
          expect(s.speed).toBeGreaterThan(12);
        }
      });
      expect(touch).toBeLessThan(0.75);
      expect(t.grabs).toBe(1);
      expect(done).toBeGreaterThan(2.8);
      expect(done).toBeLessThan(4.7);
      expect(log.filter((e) => e.startsWith('snatch'))).toEqual(['snatch:start', 'snatch:contact', 'snatch:end']);
    }
  });

  it('ignores more snatch presses until the swoop is complete', () => {
    const { sim, run, log } = flyTo('food', 20, 22);
    const height = sim.position.y;
    for (let i = 0; i < 360 && !log.includes('snatch:end'); i++) run(1 / 60, { snatch: true });
    expect(log.filter((e) => e.startsWith('snatch'))).toEqual(['snatch:start', 'snatch:contact', 'snatch:end']);
    expect(Math.abs(sim.position.y - height)).toBeLessThan(1);
  });

  it('makes a splash for a fish', () => {
    const r = rig({ at: [900, 15, 300], yaw: 0 });
    r.targets.push(walker(new Vector3(902, -0.1, 262), new Vector3(0, 0, 0), () => r.sim, 'fish'));
    r.run(1);
    r.run(1 / 60, { snatch: true });
    let slowest = Infinity;
    r.run(5, {}, 1 / 60, (s) => (slowest = Math.min(slowest, s.velocity.length())));
    expect(slowest).toBeGreaterThan(7);
    expect(r.log).toContain('player:splash');
    expect(r.log.at(-1)).toBe('snatch:end');
  });

  it('does not offer food behind a wall', () => {
    const wall: Box = { x0: 60, x1: 140, z0: 270, z1: 276, top: 60 };
    const r = rig({ at: [100, 8, 300], yaw: 0, world: new TestWorld([wall]) });
    r.targets.push(walker(new Vector3(100, GROUND + 1.2, 262), new Vector3(), () => r.sim));
    r.run(0.1, { brake: 1 });
    expect(r.sim.target).toBeNull();
  });
});

describe('landing and perching', () => {
  it('lands with brake and down, then takes off with forward', () => {
    const { sim, run, log } = rig({ at: [0, 30, 300], yaw: 0 });
    run(14, { brake: 1, climb: -1 });
    expect(sim.mode).toBe('perched');
    expect(sim.position.y).toBeCloseTo(GROUND + STAND, 1);
    run(3, { forward: 1 });
    expect(sim.mode).toBe('flying');
    expect(sim.position.y).toBeGreaterThan(GROUND + 2);
    expect(log.filter((e) => e !== 'player:bump')).toEqual(['player:perch', 'player:takeoff']);
  });

  it('comes down from every height while the brake is held, to the place where the ring was', () => {
    for (const height of [4, 12, 25, 60, 120]) {
      for (const before of [{}, { forward: 1 }, { forward: 1, climb: -1 }]) {
        const { sim, run } = rig({ at: [0, GROUND + height + 30, 900], yaw: 30 });
        run(2, before);
        sim.position.y = GROUND + height;
        const ring = new Vector3(NaN);
        let seconds = 0;
        run(20, { brake: 1 }, 1 / 60, (s) => {
          if (s.mode !== 'flying') return;
          seconds += 1 / 60;
          expect(s.mark.on).toBe(true);
          if (seconds > 0.6 && Number.isNaN(ring.x)) ring.copy(s.mark.at);
        });
        const name = `${height} m, ${JSON.stringify(before)}`;
        expect(sim.mode, name).toBe('perched');
        expect(Math.hypot(sim.position.x - ring.x, sim.position.z - ring.z), name).toBeLessThan(3);
        expect(seconds, name).toBeLessThan(3 + height / 9);
        expect(sim.mark.on).toBe(false);
      }
    }
  });

  it('shows no ring without the brake, and forward calls it off', () => {
    const { sim, run } = rig({ at: [0, 40, 900], yaw: 0 });
    run(3);
    expect(sim.mark.on).toBe(false);
    run(1, { brake: 1 });
    expect(sim.mark.on).toBe(true);
    run(2, { forward: 1 });
    expect(sim.mark.on).toBe(false);
    expect(sim.mode).toBe('flying');
    expect(sim.position.y).toBeGreaterThan(GROUND + 15);
  });

  it('moves the ring to the sides, further away and nearer, and lets the bird wait for it', () => {
    const { sim, run } = rig({ at: [0, 40, 900], yaw: 0 });
    run(2);
    run(1.2, { brake: 1 });
    const { x, z } = sim.mark.at, { y } = sim.position;
    run(1, { brake: 1, reach: 1 });
    expect(z - sim.mark.at.z).toBeGreaterThan(5);
    expect(y - sim.position.y).toBeLessThan(6);
    run(1, { brake: 1, turn: 1 });
    expect(sim.mark.at.x - x).toBeGreaterThan(4);
    const far = sim.mark.at.clone();
    run(1.4, { brake: 1, reach: -1 });
    expect(sim.mark.at.z - far.z).toBeGreaterThan(3);
    const last = new Vector3();
    run(12, { brake: 1 }, 1 / 60, (s) => void (s.mark.on && last.copy(s.mark.at)));
    expect(sim.mode).toBe('perched');
    expect(sim.position.distanceTo(last)).toBeLessThan(0.3);
  });

  it('puts the ring on the roof or in front of the wall that stands in the way', () => {
    // A low house: the way down ends on its roof. A high one: the ring stays in front of it.
    for (const [top, high] of [[11, true], [90, false]] as const) {
      const house: Box = { x0: -20, x1: 20, z0: 850, z1: 880, top };
      const { sim, run } = rig({ at: [0, 22, 920], yaw: 0, world: new TestWorld([house]) });
      run(1.5);
      run(12, { brake: 1 });
      expect(sim.mode).toBe('perched');
      expect(sim.position.y > GROUND + 5, `roof at ${top} m`).toBe(high);
      if (!high) expect(sim.position.z).toBeGreaterThan(880);
    }
  });

  it('catches the top of a lamp post near the ring', () => {
    const lamp = new Vector3(1.6, 9, 873);
    const world = Object.assign(new TestWorld([{ x0: 1.35, x1: 1.85, z0: 872.75, z1: 873.25, top: 9, kind: 'prop' }]), {
      nearestPerch: (x: number, z: number, reach: number, maxY: number, out: Vector3) =>
        Math.hypot(x - lamp.x, z - lamp.z) < reach && lamp.y <= maxY && Boolean(out.copy(lamp)),
    });
    const { sim, run } = rig({ at: [0, GROUND + 20, 925], yaw: 0, world });
    run(1.5);
    run(0.3, { brake: 1 });
    for (let t = 0; t < 14 && sim.mode === 'flying'; t += 1 / 60) {
      const error = sim.mark.at.z - lamp.z, side = lamp.x - sim.mark.at.x;
      run(1 / 60, { brake: 1, reach: Math.abs(error) > 1 ? Math.sign(error) : 0, turn: Math.abs(side) > 1 ? Math.sign(side) : 0 });
    }
    expect(sim.mode).toBe('perched');
    expect(sim.position.distanceTo(lamp)).toBeLessThan(0.4);
  });

  /** Steers the ring to a point with the keys, and holds the brake until the bird stands. */
  function putRing({ sim, run }: ReturnType<typeof rig>, x: number, z: number): void {
    for (let t = 0; t < 25 && sim.mode === 'flying'; t += 1 / 60) {
      const ahead = sim.mark.at.z - z, side = x - sim.mark.at.x;
      run(1 / 60, { brake: 1, reach: Math.abs(ahead) > 0.7 ? Math.sign(ahead) : 0, turn: Math.abs(side) > 0.7 ? Math.sign(side) : 0 });
    }
  }

  it('flies over the edge of a roof down into the street behind it', () => {
    const terrace: Box = { x0: -40, x1: 40, z0: 885, z1: 896, top: 12 };
    const bird = rig({ at: [0, 26, 930], yaw: 0, world: new TestWorld([terrace]) });
    bird.run(0.5);
    putRing(bird, 0, 880);
    expect(bird.sim.mode).toBe('perched');
    expect(bird.sim.position.y).toBeLessThan(GROUND + 1);
    expect(Math.abs(bird.sim.position.z - 880)).toBeLessThan(1.6);
  });

  it('hovers beside a near ring: it moves left, right and back as the gull looks, and the gull comes down there', () => {
    const { sim, run } = rig({ at: [0, GROUND + 26, 900], yaw: 0 });
    run(1, { brake: 1 });
    const away = () => Math.hypot(sim.mark.at.x - sim.position.x, sim.mark.at.z - sim.position.z);
    // The player pulls the ring to the feet of the gull.
    for (let t = 0; t < 8 && away() > 2; t += 1 / 60) run(1 / 60, { brake: 1, reach: -1 });
    run(0.3, { brake: 1 });
    expect(sim.mode).toBe('flying');
    expect(sim.clearance).toBeGreaterThan(6);
    const start = sim.mark.at.clone();
    run(0.7, { brake: 1, turn: 1 });
    expect(sim.mark.at.x - start.x).toBeGreaterThan(0.4);
    expect(Math.abs(sim.mark.at.z - start.z)).toBeLessThan(1);
    const right = sim.mark.at.clone();
    run(0.7, { brake: 1, reach: -1 });
    expect(sim.mark.at.z - right.z).toBeGreaterThan(0.4);
    const last = sim.mark.at.clone();
    run(8, { brake: 1 });
    expect(sim.mode).toBe('perched');
    expect(Math.hypot(sim.position.x - last.x, sim.position.z - last.z)).toBeLessThan(0.5);
  });

  it('lands by itself after a low glide without input, and never on forward', () => {
    const a = rig({ at: [0, GROUND + 2.5, 1500], yaw: 0 });
    a.run(12);
    expect(a.sim.mode).toBe('perched');
    const b = rig({ at: [0, GROUND + 2.5, 1500], yaw: 0 });
    b.run(12, { forward: 1, climb: -1 });
    expect(b.sim.mode).toBe('flying');
  });

  it('prefers a lamp post to the ground', () => {
    const post: Box = { x0: -0.6, x1: 0.6, z0: 283, z1: 284.2, top: 11, kind: 'prop' };
    const { sim, run } = rig({ at: [0, 13.2, 300], yaw: 0, world: new TestWorld([post]) });
    run(9, { brake: 1 });
    expect(sim.mode).toBe('perched');
    expect(sim.position.y).toBeGreaterThan(GROUND);
  });

  it('floats on water and jumps off when somebody shoos it', () => {
    const { sim, run, log } = rig({ at: [900, 6, 300], yaw: 0 });
    run(8, { brake: 1, climb: -1 });
    expect(sim.mode).toBe('floating');
    sim.launch('shooed');
    expect(sim.mode).toBe('flying');
    run(1.5);
    expect(sim.position.y).toBeGreaterThan(3);
    expect(log).toContain('player:splash');
  });

  it('lands on a moving car and rides with it', () => {
    let time = () => 0;
    const car: Carrier = {
      id: 1, kind: 'car', half: { x: 0.8, z: 1.3 },
      roof(out) {
        out.set(0, GROUND + 1.5, 300 - 8 * time());
        return { yaw: 0, speed: 8 };
      },
    };
    const r = rig({ at: [0, GROUND + 4, 312], yaw: 0, carrier: car });
    time = () => r.sim.time;
    r.run(12, { brake: 0.62, climb: -0.4 }, 1 / 60, () => undefined);
    if (r.sim.mode !== 'riding') r.run(0);
    expect(r.sim.mode).toBe('riding');
    expect(r.sim.carrier?.id).toBe(1);
    const z = r.sim.position.z;
    r.run(2);
    expect(z - r.sim.position.z).toBeCloseTo(16, 0);
    expect(r.sim.position.y).toBeCloseTo(GROUND + 1.5 + STAND, 1);
  });

  it('catches vehicles of each speed with a simple brake, and a shoo sends the bird off', () => {
    for (const speed of [0, 5, 9, 13]) {
      for (const behind of [6, 11, 15]) {
        let time = () => 0;
        const top = GROUND + 2.4;
        const van: Carrier = {
          id: 2, kind: 'van', half: { x: 0.95, z: 2.3 },
          roof: (out) => (out.set(0, top, 300 - speed * time()), { yaw: 0, speed }),
        };
        // Far enough back that the bird has settled into its glide when it begins to brake.
        const r = rig({ at: [0.8, top + 5, 300 + behind + 45], yaw: 0, carrier: van });
        time = () => r.sim.time;
        const gap = () => r.sim.position.z - (300 - speed * r.sim.time);
        for (let i = 0; i < 1500 && gap() > behind; i++) r.run(1 / 60, { forward: speed > 8 ? 1 : 0, climb: r.sim.position.y < top + 3 ? 0.3 : 0 });
        expect(gap()).toBeLessThan(behind + 1);
        r.run(4.5, { brake: 1 });
        expect(r.sim.mode, `van at ${speed} m/s, ${behind} m behind`).toBe('riding');
        r.sim.launch('shooed');
        expect(r.sim.mode).toBe('flying');
        expect(r.log.at(-1)).toBe('player:takeoff');
        r.run(1);
        expect(r.sim.position.y).toBeGreaterThan(top + 1);
      }
    }
  });
});

describe('safety', () => {
  const street = () => {
    const boxes: Box[] = [TOWER];
    for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) boxes.push({ x0: i * 40, x1: i * 40 + 28, z0: j * 40, z1: j * 40 + 28, top: 9 + ((i * 7 + j * 13 + 200) % 23) });
    return new TestWorld(boxes);
  };

  it('never ends inside a building or below the ground, whatever the player does', () => {
    const world = street();
    let seed = 1;
    let inside = 0;
    let low = Infinity;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let trial = 0; trial < 14; trial++) {
      const { run } = rig({ at: [random() * 400 - 200, 45, random() * 400 - 200], yaw: random() * 360, world });
      for (let k = 0; k < 12; k++) {
        const c = { forward: random() > 0.4 ? 1 : 0, brake: random() > 0.8 ? 1 : 0, turn: Math.round(random() * 2 - 1), climb: random() > 0.35 ? -1 : random() > 0.5 ? 1 : 0, burst: random() > 0.7 };
        run(2, c, 1 / 60, (s) => {
          const p = s.position;
          low = Math.min(low, p.y);
          for (const b of world.boxes) if (p.x > b.x0 + 0.5 && p.x < b.x1 - 0.5 && p.z > b.z0 + 0.5 && p.z < b.z1 - 0.5 && p.y < b.top - 0.5) inside++;
        });
      }
    }
    expect(inside).toBe(0);
    expect(low).toBeGreaterThan(GROUND + 0.05);
  });

  it('follows a street without steering', () => {
    const { sim, run, log } = rig({ at: [34, 7, 300], yaw: 4, world: street() });
    run(14, { forward: 0.4 });
    expect(sim.position.z).toBeLessThan(120);
    expect(log.filter((e) => e === 'player:bump').length).toBeLessThanOrEqual(1);
  });

  it('gets out when it starts inside a building', () => {
    const world = street();
    const { sim, run } = rig({ at: [14, 5, 14], yaw: 0, world });
    run(3, { forward: 1 });
    expect(world.surface(sim.position.x, sim.position.z).y).toBeLessThan(sim.position.y + 0.1);
  });

  it('has no broken numbers for any frame time', () => {
    for (const dt of [0, 1e-5, 0.004, 1 / 144, 1 / 60, 1 / 30, 0.1]) {
      const { sim, run, targets } = rig({ at: [0, 40, 300], yaw: 0 });
      targets.push(walker(new Vector3(0, GROUND + 1, 260), new Vector3(), () => sim));
      const steps = 90;
      for (const c of [{ forward: 1 }, { snatch: true }, { brake: 1, climb: -1 }, { turn: -1, burst: true }, {}] as const) run(Math.max(dt, 1e-6) * steps, c, Math.max(dt, 1e-6) === dt ? dt : 0.5);
      for (let i = 0; i < 10; i++) sim.update(dt, makeControls());
      const p = sim.position;
      expect(Number.isFinite(p.x + p.y + p.z + sim.yaw + sim.roll + sim.pitch + sim.speed + sim.flight.airspeed)).toBe(true);
    }
  });

  it('flies almost the same way at 30 and at 120 frames per second', () => {
    const at = [30, 120].map((fps) => {
      const { sim, run } = rig({ at: [0, 120, 900], yaw: 0 });
      run(4, { forward: 1 }, 1 / fps);
      run(3, { forward: 1, turn: 0.7, climb: -0.5 }, 1 / fps);
      return sim.position.clone();
    });
    expect(at[0]!.distanceTo(at[1]!)).toBeLessThan(4);
  });
});

describe('rising air', () => {
  const sky = { cloudCover: 1, sunElevation: 10, rain: 0, now: new Date(0), tide: 0 };
  it('lifts in front of a tall building when the wind blows against it', () => {
    const world = new TestWorld([{ x0: 0, x1: 20, z0: -20, z1: 20, top: 63 }]);
    const field = new LiftField(null);
    const windward = field.at(-5, 45, 0, world, { ...sky, wind: new Vector3(10, 0, 0) });
    const lee = field.at(-5, 45, 0, world, { ...sky, wind: new Vector3(-10, 0, 0) });
    expect(windward).toBeGreaterThan(1);
    expect(lee).toBeLessThan(0.1);
  });
  it('lifts over the sea wall when the wind comes from the sea', () => {
    // Land on the left of the line: a line to the east has land in the north (negative z).
    const coast = { start: new Uint32Array([0, 2]), xs: new Float32Array([0, 70]), zs: new Float32Array([0, 0]) };
    const field = new LiftField({ ground: { coast, coastKind: new Uint8Array([1]) } } as never);
    const world = new TestWorld([]);
    const onshore = { ...sky, wind: new Vector3(0, 0, -9) };
    expect(field.at(35, GROUND + 6, -2, world, onshore)).toBeGreaterThan(1.5);
    expect(field.at(35, GROUND + 6, -2, world, { ...sky, wind: new Vector3(0, 0, 9) })).toBe(0);
    expect(field.at(35, GROUND + 80, -2, world, onshore)).toBe(0);
  });
  it('has weak thermals over land on sunny days only', () => {
    const field = new LiftField(null);
    const world = new TestWorld([]);
    let best = 0;
    let cloudy = 0;
    for (let x = -1200; x < 0; x += 20) {
      for (let z = -600; z < 600; z += 20) {
        const now = new Date(360_000);
        best = Math.max(best, field.at(x, 150, z, world, { ...sky, wind: new Vector3(), cloudCover: 0.1, sunElevation: 50, now }));
        cloudy = Math.max(cloudy, field.at(x, 150, z, world, { ...sky, wind: new Vector3(), now }));
      }
    }
    expect(best).toBeGreaterThan(0.8);
    expect(best).toBeLessThan(2.6);
    expect(cloudy).toBe(0);
  });
});

describe('gull model', () => {
  it('has the size of an adult herring gull', () => {
    expect(BODY_BACK - BODY_FRONT + 0.055 + 0.08).toBeGreaterThan(0.58);
    const tip = Math.max(...wingFeathers().map((f) => f.root.x + Math.cos(f.angle) * f.length));
    expect(tip * 2).toBeGreaterThan(1.35);
    expect(tip * 2).toBeLessThan(1.5);
    expect(HAND.x).toBeLessThan(tip);
    const p = bodyPoint(0.02, Math.PI / 2, { x: 0, y: 0, z: 0 });
    expect(p.x).toBeGreaterThan(0.06);
  });

  it('has a clean mesh: finite numbers, unit normals and full skin weights', () => {
    const g = buildGeometry(buildBones());
    for (const name of ['position', 'normal', 'uv', 'skinWeight', 'aFold', 'aFoldNormal', 'aExtra']) {
      const a = g.getAttribute(name).array as Float32Array;
      expect(a.every(Number.isFinite), name).toBe(true);
    }
    const w = g.getAttribute('skinWeight').array as Float32Array;
    for (let i = 0; i < w.length; i += 4) expect(Math.abs(w[i]! + w[i + 1]! + w[i + 2]! + w[i + 3]! - 1)).toBeLessThan(1e-4);
    expect(g.index!.count / 3).toBeLessThan(18000);
    expect(g.getAttribute('position').count).toBeLessThan(65536);
  });
});

describe('on its feet', () => {
  /** A bird that has landed at a place, on whatever is there. */
  const stand = (x: number, y: number, z: number, boxes: Box[] = [], more: Partial<Parameters<typeof rig>[0]> = {}) => {
    const r = rig({ at: [x, y, z], yaw: 90, world: more.world ?? new TestWorld(boxes), ...more });
    expect(['perched', 'floating']).toContain(r.sim.mode);
    return r;
  };
  const roof = (top: number, half: number, kind: Box['kind'] = 'roof'): Box => ({ x0: -half, x1: half, z0: -half, z1: half, top, kind });

  it('walks forward and back, turns on the way, runs with the burst key, and does not take off', () => {
    const { sim, run, log } = stand(0, GROUND, 0);
    run(4, { walk: 1, climb: -1 });
    expect(sim.position.x).toBeGreaterThan(4);
    expect(sim.position.x).toBeLessThan(5);
    expect(sim.walk).toBeCloseTo(1.2, 1);
    run(3, { walk: -1, climb: 1 });
    expect(sim.position.x).toBeLessThan(3);
    run(2, { walk: 1, turn: 1 });
    expect(Math.abs(sim.yaw - Math.PI / 2)).toBeGreaterThan(1);
    const { x, z } = sim.position;
    run(3, { walk: 1, burst: true });
    expect(Math.hypot(sim.position.x - x, sim.position.z - z)).toBeGreaterThan(6.5);
    run(1);
    expect(sim.walk).toBe(0);
    expect(sim).toMatchObject({ mode: 'perched' });
    expect(sim.position.y).toBeCloseTo(GROUND + STAND, 3);
    expect(log).toEqual([]);
    run(0.3, { forward: 1 });
    expect(sim.mode).toBe('flying');
  });

  it('climbs a kerb and a stair, stops at a wall and slides along it', () => {
    const stairs: Box[] = [0.15, 0.32, 0.6].map((up, i) => ({ x0: 1 + i * 0.6, x1: 5, z0: -2, z1: 2, top: GROUND + up }));
    const { sim, run } = stand(0, GROUND, 0, [...stairs, { x0: 4, x1: 6, z0: -9, z1: 9, top: GROUND + 8 }]);
    run(8, { walk: 1 }, 1 / 60, ({ position: p }) => expect(p.x).toBeLessThan(4 - 0.2));
    expect(sim.position.x).toBeGreaterThan(3.4);
    expect(sim.position.y).toBeCloseTo(GROUND + 0.6 + STAND, 2);
    sim.yaw = Math.PI / 4;
    run(1.2, { walk: 1 });
    expect(sim.position.z).toBeLessThan(-0.6);
    expect(sim.mode).toBe('perched');
    // Too high for the feet.
    const low = stand(0, GROUND, 0, [{ x0: 1, x1: 5, z0: -2, z1: 2, top: GROUND + 0.7 }]);
    low.run(4, { walk: 1 });
    expect(low.sim.position.x).toBeLessThan(1);
  });

  it('stops at a deep edge, and hops down from a low one', () => {
    const high = stand(0, 20, 0, [roof(20, 3)]);
    high.run(0.1);
    high.run(8, { walk: 1, burst: true });
    expect(high.sim.position.x).toBeGreaterThan(2.7);
    expect(high.sim.position.x).toBeLessThan(3);
    expect(high.sim.mode).toBe('perched');
    expect(high.log).toEqual([]);

    const low = stand(0, GROUND + 1.5, 0, [roof(GROUND + 1.5, 1)]);
    low.run(0.1);
    low.run(3, { walk: 1, climb: -1 });
    expect(low.sim.mode).toBe('perched');
    expect(low.sim.position.x).toBeGreaterThan(1.5);
    expect(low.sim.position.y).toBeCloseTo(GROUND + STAND, 2);
    expect(low.log).not.toContain('player:takeoff');
  });

  it('does not walk over the edge with a key that is still down from the landing', () => {
    const { sim, run } = rig({ at: [0, GROUND + 1.5, 0], yaw: 90, world: new TestWorld([roof(GROUND + 1.5, 0.6)]) });
    run(3, { walk: 1 });
    expect(sim.position.y).toBeCloseTo(GROUND + 1.5 + STAND, 2);
    run(0.2);
    run(3, { walk: 1 });
    expect(sim.position.y).toBeCloseTo(GROUND + STAND, 2);
  });

  it('walks into the sea from a beach, paddles, and walks out again', () => {
    class Beach extends TestWorld {
      override groundHeight = (x: number): number => 1 - x * 0.1;
      override isWater = (x: number): boolean => x > 10;
      override surface(x: number): SurfaceHit {
        return this.isWater(x) ? { y: 0, kind: 'water' } : { y: this.groundHeight(x), kind: 'ground' };
      }
      override collide(p: Vector3, r: number, n: Vector3): boolean {
        const floor = Math.max(0, this.groundHeight(p.x)) + r;
        if (p.y >= floor) return false;
        p.y = floor;
        n.set(0, 1, 0);
        return true;
      }
    }
    const { sim, run, log } = stand(7, 0.3, 0, [], { world: new Beach() });
    run(8, { walk: 1 });
    expect(sim.mode).toBe('floating');
    expect(sim.position.x).toBeGreaterThan(13);
    run(12, { walk: -1 });
    expect(sim.mode).toBe('perched');
    expect(sim.position.x).toBeLessThan(10);
    expect(sim.position.y).toBeCloseTo(1 - sim.position.x * 0.1 + STAND, 1);
    expect(log).toEqual([]);
    run(0.3, { go: true });
    expect(sim.mode).toBe('flying');
  });

  it('walks on the roof of a vehicle that drives, stops at its edge, and hops off when it is parked', () => {
    let time = () => 0, parked = Infinity;
    const half = { x: 0.8, z: 1.3 }, middle = () => 300 - 8 * Math.min(time(), parked);
    const carrier: Carrier = { id: 1, kind: 'car', half, roof: (out) => (out.set(0, GROUND + 1.5, middle()), { yaw: 0, speed: time() < parked ? 8 : 0 }) };
    const { sim, run } = rig({ at: [0, GROUND + 4, 312], yaw: 0, world: new TestWorld([]), carrier });
    time = () => sim.time;
    for (let i = 0; i < 720 && sim.mode !== 'riding'; i++) run(1 / 60, { brake: 0.62, climb: -0.4 });
    expect(sim.mode).toBe('riding');
    run(0.3);
    const start = middle() - sim.position.z;
    run(0.2, { walk: 1 });
    expect(sim.walk).toBeGreaterThan(0.5);
    run(4, { walk: 1 });
    expect(sim).toMatchObject({ mode: 'riding', walk: 0 });
    expect(middle() - sim.position.z).toBeGreaterThan(start + 0.2);
    expect(middle() - sim.position.z).toBeLessThan(half.z + 0.15);
    expect(sim.position.y).toBeCloseTo(GROUND + 1.5 + STAND, 2);
    parked = sim.time;
    run(4, { walk: 1 });
    expect(sim.mode).toBe('perched');
    expect(sim.position.y).toBeCloseTo(GROUND + STAND, 2);
  });

  it('does not walk out of the city, and can always turn back', () => {
    const { sim, run, log } = stand(-500, GROUND, 0, [], { yaw: 270, world: Object.assign(new TestWorld([]), { boundaryDistance: (x: number) => 560 + x }) });
    run(30, { walk: 1, burst: true });
    expect(sim.position.x).toBeGreaterThan(-516);
    expect(sim.position.x).toBeLessThan(-513);
    expect(log).toEqual(['player:boundary']);
    run(3, { walk: -1 });
    expect(sim.position.x).toBeGreaterThan(-514);
  });

  it('goes almost the same way at 30 and at 120 frames per second', () => {
    const ends = [1 / 30, 1 / 120].map((dt) => {
      const { sim, run } = stand(0, GROUND, 0);
      run(3, { walk: 1 }, dt);
      run(1, { walk: 1, turn: 1 }, dt);
      run(3, { walk: 1, burst: true }, dt);
      return sim.position.clone();
    });
    expect(ends[0]!.distanceTo(ends[1]!)).toBeLessThan(0.3);
  });
});

describe('controls', () => {
  /** BirdInput with a stand-in for the page. The key events are real `Event` objects that go through the real listeners. */
  function keyboard() {
    const page = new EventTarget();
    const canvas = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    let active = true;
    const input = new BirdInput(canvas as unknown as HTMLElement, () => active);
    const key = (type: 'keydown' | 'keyup', code: string) => page.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
    const finger = (type: string, x: number, y: number, id = 1) =>
      canvas.dispatchEvent(Object.defineProperty(Object.assign(new Event(type, { cancelable: true }), { pointerType: 'touch', pointerId: id, clientX: x, clientY: y }), 'timeStamp', { value: performance.now() }));
    const settle = () => {
      for (let i = 0; i < 40; i++) input.update(1 / 60, false);
      return input.controls;
    };
    const pause = (on: boolean) => (active = !on);
    return { input, key, finger, settle, pause };
  }
  afterEach(() => void vi.unstubAllGlobals());

  it('moves like an aircraft stick: up arrow goes down, down arrow goes up', () => {
    const { key, settle } = keyboard();
    key('keydown', 'ArrowUp');
    expect(settle().climb).toBeLessThan(-0.95);
    key('keyup', 'ArrowUp');
    expect(settle().climb).toBe(0);
    key('keydown', 'ArrowDown');
    expect(settle().climb).toBeGreaterThan(0.95);
  });

  it('moves the landing ring with the arrows in the direction of the picture, whatever the altitude keys mean', () => {
    const { key, settle } = keyboard();
    key('keydown', 'KeyS');
    key('keydown', 'ArrowUp');
    expect(settle().reach).toBeGreaterThan(0.95);
    key('keyup', 'ArrowUp');
    key('keydown', 'ArrowDown');
    expect(settle().reach).toBeLessThan(-0.95);
    key('keyup', 'ArrowDown');
    expect(settle().reach).toBe(0);
  });

  it('steers with A and D and with the side arrows, flies with W and brakes with S', () => {
    const { key, settle } = keyboard();
    for (const [code, name, sign] of [['KeyA', 'turn', -1], ['ArrowLeft', 'turn', -1], ['KeyD', 'turn', 1], ['ArrowRight', 'turn', 1], ['KeyW', 'forward', 1], ['KeyS', 'brake', 1]] as const) {
      key('keydown', code);
      expect(settle()[name] * sign, code).toBeGreaterThan(0.95);
      key('keyup', code);
      expect(settle()[name], code).toBe(0);
    }
  });

  it('is direct for a finger: up goes up. Release and a cancelled touch glide on', () => {
    const { finger, settle } = keyboard();
    for (const end of ['pointerup', 'pointercancel']) {
      finger('pointerdown', 200, 500);
      finger('pointermove', 200, 420);
      expect(settle().climb).toBeGreaterThan(0.5);
      expect(settle().forward).toBeGreaterThan(0.5);
      finger('pointermove', 280, 500);
      expect(settle().turn).toBeGreaterThan(0.5);
      finger(end, 280, 500);
      expect(settle()).toMatchObject({ climb: 0, turn: 0, forward: 0 });
    }
  });

  it('brakes with two fingers', () => {
    const { finger, settle } = keyboard();
    finger('pointerdown', 100, 500, 1);
    finger('pointerdown', 250, 520, 2);
    expect(settle().brake).toBeGreaterThan(0.95);
    expect(settle().forward).toBe(0);
  });

  describe('second finger', () => {
    /** The same page with a clock that the test moves. `wait` plays frames, as the game does. */
    function fingers() {
      let now = 1000;
      vi.stubGlobal('performance', { now: () => now });
      const page = keyboard();
      const seen = { forward: 0, brake: 0, climb: 0, go: false, view: false, squawk: 0, drop: 0 };
      const wait = (ms: number) => {
        for (let t = 0; t < ms; t += 10) {
          now += 10;
          const c = page.input.update(0.01, true);
          seen.forward = Math.max(seen.forward, c.forward);
          seen.brake = Math.max(seen.brake, c.brake);
          seen.climb = Math.min(seen.climb, c.climb);
          seen.go ||= c.go;
          seen.view ||= page.input.takeView();
          if (page.input.takeSquawk()) seen.squawk++;
          if (page.input.takeDropping()) seen.drop++;
        }
      };
      return { ...page, wait, seen };
    }

    it('moves the landing ring with the first finger while the second one brakes', () => {
      const { input, finger, wait } = fingers();
      const seen = input.controls;
      finger('pointerdown', 100, 500, 1);
      finger('pointermove', 100, 580, 1);
      wait(500);
      expect(seen.climb).toBeLessThan(-0.5);
      finger('pointerdown', 280, 500, 2);
      wait(700);
      // The finger was low because the bird dived. That does not pull the ring.
      expect(seen).toMatchObject({ climb: 0, reach: 0 });
      finger('pointermove', 100, 500, 1);
      wait(400);
      expect(seen.reach).toBeGreaterThan(0.5);
      expect(seen.climb).toBe(0);
    });

    it('squawks with a short tap while the first finger flies, without a brake', () => {
      const { finger, wait, seen } = fingers();
      finger('pointerdown', 100, 500, 1);
      wait(600);
      finger('pointerdown', 280, 600, 2);
      wait(110);
      finger('pointerup', 284, 603, 2);
      wait(600);
      expect(seen).toMatchObject({ squawk: 1, drop: 0, view: false });
      expect(seen.brake).toBeLessThan(0.05);
      expect(seen.forward).toBeGreaterThan(0.7);
    });
    it('squawks when both fingers tap, and a perched bird stays', () => {
      for (const order of [[1, 2], [2, 1]] as const) {
        const { finger, wait, seen } = fingers();
        finger('pointerdown', 100, 500, 1);
        wait(20);
        finger('pointerdown', 280, 500, 2);
        wait(110);
        finger('pointerup', order[0] === 1 ? 100 : 280, 500, order[0]);
        wait(30);
        finger('pointerup', order[1] === 1 ? 100 : 280, 500, order[1]);
        wait(900);
        expect(seen).toMatchObject({ squawk: 1, drop: 0, go: false, view: false });
        expect(seen.forward).toBeLessThan(0.05);
        vi.unstubAllGlobals();
      }
    });
    it('leaves a present with a swipe down, and not with a swipe to another side', () => {
      for (const [dx, dy, drops] of [[4, 90, 1], [-10, 60, 1], [90, 10, 0], [0, -90, 0], [70, 60, 0]] as const) {
        const { finger, wait, seen } = fingers();
        finger('pointerdown', 100, 500, 1);
        wait(600);
        finger('pointerdown', 280, 500, 2);
        for (let i = 1; i <= 6; i++) {
          wait(40);
          finger('pointermove', 280 + (dx * i) / 6, 500 + (dy * i) / 6, 2);
        }
        finger('pointerup', 280 + dx, 500 + dy, 2);
        wait(600);
        expect(seen, `${dx}, ${dy}`).toMatchObject({ drop: drops, squawk: 0 });
        vi.unstubAllGlobals();
      }
    });
    it('brakes when the finger stays, and makes no sound then', () => {
      const { finger, wait, seen } = fingers();
      finger('pointerdown', 100, 500, 1);
      wait(600);
      finger('pointerdown', 280, 500, 2);
      wait(900);
      expect(seen.brake).toBeGreaterThan(0.95);
      finger('pointerup', 280, 500, 2);
      wait(400);
      expect(seen).toMatchObject({ squawk: 0, drop: 0 });
    });
    it('keeps the single tap and the double tap', () => {
      const { finger, wait, seen } = fingers();
      const tap = () => {
        finger('pointerdown', 200, 500, 1);
        wait(80);
        finger('pointerup', 200, 500, 1);
      };
      tap();
      wait(600);
      expect(seen).toMatchObject({ go: true, view: false, squawk: 0 });
      tap();
      wait(120);
      tap();
      wait(600);
      expect(seen).toMatchObject({ view: true, squawk: 0, drop: 0 });
    });
  });

  it('ignores the keys while the game is paused and forgets a held key', () => {
    const { key, settle, pause } = keyboard();
    key('keydown', 'KeyW');
    pause(true);
    expect(settle().forward).toBe(0);
    pause(false);
    expect(settle().forward).toBe(0);
  });

  it('walks with the arrow keys on the feet, and the burst key alone does not take off', () => {
    const { input, key } = keyboard();
    const { sim } = rig({ at: [0, GROUND, 0], yaw: 90, world: new TestWorld([]) });
    const play = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) sim.update(1 / 60, input.update(1 / 60, sim.mode === 'perched', sim.afoot));
      return sim.position;
    };
    key('keydown', 'ShiftLeft');
    expect(play(1).x).toBeCloseTo(0, 3);
    key('keydown', 'ArrowUp');
    expect(play(3).x).toBeGreaterThan(6);
    key('keyup', 'ShiftLeft');
    key('keyup', 'ArrowUp');
    const { x } = play(1).clone();
    key('keydown', 'ArrowDown');
    expect(play(3).x).toBeLessThan(x - 1);
    key('keyup', 'ArrowDown');
    key('keydown', 'ArrowRight');
    const { yaw } = sim;
    play(0.5);
    expect(sim.yaw - yaw).toBeGreaterThan(0.5);
    expect(sim.mode).toBe('perched');
    key('keydown', 'Space');
    play(0.2);
    expect(sim.mode).toBe('flying');
  });

  it('runs over a low edge and on, with the keys and with a finger: the hop is no take-off', () => {
    const top = GROUND + 1.5, low: Box = { x0: -1, x1: 1, z0: -1, z1: 1, top, kind: 'roof' };
    for (const by of ['keys', 'finger'] as const) {
      let now = 1000;
      vi.stubGlobal('performance', { now: () => now });
      const { input, key, finger } = keyboard();
      const { sim, log } = rig({ at: [0, top, 0], yaw: 90, world: new TestWorld([low]) });
      const play = (seconds: number) => {
        for (let i = 0; i < seconds * 60; i++) (now += 1000 / 60), sim.update(1 / 60, input.update(1 / 60, sim.mode === 'perched', sim.afoot));
      };
      play(0.1);
      if (by === 'keys') key('keydown', 'ShiftLeft'), key('keydown', 'ArrowUp');
      else finger('pointerdown', 200, 600), play(0.05), finger('pointermove', 200, 440);
      play(4);
      expect(sim.mode, by).toBe('perched');
      expect(sim.position.x, by).toBeGreaterThan(4);
      expect(sim.position.y, by).toBeCloseTo(GROUND + STAND, 2);
      expect(log, by).not.toContain('player:takeoff');
    }
  });

  it('walks with a finger that drags, runs when it goes far, and takes off when it rests', () => {
    let now = 1000;
    vi.stubGlobal('performance', { now: () => now });
    const { input, finger } = keyboard();
    const play = (ms: number) => {
      for (let t = 0; t < ms; t += 10) (now += 10), input.update(0.01, true, true);
      return input.controls;
    };
    play(10);
    finger('pointerdown', 200, 600);
    play(60);
    finger('pointermove', 200, 525);
    expect(play(500)).toMatchObject({ forward: 0, burst: false });
    expect(input.controls.walk).toBeGreaterThan(0.9);
    finger('pointermove', 200, 420);
    expect(play(500).burst).toBe(true);
    finger('pointermove', 260, 640);
    expect(play(500).walk).toBeLessThan(-0.2);
    expect(input.controls.turn).toBeGreaterThan(0.4);
    finger('pointerup', 260, 640);
    expect(play(500)).toMatchObject({ walk: 0, turn: 0, forward: 0 });
    finger('pointerdown', 200, 600);
    expect(play(300).forward).toBe(0);
    expect(play(500).forward).toBeGreaterThan(0.7);
  });

  it('starts from the tower with each of the main keys', () => {
    for (const code of ['KeyW', 'ArrowUp', 'ArrowDown', 'Space']) {
      const { input, key } = keyboard();
      const { sim } = rig();
      key('keydown', code);
      for (let i = 0; i < 90; i++) sim.update(1 / 60, input.update(1 / 60, sim.mode === 'perched'));
      expect(sim.mode, code).toBe('flying');
      vi.unstubAllGlobals();
    }
  });
});

describe('vehicles on the road', () => {
  const kinds = ['hatch', 'van', 'bus', 'doubledecker', 'bicycle'] as const;

  it('jumps out of the way at the last moment, from each heading and each place in the lane', () => {
    for (const kind of kinds) {
      for (const speed of [2, 6, 9, 13.5, 17]) {
        for (let heading = 0; heading < 8; heading++) {
          for (const across of [-0.9, 0, 0.6]) {
            const road = vehicle(kind, across, 340, 0, speed);
            const r = rig({ at: [0, GROUND, 300], yaw: heading * 45, vehicles: [road] });
            expect(r.sim.mode).toBe('perched');
            const half = road.info.width / 2 + 0.2;
            let gone = -1;
            let hit = false;
            r.run(26 / speed + 6, {}, 1 / 60, (s) => {
              road.drive(1 / 60);
              if (gone < 0 && s.mode === 'flying') gone = road.pose.z - road.info.length / 2 - 300;
              hit ||= inside(s.position, road);
            });
            const name = `${kind} at ${speed} m/s, heading ${heading * 45}, ${across} m across`;
            expect(hit, name).toBe(false);
            if (Math.abs(across) > half) continue;
            // It waits until the vehicle is very close.
            expect(gone, name).toBeGreaterThan(0);
            expect(gone, name).toBeLessThan(speed * 0.96 + 0.8);
            expect(r.log, name).toContain('player:dodge');
            expect(r.sim.mode, name).toBe('flying');
          }
        }
      }
    }
  });

  it('stays when the vehicle uses the other lane, stops in time or stands still', () => {
    for (const road of [vehicle('bus', 3, 340, 0, 12), vehicle('hatch', 0, 320, 0, 8, -2.2), vehicle('van', 0, 304, 0, 0), vehicle('hatch', 0, 296, 0, 9)]) {
      const r = rig({ at: [0, GROUND, 300], yaw: 90, vehicles: [road] });
      r.run(6, {}, 1 / 60, () => road.drive(1 / 60));
      expect(r.log).toEqual([]);
      expect(r.sim.mode).toBe('perched');
    }
  });

  it('stays on a place above the traffic', () => {
    const post: Box = { x0: -0.2, x1: 0.2, z0: 299.8, z1: 300.2, top: GROUND + 6, kind: 'prop' };
    const road = vehicle('doubledecker', 0, 340, 0, 12);
    const r = rig({ at: [0, GROUND + 6, 300], world: new TestWorld([post]), vehicles: [road] });
    r.run(6, {}, 1 / 60, () => road.drive(1 / 60));
    expect(r.sim.mode).toBe('perched');
  });

  it('does not touch down in front of a vehicle', () => {
    const road = vehicle('bus', 0, 330, 0, 11);
    const r = rig({ at: [0, GROUND + 3, 330 - 22], yaw: 0, vehicles: [road] });
    let hit = false;
    r.run(7, { brake: 1, climb: -1 }, 1 / 60, (s) => {
      road.drive(1 / 60);
      hit ||= inside(s.position, road);
    });
    expect(hit).toBe(false);
  });

  it('flies over the traffic when it flies low, against it, with it and across it', () => {
    for (const kind of kinds) {
      for (const [yaw, x, z] of [[180, 0, 270], [0, 0, 380], [90, -40, 302], [-90, 42, 298]] as const) {
        for (const controls of [{}, { forward: 1 }, { climb: -1, forward: 1 }]) {
          const road = vehicle(kind, 0, 340, 0, yaw === 0 ? 5 : 9);
          const r = rig({ at: [x, GROUND + 1.6, z], yaw, vehicles: [road] });
          let hit = false;
          r.run(6, controls, 1 / 60, (s) => {
            road.drive(1 / 60);
            hit ||= inside(s.position, road);
          });
          expect(hit, `${kind}, ${yaw}, ${JSON.stringify(controls)}`).toBe(false);
        }
      }
    }
  });

  it('still lands on the roof of a moving vehicle and rides there', () => {
    for (const kind of ['hatch', 'van', 'bus', 'doubledecker'] as const) {
      for (const speed of [0, 5, 9, 13]) {
        for (const behind of [4, 10, 15]) {
          const road = vehicle(kind, -0.8, 300, 0, speed);
          const top = GROUND + road.info.height;
          const r = rig({ at: [0, top + 4, 345 + behind], yaw: 0, vehicles: [road], carrier: road.carrier });
          const each = () => road.drive(1 / 60);
          for (let i = 0; i < 1500 && r.sim.position.z - road.pose.z > behind; i++) r.run(1 / 60, { forward: speed > 8 ? 1 : 0, climb: r.sim.position.y < top + 3 ? 0.3 : 0 }, 1 / 60, each);
          r.run(4.5, { brake: 1 }, 1 / 60, each);
          const name = `${kind} at ${speed} m/s, ${behind} m behind`;
          expect(r.sim.mode, name).toBe('riding');
          r.run(4, {}, 1 / 60, each);
          expect(r.sim.mode, name).toBe('riding');
          expect(r.log, name).not.toContain('player:dodge');
        }
      }
    }
  });

  it('can step up from low flight onto a roof', () => {
    // The player holds "down" behind a bus and flies lower than its roof: the bird goes over the edge and lands on top.
    const road = vehicle('bus', 0, 300, 0, 6);
    const r = rig({ at: [0, GROUND + 2.4, 335], yaw: 0, vehicles: [road], carrier: road.carrier });
    let hit = false;
    for (let t = 0; t < 12 && r.sim.mode !== 'riding'; t += 1 / 60) {
      const near = r.sim.position.z - road.pose.z < 9;
      r.run(1 / 60, near ? { brake: 1 } : {}, 1 / 60, (s) => {
        road.drive(1 / 60);
        hit ||= inside(s.position, road);
      });
    }
    expect(hit).toBe(false);
    expect(r.sim.mode).toBe('riding');
  });

  it('leaves the water in front of a boat', () => {
    const hull = vehicle('bus', 700, 360, 0, 5);
    hull.pose.y = 0;
    const ferry = { ...hull, kind: 'ferry', info: { length: 32, width: 9.6, height: 3 } };
    const r = rig({ at: [702, 0, 300], yaw: 180, boats: [ferry] });
    expect(r.sim.mode).toBe('floating');
    let hit = false;
    r.run(14, {}, 1 / 60, (s) => {
      ferry.pose.z -= 5 / 60;
      hit ||= inside(s.position, ferry);
    });
    expect(hit).toBe(false);
    expect(r.log).toContain('player:dodge');
  });
});

describe('camera on the way down', () => {
  it('keeps the landing ring in the picture, in both views, on a wide screen and on a phone', () => {
    for (const view of ['third', 'first'] as const) {
      for (const aspect of [16 / 9, 390 / 844]) {
        for (const height of [8, 25, 70]) {
          const lens = new PerspectiveCamera(62, aspect, 0.1, 1000), camera = new BirdCamera(lens);
          camera.intro = 0;
          camera.blend = view === 'first' ? 1 : 0;
          const { sim, run, context } = rig({ at: [0, GROUND + height, 900], yaw: 0 });
          run(2);
          let seconds = 0;
          run(15, { brake: 1 }, 1 / 60, (s) => {
            camera.update(1 / 60, s, view, context.world, { yaw: 0, pitch: 0, zoom: 1 }, true, false);
            seconds += 1 / 60;
            // The camera needs a moment to tilt, and at the end the ring is under the feet.
            if (seconds < 0.8 || !s.mark.on || s.landing > 0.2) return;
            const at = s.mark.at.clone().project(lens), name = `${view}, ${aspect.toFixed(1)}, from ${height} m, after ${seconds.toFixed(1)} s`;
            expect(at.z, name).toBeLessThan(1);
            expect(Math.abs(at.x), name).toBeLessThan(0.9);
            expect(Math.abs(at.y), name).toBeLessThan(0.92);
          });
          expect(sim.mode).toBe('perched');
        }
      }
    }
  });
});

describe('camera beside walls', () => {
  /** Where the sitting gull is in the picture (-1 to 1), and where the camera is. */
  const picture = (boxes: Box[], y = GROUND, look = 0): { x: number; y: number; distance: number; down: number; eye: Vector3; gull: Vector3 } => {
    const lens = new PerspectiveCamera(62, 16 / 9, 0.1, 1000);
    const camera = new BirdCamera(lens);
    camera.intro = 0;
    const position = new Vector3(0, y, 0);
    const sim = { position, yaw: 0, pitch: 0, roll: 0, yawRate: 0, mode: 'perched', flight: { airspeed: 0, hover: 0 }, shock: 0, clearance: 0, landing: 0, mark: { on: false, at: new Vector3() } } as unknown as BirdSim;
    const world = new TestWorld(boxes);
    for (let t = 0; t < 4; t += 1 / 60) camera.update(1 / 60, sim, 'third', world, { yaw: look, pitch: 0, zoom: 1 }, true, false);
    const gull = position.clone().setY(y + 0.15);
    const at = gull.clone().project(lens);
    const distance = lens.position.distanceTo(gull);
    return { x: at.x, y: at.y, distance, down: Math.asin((lens.position.y - gull.y) / distance), eye: lens.position.clone(), gull };
  };
  // The gull looks north, so the camera wants to stand to the south, where z is larger.
  const south: Box = { x0: -20, x1: 20, z0: 0.5, z1: 20, top: 40 };
  const west: Box = { x0: -20, x1: -0.5, z0: -20, z1: 20, top: 40 };
  const east: Box = { x0: 0.5, x1: 20, z0: -20, z1: 20, top: 40 };
  it.each([['in the open', []], ['a wall behind', [south]], ['a corner', [south, west]], ['a narrow lane', [south, west, east]]] as [string, Box[]][])('shows the gull: %s', (_, boxes) => {
    const p = picture(boxes);
    expect(Math.abs(p.x)).toBeLessThan(0.7);
    expect(Math.abs(p.y)).toBeLessThan(0.7);
    expect(p.distance).toBeGreaterThan(boxes.length === 3 ? 0.4 : 1);
  });
  it('looks from the side and not from far above when one side is open', () => {
    for (const boxes of [[south], [south, east]]) expect(picture(boxes).down).toBeLessThan(0.75);
  });
  it('leaves the direction to a player who looks around', () => {
    const { eye, gull } = picture([], GROUND, 1.2);
    expect(Math.atan2(gull.x - eye.x, eye.z - gull.z)).toBeCloseTo(1.7, 1);
  });
  it('does not look down from above on a small high place without a wall, such as the top of the Spinnaker Tower', () => {
    for (const r of [0.4, 0.8, 1.5]) {
      const p = picture([{ x0: -r, x1: r, z0: -r, z1: r, top: 170 }], 170);
      expect(p.down).toBeLessThan(0.4);
      expect(p.distance).toBeGreaterThan(1.5);
    }
  });
  // A flat roof has a wall of up to 0.8 m along its edge that is drawn only.
  it.each([0.6, 0.9, 1.2, 1.6])('looks over the wall of a flat roof %s m behind the gull', (edge) => {
    const roof: Box = { x0: -20, x1: 20, z0: -20, z1: edge, top: 20, wall: 0.8 };
    const { eye, gull, distance, y } = picture([roof], 20);
    expect(distance).toBeGreaterThan(0.4);
    expect(Math.abs(y)).toBeLessThan(0.8);
    if (eye.z < edge - 0.25) return;
    // The inner side of the wall is 0.2 m before the edge.
    const s = (edge - 0.2 - gull.z) / (eye.z - gull.z);
    expect(gull.y + (eye.y - gull.y) * s).toBeGreaterThan(20.8);
  });
});
