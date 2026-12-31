/**
 * Engines and wheels of the vehicles and boats near the gull. A small pool of voices follows the loudest ones. The pitch
 * comes from the speed and the gears, and from the Doppler effect of both movements: the vehicle and the gull.
 */
import type { GameContext, SoundSource } from '../core/contracts';
import { hash2 } from '../core/rng';
import type { Bank } from './bank';
import type { Shots } from './shots';
import { carry, doppler, Place, type Ear } from './space';

interface Motor {
  readonly engine: string;
  /** Loudness of the engine when it idles and when it pulls, and of the wheels at 13 m/s. */
  readonly idle: number;
  readonly pull: number;
  readonly wheels: number;
  readonly rolling?: string;
  /** Speed of the loop when the engine idles and at its highest turns. */
  readonly low: number;
  readonly high: number;
  /** Top speed of each gear, m/s. None: the pitch follows the speed directly up to `top`. */
  readonly gears?: readonly number[];
  readonly top?: number;
  readonly full: number;
  readonly reach: number;
}

/** Traffic against the rest of the mix: a car that passes at 6 m is a little quieter than a voice at 3 m. */
const LOUD = 2.2;

const GEARS = [5.5, 10, 15, 21, 40];
const HEAVY = [3, 5.5, 8.5, 12, 16, 26];
const PETROL: Motor = { engine: 'engine-petrol', idle: 0.13, pull: 0.36, wheels: 0.4, low: 0.62, high: 1.75, gears: GEARS, full: 4.5, reach: 110 };

export const MOTORS: Readonly<Record<string, Motor>> = {
  hatch: PETROL,
  saloon: PETROL,
  suv: { ...PETROL, pull: 0.4, wheels: 0.46, low: 0.56, high: 1.6 },
  estate: PETROL,
  /** Very quiet when it starts, only wheels at speed. */
  electric: { engine: 'engine-scooter', idle: 0, pull: 0.07, wheels: 0.4, low: 0.35, high: 1.5, top: 15, full: 4.5, reach: 90 },
  taxi: { ...PETROL, engine: 'engine-diesel', idle: 0.17, low: 0.6, high: 1.5 },
  van: { engine: 'engine-diesel', idle: 0.2, pull: 0.46, wheels: 0.5, low: 0.58, high: 1.55, gears: GEARS, full: 5, reach: 130 },
  ambulance: { engine: 'engine-diesel', idle: 0.22, pull: 0.5, wheels: 0.52, low: 0.54, high: 1.5, gears: GEARS, full: 5, reach: 130 },
  lorry: { engine: 'engine-lorry', idle: 0.3, pull: 0.72, wheels: 0.66, low: 0.52, high: 1.35, gears: HEAVY, full: 6, reach: 170 },
  artic: { engine: 'engine-lorry', idle: 0.34, pull: 0.85, wheels: 0.8, low: 0.48, high: 1.25, gears: HEAVY, full: 7, reach: 190 },
  bus: { engine: 'engine-bus', idle: 0.28, pull: 0.62, wheels: 0.55, low: 0.55, high: 1.45, gears: HEAVY, full: 6, reach: 150 },
  doubledecker: { engine: 'engine-bus', idle: 0.3, pull: 0.68, wheels: 0.58, low: 0.5, high: 1.38, gears: HEAVY, full: 6, reach: 160 },
  motorcycle: { engine: 'engine-motorbike', idle: 0.24, pull: 0.72, wheels: 0.2, low: 0.55, high: 2.2, gears: [8, 14, 20, 40], full: 5, reach: 190 },
  bicycle: { engine: 'engine-bicycle', idle: 0, pull: 0.12, wheels: 0, low: 0.35, high: 1.5, top: 7, full: 2.5, reach: 26 },
  ebike: { engine: 'engine-bicycle', idle: 0, pull: 0.12, wheels: 0, low: 0.35, high: 1.5, top: 7, full: 2.5, reach: 26 },
  escooter: { engine: 'engine-scooter', idle: 0, pull: 0.12, wheels: 0, low: 0.4, high: 1.25, top: 6, full: 3, reach: 40 },
  ferry: { engine: 'engine-boat', idle: 0.3, pull: 0.55, wheels: 0.5, rolling: 'wake', low: 0.7, high: 1.35, top: 6, full: 14, reach: 320 },
  bigferry: { engine: 'engine-boat', idle: 0.4, pull: 0.65, wheels: 0.7, rolling: 'wake', low: 0.45, high: 0.75, top: 9, full: 40, reach: 700 },
  ship: { engine: 'engine-boat', idle: 0.4, pull: 0.6, wheels: 0.7, rolling: 'wake', low: 0.4, high: 0.7, top: 9, full: 40, reach: 700 },
  hovercraft: { engine: 'engine-hovercraft', idle: 0.7, pull: 1.7, wheels: 0, low: 0.6, high: 1.12, top: 18, full: 26, reach: 1100 },
  fishing: { engine: 'engine-boat', idle: 0.26, pull: 0.5, wheels: 0.35, rolling: 'wake', low: 0.6, high: 1.2, top: 5, full: 9, reach: 230 },
  patrol: { engine: 'engine-boat', idle: 0.28, pull: 0.62, wheels: 0.6, rolling: 'wake', low: 0.7, high: 1.7, top: 13, full: 10, reach: 300 },
  /** Hum of the electric motors, and wheels over the joints of the rails. */
  train: { engine: 'engine-scooter', idle: 0.04, pull: 0.34, wheels: 0.6, rolling: 'rails', low: 0.32, high: 0.9, top: 26, full: 9, reach: 280 },
  dieseltrain: { engine: 'engine-lorry', idle: 0.42, pull: 0.95, wheels: 0.6, rolling: 'rails', low: 0.62, high: 1.15, top: 26, full: 9, reach: 300 },
  yacht: { engine: '', idle: 0, pull: 0, wheels: 0.32, rolling: 'wake', low: 1, high: 1, top: 5, full: 7, reach: 90 },
};

