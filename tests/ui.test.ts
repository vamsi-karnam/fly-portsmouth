import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { areaAt } from '../src/ui/areas';
import { beats, CHALLENGES, headings, lapText, medalFor, resultText, Run, through, type Challenge, type Flown, type Spot } from '../src/ui/challenge-rules';
import type { SnatchTarget } from '../src/core/contracts';
import { nextIn } from '../src/ui/focus-move';
import { FoodFinder } from '../src/ui/food-finder';
import { landRings, settle, SHEET, scaleRange, toScreen, toWorld, zoomAt, type View } from '../src/ui/map-data';
import { bestFirst, matchRank } from '../src/ui/map-search';
import { clockText, distanceText, isPhone, visitDate } from '../src/ui/numbers';
import { IDEAS, lightNow } from '../src/ui/photo-ideas';
import { applyLook, cssOf, LENS, lensAt, lensShare, LOOKS, pictureOn, sheetIn } from '../src/ui/photo-look';
import { clue, districtOf } from '../src/ui/clues';
import { betterEye, cropAround, fits, goodEye, inFrame, lineFree, Look, LOOK_SECONDS, shows, staySeconds, WANTED_SECONDS, type Sight } from '../src/ui/postcard-rule';
import { COMBO_MAX, COMBO_SECONDS, Score, wordsFor } from '../src/ui/score';
import { isFree, moveOut, type Rect } from '../src/ui/screen-room';
import { defaultProgress, defaultSettings, readSave, SAVE_VERSION } from '../src/ui/store';
import { sunTimes } from '../src/ui/sun-times';

describe('sunrise and sunset', () => {
  // Known values for the shortest and the longest day on this part of the coast. A few minutes of difference are fine.
  const near = (hours: number, clock: string, minutes = 5) => {
    const [h, m] = clock.split(':').map(Number);
    expect(Math.abs(hours - (h! + m! / 60)) * 60, `${clockText(hours)} instead of ${clock}`).toBeLessThan(minutes);
  };

  it('knows the shortest day, in winter time', () => {
    const t = sunTimes(Date.UTC(2026, 11, 21, 12));
    near(t.sunrise, '08:05');
    near(t.sunset, '16:00');
  });
  it('knows the longest day, in summer time', () => {
    const t = sunTimes(Date.UTC(2026, 5, 21, 12));
    near(t.sunrise, '04:53');
    near(t.sunset, '21:22');
  });
  it('gives the same day for every moment of it, with twilight around the day', () => {
    const early = sunTimes(Date.UTC(2026, 3, 10, 1));
    const late = sunTimes(Date.UTC(2026, 3, 10, 21));
    expect(early.sunrise).toBeCloseTo(late.sunrise, 2);
    expect(early.dawn).toBeLessThan(early.sunrise);
    expect(early.sunrise).toBeLessThan(early.noon);
    expect(early.noon).toBeLessThan(early.sunset);
    expect(early.sunset).toBeLessThan(early.dusk);
  });
});

describe('texts for numbers', () => {
  it('shows the clock like a clock', () => {
    expect(clockText(0)).toBe('00:00');
    expect(clockText(13.5)).toBe('13:30');
    expect(clockText(23.9999)).toBe('23:59');
    expect(clockText(24)).toBe('00:00');
    expect(clockText(-1)).toBe('23:00');
  });
  it('changes from metres to kilometres', () => {
    expect(distanceText(43)).toBe('40 m');
    expect(distanceText(2)).toBe('10 m');
    expect(distanceText(994)).toBe('990 m');
    expect(distanceText(996)).toBe('1.0 km');
  });
  it('knows a phone, for the message about landscape mode', () => {
    expect(isPhone(true, 5, 390, 844)).toBe(true);
    expect(isPhone(true, 5, 844, 390)).toBe(true);
    expect(isPhone(true, 5, 440, 956)).toBe(true);
    // Tablet, computer with a small window or a touch screen.
    expect(isPhone(true, 5, 820, 1180)).toBe(false);
    expect(isPhone(false, 0, 1280, 720)).toBe(false);
    expect(isPhone(false, 10, 480, 800)).toBe(false);
  });
});

