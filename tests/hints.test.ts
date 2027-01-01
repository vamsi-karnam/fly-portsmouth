/** The first hints: the words about the food agree with the crosshair. */
import { describe, expect, it, vi } from 'vitest';
import { did, Hints } from '../src/ui/hints';
import type { Ui } from '../src/ui/ui';

// Pictures of keys need a browser. Only the words count here.
vi.mock('../src/ui/controls', () => ({ gesture: () => ({}), keyCaps: () => ({}), keyControl: () => ({}) }));

function screen() {
  const none = { showing: false };
  const player = { position: { x: 0, z: 0 }, mode: 'flying', wingbeat: 1, roll: 0, speed: 16, clearance: 50, target: null as { kind: string; label: string } | null };
  const hint = vi.fn();
  const progress = { outings: {} as Record<string, string[]>, hints: ['takeoff', 'fly', 'height', 'land', 'mischief', 'ride', 'map', 'posters', 'clock', 'walk'] as string[], posters: [] };
  const ui = {
    ctx: { player, quality: { touch: false }, life: { stats: { people: 0 } } }, store: { settings: { invert: true }, progress, save: () => {} },
    challenges: none, postcards: none, posters: none, outings: none, passport: none, hud: { telling: false, hint },
  };
  const hints = new Hints(ui as unknown as Ui);
  const run = (seconds: number) => { for (let t = 0; t < seconds - 1e-6; t += 0.1) hints.update(0.1); };
  /** The words on the screen now, or null. */
  const words = () => (hint.mock.lastCall?.[0] as unknown[] | null | undefined)?.filter((c) => typeof c === 'string').join(' ') ?? null;
  return { player, progress, run, words };
}

describe('the hint about food', () => {
  it('names the food at the crosshair, also when that changes', () => {
    const { player, run, words } = screen();
    run(1);
    expect(words()).toBeNull();
    player.target = { kind: 'food', label: 'chips' };
    run(1);
    expect(words()).toBe('Swoop and grab the chips');
    player.target = { kind: 'food', label: 'doughnut' };
    run(0.1);
    expect(words()).toBe('Swoop and grab the doughnut');
  });

  it('goes with the crosshair, comes back with it, and ends after nine seconds in all', () => {
    const { player, progress, run, words } = screen();
    player.target = { kind: 'food', label: 'chips' };
    run(4);
    player.target = null;
    run(0.3);
    expect(words()).not.toBeNull();
    run(0.5);
    expect(words()).toBeNull();
    expect(progress.hints).not.toContain('snatch');
    player.target = { kind: 'food', label: 'pasty' };
    run(1);
    expect(words()).toBe('Swoop and grab the pasty');
    run(5);
    expect(words()).toBeNull();
    expect(progress.hints).toContain('snatch');
  });

  it('ends when the gull has done it, and says nothing about a thing that is no food', () => {
    const { player, progress, run, words } = screen();
    player.target = { kind: 'thing', label: 'something' };
    run(2);
    expect(words()).toBeNull();
    player.target = { kind: 'food', label: 'chips' };
    run(1);
    did('snatch');
    run(0.2);
    expect(words()).toBeNull();
    expect(progress.hints).toContain('snatch');
  });
});

describe('the hint about walking', () => {
  it('comes after the first landing, goes when the gull flies on, and ends with the first steps', () => {
    const { player, progress, run, words } = screen();
    progress.hints = progress.hints.filter((id) => id !== 'walk');
    Object.assign(player, { mode: 'perched', speed: 0 });
    run(8);
    expect(words()).toBeNull();
    did('perch');
    run(0.5);
    expect(words()).toBe('Walk');
    player.mode = 'flying';
    run(1);
    expect(words()).toBeNull();
    expect(progress.hints).not.toContain('walk');
    player.mode = 'perched';
    run(1);
    expect(words()).toBe('Walk');
    player.speed = 1.2;
    run(0.2);
    expect(words()).toBeNull();
    expect(progress.hints).toContain('walk');
  });
});

describe('the hints about flying', () => {
  it('leave the screen when the gull lands, because the same keys walk then, and come back in the air', () => {
    const { player, progress, run, words } = screen();
    progress.hints = progress.hints.filter((id) => id !== 'height');
    run(9);
    expect(words()).toBe('Down Up');
    player.mode = 'perched';
    run(1);
    expect(words()).toBeNull();
    expect(progress.hints).not.toContain('height');
    player.mode = 'flying';
    run(1);
    expect(words()).toBe('Down Up');
  });
});

describe('the hint about Hayling Island', () => {
  it('comes in the air over the island and not over Portsmouth, and not for a gull that has begun an outing', () => {
    const { player, run, words } = screen();
    run(20);
    expect(words()).toBeNull();
    player.position = { x: 8500, z: 0 };
    run(1);
    expect(words()).toMatch(/Two trails, seals and a small ferry/);
    const other = screen();
    other.player.position = { x: 8500, z: 0 };
    other.progress.outings = { 'ww2-trail': ['sinah'] };
    other.run(5);
    expect(other.words()).toBeNull();
  });
});
