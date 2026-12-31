/** One-shot sounds with a place in the city. They stay at their place while the gull flies on. */
import { airCutoff, carry, Place, type Ear } from './space';

export interface ShotOptions {
  readonly gain?: number;
  readonly rate?: number;
  /** Full loudness up to this distance, and silence at `reach`, metres. */
  readonly full?: number;
  readonly reach?: number;
  /** Part of the buffer, seconds. */
  readonly from?: number;
  readonly length?: number;
  /** Extra low-pass, Hz. */
  readonly dull?: number;
  /** Seconds to wait. The way of the sound through the air comes on top. */
  readonly delay?: number;
  /** Longest way through the air that counts, seconds. */
  readonly late?: number;
}

interface Shot {
  readonly place: Place;
  readonly source: AudioBufferSourceNode;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly gain: number;
  readonly full: number;
  readonly reach: number;
  readonly dull: number;
  readonly until: number;
}

export class Shots {
  private readonly active: Shot[] = [];

  constructor(private readonly audio: BaseAudioContext, private readonly ear: Ear, private readonly hrtf: boolean, private readonly most: number) {}

  /** A part of a recording must not start or end with a click. */
  private source(buffer: AudioBuffer, out: AudioNode, gain: number, rate: number, t: number, from: number, length: number): AudioBufferSourceNode {
    const source = this.audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = this.audio.createGain();
    if (from > 0 || length < buffer.duration - from - 0.001) {
      const end = t + length / rate;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.008);
      g.gain.setValueAtTime(gain, Math.max(t + 0.008, end - 0.03));
      g.gain.linearRampToValueAtTime(0, end);
    } else g.gain.value = gain;
    source.connect(g).connect(out);
    source.start(t, from, length);
    return source;
  }

  /** A sound of the gull itself or of the screen: no place, no distance. */
  flat(buffer: AudioBuffer, out: AudioNode, o: ShotOptions = {}): void {
    const { gain = 1, rate = 1, from = 0, length = buffer.duration - from, delay = 0 } = o;
    const g = this.audio.createGain();
    g.connect(out);
    this.source(buffer, g, gain, rate, this.audio.currentTime + delay, from, length).onended = () => g.disconnect();
  }

  /** Returns false when nobody could hear it, or when louder sounds need all the room. */
  at(buffer: AudioBuffer, out: AudioNode, x: number, y: number, z: number, o: ShotOptions = {}): boolean {
    const { gain = 1, rate = 1, full = 4, reach = 120, from = 0, length = buffer.duration - from, dull = 20000, delay = 0, late = 4 } = o;
    const loud = gain * carry(this.ear.look(x, y, z), full, reach);
    if (loud < 0.002) return false;
    if (this.active.length >= this.most) {
      let weak = 0;
      let least = Infinity;
      for (let i = 0; i < this.active.length; i++) {
        const s = this.active[i]!;
        const v = s.gain * carry(this.ear.look(s.x, s.y, s.z), s.full, s.reach);
        if (v < least) {
          least = v;
          weak = i;
        }
      }
      // Among equals the oldest one goes: it is the furthest into its own echo.
      if (least > loud * 1.05) return false;
      this.drop(weak);
    }
    const distance = this.ear.look(x, y, z);
    const now = this.audio.currentTime;
    const t = now + delay + (distance > 40 ? Math.min(late, distance / 343) : 0);
    const place = new Place(this.audio, out, this.hrtf);
    place.set(this.ear, loud, now, Math.min(dull, airCutoff(distance)));
    const source = this.source(buffer, place.input, 1, rate, t, from, length);
    source.onended = () => place.close();
    this.active.push({ place, source, x, y, z, gain, full, reach, dull, until: t + length / rate + 0.1 });
    return true;
  }

  update(t: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i]!;
      if (t > s.until) {
        this.active.splice(i, 1);
        continue;
      }
      const d = this.ear.look(s.x, s.y, s.z);
      s.place.set(this.ear, s.gain * carry(d, s.full, s.reach), t, Math.min(s.dull, airCutoff(d)));
    }
  }

  /** Ends all of them, also those that nobody has heard yet. */
  clear(): void {
    while (this.active.length) this.drop(this.active.length - 1);
  }

  private drop(i: number): void {
    const [s] = this.active.splice(i, 1);
    if (!s) return;
    const t = this.audio.currentTime;
    s.place.input.gain.cancelScheduledValues(t);
    s.place.input.gain.setTargetAtTime(0, t, 0.015);
    s.source.stop(t + 0.08);
  }

  get count(): number {
    return this.active.length;
  }
}
