/** Scripted scenes for the listening file and for the checks. tools/audio/render_tour.py renders them. */
import { Vector3 } from 'three';
import type { Car, Stage } from './audio-stage';

export interface Scene {
  readonly name: string;
  readonly seconds: number;
  /** t is the time inside the scene. */
  run(s: Stage, t: number): void;
}

/** True in the step that contains `at`. */
const once = (t: number, at: number) => t <= at + 1e-6 && t + 0.05 > at + 1e-6;
const ease = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));

function add(s: Stage, kind: string, x: number, z: number, y: number, v: number): Car {
  const car: Car = { id: s.cars.length * 7 + 40, kind, pose: { x, y, z }, v, a: 0 };
  s.cars.push(car);
  return car;
}

let beat = 0;
/** Wing beats at a rate, beats per second. */
function flaps(s: Stage, rate: number, power: number): void {
  if (s.ctx.time >= beat) {
    s.ctx.events.emit('player:flap', { power });
    beat = s.ctx.time + 1 / rate;
  }
}

// Southsea beach between Clarence Pier and the castle, and a street in the city centre that runs north to south.
const BEACH = { x: 700, z: 1420 };
const STREET = { x: 1100, z: -420 };

export const TOWER: Scene = {
  name: 'Tower top: wind, the city below, the gull calls', seconds: 9,
  run(s, t) {
    if (t === 0) {
      s.go(-69, 170.5, 64, 160);
      s.player.mode = 'perched';
      s.player.airspeed = 0;
      s.env.hours = 10.6;
    }
    if (once(t, 4.2)) s.engine.gulls.own('cry', s.engine.mixer!.world, 0.62);
  },
};

export const FLIGHT: Scene = {
  name: 'Take-off, wing beats, glide, dive to the sea front', seconds: 14,
  run(s, t) {
    const p = s.player.position;
    if (t === 0) s.player.mode = 'flying';
    const speed = t < 3 ? ease(2, 13, t / 2) : t < 6 ? 16 : t < 8 ? 17 : t < 12 ? ease(17, 36, (t - 8) / 2.5) : ease(36, 14, (t - 12) / 1.5);
    s.player.airspeed = speed;
    if (t < 3) flaps(s, 3.6, 1);
    else if (t < 6) flaps(s, 2.9, 0.55);
    else if (t > 12.2) flaps(s, 3.2, 0.8);
    const k = t / 14;
    p.set(-69 + (BEACH.x + 69) * k, 170 - 155 * Math.min(1, Math.max(0, (t - 6) / 6)), 64 + (BEACH.z - 64) * k);
    s.turn(150);
  },
};

export const BEACH_SCENE: Scene = {
  name: 'On the shingle beach: waves pull the stones back', seconds: 14,
  run(s, t) {
    if (t === 0) {
      const { coast } = s.engine.sea;
      const k = coast.nearest(BEACH.x, BEACH.z, 600);
      s.go(coast.x[k]! - coast.seaX[k]! * 14, 4.5, coast.z[k]! - coast.seaZ[k]! * 14, (Math.atan2(coast.seaX[k]!, -coast.seaZ[k]!) * 180) / Math.PI);
      s.player.mode = 'perched';
      s.player.airspeed = 0;
      s.env.wind.set(3, 0, -6);
    }
  },
};

export const SNATCH: Scene = {
  name: 'Swoop, chips, a shout, a swallow', seconds: 11,
  run(s, t) {
    const p = s.player.position;
    if (t === 0) s.life.bustle = 0.35, (s.life.stats.people = 12);
    if (t < 1.6) {
      s.player.mode = 'swooping';
      s.player.airspeed = ease(8, 24, t / 1.2);
    } else {
      s.player.mode = 'returning';
      s.player.airspeed = 14;
      if (t < 5) flaps(s, 3.5, 0.9);
      p.y = ease(4.5, 11, (t - 1.6) / 3);
    }
    if (once(t, 1.6)) s.ctx.events.emit('snatch:contact', { target: { kind: 'food' } as never, success: true });
    if (once(t, 2)) s.say('snatched', { x: p.x + 3, y: 2.5, z: p.z - 2 }, 0);
    if (once(t, 5.2)) s.say('wanted', { x: p.x - 6, y: 2.5, z: p.z - 5 }, 1);
    if (once(t, 5.8)) s.ctx.events.emit('snatch:end', { success: true });
    if (once(t, 8.3)) s.say('snatched', { x: p.x + 5, y: 2.5, z: p.z + 4 }, 6);
  },
};

