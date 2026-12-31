/**
 * The light of the display on everything else: the air, the sea, the beach and the common. All bursts together become
 * four soft lamps in the sky. Rises are slow and the sum has a ceiling, so nothing here can flash hard. No screen code.
 */
import { firstAfter, FORM, type Fire } from './programme';

export const LAMPS = 4;
/** Seconds to full light. A real burst is there at once: this is softer for the eyes. */
export const RISE = 0.24;
/** After this many times "dim" the light of a burst is gone. */
const GONE = 5;
const SEARCH = 14;

export interface Lamp { x: number; y: number; z: number; r: number; g: number; b: number; power: number }
export const makeLamps = (): Lamp[] => Array.from({ length: LAMPS }, () => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, power: 0 }));

/** Light of one effect, "age" seconds after its start. */
export function glowOf(f: Fire, age: number): number {
  if (age <= 0 || !f.light) return 0;
  const rise = Math.min(1, age / RISE);
  const end = Math.min(1, Math.max(0, GONE - age / f.dim));
  return f.light * rise * rise * (3 - 2 * rise) * Math.exp(-Math.max(0, age - RISE) / f.dim) * end;
}

/**
 * Fills the lamps for this moment of the show and returns the level of all light together, 0 to 1. A show in many places
 * says which lamp takes the light of an effect ("lamp") and how much of it counts here ("share").
 */
export function lightAt<F extends Fire & { lamp?: number }>(list: readonly F[], t: number, lamps: Lamp[], share?: (f: F) => number): number {
  for (const l of lamps) l.x = l.y = l.z = l.r = l.g = l.b = l.power = 0;
  let total = 0;
  for (let i = firstAfter(list, t - SEARCH); i < list.length && list[i]!.t <= t; i++) {
    const f = list[i]!;
    const age = t - f.t;
    const k = glowOf(f, age) * (share ? share(f) : 1);
    if (k < 1e-4) continue;
    total += k;
    // An effect keeps its lamp for its whole life, so no lamp ever jumps.
    const l = lamps[f.lamp ?? i % LAMPS]!;
    const burnt = Math.min(1, age / f.life);
    const late = burnt < f.turn ? 0 : Math.min(1, (burnt - f.turn) * 6);
    // Low fans and mines rise from the ground, and all light sinks with its stars.
    const lift = f.form === FORM.ball || f.form === FORM.palm || f.form === FORM.ring ? -3 * age : Math.min(34, 30 * age);
    l.power += k;
    l.x += f.x * k;
    l.y += Math.max(6, f.y + lift) * k;
    l.z += f.z * k;
    l.r += (f.a[0] + (f.b[0] - f.a[0]) * late) * k;
    l.g += (f.a[1] + (f.b[1] - f.a[1]) * late) * k;
    l.b += (f.a[2] + (f.b[2] - f.a[2]) * late) * k;
  }
  const level = 1 - Math.exp(-0.8 * total);
  for (const l of lamps) {
    if (!l.power) continue;
    const k = 1 / l.power;
    l.x *= k; l.y *= k; l.z *= k; l.r *= k; l.g *= k; l.b *= k;
    l.power *= level / total;
  }
  return level;
}
