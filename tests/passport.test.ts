/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeRegion } from '../src/core/city';
import { GROUPS } from '../src/landmarks';
import { beforeDoor, DEEP, PLANTER, STATION } from '../src/landmarks/police-place';
import { CHALLENGES, medalFor, resultText, Run, type Flown } from '../src/ui/challenge-rules';
import { ARRIVE, distance, DIVE, handover, HOME, known, LIES, Look, LOOK, LOST, machineLines, NEAR, PAGE, PASS, PERCH, realDate, RING, START, TOUCH, visible } from '../src/ui/passport-rule';
import { BEATS, THANKS } from '../src/ui/passport-scene';
import { defaultProgress, readSave } from '../src/ui/store';
import { insideRing } from '../src/world/build/polygon';
import { readCity } from './city-file';

const ROOT = resolve(import.meta.dirname, '..');
const CITY = resolve(ROOT, 'city');
const hasCity = existsSync(resolve(CITY, 'manifest.json'));

const flat = () => 0;
const eye = [LIES.x - 5, 1.2, LIES.z] as const;
const at = [LIES.x, 0, LIES.z] as const;

describe('the lost passport: a surprise', () => {
  it('is in no list and in no number before it was found', () => {
    expect(CHALLENGES.map((c) => c.id)).not.toContain(LOST.id);
    expect(known(defaultProgress())).toEqual([]);
    expect(known({ passport: true })).toEqual([LOST]);
  });

  it('is not given away by the words for the player', () => {
    for (const file of ['README.md', 'index.html', 'src/ui/help.ts', 'src/ui/title.ts', 'src/ui/hints.ts']) {
      const words = readFileSync(resolve(ROOT, file), 'utf8').replace(/ui\.passport\.\w+/g, '');
      expect(words, file).not.toMatch(/passport|lost property/i);
    }
  });

  it('stays found in the save, and a deleted or older save hides it again', () => {
    expect(readSave('{"progress":{"passport":true}}').progress.passport).toBe(true);
    for (const text of [null, '{}', '{"progress":{"posters":["fratton"]}}', '{"progress":{"passport":"yes"}}']) expect(readSave(text).progress.passport).toBe(false);
    const medal = readSave('{"progress":{"passport":true,"challenges":{"passport":{"best":151.2,"medal":"gold"}}}}').progress;
    expect(medal.challenges[LOST.id]).toEqual({ best: 151.2, medal: 'gold' });
    expect(known(defaultProgress())).toEqual([]);
  });
});

describe('the lost passport: to find it', () => {
  it('needs a look of half a second without a break', () => {
    const look = new Look();
    for (let t = 0; t < LOOK - 0.15; t += 0.1) look.step(0.1, true);
    expect(look.noticed).toBe(false);
    look.step(0.1, false);
    look.step(0.1, true);
    expect(look.noticed).toBe(false);
    for (let i = 0; i < 4; i++) look.step(0.1, true);
    expect(look.noticed).toBe(true);
  });

  it('knows for a moment what it has just seen, and then forgets', () => {
    const look = new Look();
    expect(look.fresh).toBe(false);
    look.step(0.1, true);
    for (let i = 0; i < 20; i++) look.step(0.1, false);
    expect(look.fresh).toBe(true);
    for (let i = 0; i < 30; i++) look.step(0.1, false);
    expect(look.fresh).toBe(false);
    look.step(0.1, true);
    look.forget();
    expect(look.fresh).toBe(false);
  });

  it('counts only when it is in the picture with nothing before it', () => {
    expect(visible(0.1, -0.3, true, eye, at, flat)).toBe(true);
    expect(visible(0.1, -0.3, false, eye, at, flat)).toBe(false);
    expect(visible(1.2, 0, true, eye, at, flat)).toBe(false);
    expect(visible(0.1, -0.3, true, eye, at, (x) => (x > LIES.x - 4.5 && x < LIES.x - 2 ? 5 : 0))).toBe(false);
  });

  it('has distances in a sensible order', () => {
    expect(TOUCH).toBeLessThan(NEAR);
    expect(NEAR).toBeLessThan(DIVE);
    expect(distance([0, 0, 0], [2, 3, 6])).toBe(7);
    // From the list the gull starts beside it, but must still go to it.
    const start = Math.hypot(START.x - LIES.x, START.z - LIES.z);
    expect(start).toBeGreaterThan(TOUCH + 1);
    expect(start).toBeLessThan(NEAR);
    // It looks at it.
    expect(Math.cos(START.yaw - Math.atan2(LIES.x - START.x, -(LIES.z - START.z)))).toBeGreaterThan(0.95);
  });
});