/** Which engine a vehicle has. About every eighth car in the city is electric. */
export function motorFor(kind: string, id: number): Motor {
  if ((kind === 'hatch' || kind === 'suv' || kind === 'saloon') && hash2(id, 77) < 0.12) return MOTORS.electric!;
  const motor = MOTORS[kind];
  if (motor) return motor;
  if (/hover/i.test(kind)) return MOTORS.hovercraft!;
  if (/yacht|sail|swan|row/i.test(kind)) return MOTORS.yacht!;
  if (/boat|ferry|tug|trawler/i.test(kind)) return MOTORS.ferry!;
  return PETROL;
}

/** Speed of the engine loop: it climbs in each gear and falls back at the change. */
export function engineRate(m: Motor, v: number): number {
  const speed = Math.abs(v);
  if (!m.gears) return m.low + (m.high - m.low) * Math.min(1.1, speed / (m.top ?? 10));
  let from = 0;
  for (let g = 0; g < m.gears.length; g++) {
    const to = m.gears[g]!;
    if (speed < to || g === m.gears.length - 1) {
      // After a change the engine starts at the turns that the next gear gives, not at idle.
      const start = g === 0 ? 0 : 0.34 + 0.05 * g;
      return m.low + (m.high - m.low) * (start + (1 - start) * 0.92 * Math.min(1, (speed - from) / (to - from)));
    }
    from = to;
  }
  return m.low;
}

const loudest = (m: Motor, v: number) => Math.max(m.idle, m.pull * 0.6, m.wheels * Math.min(1.5, (Math.abs(v) / 13) ** 1.4));

class Voice {
  source: SoundSource | null = null;
  motor: Motor = PETROL;
  id = -1;
  /** The pool gave this voice free; it fades out until this time. */
  freeAt = 0;
  distance = 0;
  approach = 0;
  rate = 0;
  pull = 0;
  stood = true;
  score = 0;
  readonly place: Place;
  readonly engine: GainNode;
  readonly wheels: GainNode;
  readonly spray: GainNode;
  private readonly nodes: AudioBufferSourceNode[] = [];
  private motorNode: AudioBufferSourceNode | null = null;
  private wheelNode: AudioBufferSourceNode | null = null;

