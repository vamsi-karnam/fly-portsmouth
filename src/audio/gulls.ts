/**
 * Calls of real herring gulls (public/audio/CREDITS.md): the player's own calls, and the wild gulls around. Parts of the
 * long call give the short calls, and another speed makes another bird.
 */
import type { Rng } from '../core/rng';
import index from './gull-index.json';
import { ClipPack } from './packs';
import type { Shots, ShotOptions } from './shots';

const rows = index.clips as [string, number, number, number][];
const NUMBER = new Map(rows.map(([name], k) => [name, k]));

/** cry: the long call. squawk: one or two "kyow". flight: one call of a passing gull. mew: soft and long. alarm: quick and hard. */
export type Call = 'cry' | 'squawk' | 'mew' | 'alarm' | 'flight';

export interface Cut {
  readonly clip: string;
  readonly from?: number;
  readonly length?: number;
  readonly rate: number;
}

export const CALLS: Record<Call, readonly Cut[]> = {
  cry: [{ clip: 'long-a', rate: 1 }, { clip: 'long-b', rate: 0.95 }],
  squawk: [
    { clip: 'long-a', from: 2.19, length: 0.86, rate: 1 },
    { clip: 'long-a', from: 2.66, length: 0.39, rate: 0.96 },
    { clip: 'long-a', from: 1.79, length: 0.72, rate: 1.03 },
    { clip: 'long-a', from: 1.41, length: 0.7, rate: 1 },
  ],
  flight: [
    { clip: 'long-a', from: 2.66, length: 0.39, rate: 1.05 },
    { clip: 'long-a', from: 2.19, length: 0.33, rate: 0.94 },
    { clip: 'long-a', from: 1.79, length: 0.31, rate: 0.9 },
    { clip: 'long-b', from: 3.02, length: 0.26, rate: 0.85 },
    { clip: 'long-b', from: 0, length: 0.72, rate: 0.72 },
  ],
  mew: [{ clip: 'mew-a', rate: 1 }, { clip: 'mew-b', rate: 0.97 }],
  alarm: [{ clip: 'long-a', from: 0, length: 1.36, rate: 1.14 }, { clip: 'long-a', from: 0.35, length: 1.34, rate: 1.1 }],
};

/** The clips and their lengths in seconds, for the tests. */
export const GULL_CLIPS = new Map(rows.map(([name, ms]) => [name, ms / 1000]));

export class Gulls {
  readonly pack: ClipPack;
  private last = -1;

  constructor(audio: BaseAudioContext, private readonly shots: Shots, private readonly rng: Rng) {
    // All calls together are short, so they stay decoded.
    this.pack = new ClipPack(audio, { name: 'gulls', hash: index.hash, sizes: { ogg: rows.map((r) => r[2]), mp3: rows.map((r) => r[3]) } }, rows.length);
  }

  /** The player's own call. */
  own(call: Call, out: AudioNode, gain: number): void {
    this.call(call, (buffer, cut) => this.shots.flat(buffer, out, { gain, from: cut.from, length: cut.length, rate: cut.rate * this.rng.range(0.98, 1.03) }));
  }

  /** Another gull at a place. `bird` near 1 is the speed: one gull keeps one voice. */
  wild(call: Call, out: AudioNode, x: number, y: number, z: number, bird: number, o: ShotOptions = {}): void {
    this.call(call, (buffer, cut) => this.shots.at(buffer, out, x, y, z, { full: 6, reach: 420, ...o, from: cut.from, length: cut.length, rate: cut.rate * bird }));
  }

  private call(call: Call, start: (buffer: AudioBuffer, cut: Cut) => void): void {
    const cuts = CALLS[call];
    let k = this.rng.int(cuts.length);
    if (k === this.last && cuts.length > 1) k = (k + 1) % cuts.length;
    this.last = k;
    const cut = cuts[k]!;
    void this.pack.clip(NUMBER.get(cut.clip)!).then((buffer) => buffer && start(buffer, cut));
  }
}
