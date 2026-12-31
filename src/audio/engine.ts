/** Puts all sounds together: one set of loudspeaker nodes, one listener, and the messages of the game. */
import { Vector3 } from 'three';
import type { Carrier, GameContext, LineGroup, SoundId, SoundSource } from '../core/contracts';
import { Rng } from '../core/rng';
import { Ambience } from './ambience';
import { Bank } from './bank';
import { EFFECTS, GULL_CALLS, SCREEN_SOUNDS } from './effects';
import { FlightSound, type FlightState } from './flight';
import { Gulls } from './gulls';
import { Mixer } from './mixer';
import { Murmur } from './murmur';
import { Sea } from './sea';
import { Shots } from './shots';
import { Ear } from './space';
import { Vehicles } from './vehicles';
import { Voices } from './voices';

type Position = { readonly x: number; readonly y: number; readonly z: number };

const HORNS: Record<Carrier['kind'], SoundId> = { car: 'horn-car', van: 'horn-van', bus: 'horn-bus', lorry: 'horn-lorry', boat: 'horn-ferry', ferry: 'horn-ferry' };

export class Engine {
  readonly ear = new Ear();
  mixer: Mixer | null = null;
  audio: BaseAudioContext | null = null;
  bank!: Bank;
  shots!: Shots;
  gulls!: Gulls;
  vehicles!: Vehicles;
  ambience!: Ambience;
  sea!: Sea;
  readonly voices: Voices;
  private bells!: Shots;
  private quiet!: Shots;
  private fireworks!: Shots;
  murmur!: Murmur;
  private flight!: FlightSound;
  private readonly rng: Rng;
  private readonly state: FlightState = { airspeed: 0, wind: 0, gust: 0, height: 0, wet: 0, first: false };
  private readonly recent = new Map<SoundId, { t: number; x: number; z: number }>();
  private warping = false;
  private later: { at: number; run: () => void }[] = [];
  private age = 0;
  private stocked = false;
  /** Messages of the game make sound only while somebody can hear it. */
  live = (): boolean => this.audio?.state === 'running' && !this.ctx.audio.muted;

  constructor(private readonly ctx: GameContext) {
    this.rng = new Rng(ctx.options.seed * 101 + 3);
    this.voices = new Voices(new Rng(ctx.options.seed * 211 + 5));
    this.listen();
  }

  /** Builds the sound graph. Works with a live and with an offline context. */
  connect(audio: BaseAudioContext): void {
    const { ctx, ear, rng } = this;
    const small = ctx.quality.touch || ctx.quality.level === 'low';
    const hrtf = !small;
    this.audio = audio;
    const mixer = (this.mixer = new Mixer(audio));
    this.flight = new FlightSound(audio, mixer.flight);
    this.bank = new Bank(audio);
    this.shots = new Shots(audio, ear, hrtf, small ? 8 : 16);
    // Bells and waves overlap by nature. They get their own room, so they never push out a horn.
    this.bells = new Shots(audio, ear, false, small ? 8 : 14);
    this.quiet = new Shots(audio, ear, hrtf, small ? 6 : 10);
    // At the tower a bang is on its way for five seconds, so many of them wait here at the same time.
    this.fireworks = new Shots(audio, ear, false, small ? 10 : 20);
    this.gulls = new Gulls(audio, this.quiet, rng);
    this.voices.connect(audio, mixer.voices, hrtf);
    const murmur = (this.murmur = new Murmur(audio, this.voices.packs));
    this.sea = new Sea(audio, this.bank, this.quiet, mixer.beds, ctx, rng);
    this.vehicles = new Vehicles(audio, this.bank, this.shots, mixer.world, hrtf, small ? 8 : 14, ctx);
    this.ambience = new Ambience(audio, this.bank, this.quiet, this.bells, this.gulls, this.sea, murmur, mixer.beds, mixer.world, hrtf, ctx, rng);
    // Things that must react at once are made first.
    this.bank.want('crunch-0', 'gulp', 'splash-0', 'splat-0', 'city-hum', 'sea-bed', 'engine-petrol', 'tyres', 'horn-car-0', 'horn-car-1', 'postcard', 'shutter', 'challenge-start', 'clock-swish');
  }

