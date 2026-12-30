/**
 * Sound of the game. The first part is ready: wing beats and wind, all made by code (no download).
 * Effects, city and sea beds and the voices follow. Keep the export names.
 */
import type { AudioApi, GameContext, GameSystem } from '../core/contracts';
import { FlightSound, type FlightState } from './flight';

const STEP = 0.05;

export class Audio implements GameSystem, AudioApi {
  readonly name = 'audio';
  private audio: AudioContext | null = null;
  private master: GainNode | null = null;
  private flight: FlightSound | null = null;
  private game: GameContext | null = null;
  private wait = 0;
  private isMuted = false;
  private level = 0.8;
  private readonly state: FlightState = { airspeed: 0, wind: 0, gust: 0, height: 0, wet: 0, first: false };

  init(ctx: GameContext): void {
    this.game = ctx;
    ctx.events.on('player:flap', ({ power }) => {
      if (this.running) this.flight!.flap(power, ctx.player.view === 'first', this.audio!.currentTime);
    });
    ctx.events.on('game:pause', () => this.fade());
    ctx.events.on('game:resume', () => this.unlock());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.audio?.suspend().catch(() => undefined);
      else if (this.audio && !ctx.paused) this.unlock();
    });
  }

  get muted(): boolean {
    return this.isMuted;
  }
  set muted(v: boolean) {
    this.isMuted = v;
    this.fade();
  }
  get volume(): number {
    return this.level;
  }
  set volume(v: number) {
    this.level = Math.min(1, Math.max(0, v));
    this.fade();
  }

  private get running(): boolean {
    return this.audio?.state === 'running' && !this.isMuted;
  }

  /** Browsers allow sound only after a key, click or touch. Without sound the game continues. */
  unlock(): void {
    try {
      this.audio ??= this.build();
      if (this.audio.state !== 'running') void this.audio.resume().catch(() => undefined);
    } catch (error) {
      console.warn('No sound:', error);
    }
    this.fade();
  }

  private build(): AudioContext {
    const audio = new AudioContext({ latencyHint: 'interactive' });
    this.master = audio.createGain();
    this.master.gain.value = 0;
    // Gentle limiter: strong beats in a storm must not distort.
    const limit = audio.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 8;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.18;
    this.master.connect(limit).connect(audio.destination);
    this.flight = new FlightSound(audio, this.master);
    // A browser that still waits for a gesture gets another chance with the next one.
    const again = () => {
      if (audio.state === 'suspended' && !document.hidden) void audio.resume().catch(() => undefined);
    };
    for (const type of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(type, again, { passive: true });
    return audio;
  }

  private fade(): void {
    if (!this.audio || !this.master) return;
    const quiet = this.isMuted || (this.game?.paused ?? true);
    this.master.gain.setTargetAtTime(quiet ? 0 : this.level, this.audio.currentTime, quiet ? 0.08 : 0.25);
  }

  update(dt: number, ctx: GameContext): void {
    this.wait -= dt;
    if (ctx.paused || this.wait > 0 || !this.running) return;
    this.wait = STEP;
    const { player, env } = ctx;
    const s = this.state;
    s.airspeed = player.mode === 'perched' || player.mode === 'floating' ? 0 : player.airspeed;
    s.wind = Math.hypot(env.wind.x, env.wind.z);
    s.gust = env.gust;
    // Height over the streets (about 3 m above the sea), not over the perch: the top of the tower is a windy place.
    s.height = player.position.y - 3;
    s.wet = Math.min(1, env.rain / 4);
    s.first = player.view === 'first';
    this.flight!.set(s, this.audio!.currentTime);
  }

  play(): void {}
  say(): string | null {
    return null;
  }
}