describe('date of a visit', () => {
  it('is the day in Portsmouth, in winter and in summer time', () => {
    expect(visitDate(null, Date.UTC(2026, 11, 30, 23, 30))).toBe('2026-12-30');
    expect(visitDate(null, Date.UTC(2026, 6, 1, 23, 30))).toBe('2026-07-02');
    expect(visitDate(null, Date.UTC(2027, 0, 1, 0, 5))).toBe('2027-01-01');
  });
  it('takes the date of the test option', () => {
    expect(visitDate('2026-07-01T14:00', Date.UTC(2026, 11, 30))).toBe('2026-07-01');
  });
});

describe('room for the arrow', () => {
  const screen: Rect = { l: 6, t: 6, r: 1274, b: 714 };
  const card: Rect = { l: 780, t: 400, r: 1262, b: 706 };
  const box = (x: number, y: number, half = 60): Rect => ({ l: x - half, t: y - 20, r: x + half, b: y + 50 });
  const moved = (b: Rect, by: { dx: number; dy: number }): Rect => ({ l: b.l + by.dx, t: b.t + by.dy, r: b.r + by.dx, b: b.b + by.dy });

  it('stays where it is when nothing is in the way', () => {
    expect(moveOut(box(400, 300), [card], screen)).toEqual({ dx: 0, dy: 0 });
  });
  it('leaves a postcard by the shortest way and stays on the screen', () => {
    for (const [x, y] of [[1200, 600], [1200, 420], [800, 650], [1000, 700], [1270, 710]] as const) {
      const by = moveOut(box(x, y), [card], screen)!;
      const now = moved(box(x, y), by);
      expect(isFree(now, [card]), `${x}, ${y}`).toBe(true);
      expect(now.l).toBeGreaterThanOrEqual(screen.l - 0.01);
      expect(now.r).toBeLessThanOrEqual(screen.r + 0.01);
      expect(now.b).toBeLessThanOrEqual(screen.b + 0.01);
    }
    expect(moveOut(box(1200, 420), [card], screen)!.dy).toBeLessThan(0);
    expect(moveOut(box(800, 650), [card], screen)!.dx).toBeLessThan(0);
  });
  it('does not go from one box into the next, and knows when there is no room', () => {
    const above: Rect = { l: 700, t: 300, r: 1262, b: 395 };
    const by = moveOut(box(1000, 440), [card, above], screen)!;
    expect(isFree(moved(box(1000, 440), by), [card, above])).toBe(true);
    expect(moveOut(box(400, 300), [{ l: 0, t: 0, r: 2000, b: 2000 }], screen)).toBeNull();
  });
});

describe('focus that follows the arrows', () => {
  const box = (l: number, t: number, w = 100, h = 40): Rect => ({ l, t, r: l + w, b: t + h });
  //  0 1
  //  2 3
  //  4        a wide one below
  const boxes = [box(0, 0), box(120, 0), box(0, 60), box(120, 60), box(0, 120, 220)];
  const go = (from: number, way: Parameters<typeof nextIn>[2]) => nextIn(boxes, boxes[from]!, way);

  it('goes to the neighbour in every direction', () => {
    expect([go(0, 'right'), go(0, 'down'), go(3, 'left'), go(3, 'up')]).toEqual([1, 2, 2, 1]);
  });
  it('stays at the edges and does not fall into the next row', () => {
    expect([go(0, 'up'), go(0, 'left'), go(1, 'right'), go(4, 'down'), go(4, 'right')]).toEqual([-1, -1, -1, -1, -1]);
  });
  it('keeps its column on the way down, also into a wide box', () => {
    expect([go(1, 'down'), go(3, 'down'), go(2, 'down')]).toEqual([3, 4, 4]);
  });
  it('reaches every box from every other box', () => {
    const seen = new Set([0]);
    for (const i of seen) for (const way of ['up', 'down', 'left', 'right'] as const) if (go(i, way) >= 0) seen.add(go(i, way));
    expect(seen.size).toBe(boxes.length);
  });
});