  /** The recordings and the first voices are downloads, so they wait until the player starts. */
  fetch(): void {
    void this.gulls.pack.load();
    void this.voices.packs[0]!.load();
  }

  private listen(): void {
    const { events } = this.ctx;
    const live = () => this.live();
    events.on('player:flap', ({ power }) => {
      if (live()) this.flight.flap(power, this.ctx.player.view === 'first', this.audio!.currentTime);
    });
    events.on('player:squawk', () => {
      if (live()) this.squawk();
    });
    events.on('player:splash', ({ at }) => live() && this.play('splash', at));
    events.on('player:bump', ({ speed }) => live() && this.bump(speed));
    events.on('snatch:contact', ({ target, success }) => {
      if (live() && success && target.kind === 'food') this.play('crunch');
    });
    events.on('snatch:end', ({ success }) => live() && success && this.play('gulp'));
    events.on('life:splat', ({ at }) => live() && this.play('splat', at));
    events.on('life:horn', ({ at, kind }) => live() && this.play(HORNS[kind], at));
    events.on('player:dodge', ({ source }) => live() && this.warn(source));
    // These can come while the game is paused, so they go through the switch, which wakes the sound.
    events.on('postcard:found', () => this.ctx.audio.play('postcard'));
    events.on('challenge:start', ({ id }) => {
      this.ctx.audio.play('challenge-start');
      // The words at the end of this one are a small file of their own.
      if (id === 'passport') this.voices.load('praise');
    });
    events.on('challenge:end', ({ success }) => this.ctx.audio.play(success ? 'challenge-win' : 'challenge-end'));
  }

  /** The bird jumped away in front of a vehicle: the driver uses the horn, a cyclist the bell, and the gull complains. */
  private warn({ kind, pose }: SoundSource): void {
    const { x, y, z } = pose;
    const id: SoundId = /cycle$|bike|scooter/.test(kind) && kind !== 'motorcycle' ? 'bike-bell'
      : /bus|decker/.test(kind) ? 'horn-bus' : /lorry|artic/.test(kind) ? 'horn-lorry' : /van|ambulance/.test(kind) ? 'horn-van'
      : /ferry|hovercraft|ship/.test(kind) ? 'horn-ferry' : /yacht|fishing|patrol/.test(kind) ? 'splash' : 'horn-car';
    this.play(id, new Vector3(x, y + 1, z));
    this.after(0.25, () => this.gulls.own('alarm', this.mixer!.world, 0.5));
  }

  /** The player calls. Wild gulls often answer. */
  squawk(): void {
    const sits = this.ctx.player.mode === 'perched' || this.ctx.player.mode === 'riding';
    const dice = this.rng.next();
    this.gulls.own(sits && dice < 0.4 ? 'cry' : dice < 0.86 ? 'squawk' : 'alarm', this.mixer!.world, 0.62);
    if (this.rng.chance(0.45)) this.after(this.rng.range(1.1, 2.6), () => this.ambience.wildGull(this.ear, this.rng.chance(0.35) ? 'cry' : 'flight', 30, 120));
  }

  /** The gull bumps into something: a soft body, no metal. */
  private bump(speed: number): void {
    const buffer = this.bank.take('splat', 1, this.rng);
    if (buffer) this.shots.flat(buffer, this.mixer!.world, { gain: Math.min(0.35, 0.08 + speed * 0.015), rate: 0.55, length: 0.12 });
  }

  private after(seconds: number, run: () => void): void {
    if (this.later.length < 12) this.later.push({ at: this.age + seconds, run });
  }