describe('the lost passport: a jump that the player breaks off', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks again as soon as the gull is there again', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    vi.stubGlobal('document', { createElement: () => ({}) });
    const { Passport } = await import('../src/ui/passport');
    const camera = new PerspectiveCamera(62, 1.6, 0.1, 1000), said: string[] = [];
    const player = { mode: 'flying', position: new Vector3(), hungry: true, lure: null, hop: () => true };
    const world = { surface: () => ({ y: 0, kind: 'ground' }), groundHeight: () => 0 };
    const mine = Object.assign(Object.create(Passport.prototype) as object, {
      state: 'lies', free: true, caught: false, jumping: 0, asked: false, words: '', at: new Vector3(), wait: 0, look: new Look(), lure: {}, parts: { things: { update() {} }, stay: 4 },
      ui: { ctx: { player, camera, world, time: 0, paused: false }, photo: { active: false }, challenges: { active: false, waitsFor: () => false }, panels: {} },
      farewell() {}, pick() {},
      say(this: { words: string }, text: string | null) {
        this.words = text ?? '';
        if (text) said.push(text);
      },
    }) as unknown as { update(dt: number, real: number): void; take(): boolean };
    const at = (away: number, seconds: number) => {
      said.length = 0;
      player.position.set(LIES.x + away, away > 100 ? 40 : 1.5, LIES.z);
      camera.position.set(player.position.x + 3, 2.5, LIES.z);
      camera.lookAt(LIES.x, 0, LIES.z);
      camera.updateMatrixWorld();
      for (let i = 0; i < seconds * 10; i++) mine.update(0.1, 0.1);
      return said.length > 0;
    };
    expect(at(3, 2)).toBe(true);
    expect(mine.take()).toBe(true);
    // The player presses forward: the gull does not land and flies on.
    expect(at(500, 1)).toBe(false);
    expect(at(3, 2)).toBe(true);
    // The same when it only circles beside the door.
    expect(mine.take()).toBe(true);
    expect(at(3, 1)).toBe(false);
    expect(at(3, 5)).toBe(true);
  });
});

describe('the lost passport: the page', () => {
  it('ends on a day that no calendar knows', () => {
    expect(realDate('29 FEB 2020')).toBe(true);
    for (const day of [PAGE.born, PAGE.issued]) expect(realDate(day), day).toBe(true);
    expect(realDate(PAGE.expires)).toBe(false);
  });

  it('is from a state that does not exist, and says that it is no real one', () => {
    // UTO is the example state of the international standard, ICAO 9303.
    expect(PAGE).toMatchObject({ code: 'UTO', nationality: 'UTOPIA', number: '000000000', word: 'SPECIMEN' });
  });

  it('has lines that no machine would take', () => {
    const [a, b] = machineLines();
    for (const line of [a, b]) expect(line).toMatch(/^[A-Z0-9<]{44}$/);
    expect(a).toContain('SPECIMEN');
    // The places of the check digits in the standard: after the number, the two dates, and at the end.
    for (const i of [9, 19, 27, 42, 43]) expect(b[i]).not.toMatch(/\d/);
    expect(b.slice(13, 19)).toBe('991227');
  });
});

