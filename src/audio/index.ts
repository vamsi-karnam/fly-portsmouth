/**
 * Sound of the game. This file is the switch: it opens the sound at the first gesture, follows pause, mute and volume,
 * and closes it while the page is hidden. The sounds themselves are in engine.ts.
 * If anything fails here, the game goes on without sound.
 */
import type { AudioApi, GameContext, GameSystem, LineGroup, SoundId } from '../core/contracts';
import { SCREEN_SOUNDS } from './effects';
import { Engine } from './engine';

const STEP = 0.05;
/** Seconds of pause before the sound hardware may rest. */
const REST = 4;

type Position = { readonly x: number; readonly y: number; readonly z: number };

const open = (): AudioContext => new AudioContext({ latencyHint: 'interactive' });

export class Audio implements GameSystem, AudioApi {
  readonly name = 'audio';
  private audio: AudioContext | null = null;
  private engine: Engine | null = null;
  private game: GameContext | null = null;
  private wait = 0;
  private isMuted = false;
  private level = 0.8;
  private restIn: ReturnType<typeof setTimeout> | undefined;
  private broken = false;
  private device: AudioContext | null = null;

  init(ctx: GameContext): void {
    this.game = ctx;
    this.engine = new Engine(ctx);
    ctx.events.on('game:pause', () => this.fade());
    ctx.events.on('game:resume', () => this.unlock());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.audio?.suspend().catch(() => undefined);
      else if (this.audio && !ctx.paused) this.unlock();
    });
    setTimeout(() => this.prepare());
  }

  /**
   * Opening the sound hardware and building all the nodes takes 0.3 seconds. This happens behind the loading screen, in two
   * steps, so the first wing beat does not stop the picture. The browser keeps it silent until the player starts.
   */
  private prepare(): void {
    const attempt = (work: () => void) => {
      // A failure here is no problem: unlock() tries again and reports it.
      try {
        if (!this.audio && !this.broken) work();
      } catch {}
    };
    attempt(() => void (this.device ??= open()));
    setTimeout(() => attempt(() => {
      this.audio = this.build();
      // Some browsers let it run at once. The title does not need it.
      if (this.game?.paused) this.rest();
    }));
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
    this.level = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
    this.fade();
  }

  private get running(): boolean {
    return this.audio?.state === 'running' && !this.isMuted && !this.broken;
  }

  /** Browsers allow sound only after a key, click or touch. */
  unlock(): void {
    if (this.broken) return;
    try {
      this.audio ??= this.build();
      this.engine!.fetch();
      this.wake();
    } catch (error) {
      this.stop(error);
    }
    this.fade();
  }

  private stop(error: unknown): void {
    this.broken = true;
    console.warn('No sound:', error);
    void this.audio?.suspend().catch(() => undefined);
  }

  private wake(): void {
    if (this.audio && this.audio.state !== 'running' && !document.hidden) void this.audio.resume().catch(() => undefined);
  }

  private build(): AudioContext {
    const audio = (this.device ??= open());
    this.engine!.connect(audio);
    // A browser that still waits for a gesture, or a phone after a call, gets another chance with the next touch.
    const again = () => {
      if (!this.game?.paused) this.wake();
    };
    for (const type of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(type, again, { passive: true, capture: true });
    return audio;
  }

  private fade(): void {
    const mixer = this.engine?.mixer;
    if (!mixer) return;
    const paused = this.game?.paused ?? true;
    mixer.volume(this.isMuted ? 0 : this.level);
    mixer.run(!paused);
    clearTimeout(this.restIn);
    if (paused) this.rest();
  }

  /** A paused game does not need the sound hardware. */
  private rest(): void {
    clearTimeout(this.restIn);
    this.restIn = setTimeout(() => {
      if (this.game?.paused) void this.audio?.suspend().catch(() => undefined);
    }, REST * 1000);
  }

  update(dt: number, ctx: GameContext): void {
    if (ctx.paused) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    // The real time since the last step, but never more than two steps after a slow frame.
    const step = Math.min(2 * STEP, STEP - this.wait);
    this.wait = STEP;
    if (!this.running) return;
    try {
      this.engine!.tick(step);
    } catch (error) {
      this.stop(error);
    }
  }

  play(id: SoundId, at?: Position, gain = 1): void {
    if (!this.audio || this.isMuted || this.broken) return;
    if (SCREEN_SOUNDS.has(id) && this.game?.paused) {
      this.wake();
      this.rest();
    } else if (this.audio.state !== 'running') return;
    this.engine!.play(id, at, gain);
  }

  hushFireworks(): void {
    this.engine?.hushFireworks();
  }

  say(group: LineGroup, at: Position, voice: number): string | null {
    return this.engine?.say(group, at, voice, this.running) ?? null;
  }
}
