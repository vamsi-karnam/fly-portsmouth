import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameContext } from '../src/core/contracts';
import { Street } from '../src/life/street';
import { Wildlife } from '../src/life/sim/wildlife';

/** What happens to the gull must have a cause that the player can see. */
describe('causes that the player can see', () => {
  it('the hawk dives from the front, and is in the picture before each push', () => {
    const land = { groundHeight: () => 3, groundType: () => 0, waterLevel: () => -100, surface: () => ({ y: 3, kind: 'ground' }), free: () => false, lamp: () => false };
    for (const [bend, speed] of [[0, 12], [0.5, 12], [0, 7]] as const) {
      const wild = new Wildlife(land as unknown as ConstructorParameters<typeof Wildlife>[0], 1, []);
      const w = { x: 0, y: 14, z: 0, vx: 0, vy: 0, vz: 0, speed, above: 11, sits: false }, s = { daylight: 1, hours: 12, month: 6, windX: 0, windZ: 0, tide: 0, rain: 0 };
      let yaw = 0, seen = 0, hits = 0;
      wild.onStrike = () => {
        hits++;
        expect(seen).toBeGreaterThan(1);
      };
      for (let i = 0; i < 60 * 60; i++) {
        yaw += bend / 60;
        w.vx = Math.sin(yaw) * speed;
        w.vz = -Math.cos(yaw) * speed;
        w.x += w.vx / 60;
        w.z += w.vz / 60;
        wild.update(1 / 60, w, s, 0.1, 5, []);
        // The camera is 2.4 m behind the gull.
        const x = wild.hawk.x - w.x, z = wild.hawk.z - w.z, front = x * Math.sin(yaw) - z * Math.cos(yaw) + 2.4, side = x * Math.cos(yaw) + z * Math.sin(yaw);
        seen = front > 0.5 && Math.abs(side) < front && Math.abs(wild.hawk.y - w.y) < front * 0.6 ? seen + 1 / 60 : 0;
      }
      expect(hits).toBeGreaterThan(1);
    }
  });

  /** One person near a gull that sits at 0, 0. Returns what they said and whether the gull had to leave. */
  function sit(distance: number, stance: 'stand' | 'seat', { walks = true, wall = false } = {}) {
    // Behind the camera, which looks north.
    const p = { x: 0, y: 0, z: distance, yaw: 0, stance, seat: 0.45, brave: 1, patience: 0, busy: false, leaving: false, kind: false, food: null, gaze: 0, act: null, actLeft: 0, arms: '', held: '', look: { body: 'adult', scale: 1, voice: 0 }, react: () => undefined };
    const camera = new PerspectiveCamera(62, 1.7, 0.1, 100);
    camera.position.set(0, 1.4, 2.4);
    camera.updateMatrixWorld();
    let said = Infinity, left = false;
    const player = { mode: 'perched', carrier: null, position: new Vector3(0, 1, 0), launch: () => void (left = true) };
    const ctx = { events: { on: () => () => undefined, emit: () => undefined }, audio: { say: () => ((said = Math.min(said, p.z)), 'Shoo') }, camera, player, env: { daylight: 0 }, quality: { lifeRadius: 100 } } as unknown as GameContext;
    const people = { gull: {}, people: [p], alarm: 0, random: () => 0, around: (_x: number, _z: number, r: number, visit: (o: typeof p, d: number) => void) => p.z < r && visit(p, p.z), faces: () => !wall, chase: () => stance === 'stand' && (moves = true), calm: () => (moves = false) };
    let moves = false;
    const street = new Street(ctx, people as unknown as ConstructorParameters<typeof Street>[1], { targets: [] } as never, {} as never, {} as never);
    for (let i = 0; i < 60 * 14 && !left; i++) {
      street.before(1 / 60);
      if (moves && walks) p.z = Math.max(1, p.z - 2 / 60);
    }
    return { left, said };
  }

  it('a person sends the gull away only from close by, and speaks when the player can see them', () => {
    const near = sit(6, 'stand');
    expect(near.left).toBe(true);
    expect(near.said).toBeLessThan(4.6);
    expect(sit(3, 'seat').left).toBe(true);
    expect(sit(6, 'seat').left).toBe(false);
    expect(sit(6, 'stand', { walks: false }).left).toBe(false);
    expect(sit(3, 'stand', { wall: true }).left).toBe(false);
  });
});