describe('the lost passport: the flight', () => {
  const step = (dt: number): Flown => ({ dt, at: [0, 0, 0], from: [0, 0, 0], low: false, riding: false, snacks: 0 });

  it('gives the medals by time', () => {
    const [bronze, silver, gold] = LOST.seconds;
    expect(medalFor(LOST, gold)).toBe('gold');
    expect(medalFor(LOST, gold + 0.1)).toBe('silver');
    expect(medalFor(LOST, silver + 0.1)).toBe('bronze');
    expect(medalFor(LOST, bronze + 0.1)).toBeNull();
    // Measured in the game: straight there without a burst, and with a lot of wandering.
    expect(medalFor(LOST, 145.8)).toBe('gold');
    expect(medalFor(LOST, 187.3)).toBe('silver');
    expect(resultText(LOST, 145.8)).toBe('2:25.8');
  });

  it('ends only with the delivery: somebody waits for it', () => {
    const run = new Run(LOST);
    for (let i = 0; i < 1000; i++) run.step(step(1));
    expect(run.over).toBe(false);
    expect(run.result).toBe(Infinity);
    expect(run.aim).toBeNull();
    run.deliver();
    expect(run.over).toBe(true);
    expect(run.result).toBe(1000);
    expect(run.medal).toBeNull();
    run.step(step(1));
    expect(run.time).toBe(1000);
  });

  it('leads over the whole city to the ring', () => {
    expect(LOST.towards).toEqual([RING.x, RING.z]);
    const way = Math.hypot(RING.x - LIES.x, RING.z - LIES.z);
    expect(way).toBeGreaterThan(3300);
    expect(way).toBeLessThan(3600);
  });

  it('takes it from a gull that lands near the ring', () => {
    const gull = { x: RING.x, z: RING.z, up: 0.2, speed: 0, sits: true };
    expect(handover(gull)).toBe('lands');
    expect(handover({ ...gull, x: RING.x + ARRIVE - 0.1 })).toBe('lands');
    expect(handover({ ...gull, x: RING.x + ARRIVE + 0.1 })).toBeNull();
    // On the roof nobody can reach it.
    expect(handover({ ...gull, up: 9 })).toBeNull();
    // The gull sits here in the scene, and it is inside the reach too.
    expect(handover({ ...gull, x: PERCH.x, z: PERCH.z, up: PERCH.up })).toBe('lands');
  });

  it('takes it from a slow and low pass too', () => {
    const gull = { x: RING.x + PASS.reach - 1, z: RING.z, up: 4, speed: 12, sits: false };
    expect(handover(gull)).toBe('passes');
    expect(handover({ ...gull, speed: PASS.speed + 1 })).toBeNull();
    expect(handover({ ...gull, up: PASS.high + 1 })).toBeNull();
    expect(handover({ ...gull, x: RING.x + PASS.reach + 1 })).toBeNull();
  });
});

describe('the lost passport: the police station', () => {
  it('has the scene in the right order, six to eight seconds long', () => {
    const times = Object.values(BEATS);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(BEATS.end + 1.3).toBeGreaterThanOrEqual(6);
    expect(BEATS.end + 1.7).toBeLessThanOrEqual(8);
  });

  it('has the same words in the bubble and in the voice', () => {
    const voices = readFileSync(resolve(ROOT, 'src/audio/voice-index.json'), 'utf8');
    expect(THANKS).toBe('Good work, Billy!');
    expect(voices).toContain(`"${THANKS}"`);
  });

  it('stands where the model loads, with the ring outside of the porch', () => {
    expect(GROUPS.some((g) => Math.hypot(g.x - STATION.x, g.z - STATION.z) < 2)).toBe(true);
    const out = Math.hypot(RING.x - STATION.x, RING.z - STATION.z);
    expect(out - RING.radius).toBeGreaterThan(DEEP + PLANTER.deep - 0.1);
    const right = beforeDoor(1, 0);
    expect(Math.hypot(right.x - STATION.x, right.z - STATION.z)).toBeCloseTo(1);
  });

  it.skipIf(!hasCity)('has both doors on real walls, and the ground before them is free', () => {
    const regions = readdirSync(CITY).filter((f) => /^region_.*\.fpb$/.test(f)).map((f) => decodeRegion(readCity(resolve(CITY, f))));
    const inside = (x: number, z: number) => regions.some(({ rings: { start, xs, zs }, count }) => {
      for (let b = 0; b < count; b++) {
        const s = start[b]!, e = start[b + 1]!;
        if (Math.hypot(xs[s]! - x, zs[s]! - z) > 200) continue;
        const ring: number[] = [];
        for (let k = s; k < e; k++) ring.push(xs[k]!, zs[k]!);
        if (insideRing(ring, x, z)) return true;
      }
      return false;
    });
    for (const door of [HOME, STATION]) {
      const along = (out: number) => inside(door.x + Math.sin(door.yaw) * out, door.z - Math.cos(door.yaw) * out);
      expect(along(-0.6)).toBe(true);
      expect(along(0.6)).toBe(false);
    }
    for (const p of [LIES, START, RING, PERCH]) expect(inside(p.x, p.z)).toBe(false);
  });
});
