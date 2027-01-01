/** The gull lands on a windsurf board that is under way, and stays on it through waves and turns. */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeControls } from '../src/bird/flight';
import { BirdSim, type SimContext } from '../src/bird/sim';
import { EventBus } from '../src/core/events';
import type { SurfaceHit } from '../src/core/contracts';
import { Boards, TAIL, type Surfer } from '../src/life/shore/boards';
import type { Sea } from '../src/life/shore/seals';
import type { CityQuery } from '../src/world/query';
import { hasHayling, haylingWorld } from './shore-world';

describe.runIf(hasHayling)('a gull on a windsurf board', () => {
  let world: CityQuery;
  let time = 0;
  beforeAll(() => {
    world = haylingWorld();
    world.ready = true;
    world.seaLevel = 0.4;
  }, 60_000);

  function scene(speed: number, back = 26, up = 9, aside = 0, deg = 225) {
    time = 0;
    const a = (deg * Math.PI) / 180, wind = new Vector3(-Math.sin(a) * speed, 0, Math.cos(a) * speed);
    // Waves of half a metre and short chop.
    const wave = (x: number, z: number) => 0.26 * Math.sin(x * 0.21 + z * 0.11 - time * 1.5) + 0.08 * Math.sin(x * 0.9 - z * 0.7 - time * 3.1);
    const sea: Sea = { groundHeight: (x, z) => world.groundHeight(x, z), isWater: (x, z) => world.isWater(x, z), tide: () => world.seaLevel, wave };
    const boards = new Boards(sea, 1);
    const env = { wind, gust: speed * 1.3, daylight: 1, sunElevation: 40, sunDir: new Vector3(0, 1, 0), cloudCover: 0.3, visibilityM: 2e4, weather: 'clear', rain: 0, temperatureC: 17, tide: world.seaLevel, now: new Date(0) };
    const [s] = boards.sailNow(1, env as never) as [Surfer];
    const clock = { day: 1, month: 6, weekday: 1, hours: 12 };
    const events = new EventBus(), log: string[] = [];
    for (const name of ['player:takeoff', 'player:perch', 'player:splash', 'player:bump'] as const) events.on(name, () => log.push(name));
    const step = (dt: number) => {
      time += dt;
      boards.update(dt, env as never, clock, 0);
    };
    for (let t = 0; t < 8; t += 1 / 60) step(1 / 60);
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), at: [number, number, number] = [s.x - sin * back + cos * aside, s.y + up, s.z + cos * back + sin * aside];
    let sim: BirdSim | null = null;
    const hit: SurfaceHit = { y: 0, kind: 'boat' };
    const context = {
      events, city: null, world, env, quality: { touch: false }, options: { at, yaw: (s.yaw * 180) / Math.PI, debug: false },
      life: {
        targets: () => [], stats: { people: 0, vehicles: 0, boats: 0 }, bustle: 0, wanted: 0,
        surfaces: {
          surfaceAt(x: number, z: number, maxY: number) {
            const b = boards.at(x, z, maxY, sim?.mode !== 'riding' && sim?.mode !== 'perched');
            if (!b) return null;
            hit.y = boards.deckY;
            hit.carrier = b;
            return hit;
          },
        },
      },
    } as unknown as SimContext;
    sim = new BirdSim(context);
    sim.update(0, makeControls());
    const run = (seconds: number, controls: object, each?: () => boolean | void, dt = 1 / 60) => {
      const c = { ...makeControls(), ...controls };
      for (let t = 0; t < seconds; t += dt) {
        step(dt);
        sim!.update(dt, c);
        boards.rider = sim!.mode === 'riding' && sim!.carrier === s ? s : null;
        boards.visitor = sim!.mode === 'flying' ? sim!.position : null;
        if (each?.() === true) return;
      }
    };
    return { boards, s, sim, run, log };
  }

  /** A player who steers at the board, goes down behind it and brakes when it is near. */
  const pilot = ({ s, sim, run }: ReturnType<typeof scene>, near = 11, seconds = 25): number => {
    const c = { brake: 0, climb: 0, turn: 0 };
    let t = 0;
    for (; t < seconds && sim.mode !== 'riding'; t += 1 / 20) {
      const dx = s.x - sim.position.x, dz = s.z - sim.position.z, d = Math.hypot(dx, dz), off = Math.atan2(dx, -dz) - sim.yaw;
      c.turn = Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.5));
      c.brake = d < near && Math.cos(off) > 0.6 ? 0.8 : 0;
      c.climb = sim.position.y - s.y > Math.max(6.5, 2 + d * 0.22) ? -0.6 : 0;
      run(1 / 20, c, () => sim.mode === 'riding');
    }
    return t;
  };
  it.each([[5, 24, 8, 0], [7.5, 26, 9, 0], [7.5, 40, 14, 6], [10, 30, 10, 0], [10, 45, 12, -8], [12, 35, 9, 3]])('lands on it from behind: wind %f m/s, %d m behind, %d m up, %f m beside', (wind, back, up, aside) => {
    for (const near of [8, 11, 14]) {
      const all = scene(wind, back, up, aside), t = pilot(all, near);
      expect(all.sim.mode, `brake at ${near} m: ${all.log.join()} after ${t} s`).toBe('riding');
      expect(all.sim.carrier).toBe(all.s);
    }
  });

  it('is a fair target: nearly every good approach ends on the board', () => {
    let on = 0, all = 0;
    const missed: string[] = [];
    for (const wind of [5, 7.5, 9, 10, 12]) for (const back of [22, 26, 32, 40]) for (const up of [7, 10]) for (const near of [8, 12]) {
      const one = scene(wind, back, up, (back % 7) - 3);
      pilot(one, near);
      all++;
      if (one.sim.mode === 'riding') on++;
      else missed.push(`${wind}/${back}/${up}/${near}`);
    }
    expect(on / all, missed.join(' ')).toBeGreaterThan(0.93);
  });

  it('stays there for eight minutes, through every gybe, with dry feet', () => {
    const all = scene(8), { s, sim, run, log, boards } = all;
    let gybes = 0;
    boards.onGybe = () => gybes++;
    pilot(all);
    expect(sim.mode).toBe('riding');
    run(2, {});
    log.length = 0;
    const phases = new Set<string>();
    let metres = 0, worst = 0;
    run(480, {}, () => {
      phases.add(s.phase);
      metres += s.speed / 60;
      const dx = sim.position.x - s.x, dz = sim.position.z - s.z, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      const side = dx * cos + dz * sin, along = -dx * sin + dz * cos, deck = s.y + TAIL.up - Math.sin(s.pitch) * along - Math.sin(s.roll) * side;
      worst = Math.max(worst, Math.abs(sim.position.y - 0.172 - deck));
      expect(sim.mode).toBe('riding');
      expect(Math.abs(side)).toBeLessThan(TAIL.x);
      expect(Math.abs(along - TAIL.back)).toBeLessThan(TAIL.z);
    });
    expect(worst, 'feet on the deck').toBeLessThan(0.06);
    expect(log).toEqual([]);
    expect(gybes).toBeGreaterThan(2);
    expect(metres).toBeGreaterThan(2000);
    // Nobody falls in with a guest on board.
    expect([...phases].sort()).toEqual(['gybe', 'sail']);
  });
  it('flies off when the player wants it, and the board waits for a guest at the end', () => {
    const all = scene(8), { s, sim, run } = all;
    pilot(all);
    s.phase = 'landed';
    s.t = 0;
    run(60, {});
    expect(sim.mode).toBe('riding');
    expect(s.shown).toBe(1);
    run(1.5, { forward: 1, climb: 1, go: true });
    expect(sim.mode).toBe('flying');
  });
  it('keeps the gull on a slow computer', () => {
    const all = scene(10), { sim, run, s } = all;
    pilot(all);
    run(60, {}, undefined, 1 / 12);
    expect(sim.mode).toBe('riding');
    expect(Math.hypot(sim.position.x - s.x, sim.position.z - s.z)).toBeLessThan(1.4);
  });
});