describe('search of the map', () => {
  it('knows how well a name fits', () => {
    expect(matchRank('albert road', 'Albert Road')).toBe(0);
    expect(matchRank('vulcan building', 'The Vulcan Building')).toBe(0);
    expect(matchRank('alb', 'Albert Road')).toBe(1);
    expect(matchRank('road', 'Albert Road')).toBe(2);
    expect(matchRank('bert', 'Albert Road')).toBe(3);
    expect(matchRank('porters', 'Victory Gate and Porter’s Lodge')).toBe(2);
    expect(matchRank('xyz', 'Albert Road')).toBeNull();
  });
  it('puts the best match first, and of equally good ones the nearest', () => {
    const list = [
      { name: 'Victoria Road South', x: 900, z: 0 }, { name: 'Queen Victoria Statue', x: 10, z: 0 }, { name: 'Victoria Avenue', x: 100, z: 0 },
      { name: 'High Street', x: 9000, z: 0 }, { name: 'Victoria', x: 5000, z: 0 },
    ];
    expect(bestFirst('victoria', list, 0, 0).map((p) => p.name)).toEqual(['Victoria', 'Victoria Avenue', 'Victoria Road South', 'Queen Victoria Statue']);
  });
  it('finds each landmark by its name', () => {
    for (const l of CATALOGUE) expect(bestFirst(l.name, CATALOGUE, 0, 0)[0], l.name).toBe(l);
  });
});

describe('arrow to the next snack', () => {
  const snack = (id: number, x: number): SnatchTarget & { x: number } => ({ id, x, kind: 'food', label: 'chips', position(out) { out.set(this.x, 1, 0); return true; }, grab: () => true, carryMesh: () => null });
  const gull = new Vector3(0, 20, 0);

  it('takes the nearest one and does not jump for a small difference', () => {
    const f = new FoodFinder();
    const a = snack(1, 50), b = snack(2, 60);
    expect(f.update(0.25, gull, [b, a], false)).toBe(a);
    b.x = 45;
    expect(f.update(0.25, gull, [b, a], false)).toBe(a);
    b.x = 20;
    expect(f.update(0.25, gull, [b, a], false)).toBe(b);
    expect(f.update(0.25, gull, [a], false)).toBe(a);
    expect(f.update(0.25, gull, [], false)).toBeNull();
  });
  it('gives up on a snack that never gets a crosshair', () => {
    const f = new FoodFinder();
    const inside = snack(1, 8), far = snack(2, 200);
    let t = 0;
    while (f.update(0.25, gull, [inside, far], false) === inside && t < 60) t += 0.25;
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(9);
    expect(f.target).toBe(far);
    for (let i = 0; i < 40; i++) expect(f.update(0.25, gull, [inside, far], false)).toBe(far);
    for (let i = 0; i < 100; i++) f.update(0.25, gull, [inside, far], true);
    expect(f.target).toBe(inside);
  });
});

describe('map', () => {
  const view = (): View => ({ x: 0, z: 0, k: 0.5, w: 1000, h: 600 });

  it('goes from the world to the screen and back', () => {
    const v = view();
    expect(toScreen(v, 0, 0)).toEqual([500, 300]);
    expect(toScreen(v, 100, -100)).toEqual([550, 250]);
    const [x, z] = toWorld(v, ...toScreen(v, 1234, -987));
    expect(x).toBeCloseTo(1234);
    expect(z).toBeCloseTo(-987);
  });
  it('keeps the place under the pointer while it zooms', () => {
    const v = view();
    const before = toWorld(v, 720, 110);
    zoomAt(v, 1.7, 720, 110);
    const after = toWorld(v, 720, 110);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
  });
  it('stays on the sheet and in its range of scales', () => {
    const v = settle({ ...view(), x: 99_999, z: -99_999, k: 50 });
    expect(v).toMatchObject({ x: SHEET.x1, z: SHEET.z0, k: 3 });
    v.k = 0.00001;
    expect(settle(v).k).toBe(scaleRange(v.w, v.h)[0]);
  });
  it('closes an island and joins a coast that comes in pieces', () => {
    // Land on the left: an island runs against the clock on a map with north at the top.
    const island = [[0, 0], [0, 100], [100, 100], [100, 0], [0, 0]];
    const lines = [island.slice(0, 3), island.slice(2)];
    const start = [0], xs: number[] = [], zs: number[] = [];
    for (const l of lines) {
      for (const [x, z] of l) xs.push(x!), zs.push(z!);
      start.push(xs.length);
    }
    const rings = landRings({ start, xs, zs }, -500, 500);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.length).toBeGreaterThanOrEqual(8);
  });
});

describe('names of the districts', () => {
  it('knows some well-known places', () => {
    const of = (id: string) => CATALOGUE.find((l) => l.id === id)!;
    expect(areaAt(of('portsmouth-cathedral').x, of('portsmouth-cathedral').z, false)).toBe('Old Portsmouth');
    expect(areaAt(of('spinnaker-tower').x, of('spinnaker-tower').z, false)).toBe('Gunwharf Quays');
    expect(areaAt(of('kings-theatre').x, of('kings-theatre').z, false)).toBe('Southsea');
    expect(areaAt(600, 2500, true)).toBe('The Solent');
    expect(areaAt(-700, -900, true)).toBe('Portsmouth Harbour');
  });
});