  constructor(private readonly audio: BaseAudioContext, private readonly bank: Bank, out: AudioNode, hrtf: boolean) {
    this.place = new Place(audio, out, hrtf);
    const gain = () => {
      const g = audio.createGain();
      g.gain.value = 0;
      g.connect(this.place.input);
      return g;
    };
    this.engine = gain();
    this.wheels = gain();
    this.spray = gain();
  }

  private loop(name: string, out: AudioNode, t: number, seed: number): AudioBufferSourceNode | null {
    const buffer = name ? this.bank.get(name) : null;
    if (!buffer) return null;
    const node = this.audio.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(out);
    node.start(t, seed * buffer.duration);
    this.nodes.push(node);
    return node;
  }

  start(source: SoundSource, motor: Motor, ear: Ear, t: number): void {
    this.source = source;
    this.motor = motor;
    this.id = source.id;
    this.approach = 0;
    this.pull = 0;
    this.rate = engineRate(motor, source.v);
    this.stood = Math.abs(source.v) < 0.3;
    this.distance = ear.look(source.pose.x, source.pose.y, source.pose.z);
    this.place.restart();
    this.place.set(ear, 0, t);
    const seed = hash2(source.id, 5);
    this.motorNode = this.loop(motor.engine, this.engine, t, seed);
    if (motor.wheels > 0) this.wheelNode = this.loop(motor.rolling ?? 'tyres', this.wheels, t, seed);
    if (motor.wheels > 0 && !motor.rolling) this.loop('tyres-wet', this.spray, t, seed);
    for (const g of [this.engine, this.wheels, this.spray]) g.gain.setValueAtTime(0, t);
  }

  /** Fades out. The voice is free again after a moment. */
  release(t: number): void {
    this.source = null;
    this.id = -1;
    this.freeAt = t + 0.4;
    this.place.input.gain.setTargetAtTime(0, t, 0.07);
    for (const n of this.nodes) n.stop(t + 0.38);
    this.nodes.length = 0;
    this.motorNode = this.wheelNode = null;
  }

  update(ear: Ear, dt: number, t: number, wet: number): void {
    const { source, motor: m } = this;
    if (!source) return;
    const d = ear.look(source.pose.x, source.pose.y + 0.6, source.pose.z);
    // The change of the distance has both movements in it. A jump of the bird (map) is not a movement.
    const approach = (this.distance - d) / Math.max(0.01, dt);
    this.distance = d;
    if (Math.abs(approach) < 90) this.approach += (approach - this.approach) * Math.min(1, dt * 7);
    const shift = doppler(this.approach);
    const v = Math.abs(source.v);
    this.rate += (engineRate(m, v) - this.rate) * Math.min(1, dt * 5);
    // The driver pushes the pedal when the vehicle gets faster, and a little to hold its speed.
    const push = Math.min(1, Math.max(0, (source.a ?? 0) / 1.4) + 0.3 * Math.min(1, v / 12));
    this.pull += (push - this.pull) * Math.min(1, dt * 4);
    this.motorNode?.playbackRate.setTargetAtTime(this.rate * shift, t, 0.06);
    this.wheelNode?.playbackRate.setTargetAtTime((0.75 + 0.35 * Math.min(1.4, v / 13)) * shift, t, 0.08);
    const still = m.idle === 0 ? Math.min(1, v / 1.5) : 1;
    const wheels = m.wheels * Math.min(1.6, (v / 13) ** 1.4);
    this.engine.gain.setTargetAtTime(still * (m.idle + (m.pull - m.idle) * this.pull), t, 0.1);
    this.wheels.gain.setTargetAtTime(wheels * (1 - 0.35 * wet), t, 0.1);
    this.spray.gain.setTargetAtTime(m.rolling ? 0 : wheels * wet * 0.85, t, 0.1);
    this.place.set(ear, LOUD * carry(d, m.full, m.reach), t);
  }