export const STREET_SCENE: Scene = {
  name: 'Busy street: cars, a bus with doors, a horn, people, a crossing', seconds: 20,
  run(s, t) {
    if (t === 0) {
      s.go(STREET.x, 6.5, STREET.z, 90);
      s.player.mode = 'perched';
      s.player.airspeed = 0;
      s.life.bustle = 0.9;
      s.life.stats.people = 40;
      s.env.hours = 12.4;
      add(s, 'hatch', STREET.x + 6, STREET.z + 95, 1, 12);
      add(s, 'bus', STREET.x + 6, STREET.z + 62, 1, 9).a = 0;
      add(s, 'suv', STREET.x + 9.5, STREET.z - 150, 1, -11);
      add(s, 'van', STREET.x + 9.5, STREET.z - 215, 1, -12);
      add(s, 'motorcycle', STREET.x + 9.5, STREET.z - 330, 1, -16);
      add(s, 'escooter', STREET.x + 5, STREET.z + 42, 1, 5);
    }
    const [car, bus, suv, van, bike, scooter] = s.cars as [Car, Car, Car, Car, Car, Car];
    // The bus comes to its stop next to the gull and leaves again.
    const stop = STREET.z + 9;
    const before = bus.v;
    if (t < 11) bus.v = Math.min(9, Math.sqrt(2 * 1.1 * Math.max(0, bus.pose.z - stop)));
    else bus.v = Math.min(9, bus.v + 0.05 * 1);
    bus.a = (bus.v - before) / 0.05;
    for (const c of [car, bus, suv, van, bike, scooter]) c.pose.z -= c.v * 0.05;
    if (once(t, 9.4)) s.engine.play('bus-doors', { x: bus.pose.x, y: 2, z: bus.pose.z });
    if (once(t, 4.4)) s.ctx.events.emit('life:horn', { at: new Vector3(car.pose.x, 1.2, car.pose.z), kind: 'car' });
    if (once(t, 6.2)) s.engine.play('bike-bell', { x: STREET.x + 4, y: 1.5, z: STREET.z + 7 });
    if (once(t, 1.2)) s.say('chat', { x: STREET.x - 3, y: 1.7, z: STREET.z - 2.5 }, 1);
    if (once(t, 7)) s.say('chat', { x: STREET.x - 3.5, y: 1.7, z: STREET.z + 3 }, 2);
    if (once(t, 12.5)) s.engine.play('crossing-beep', { x: STREET.x + 3, y: 2.5, z: STREET.z - 9 });
    if (once(t, 14)) s.say('shoo', { x: STREET.x + 3, y: 1.7, z: STREET.z - 1 }, 3);
    if (once(t, 18)) s.ctx.events.emit('player:squawk', { at: s.player.position });
  },
};

/** The open window of the driver. It moves with the car. */
const DRIVER = { x: 0, y: 0, z: 0 };

export const RIDE: Scene = {
  name: 'A ride on a car roof: the driver is not happy', seconds: 16,
  run(s, t) {
    if (t === 0) {
      s.cars.length = 0;
      add(s, 'hatch', STREET.x + 6, STREET.z + 150, 1, 2);
      add(s, 'lorry', STREET.x + 10, STREET.z - 100, 1, -10);
      s.life.bustle = 0.4;
      s.life.stats.people = 6;
      const own = s.cars[0]!;
      const carrier = { id: own.id, kind: 'car' as const, half: { x: 0.6, z: 0.9 }, roof: (out: Vector3) => (out.set(own.pose.x, 2.4, own.pose.z), { yaw: 0, speed: own.v }) };
      s.player.carrier = carrier;
      s.player.mode = 'riding';
      s.turn(0);
    }
    const [own, lorry] = s.cars as [Car, Car];
    own.a = own.v < 12 ? 1.5 : 0;
    if (t > 10.5) own.a = own.v > 0.05 ? -5 : 0;
    own.pose.z -= own.v * 0.05;
    lorry.pose.z -= lorry.v * 0.05;
    s.player.position.set(own.pose.x, 2.6, own.pose.z);
    s.player.airspeed = own.v;
    Object.assign(DRIVER, { x: own.pose.x + 0.7, y: 1.6, z: own.pose.z - 0.6 });
    const at = DRIVER;
    if (once(t, 3)) s.say('driver', at, 2);
    if (once(t, 6.6)) s.say('driver', at, 2);
    if (once(t, 9.6)) s.ctx.events.emit('life:horn', { at: new Vector3(at.x, 1.2, at.z - 1.5), kind: 'car' });
    if (once(t, 12.2)) {
      s.ctx.events.emit('life:splat', { at: new Vector3(at.x, 1.5, at.z), on: 'vehicle' });
      s.say('splat', at, 2);
    }
  },
};

export const NIGHT: Scene = {
  name: 'Night at the marina: masts in the wind, a far ship, the Guildhall clock', seconds: 17,
  run(s, t) {
    if (t === 0) {
      s.cars.length = 0;
      s.player.carrier = null;
      s.player.mode = 'perched';
      s.player.airspeed = 0;
      s.go(-52, 6, 128, 60);
      s.life.bustle = 0.02;
      s.life.stats.people = 0;
      Object.assign(s.env, { hours: 23.2, daylight: 0, sunElevation: -30, now: new Date('2026-10-20T22:10:00Z') });
      s.env.wind.set(4, 0, -4.5);
    }
    if (once(t, 3)) s.engine.ambience.shipHorn(s.engine.ear);
    if (once(t, 8.5)) s.engine.ambience.strike(1, 23);
  },
};

