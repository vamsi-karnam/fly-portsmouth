/** Where sounds are around the gull, and how far they carry. No Web Audio in the first part, so the tests can check it. */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The head of the gull: its place in the city and the heading of the camera. */
export class Ear {
  x = 0;
  y = 0;
  z = 0;
  private sin = 0;
  private cos = 1;
  /** Result of look(): place in the frame of the head, metres. */
  right = 0;
  up = 0;
  back = 0;
  distance = 0;

  /** yaw: 0 = north, clockwise, radians. */
  move(x: number, y: number, z: number, yaw: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.sin = Math.sin(yaw);
    this.cos = Math.cos(yaw);
  }

  look(x: number, y: number, z: number): number {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    this.right = dx * this.cos + dz * this.sin;
    this.up = dy;
    this.back = dz * this.cos - dx * this.sin;
    return (this.distance = Math.hypot(dx, dy, dz));
  }
}

/** Loudness by distance: 1 up to `full`, then a natural fall, and silence at `reach`. A smaller `fall` carries further. */
export function carry(distance: number, full: number, reach: number, fall = 0.85): number {
  if (distance >= reach) return 0;
  return (full / Math.max(full, distance)) ** fall * (1 - smooth(0.5 * reach, reach, distance));
}

/** Air takes the high tones away first, Hz. */
export const airCutoff = (distance: number): number => 18000 / (1 + distance / 90);

/** Pitch change of a source that comes nearer (positive speed) or moves away, limited to a natural range. */
export const doppler = (approach: number): number => 343 / (343 - Math.min(60, Math.max(-60, approach)));

/**
 * A place in the mix: input, tone, direction, bus. HRTF gives a real direction on headphones; phones use the cheap
 * equal-power panner. The distance is in the gain, so all sounds share the same rules.
 */
export class Place {
  readonly input: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly head: PannerNode | null = null;
  private readonly pan: StereoPannerNode | null = null;
  private first = true;
  private hertz = 1;

  constructor(private readonly audio: BaseAudioContext, out: AudioNode, hrtf: boolean) {
    this.input = audio.createGain();
    this.input.gain.value = 0;
    this.tone = audio.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.4;
    this.input.connect(this.tone);
    if (hrtf && 'createPanner' in audio) {
      this.head = audio.createPanner();
      this.head.panningModel = 'HRTF';
      this.head.distanceModel = 'linear';
      this.head.rolloffFactor = 0;
      this.tone.connect(this.head).connect(out);
    } else if ('createStereoPanner' in audio) {
      this.pan = audio.createStereoPanner();
      this.tone.connect(this.pan).connect(out);
    } else this.tone.connect(out);
  }

  /** The ear must have looked at the source just before. */
  set(ear: Ear, gain: number, t: number, cutoff = airCutoff(ear.distance), time = 0.04): void {
    const d = Math.max(0.5, ear.distance);
    // Close to the head a source is everywhere, not exactly at one side.
    const near = Math.min(1, ear.distance / 2.5);
    const side = (ear.right / d) * near;
    // The head shades sounds from behind a little.
    const behind = this.pan ? 1 - 0.18 * clamp01(ear.back / d) : 1;
    // A filter that glides costs much more than one that stands still. Small steps of a gentle low-pass cannot be heard.
    const hertz = Math.min(cutoff, this.audio.sampleRate * 0.45);
    if (Math.abs(hertz - this.hertz) > this.hertz * 0.04) this.tone.frequency.value = this.hertz = hertz;
    if (this.first) {
      this.first = false;
      this.input.gain.setValueAtTime(gain * behind, t);
      this.pan?.pan.setValueAtTime(side * 0.85, t);
    } else {
      this.input.gain.setTargetAtTime(gain * behind, t, time);
      this.pan?.pan.setTargetAtTime(side * 0.85, t, time);
    }
    if (this.head) {
      const x = side * d, y = ear.up * near, z = ear.back * near - (1 - near);
      if (this.head.positionX) {
        this.head.positionX.value = x;
        this.head.positionY.value = y;
        this.head.positionZ.value = z;
      } else this.head.setPosition(x, y, z);
    }
  }

  /** The next set() jumps to its values: for a place that gets a new source. */
  restart(): void {
    this.first = true;
  }

  close(): void {
    this.input.disconnect();
    this.tone.disconnect();
    this.head?.disconnect();
    this.pan?.disconnect();
  }
}
