/** Sounds without an end: beds around the head, and loops at a place. They start only when somebody can hear them. */
import type { Bank } from './bank';
import { carry, Place, type Ear } from './space';

const QUIET = 0.0015;
/** Seconds of silence before a loop stops. */
const LINGER = 4;

/** A bed all around the head: rain, sea, the hum of the city. */
export class Bed {
  private source: AudioBufferSourceNode | null = null;
  private readonly gain: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly pan: StereoPannerNode | null = null;
  private silentSince = 0;

  constructor(private readonly audio: BaseAudioContext, private readonly bank: Bank, private readonly name: string, out: AudioNode, private readonly buffer: (() => AudioBuffer | null) | null = null) {
    this.gain = audio.createGain();
    this.gain.gain.value = 0;
    this.tone = audio.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.3;
    this.tone.frequency.value = 12000;
    this.gain.connect(this.tone);
    if ('createStereoPanner' in audio) {
      this.pan = audio.createStereoPanner();
      this.tone.connect(this.pan).connect(out);
    } else this.tone.connect(out);
  }

  set(gain: number, t: number, cutoff = 12000, side = 0, time = 0.4): void {
    if (gain < QUIET) {
      if (!this.source) return;
      if (!this.silentSince) {
        this.silentSince = t;
        this.gain.gain.setTargetAtTime(0, t, time);
      } else if (t - this.silentSince > LINGER) {
        this.source.stop();
        this.source.disconnect();
        this.source = null;
      }
      return;
    }
    this.silentSince = 0;
    if (!this.source) {
      const buffer = this.buffer ? this.buffer() : this.bank.get(this.name);
      if (!buffer) return;
      this.source = this.audio.createBufferSource();
      this.source.buffer = buffer;
      this.source.loop = true;
      this.source.connect(this.gain);
      this.source.start(t, (t * 1.7) % buffer.duration);
    }
    this.gain.gain.setTargetAtTime(gain, t, time);
    this.tone.frequency.setTargetAtTime(cutoff, t, time);
    this.pan?.pan.setTargetAtTime(side, t, time);
  }

  get playing(): boolean {
    return this.source !== null;
  }
}

/** A loop with a fixed place, such as the fairground organ. */
export class Spot {
  private source: AudioBufferSourceNode | null = null;
  private place: Place | null = null;

  constructor(private readonly audio: BaseAudioContext, private readonly bank: Bank, private readonly name: string, private readonly out: AudioNode, private readonly hrtf: boolean, private readonly at: { x: number; y: number; z: number }, private readonly full: number, private readonly reach: number) {}

  update(ear: Ear, gain: number, t: number): void {
    const loud = gain * carry(ear.look(this.at.x, this.at.y, this.at.z), this.full, this.reach);
    if (loud < QUIET) {
      if (!this.source) return;
      this.source.stop(t + 0.3);
      const place = this.place!;
      place.input.gain.setTargetAtTime(0, t, 0.06);
      this.source.onended = () => place.close();
      this.source = this.place = null;
      return;
    }
    if (!this.source) {
      const buffer = this.bank.get(this.name);
      if (!buffer) return;
      this.place = new Place(this.audio, this.out, this.hrtf);
      this.place.set(ear, 0, t);
      this.source = this.audio.createBufferSource();
      this.source.buffer = buffer;
      this.source.loop = true;
      this.source.connect(this.place.input);
      this.source.start(t, (t * 1.3) % buffer.duration);
    }
    this.place!.set(ear, loud, t, undefined, 0.08);
  }
}