export const CALLS_SCENE: Scene = {
  name: 'Gull calls: long call, short calls, mew, alarm, long call of another gull', seconds: 17,
  run(s, t) {
    if (t === 0) {
      s.go(-69, 40, 700, 0);
      Object.assign(s.env, { hours: 12, daylight: 1, sunElevation: 50 });
      s.env.wind.set(0.5, 0, 0.5);
      s.env.gust = 1;
    }
    const { gulls, mixer } = s.engine;
    const p = s.player.position;
    if (once(t, 0.4)) gulls.own('cry', mixer!.world, 0.62);
    if (once(t, 4.4)) gulls.own('squawk', mixer!.world, 0.62);
    if (once(t, 5.8)) gulls.own('squawk', mixer!.world, 0.62);
    if (once(t, 7.4)) gulls.own('mew', mixer!.world, 0.62);
    if (once(t, 9.2)) gulls.own('alarm', mixer!.world, 0.62);
    if (once(t, 11)) gulls.wild('cry', mixer!.world, p.x + 40, p.y + 4, p.z - 20, 0.94, { gain: 0.8, full: 14, reach: 420 });
    if (once(t, 15)) gulls.wild('mew', mixer!.world, p.x - 20, p.y, p.z - 14, 1.05, { gain: 0.8, full: 14, reach: 420 });
  },
};

export const TOUR: readonly Scene[] = [TOWER, FLIGHT, BEACH_SCENE, SNATCH, STREET_SCENE, RIDE, NIGHT, CALLS_SCENE];

/** The worst case for the processor: more traffic, weather and people than the city ever has at one place. */
export const STRESS: Scene = {
  name: 'Stress test', seconds: 12,
  run(s, t) {
    if (t === 0) {
      s.go(530, 7, 1150, 200);
      Object.assign(s.env, { rain: 6, wetness: 1, weather: 'thunder', gust: 24, hours: 17.2 });
      s.env.wind.set(9, 0, -11);
      s.life.bustle = 1;
      s.life.stats.people = 60;
      const kinds = ['hatch', 'bus', 'van', 'lorry', 'motorcycle', 'taxi'];
      for (let i = 0; i < 40; i++) add(s, kinds[i % 6]!, 530 + (i % 5) * 6 - 12, 1110 + i * 2.4, 2, i % 2 ? 8 : -8);
    }
    for (const c of s.cars) c.pose.z -= c.v * 0.05;
    const p = s.player.position;
    if (t % 0.5 < 0.04) s.say('shoo', { x: p.x + 3, y: 6, z: p.z }, Math.round(t * 2) % 10);
    if (t % 0.3 < 0.04) s.engine.play('horn-car', { x: p.x + 10 + t, y: 3, z: p.z + 20 });
    if (t % 1 < 0.04) s.engine.squawk();
  },
};

/** Sounds that the tour does not show, one after the other, for measurements. */
export const MORE: Scene = {
  name: 'Rain, thunder, organ, bells, hovercraft, ferry horn', seconds: 66,
  run(s, t) {
    const calm = () => (Object.assign(s.env, { rain: 0, wetness: 0, weather: 'cloudy', gust: 3 }), s.env.wind.set(1, 0, -1));
    if (t === 0) {
      s.player.mode = 'perched';
      s.go(1100, 7, -420, 0);
      calm();
      s.env.hours = 14;
      s.env.rain = 0.6;
    }
    if (once(t, 6)) s.env.rain = 7, (s.env.wetness = 1);
    if (once(t, 12)) s.engine.ambience.roll(0.6);
    if (once(t, 22)) calm(), s.go(530, 6, 1185, 0);
    if (once(t, 28)) s.go(1025, 25, -100, 0), s.engine.ambience.strike(1, 3);
    if (once(t, 38)) s.go(229, 14, 700, 0), (s.env.weekday = 0), (s.env.hours = 9.7);
    if (once(t, 46)) {
      s.env.weekday = 3;
      s.env.hours = 12;
      s.go(700, 6, 1480, 90);
      s.boats.push({ id: 5, kind: 'hovercraft', pose: { x: 760, y: 1, z: 1800 }, v: 18, a: 0 });
    }
    if (t > 46) for (const b of s.boats) b.pose.z -= b.v * 0.05;
    if (once(t, 58)) s.boats.length = 0, s.go(-60, 8, 300, 0);
    if (once(t, 58.5)) s.engine.play('horn-ferry', { x: -200, y: 8, z: 300 });
  },
};