  get running(): boolean {
    return this.motorNode !== null || this.wheelNode !== null;
  }
}

export class Vehicles {
  private readonly voices: Voice[] = [];
  private readonly best: (SoundSource | null)[];
  private readonly bestScore: Float64Array;
  private wait = 0;

  constructor(audio: BaseAudioContext, private readonly bank: Bank, private readonly shots: Shots, private readonly out: AudioNode, hrtf: boolean, readonly most: number, private readonly ctx: GameContext) {
    // Two more than the limit, so that a new vehicle does not wait for the end of a fade.
    for (let i = 0; i < most + 2; i++) this.voices.push(new Voice(audio, bank, out, hrtf));
    this.best = new Array<SoundSource | null>(most).fill(null);
    this.bestScore = new Float64Array(most);
  }

  update(dt: number, t: number, ear: Ear): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.25;
      this.choose(t, ear);
    }
    const wet = this.ctx.env.wetness;
    for (const v of this.voices) {
      if (!v.source) continue;
      v.update(ear, dt, t, wet);
      this.stops(v);
    }
  }

  /** Air brakes and doors of buses, air brakes of lorries. */
  private stops(v: Voice): void {
    const s = v.source!;
    const stands = Math.abs(s.v) < 0.12;
    const heavy = s.kind === 'bus' || s.kind === 'doubledecker' || s.kind === 'lorry' || s.kind === 'artic';
    if (heavy && stands && !v.stood) {
      const buffer = this.bank.get('air-brake');
      if (buffer) this.shots.at(buffer, this.out, s.pose.x, s.pose.y + 0.5, s.pose.z, { gain: 0.3, full: 5, reach: 90, delay: 0.35 });
    }
    if (stands && !v.stood && /train/.test(s.kind)) {
      const buffer = this.bank.get('bus-doors');
      if (buffer) this.shots.at(buffer, this.out, s.pose.x, s.pose.y + 1.5, s.pose.z, { gain: 0.3, full: 5, reach: 80, delay: 5 });
    }
    v.stood = stands || (v.stood && Math.abs(s.v) < 1);
  }

  private consider(list: readonly SoundSource[] | undefined, ear: Ear): void {
    if (!list) return;
    const { best, bestScore } = this;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!;
      const m = motorFor(s.kind, s.id);
      const d = Math.hypot(s.pose.x - ear.x, s.pose.y - ear.y, s.pose.z - ear.z);
      if (d >= m.reach) continue;
      let score = loudest(m, s.v) * carry(d, m.full, m.reach);
      if (score < 0.004) continue;
      // The ones that already sound have a small advantage: no switching to and fro.
      for (const v of this.voices) if (v.id === s.id && v.source === s) score *= 1.35;
      let k = best.length - 1;
      if (score <= bestScore[k]!) continue;
      while (k > 0 && score > bestScore[k - 1]!) {
        best[k] = best[k - 1]!;
        bestScore[k] = bestScore[k - 1]!;
        k--;
      }
      best[k] = s;
      bestScore[k] = score;
    }
  }

  private choose(t: number, ear: Ear): void {
    const { best, bestScore, voices } = this;
    best.fill(null);
    bestScore.fill(0);
    this.consider(this.ctx.life.vehicles, ear);
    this.consider(this.ctx.life.boats, ear);
    this.consider(this.ctx.life.trains, ear);
    for (const v of voices) if (v.source && (!best.includes(v.source) || v.source.id !== v.id || !v.running)) v.release(t);
    for (const s of best) {
      if (!s || voices.some((v) => v.source === s)) continue;
      const free = voices.find((v) => !v.source && t >= v.freeAt);
      if (free) free.start(s, motorFor(s.kind, s.id), ear, t);
    }
  }

  get sounding(): number {
    return this.voices.reduce((n, v) => n + (v.source ? 1 : 0), 0);
  }
}