describe('postcards', () => {
  const sight = (more: Partial<Sight> = {}): Sight => ({ id: 'a', distance: 100, radius: 200, sx: 0, sy: 0, ahead: true, clear: () => true, picture: () => true, ...more });

  it('counts only what is near, in front and in the picture', () => {
    expect(inFrame(sight())).toBe(true);
    expect(inFrame(sight({ distance: 201 }))).toBe(false);
    expect(inFrame(sight({ ahead: false }))).toBe(false);
    expect(inFrame(sight({ sx: -0.95 }))).toBe(false);
    expect(inFrame(sight({ sy: 0.95 }))).toBe(false);
  });
  it('needs a clear view for the full time', () => {
    const look = new Look();
    const steps = Math.ceil(LOOK_SECONDS / 0.25);
    for (let i = 1; i < steps; i++) expect(look.step(0.25, [sight()])).toBeNull();
    expect(look.step(0.25, [sight()])).toBe('a');
    for (let i = 0; i < 20; i++) expect(look.step(0.25, [sight({ clear: () => false })])).toBeNull();
  });
  it('needs only a short look at the place where the arrow leads', () => {
    const look = new Look();
    for (let i = 1; i < WANTED_SECONDS / 0.25; i++) expect(look.step(0.25, [sight()], WANTED_SECONDS)).toBeNull();
    expect(look.step(0.25, [sight()], WANTED_SECONDS)).toBe('a');
  });
  it('counts the place at the end of the arrow when the gull is right at it, also below the edge of the picture', () => {
    const below = sight({ distance: 20, sy: -1.6 }), look = new Look();
    let found: string | null = null;
    for (let i = 0; i < 40; i++) found ??= look.step(0.25, [below], WANTED_SECONDS);
    expect(found).toBeNull();
    for (let i = 0; i < WANTED_SECONDS / 0.25; i++) found = look.step(0.25, [below], WANTED_SECONDS, true);
    expect(found).toBe('a');
    // A wall is still a wall.
    for (let i = 0; i < 20; i++) expect(look.step(0.25, [{ ...below, clear: () => false }], WANTED_SECONDS, true)).toBeNull();
  });
  it('forgives a short moment without a view', () => {
    const look = new Look();
    for (let i = 0; i < 5; i++) look.step(0.25, [sight()]);
    look.step(0.25, []);
    look.step(0.25, [sight()]);
    expect(look.step(0.25, [sight()])).toBe('a');
  });
  it('takes the place in the middle first', () => {
    const look = new Look();
    let found: string | null = null;
    for (let i = 0; i < 6; i++) found = look.step(0.25, [sight({ id: 'side', sx: 0.6 }), sight({ id: 'middle', sx: 0.1 })]);
    expect(found).toBe('middle');
  });
  it('does not check the view of a place that is out of the picture', () => {
    const clear = vi.fn(() => true);
    new Look().step(0.25, [sight({ sx: 1, clear })]);
    expect(clear).not.toHaveBeenCalled();
  });
  it('looks for a good picture only when the time is over', () => {
    const look = new Look();
    const picture = vi.fn(() => false);
    const steps = Math.ceil(LOOK_SECONDS / 0.25);
    for (let i = 1; i < steps; i++) look.step(0.25, [sight({ picture })]);
    expect(picture).not.toHaveBeenCalled();
    expect(look.step(0.25, [sight({ picture })])).toBeNull();
    // A free view a moment later counts at once.
    expect(look.step(0.25, [sight()])).toBe('a');
  });
  it('does not take the picture of a wall', () => {
    // A quay wall of 8 m, 20 m in front of the gull. The building behind it is 20 m high and 120 m away.
    const wall = (top: number) => (_x: number, z: number) => (z < -18 && z > -22 ? top : z < -110 ? 20 : 2);
    const picture = { middle: [0, 13, -120] as const, metres: 40, low: 2 };
    expect(lineFree([0, 7.5, 0], [0, 16, -120], wall(8))).toBe(true);
    expect(shows(picture, [0, 7.5, 0], wall(2))).toBe(true);
    expect(shows(picture, [0, 7.5, 0], wall(9))).toBe(false);
    expect(shows(picture, [0, 13.5, 0], wall(9))).toBe(true);
  });
  it('steps back, or to the side, when the eye of the gull is a bad place for the picture', () => {
    const p = { middle: [0, 5, 0] as const, metres: 20, low: 2 };
    const open = () => 2, none = () => false;
    const eye = [0, 10, 60] as const;
    expect(goodEye(p, eye, none)).toBe(true);
    // Too near, right above, and behind a tree.
    expect(goodEye(p, [0, 6, 15], none)).toBe(false);
    expect(goodEye(p, [0, 45, 10], none)).toBe(false);
    const leaves = (a: readonly number[]) => a[2]! > 25 && Math.abs(a[0]!) < 8;
    expect(goodEye(p, eye, leaves)).toBe(false);
    // With free air behind the gull the camera goes straight back.
    const back = betterEye(p, [0, 6, 15], open, none)!;
    expect(back[0]).toBeCloseTo(0, 6);
    expect(Math.hypot(back[0], back[1] - 5, back[2])).toBeCloseTo(34, 6);
    // With a tree there it goes to the side, as little as possible.
    const side = betterEye(p, eye, open, leaves)!;
    expect(leaves(side)).toBe(false);
    expect(Math.atan2(Math.abs(side[0]), side[2])).toBeLessThan(0.75);
    // Never inside a house or below its roof.
    expect(betterEye(p, eye, open, none, () => 60)).toBeNull();
    expect(betterEye(p, eye, open, () => true)).toBeNull();
  });
  it('stays long enough to read each fact, and at least 8 seconds', () => {
    expect(staySeconds('Short.')).toBe(8);
    for (const l of CATALOGUE) expect(l.text.length / staySeconds(l.text), l.id).toBeLessThanOrEqual(15.001);
  });
  it('shows each fact completely', () => {
    for (const l of CATALOGUE) expect(l.text, l.id).toMatch(/[.!?]$/);
    const css = readFileSync(new URL('../src/ui/ui.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/line-clamp|text-overflow/);
    const rules = [...css.matchAll(/([^{}]*\.(?:postcard-text|postcard-back|postcard|new-card)\b[^{}]*)\{([^{}]*)\}/g)].filter(([, names]) => !/front|img|svg/.test(names!));
    expect(rules.length).toBeGreaterThan(8);
    for (const [, names, body] of rules) expect(body, names).not.toMatch(/overflow|max-height/);
  });
  it('text can be copied but never shows a caret; only the search field has one', () => {
    const css = readFileSync(new URL('../src/ui/ui.css', import.meta.url), 'utf8');
    expect(css).toMatch(/^html \{[^}]*caret-color: transparent; cursor: default;/m);
    expect(css).toMatch(/\.panel \{[^}]*[^-]user-select: text;/);
    expect([...css.matchAll(/^([^{\n]*)\{[^}]*caret-color: (?!transparent)/gm)].map((m) => m[1]!.trim())).toEqual(['.ui .map-search']);
  });
  it('cuts a picture of 3 to 2 that stays inside', () => {
    for (const [w, h, x, y, size] of [[1920, 1080, 0, 0, 500], [390, 844, 380, 800, 900], [3440, 1440, 3400, 700, 1440]] as const) {
      const c = cropAround(w, h, x, y, size);
      expect(c.w / c.h).toBeCloseTo(1.5);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(w + 1e-6);
      expect(c.y + c.h).toBeLessThanOrEqual(h + 1e-6);
    }
  });
  it('knows when a landmark is too near the edge or too large for the cut', () => {
    const cut = (w: number, h: number, x: number, y: number, size: number): boolean => fits(cropAround(w, h, x, y, size), x, y, size);
    expect(cut(1920, 1080, 960, 540, 500)).toBe(true);
    expect(cut(1920, 1080, 1000, 500, 900)).toBe(true);
    expect(cut(1920, 1080, 1880, 540, 700)).toBe(false);
    expect(cut(390, 844, 60, 420, 200)).toBe(false);
    expect(cut(390, 844, 195, 420, 800)).toBe(false);
  });
});

describe('places that wait in the album', () => {
  it('have a district, and a clue that does not give the name away', () => {
    for (const l of CATALOGUE) {
      expect(districtOf(l), l.name).toMatch(/^[A-Z]/);
      // Gunwharf Quays is a place and a district with one name.
      if (districtOf(l) !== l.name) expect(clue(l), l.name).not.toContain(l.name);
      expect(clue(l), l.name).toMatch(/ (near|far out in) /);
    }
  });
  it('make a short list: far fewer districts than places', () => {
    expect(new Set(CATALOGUE.map(districtOf)).size).toBeLessThan(CATALOGUE.length / 2);
  });
});

describe('score', () => {
  it('multiplies deeds that follow each other quickly', () => {
    const s = new Score();
    expect([s.add(50), s.add(50), s.add(50)]).toEqual([50, 100, 150]);
    expect(s.total).toBe(300);
    s.tick(COMBO_SECONDS - 0.1);
    expect(s.multiplier).toBe(3);
    s.tick(0.2);
    expect(s.multiplier).toBe(1);
    expect(s.add(50)).toBe(50);
  });
  it('stops at the highest multiplier', () => {
    const s = new Score();
    for (let i = 0; i < 20; i++) s.add(1);
    expect(s.multiplier).toBe(COMBO_MAX);
    expect(s.add(10)).toBe(10 * COMBO_MAX);
  });
  it('does not say the same words twice in a row', () => {
    expect(wordsFor('food', 0)).not.toBe(wordsFor('food', 1));
  });
});

describe('saved game', () => {
  it('starts with the normal values when nothing or nonsense is stored', () => {
    for (const text of [null, '', '{', 'null', '[]', '"x"', '{"settings":7,"progress":[1]}']) {
      const save = readSave(text);
      expect(save).toEqual({ v: SAVE_VERSION, settings: defaultSettings(), progress: defaultProgress() });
    }
  });
  it('keeps good values beside bad ones', () => {
    const save = readSave(JSON.stringify({
      v: 1,
      settings: { quality: 'ultra', volume: 7, muted: 'yes', invert: false, distance: null },
      progress: { postcards: { a: '2026-12-30', b: 'yesterday', c: 5 }, challenges: { piers: { best: 81.2, medal: 'gold' }, x: { best: 'fast' }, y: { best: 9, medal: 'wood' } }, bestScore: -4, hints: ['fly', 3, 'fly'] },
    }));
    expect(save.settings).toEqual({ ...defaultSettings(), volume: 1, invert: false });
    expect(save.progress.postcards).toEqual({ a: '2026-12-30' });
    expect(save.progress.challenges).toEqual({ piers: { best: 81.2, medal: 'gold' }, y: { best: 9, medal: null } });
    expect(save.progress.bestScore).toBe(0);
    expect(save.progress.hints).toEqual(['fly']);
  });
  it('reads an older save without the photo ideas and a newer one with unknown fields', () => {
    const { photos: _, ...old } = defaultProgress();
    expect(readSave(JSON.stringify({ v: 1, progress: { ...old, bestScore: 900 } })).progress).toEqual({ ...defaultProgress(), bestScore: 900 });
    const next = readSave(JSON.stringify({ v: 9, settings: { theme: 'pink' }, progress: { photos: ['tower-sunset'] } }));
    expect(next.settings).toEqual(defaultSettings());
    expect(next.progress.photos).toEqual(['tower-sunset']);
  });
  it('comes back the same after it was written', () => {
    const save = readSave(JSON.stringify({ progress: { postcards: { a: '2026-01-02' }, bestCombo: 4 } }));
    expect(readSave(JSON.stringify(save))).toEqual(save);
  });
});

describe('challenges', () => {
  const by = (id: string) => CHALLENGES.find((c) => c.id === id)!;
  const still: Flown = { dt: 0.1, at: [0, 0, 0], from: [0, 0, 0], low: false, riding: false, snacks: 0 };
  /** Flies straight from ring to ring. */
  const race = (c: Challenge, speed: number): Run => {
    const run = new Run(c);
    if (c.kind !== 'rings') throw new Error('No rings');
    let p: [number, number, number] = [c.start[0], c.start[2], c.start[1]];
    // A little beyond each middle, as a real bird does.
    for (const r of c.rings) {
      const to = [r[0], r[2], r[1]] as const;
      const length = Math.hypot(to[0] - p[0], to[1] - p[1], to[2] - p[2]);
      const steps = Math.ceil(length / (speed * 0.1));
      const from = p;
      for (let i = 1; i <= steps + 1 && !run.over; i++) {
        const s = i / steps;
        const at: [number, number, number] = [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s, from[2] + (to[2] - from[2]) * s];
        run.step({ ...still, dt: length / speed / steps, from: p, at });
        p = at;
      }
    }
    return run;
  };

  it('has a name, a text and fair medals for each', () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(6);
    for (const c of CHALLENGES) {
      const [bronze, silver, gold] = c.seconds;
      expect(beats(c, silver, bronze), c.id).toBe(true);
      expect(beats(c, gold, silver), c.id).toBe(true);
      expect(medalFor(c, gold)).toBe('gold');
      expect(medalFor(c, silver)).toBe('silver');
      expect(medalFor(c, bronze)).toBe('bronze');
      expect(`${c.name} ${c.text}`).not.toMatch(/—|undefined/);
    }
  });
  it('gives no medal for a result that is too slow or too short', () => {
    expect(medalFor(by('piers'), by('piers').seconds[0] + 0.1)).toBeNull();
    expect(medalFor(by('skim'), 9.9)).toBeNull();
    expect(medalFor(by('chips'), Infinity)).toBeNull();
  });

  it('knows when the way goes through a ring', () => {
    const ring: Spot = [0, 0, 20, 9];
    expect(through(ring, 0, [0, 20, 3], [0, 20, -3])).toBe(true);
    expect(through(ring, 0, [0, 20, -3], [0, 20, 3])).toBe(true);
    expect(through(ring, 0, [0, 20, 3], [0, 20, 1])).toBe(false);
    expect(through(ring, 0, [12, 20, 3], [12, 20, -3])).toBe(false);
    expect(through(ring, 0, [0, 31, 3], [0, 31, -3])).toBe(false);
    // Turned to the east, the same way only passes along the ring.
    expect(through(ring, Math.PI / 2, [1, 20, 3], [1, 20, -3])).toBe(false);
  });
  it('turns the rings towards the way', () => {
    const [a, b, c] = headings([[0, 0, 0, 9], [0, -100, 0, 9], [100, -100, 0, 9]]);
    expect(a).toBeCloseTo(0);
    expect(b).toBeCloseTo(Math.PI / 4);
    expect(c).toBeCloseTo(Math.PI / 2);
  });

  for (const c of CHALLENGES.filter((x) => x.kind === 'rings')) {
    it(`can be flown: ${c.name}`, () => {
      const quick = race(c, 38);
      expect(quick.count).toBe(quick.need);
      expect(quick.medal).toBe('gold');
      const slow = race(c, 16);
      expect(slow.over).toBe(true);
      expect(slow.medal).not.toBe('gold');
    });
  }

  it('counts snacks and stops the clock at the last one', () => {
    const run = new Run(by('chips'));
    for (let i = 0; i < 4; i++) expect(run.step({ ...still, dt: 10, snacks: 1 })).toBe(true);
    expect(run.over).toBe(false);
    run.step({ ...still, dt: 15 });
    run.step({ ...still, dt: 1, snacks: 2 });
    expect(run).toMatchObject({ over: true, count: 5, result: 56, medal: 'gold' });
  });
  it('ends without a medal when the time is over', () => {
    const run = new Run(by('chips'));
    for (let i = 0; i < 130 && !run.over; i++) run.step({ ...still, dt: 1 });
    expect(run.time).toBe(120);
    expect(run).toMatchObject({ over: true, result: Infinity, medal: null });
  });
  it('keeps the longest stretch over the water', () => {
    const run = new Run(by('skim'));
    const fly = (seconds: number, low: boolean) => {
      for (let i = 0; i < seconds * 2; i++) run.step({ ...still, dt: 0.5, low });
    };
    fly(12, true);
    fly(1, false);
    fly(5, true);
    expect(run.best).toBe(12);
    expect(run.aim).toBe('silver');
    expect(run.over).toBe(false);
    fly(60, false);
    expect(run).toMatchObject({ over: true, result: 12, medal: 'bronze' });
  });
  it('ends when a gold stretch ends', () => {
    const run = new Run(by('joyride'));
    for (let i = 0; i < 82; i++) run.step({ ...still, dt: 0.5, riding: true });
    expect(run.over).toBe(false);
    run.step({ ...still, dt: 0.5 });
    expect(run).toMatchObject({ over: true, result: 41, medal: 'gold' });
  });
  it('does not count while the game is paused', () => {
    const run = new Run(by('skim'));
    run.step({ ...still, dt: 0, low: true });
    expect(run.time).toBe(0);
  });
  it('writes results as people say them', () => {
    expect(lapText(67.9)).toBe('1:07');
    expect(lapText(67.44, true)).toBe('1:07.4');
    expect(lapText(59.97, true)).toBe('1:00.0');
    expect(resultText(by('skim'), 12.34)).toBe('12.3 s');
    expect(resultText(by('piers'), 90, false)).toBe('1:30');
  });
});

describe('photo mode', () => {
  it('fits the sheet into the free part of the screen', () => {
    for (const free of [{ x: 10, y: 10, w: 1500, h: 1000 }, { x: 8, y: 8, w: 374, h: 500 }, { x: 0, y: 0, w: 3000, h: 700 }, { x: 0, y: 0, w: 320, h: 330 }]) {
      const s = sheetIn(free);
      expect(s.w / s.h).toBeCloseTo(free.w >= free.h ? 1.5 : 0.8);
      expect(s.x).toBeGreaterThanOrEqual(free.x - 1e-6);
      expect(s.y).toBeGreaterThanOrEqual(free.y - 1e-6);
      expect(s.x + s.w).toBeLessThanOrEqual(free.x + free.w + 1e-6);
      expect(s.y + s.h).toBeLessThanOrEqual(free.y + free.h + 1e-6);
      const p = pictureOn(s.w, s.h, true);
      expect(p.x).toBeGreaterThan(0);
      expect(p.y + p.h).toBeLessThan(s.h);
      expect(pictureOn(s.w, s.h, false)).toEqual({ x: 0, y: 0, w: s.w, h: s.h });
    }
  });
  it('moves the lens evenly between its ends', () => {
    expect(lensAt(0)).toBeCloseTo(LENS.low);
    expect(lensAt(1)).toBeCloseTo(LENS.high);
    expect(lensAt(lensShare(LENS.normal))).toBeCloseTo(LENS.normal);
  });
  it('gives the saved picture its colours', () => {
    const paint = (id: string, ...rgb: [number, number, number]) => {
      const data = new Uint8ClampedArray([...rgb, 255]);
      applyLook(data, LOOKS.find((l) => l.id === id)!);
      return [...data];
    };
    expect(paint('natural', 10, 120, 240)).toEqual([10, 120, 240, 255]);
    const [r, g, b, a] = paint('mono', 200, 80, 40);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(a).toBe(255);
    const old = paint('retro', 128, 128, 128);
    expect(old[0]!).toBeGreaterThan(old[2]!);
    expect(cssOf(LOOKS[0]!)).toBe('');
    expect(cssOf(LOOKS.find((l) => l.id === 'mono')!)).toContain('grayscale(1)');
  });
  it('has photo ideas for places that exist', () => {
    for (const idea of IDEAS) expect(CATALOGUE.some((l) => l.id === idea.place), idea.place).toBe(true);
    expect([30, 2, -3, -12].map((sunElevation) => lightNow({ sunElevation }))).toEqual(['day', 'low', 'low', 'dark']);
  });
});

describe('README', () => {
  let controls: typeof import('../src/ui/controls');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const table = (head: string): string[][] => {
    const lines = readme.split(/\r?\n/);
    const at = lines.indexOf(head);
    if (at < 0) return [];
    const rows: string[][] = [];
    for (let i = at + 2; lines[i]?.startsWith('|'); i++) rows.push(lines[i]!.split('|').slice(1, -1).map((c) => c.trim()));
    return rows;
  };

  beforeAll(async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
    controls = await import('../src/ui/controls');
  });

  it('shows the same keys as the game', () => {
    const { KEYBOARD, MOUSE } = controls;
    const rows = KEYBOARD.map((c) => [c.keys.map((group) => group.map((k) => `\`${k}\``).join(' ')).join(' or '), c.action]);
    expect(table('| Key | Action |')).toEqual([...rows, [MOUSE.name, MOUSE.action]]);
  });
  it('shows the same touch controls as the game', () => {
    expect(table('| Touch | Action |')).toEqual(controls.TOUCH.map((t) => [t.name, t.action]));
  });
  it('shows the same gamepad controls as the game, when it has them', () => {
    const rows = table('| Gamepad | Action |');
    if (rows.length) expect(rows).toEqual(controls.GAMEPAD.map((t) => [t.name, t.action]));
  });
});
