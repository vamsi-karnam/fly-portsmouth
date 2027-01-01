/** The groups of the map: everything that a player can do is there once, and no surprise is given away. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../src/landmarks/catalogue';
import { CHALLENGES } from '../src/ui/challenge-rules';
import { LAYERS, thingsToDo, type LayerId } from '../src/ui/map-layers';
import { SHEET, widen } from '../src/ui/map-data';
import { OUTINGS } from '../src/ui/outing-rules';
import { LOST } from '../src/ui/passport-rule';
import { IDEAS } from '../src/ui/photo-ideas';
import { POSTERS } from '../src/ui/poster-rule';
import { defaultProgress, readSave, type Progress } from '../src/ui/store';

const SPOT = { x: 6455, z: -1640 };
const list = (change: Partial<Progress> = {}) => thingsToDo({ ...defaultProgress(), ...change }, () => SPOT);
const of = (layer: LayerId, change: Partial<Progress> = {}) => list(change).filter((t) => t.layer === layer);

describe('groups of the map', () => {
  it('hold every task of the game once', () => {
    expect(LAYERS.map((l) => [l.id, of(l.id).length])).toEqual([
      // The postcards come from the catalogue and not from this list.
      ['postcards', 0], ['challenges', 6], ['posters', 12], ['hayling-billy', 4], ['ww2-trail', 6], ['island', 4], ['photos', 6],
    ]);
    expect(of('challenges').map((t) => t.id)).toEqual(CHALLENGES.map((c) => c.id));
    expect(of('posters').map((t) => t.id)).toEqual(POSTERS.map((p) => p.id));
    expect(of('photos').map((t) => t.id)).toEqual(IDEAS.map((i) => i.id));
    expect(['hayling-billy', 'ww2-trail', ...of('island').map((t) => t.id)]).toEqual(OUTINGS.map((o) => o.id));
    expect(new Set(list().map((t) => `${t.layer} ${t.id}`)).size).toBe(38);
  });

  it('never tell about the surprise, not even to somebody who has found it', () => {
    const all = { passport: true, challenges: { [LOST.id]: { best: 150, medal: 'gold' as const } } };
    for (const things of [list(), list(all)]) {
      expect(things).toHaveLength(38);
      expect(JSON.stringify([things, LAYERS])).not.toMatch(/passport|police/i);
      for (const t of things) expect(Math.hypot(t.x - LOST.start[0], t.z - LOST.start[1]), t.id).toBeGreaterThan(20);
    }
  });

  it('say only the district of a poster until it is found', () => {
    for (const t of of('posters')) {
      expect(t.name).toBe('A poster of you');
      expect(t.near).toMatch(/^near /);
      expect(t.near).not.toContain(t.poster!.place);
      expect(t.open).toBe(false);
    }
    const [first] = of('posters', { posters: [POSTERS[0]!.id] });
    expect([first!.name, first!.done]).toEqual([POSTERS[0]!.place, true]);
  });

  it('know what is done', () => {
    const challenges = { thread: { best: 13.2, medal: 'gold' as const }, tour: { best: 300, medal: null }, windsurf: { best: 12, medal: null } };
    expect(of('challenges', { challenges }).map((t) => t.done)).toEqual([true, false, false, false, false, false]);
    expect(of('challenges', { challenges })[0]!.near).toMatch(/^Gold medal, best /);
    expect(of('challenges', { challenges })[1]!.near).toMatch(/^No medal yet, best /);
    const state = (change: Partial<Progress>) => Object.fromEntries(of('island', change).map((t) => [t.id, [t.near, t.done]]));
    expect(state({})).toEqual({ 'mammal-watch': ['0 of 4', false], 'pub-chips': ['0 of 3', false], windsurf: ['No ride yet', false], 'ferry-crossing': ['Not done yet', false] });
    expect(state({ challenges, outings: { 'pub-chips': ['lunch'], 'ferry-crossing': ['crossing'] } })).toMatchObject({ 'pub-chips': ['1 of 3', false], windsurf: ['Longest ride 12 seconds', false], 'ferry-crossing': ['Done', true] });
    expect(state({ challenges: { windsurf: { best: 25, medal: 'bronze' } } }).windsurf).toEqual(['Longest ride 25 seconds', true]);
    expect(of('hayling-billy', { outings: { 'hayling-billy': [of('hayling-billy')[1]!.id] } }).map((t) => t.done)).toEqual([false, true, false, false]);
    expect(of('photos', { photos: [IDEAS[2]!.id] }).map((t) => t.done)).toEqual([false, false, true, false, false, false]);
  });

  it('lie on the sheet, and a photo idea lies at its landmark', () => {
    widen(); // As the map does when the island comes.
    for (const t of list()) {
      expect(t.x > SHEET.x0 && t.x < SHEET.x1 && t.z > SHEET.z0 && t.z < SHEET.z1, t.id).toBe(true);
      if (t.layer === 'photos') expect(CATALOGUE.some((l) => l.x === t.x && l.z === t.z)).toBe(true);
    }
  });
});

describe('the pins', () => {
  it('have no larger area for a finger: the areas would cover each other, and the map takes the nearest pin anyway', () => {
    const css = readFileSync(new URL('../src/ui/ui.css', import.meta.url), 'utf8');
    const larger = [...css.matchAll(/^([^{\n]*)::after \{[^}]*2\.75rem/gm)].map((m) => m[1]!);
    expect(larger.length).toBeGreaterThan(0);
    for (const names of larger) expect(names).not.toMatch(/\.pin\b/);
  });
});

describe('what the map shows', () => {
  const map = (settings: unknown) => readSave(JSON.stringify({ v: 1, settings })).settings.map;
  it('is only the postcards for a new player, and for a save from before this choice', () => {
    expect(readSave(null).settings.map).toEqual(['postcards']);
    expect(map({ volume: 0.3 })).toEqual(['postcards']);
    expect(map({ map: 'everything' })).toEqual(['postcards']);
  });
  it('stays as the player left it, also with nothing on it', () => {
    expect(map({ map: ['challenges', 'photos'] })).toEqual(['challenges', 'photos']);
    expect(map({ map: [] })).toEqual([]);
    expect(map({ map: ['posters', 'posters', 7, null] })).toEqual(['posters']);
  });
});
