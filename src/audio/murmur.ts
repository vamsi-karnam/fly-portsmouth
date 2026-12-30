/**
 * The murmur of a crowd. It is mixed once from the game's own spoken lines: many of them at the same time, backwards and
 * dull, so that the ear hears people but no words.
 */
import { Rng } from '../core/rng';
import { LINES, PACKS } from './lines';
import type { ClipPack } from './packs';

const SECONDS = 9;
const RATE = 16000;
const CLIPS = 16;

/** Adds one voice to a loop that wraps around. `step` input samples make one output sample. */
export function addVoice(out: Float32Array, voice: Float32Array, step: number, at: number, gain: number): void {
  const n = Math.floor(voice.length / step);
  const fade = Math.min(1600, n / 4);
  for (let i = 0; i < n; i++) {
    const from = Math.floor((n - 1 - i) * step);
    // The mean of the samples in between is a simple low-pass.
    let sum = 0;
    const count = Math.max(1, Math.floor(step));
    for (let k = 0; k < count; k++) sum += voice[from + k] ?? 0;
    const k = (at + i) % out.length;
    out[k] = out[k]! + (sum / count) * gain * Math.min(1, i / fade, (n - i) / fade);
  }
}

export class Murmur {
  private buffer: AudioBuffer | null = null;
  private working = false;

  constructor(private readonly audio: BaseAudioContext, private readonly packs: readonly ClipPack[]) {}

  /** The loop, or null while it is not ready. */
  get(): AudioBuffer | null {
    if (!this.buffer && !this.working) {
      this.working = true;
      void this.make().catch(() => undefined).then(() => setTimeout(() => (this.working = false), 3000));
    }
    return this.buffer;
  }

  private async make(): Promise<void> {
    const pack = PACKS.findIndex((p) => p.name === 'city');
    const source = this.packs[pack];
    if (!source?.loaded) return void source?.load();
    const talk = LINES.filter((l) => l.pack === pack && (l.group === 'chat' || l.group === 'tourist'));
    const rng = new Rng(41);
    const left = new Float32Array(SECONDS * RATE), right = new Float32Array(left.length);
    for (let i = 0; i < CLIPS; i++) {
      const line = talk[(i * 7) % talk.length]!;
      const clip = await source.clip(line.clip);
      if (!clip) return;
      const pan = rng.next();
      const at = Math.floor(((i + rng.next()) / CLIPS) * left.length);
      const step = (clip.sampleRate / RATE) * rng.range(0.9, 1.08);
      const gain = rng.range(0.3, 0.8);
      addVoice(left, clip.getChannelData(0), step, at, gain * Math.cos((pan * Math.PI) / 2));
      addVoice(right, clip.getChannelData(0), step, at, gain * Math.sin((pan * Math.PI) / 2));
      // One voice for each task, so that no frame waits.
      await new Promise((done) => setTimeout(done, 15));
    }
    const buffer = this.audio.createBuffer(2, left.length, RATE);
    let sum = 0;
    for (const v of left) sum += v * v;
    for (const v of right) sum += v * v;
    const k = 0.079 / Math.sqrt(sum / (2 * left.length) || 1);
    for (let i = 0; i < left.length; i++) {
      left[i] = left[i]! * k;
      right[i] = right[i]! * k;
    }
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    this.buffer = buffer;
  }
}
