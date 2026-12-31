/**
 * The spoken lines: who says what. The data comes from tools/audio/lines.json through tools/audio/pack_voices.py, which
 * writes voice-index.json. No sound here, so the tests can check the choice of the lines.
 */
import type { LineGroup } from '../core/contracts';
import type { Rng } from '../core/rng';
import index from './voice-index.json';

export type VoiceKind = 'man' | 'woman' | 'girl';

export interface Line {
  readonly id: number;
  readonly group: LineGroup;
  /** Index into SPEAKERS. */
  readonly speaker: number;
  /** Index into PACKS. */
  readonly pack: number;
  /** Number of the clip inside its pack. */
  readonly clip: number;
  readonly seconds: number;
  /** Small change of the loudness, so that nobody mumbles. */
  readonly trim: number;
  /** Clean text for the speech bubble. */
  readonly text: string;
}

export interface PackInfo {
  readonly name: string;
  readonly hash: string;
  readonly sizes: { readonly ogg: readonly number[]; readonly mp3: readonly number[] };
}

/** The order is the voice number: 0 docker, 1 nan, 2 lad, 3 mum, 4 bus driver, 5 angler, 6 posh lady, 7 teen, 8 tourist, 9 trader. */
export const SPEAKERS = index.voices.map(([name, kind]) => ({ name: name!, kind: kind as VoiceKind }));

type Row = [group: LineGroup, speaker: number, pack: number, ms: number, ogg: number, mp3: number, loudness: number, text: string];
const rows = index.lines as Row[];
const counts = index.packs.map(() => 0);

export const LINES: readonly Line[] = rows.map(([group, speaker, pack, ms, , , loudness, text], id) => ({
  id, group, speaker, pack, clip: counts[pack]!++, seconds: ms / 1000, trim: Math.min(1.45, Math.max(0.85, 10 ** ((-19.5 - loudness) / 20))), text,
}));

export const PACKS: readonly PackInfo[] = index.packs.map(({ name, hash }, pack) => {
  const mine = rows.filter((r) => r[2] === pack);
  return { name, hash, sizes: { ogg: mine.map((r) => r[4]), mp3: mine.map((r) => r[5]) } };
});

export const GROUPS = [...new Set(LINES.map((l) => l.group))];

/** How far a line carries, metres, and its strength next to a shout. */
export const REACH: Record<LineGroup, { reach: number; gain: number; rank: number }> = {
  shoo: { reach: 45, gain: 1, rank: 2 },
  snatched: { reach: 45, gain: 1, rank: 2 },
  startled: { reach: 40, gain: 0.95, rank: 1 },
  driver: { reach: 45, gain: 1, rank: 2 },
  splat: { reach: 40, gain: 1, rank: 2 },
  chat: { reach: 22, gain: 0.78, rank: 0 },
  fisher: { reach: 35, gain: 0.92, rank: 1 },
  tourist: { reach: 28, gain: 0.85, rank: 0 },
  wanted: { reach: 45, gain: 1, rank: 1 },
  // One person at the end of a challenge: nobody may talk over it.
  praise: { reach: 30, gain: 1, rank: 3 },
};

/** Where a person finds more words when the own group has only one line. */
const MORE: Partial<Record<LineGroup, LineGroup>> = { driver: 'shoo', wanted: 'shoo', fisher: 'shoo', tourist: 'chat', splat: 'startled', snatched: 'startled' };

const of = (group: LineGroup, speaker: number) => LINES.filter((l) => l.group === group && l.speaker === speaker);

/**
 * The speaker for a voice number. The numbers 0 to 9 are the ten speakers; higher numbers start again. When this speaker
 * has nothing to say in a group, another one of the same kind speaks, always the same one for the same number.
 */
export function speakerFor(group: LineGroup, voice: number): number {
  const n = Math.abs(Math.trunc(voice)) || 0;
  const own = n % SPEAKERS.length;
  if (of(group, own).length) return own;
  const { kind } = SPEAKERS[own]!;
  const able = SPEAKERS.map((_, k) => k).filter((k) => of(group, k).length > 0);
  const same = able.filter((k) => SPEAKERS[k]!.kind === kind);
  const near = able.filter((k) => (SPEAKERS[k]!.kind === 'man') === (kind === 'man'));
  const pool = same.length ? same : near.length ? near : able;
  return pool[n % pool.length]!;
}

/** Seconds before a person with only one line may say it again, when nobody else said something in between. */
const AGAIN = 20;

export class LinePicker {
  private readonly last = new Map<LineGroup, { line: Line; time: number }>();
  constructor(private readonly rng: Rng) {}

  /** A line for this person, never the same one twice in a row. Null when the person has nothing new to say. */
  next(group: LineGroup, voice: number, time: number): Line | null {
    const speaker = speakerFor(group, voice);
    const before = this.last.get(group);
    let pool = of(group, speaker).filter((l) => l !== before?.line);
    const more = MORE[group];
    if (!pool.length && more) pool = of(more, speaker).filter((l) => l !== this.last.get(more)?.line);
    if (!pool.length) {
      if (before && time - before.time < AGAIN) return null;
      pool = of(group, speaker);
    }
    const line = this.rng.pick(pool);
    this.last.set(group, { line, time });
    return line;
  }
}
