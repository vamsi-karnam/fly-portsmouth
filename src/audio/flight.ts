/**
 * What the gull hears of its own flight: the wing beats, the air that rushes past the head, and the weather wind.
 *
 * The class works with any audio context and with explicit times. The game uses it live, and the tests render the same
 * code into a file.
 */
import { Rng } from '../core/rng';
import { flap, noise } from './synth';

export interface FlightState {
  /** Speed through the air, m/s. 0 when the bird sits. */
  airspeed: number;
  /** Speed of the weather wind and of its gusts at 10 m height, m/s. */
  wind: number;
  gust: number;
  /** Height above the streets, m. The wind is stronger higher up. */
  height: number;
  /** 0 to 1: rain on the head and wet wings make the rush duller. */
  wet: number;
  first: boolean;
}

export interface WindMix {
  rush: number;
  rushHertz: number;
  roar: number;
  whistle: number;
  whistleHertz: number;
  weather: number;
  weatherHertz: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const BEATS = 6;
/**
 * Level of the air that rushes past the head, and of the weather wind. The wind plays for the whole flight, so it stays
 * behind the wing beats and lets the sea and the streets through. With 1 for both it was about 20 dB louder than the city.
 */
const AIR = 0.28, WEATHER = 0.45;

/** Any other beat than the last one. */
export const nextBeat = (last: number, rng: Rng): number => (last + 1 + rng.int(BEATS - 1)) % BEATS;

/** Slow change of the gusts, 0 to 1. Sines without a common period never repeat in a way that the ear can notice. */
export function gustiness(t: number): number {
  const s = 0.5 + 0.23 * Math.sin(t * 0.61) + 0.17 * Math.sin(t * 1.37 + 1.9) + 0.1 * Math.sin(t * 2.93 + 4.2);
  return clamp01(s);
}

/** Loudness and pitch of the parts of the wind. The noise of air rises steeply with its speed. */
export function windMix(s: FlightState, t: number): WindMix {
  const v = clamp01(s.airspeed / 38);
  // Wind profile over a town: slow between the houses, about 1.6 times the 10 m value at the tower top.
  const profile = Math.min(1.7, Math.max(0.35, (Math.max(1, s.height) / 10) ** 0.2));
  const w = clamp01(((s.wind + (Math.max(s.gust, s.wind) - s.wind) * gustiness(t)) * profile) / 26);
  const near = s.first ? 1.2 * AIR : AIR;
  return {
    rush: near * 1.35 * v ** 1.6,
    rushHertz: (290 + 620 * v) * (1 - 0.2 * s.wet),
    roar: near * 2.4 * clamp01((s.airspeed - 13) / 25) ** 1.5,
    whistle: near * 0.1 * clamp01((s.airspeed - 21) / 17) ** 1.6,
    whistleHertz: 1500 + 900 * v + 160 * Math.sin(t * 2.1),
    weather: WEATHER * (0.09 + 1.05 * w ** 1.35),
    weatherHertz: 210 + 420 * w + 90 * gustiness(t * 1.7 + 11),
  };
}

export class FlightSound {
  private readonly beats: AudioBuffer[] = [];
  private readonly rush: BiquadFilterNode;
  private readonly rushGain: GainNode;
  private readonly roarGain: GainNode;
  private readonly whistle: BiquadFilterNode;
  private readonly whistleGain: GainNode;
  private readonly weather: BiquadFilterNode;
  private readonly weatherGain: GainNode;
  private readonly flaps: GainNode;
  private readonly rng = new Rng(5);
  private beat = 0;
  private side = 1;

  constructor(private readonly audio: BaseAudioContext, out: AudioNode) {
    const rate = audio.sampleRate;
    // Two different channels: the wind is all around the head, not in the middle of it.
    const wide = audio.createBuffer(2, Math.round(rate * 5), rate);
    wide.copyToChannel(noise(rate, 5, 11), 0);
    wide.copyToChannel(noise(rate, 5, 12), 1);
    const source = (offset: number) => {
      const s = audio.createBufferSource();
      s.buffer = wide;
      s.loop = true;
      s.start(0, offset);
      return s;
    };
    const filter = (type: BiquadFilterType, hertz: number, q: number) => {
      const f = audio.createBiquadFilter();
      f.type = type;
      f.frequency.value = hertz;
      f.Q.value = q;
      return f;
    };
    const gain = (value: number) => {
      const g = audio.createGain();
      g.gain.value = value;
      return g;
    };
    const near = source(0);
    this.rush = filter('bandpass', 500, 0.55);
    this.rushGain = gain(0);
    near.connect(this.rush).connect(this.rushGain).connect(out);
    this.roarGain = gain(0);
    near.connect(filter('lowpass', 190, 0.5)).connect(this.roarGain).connect(out);
    this.whistle = filter('bandpass', 1900, 9);
    this.whistleGain = gain(0);
    near.connect(this.whistle).connect(this.whistleGain).connect(out);

    this.weather = filter('bandpass', 300, 0.7);
    this.weatherGain = gain(0);
    source(2.3).connect(this.weather).connect(filter('lowpass', 900, 0.4)).connect(this.weatherGain).connect(out);

    this.flaps = gain(1);
    this.flaps.connect(out);
    for (let i = 0; i < BEATS; i++) {
      const data = flap(rate, i + 1);
      const b = audio.createBuffer(1, data.length, rate);
      b.copyToChannel(data, 0);
      this.beats.push(b);
    }
  }

  /** Follows the flight. Call it about 20 times a second. */
  set(state: FlightState, t: number): void {
    const m = windMix(state, t);
    const to = (p: AudioParam, v: number, time: number) => p.setTargetAtTime(v, t, time);
    to(this.rushGain.gain, m.rush, 0.12);
    to(this.rush.frequency, m.rushHertz, 0.12);
    to(this.roarGain.gain, m.roar, 0.18);
    to(this.whistleGain.gain, m.whistle, 0.25);
    to(this.whistle.frequency, m.whistleHertz, 0.2);
    to(this.weatherGain.gain, m.weather, 0.35);
    to(this.weather.frequency, m.weatherHertz, 0.35);
  }

  /** One down stroke. power: 0 to 1. */
  flap(power: number, first: boolean, t: number): void {
    const p = clamp01(power);
    const source = this.audio.createBufferSource();
    // Never the same beat twice in a row. A strong beat is quicker and brighter, a relaxed one is slow and soft.
    this.beat = nextBeat(this.beat, this.rng);
    source.buffer = this.beats[this.beat]!;
    source.playbackRate.value = 0.86 + 0.26 * p;
    const g = this.audio.createGain();
    g.gain.value = (0.2 + 0.5 * p) * (first ? 1.15 : 1);
    this.side = -this.side;
    source.connect(g);
    if ('createStereoPanner' in this.audio) {
      const pan = this.audio.createStereoPanner();
      pan.pan.value = 0.12 * this.side;
      g.connect(pan).connect(this.flaps);
    } else g.connect(this.flaps);
    source.start(t);
  }
}
