/** The sounds that other systems can ask for by name, with their loudness and range. */
import type { SoundId } from '../core/contracts';
import type { Call } from './gulls';

export interface Effect {
  /** Name of the recipe. With `takes` there are several: name-0, name-1 ... */
  readonly sound: string;
  readonly takes?: number;
  readonly gain: number;
  /** Full loudness up to `full` metres, silence at `reach`. */
  readonly full: number;
  readonly reach: number;
  /** Largest change of the speed, so that a repeated sound is not a copy. */
  readonly vary?: number;
  /** Longest way of the sound through the air, seconds. Default 4. */
  readonly late?: number;
  /** Made only when somebody asks for it. */
  readonly rare?: true;
  /** Part of the fireworks: these have voices of their own, so they never push out a horn. */
  readonly show?: true;
}

export const EFFECTS: Partial<Record<SoundId, Effect>> = {
  splat: { sound: 'splat', takes: 3, gain: 0.75, full: 9, reach: 160, vary: 0.08 },
  gulp: { sound: 'gulp', gain: 0.4, full: 3, reach: 40, vary: 0.06 },
  crunch: { sound: 'crunch', takes: 2, gain: 0.6, full: 3, reach: 40, vary: 0.08 },
  splash: { sound: 'splash', takes: 2, gain: 0.6, full: 6, reach: 140, vary: 0.1 },
  'horn-car': { sound: 'horn-car', takes: 3, gain: 1.05, full: 13, reach: 330, vary: 0.05 },
  'horn-van': { sound: 'horn-van', gain: 1.05, full: 13, reach: 350, vary: 0.05 },
  'horn-bus': { sound: 'horn-bus', gain: 1.1, full: 14, reach: 380, vary: 0.03 },
  'horn-lorry': { sound: 'horn-lorry', gain: 1.15, full: 16, reach: 520, vary: 0.03 },
  'horn-ferry': { sound: 'horn-ferry', gain: 0.62, full: 22, reach: 1500, vary: 0.02 },
  'horn-ship': { sound: 'horn-ship', gain: 0.75, full: 60, reach: 5000, vary: 0.01 },
  'bike-bell': { sound: 'bike-bell', gain: 0.32, full: 4, reach: 90, vary: 0.05 },
  'crossing-beep': { sound: 'crossing-beep', gain: 0.1, full: 4, reach: 60 },
  'bus-doors': { sound: 'bus-doors', gain: 0.4, full: 5, reach: 70, vary: 0.04 },
  'dog-bark': { sound: 'dog-bark', gain: 0.5, full: 5, reach: 160, vary: 0.12 },
  thunder: { sound: 'thunder', takes: 3, gain: 0.8, full: 400, reach: 9000, vary: 0.08, rare: true },
  'firework-lift': { sound: 'firework-lift', takes: 3, gain: 0.55, full: 45, reach: 1500, vary: 0.1, late: 15, rare: true, show: true },
  'firework-burst': { sound: 'firework-burst', takes: 4, gain: 0.8, full: 90, reach: 5500, vary: 0.12, late: 15, rare: true, show: true },
  'firework-boom': { sound: 'firework-boom', takes: 2, gain: 0.9, full: 100, reach: 6000, vary: 0.1, late: 15, rare: true, show: true },
  'firework-crackle': { sound: 'firework-crackle', takes: 2, gain: 0.5, full: 80, reach: 2200, vary: 0.12, late: 15, rare: true, show: true },
  postcard: { sound: 'postcard', gain: 0.5, full: 9, reach: 60 },
  'challenge-start': { sound: 'challenge-start', gain: 0.5, full: 9, reach: 60 },
  'challenge-win': { sound: 'challenge-win', gain: 0.5, full: 9, reach: 60 },
  'challenge-end': { sound: 'challenge-end', gain: 0.4, full: 9, reach: 60 },
  shutter: { sound: 'shutter', gain: 0.8, full: 9, reach: 60 },
  'clock-swish': { sound: 'clock-swish', gain: 0.5, full: 9, reach: 60 },
};

export const GULL_CALLS: Partial<Record<SoundId, Call>> = { 'gull-cry': 'cry', 'gull-squawk': 'squawk', 'gull-mew': 'mew', 'gull-alarm': 'alarm' };

/** Sounds of the screens: they have no place in the city and also play while the game is paused. */
export const SCREEN_SOUNDS: ReadonlySet<SoundId> = new Set(['shutter', 'postcard', 'challenge-start', 'challenge-win', 'challenge-end', 'clock-swish']);