  /** `again`: a sound that is not made yet comes a moment later instead of never. */
  play(id: SoundId, at?: Position, gain = 1, again = 4): void {
    const { mixer, audio } = this;
    if (!mixer || !audio) return;
    if (id === 'flap') return this.flight.flap(0.6, this.ctx.player.view === 'first', audio.currentTime);
    const call = GULL_CALLS[id];
    if (call) {
      if (at) this.gulls.wild(call, mixer.world, at.x, at.y, at.z, this.rng.range(0.92, 1.08), { gain: 0.7 * gain, full: 9, reach: 420 });
      else this.gulls.own(call, mixer.world, 0.62 * gain);
      return;
    }
    const e = EFFECTS[id];
    if (!e || (again === 4 && this.repeated(id, at))) return;
    const buffer = e.takes ? this.bank.take(e.sound, e.takes, this.rng) : this.bank.get(e.sound);
    if (!buffer) {
      const place = at && { x: at.x, y: at.y, z: at.z };
      if (again) this.after(0.1, () => this.play(id, place, gain, again - 1));
      return;
    }
    const vary = e.vary ?? 0;
    const rate = vary ? this.rng.range(1 - vary, 1 + vary) : 1;
    if (!at || SCREEN_SOUNDS.has(id)) this.shots.flat(buffer, SCREEN_SOUNDS.has(id) ? mixer.screens : mixer.world, { gain: e.gain * gain, rate });
    else (e.show ? this.fireworks : this.shots).at(buffer, mixer.world, at.x, at.y, at.z, { gain: e.gain * gain, rate, full: e.full, reach: e.reach, late: e.late });
  }

  hushFireworks(): void {
    this.fireworks.clear();
  }

  /** Two systems can report the same thing, one by a message and one by a call. It must sound once. */
  private repeated(id: SoundId, at?: Position): boolean {
    const t = this.audio!.currentTime;
    const last = this.recent.get(id);
    const x = at?.x ?? 0, z = at?.z ?? 0;
    if (last && t - last.t < 0.15 && Math.abs(last.x - x) + Math.abs(last.z - z) < 6) return true;
    if (last) Object.assign(last, { t, x, z });
    else this.recent.set(id, { t, x, z });
    return false;
  }

  say(group: LineGroup, at: Position, voice: number, audible: boolean): string | null {
    const { player } = this.ctx;
    const p = player.position;
    this.ear.move(p.x, p.y, p.z, this.heading());
    return this.voices.say(group, at, voice, this.ear, this.ctx.time, audible);
  }

  /** The camera shows what is left and right for the player, in both views. */
  private heading(): number {
    const e = this.ctx.camera.matrixWorld.elements;
    return Math.atan2(-e[8]!, e[10]!);
  }

  /** Follows the game, about 20 times a second. */
  tick(dt: number): void {
    const { ctx, ear } = this;
    const { player, env } = ctx;
    const t = this.audio!.currentTime;
    this.age += dt;
    const p = player.position;
    ear.move(p.x, p.y, p.z, this.heading());

    const s = this.state;
    s.airspeed = player.mode === 'perched' || player.mode === 'floating' ? 0 : player.airspeed;
    s.wind = Math.hypot(env.wind.x, env.wind.z);
    s.gust = env.gust;
    // Height over the streets (about 3 m above the sea), not over the perch: the top of the tower is a windy place.
    s.height = p.y - 3;
    s.wet = Math.min(1, env.rain / 4);
    s.first = player.view === 'first';
    this.flight.set(s, t);

    this.voices.update(ear, ctx.time, t);
    this.mixer!.duck(this.voices.duck, t);
    this.vehicles.update(dt, t, ear);
    this.sea.update(dt, t, ear);
    this.ambience.update(dt, t, ear);
    this.shots.update(t);
    this.quiet.update(t);
    this.bells.update(t);
    this.fireworks.update(t);

    if (env.clock.warping !== this.warping) {
      this.warping = env.clock.warping;
      if (this.warping) this.play('clock-swish');
    }
    for (let i = this.later.length - 1; i >= 0; i--) if (this.age >= this.later[i]!.at) this.later.splice(i, 1)[0]!.run();
    if (this.age > 8 && !this.stocked) {
      // Everything that must answer at once is made before somebody asks for it. Thunder waits for its weather, and fireworks for their night.
      this.stocked = true;
      for (const e of Object.values(EFFECTS)) if (!e.rare) e.takes ? this.bank.wantTakes(e.sound, e.takes) : this.bank.want(e.sound);
    }
    // The talk of the streets comes when the first rush of the start is over.
    if (this.age > 6 && this.voices.packs[0]!.loaded) void this.voices.packs[1]!.load();
  }
}
