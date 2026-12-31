/** The railway. This file is the only part that comes with the start of the game; the trains and tracks follow later. */
import { again } from '../core/again';
import type { GameContext, GameSystem } from '../core/contracts';
import type { Railway } from './railway';

/** Seconds between two rounds of tries. */
const LATER = 30;

export class Rail implements GameSystem {
  readonly name = 'rail';
  part: Railway | null = null;
  /** Seconds until the next try, after a connection that was away for longer. */
  private wait = 0;
  private state: 'none' | 'loading' | 'ready' = 'none';

  update(dt: number, ctx: GameContext): void {
    if (this.state === 'ready') return this.part!.update(dt, ctx);
    // The city comes first.
    this.wait -= dt;
    if (this.state === 'loading' || this.wait > 0 || !ctx.world.ready || ctx.paused) return;
    this.state = 'loading';
    void again(() => import('./railway')).then(async ({ Railway }) => {
      const part = new Railway();
      await part.init(ctx);
      this.part = part;
      this.state = 'ready';
    }).catch((error: unknown) => {
      console.warn('The railway did not load', error);
      this.state = 'none';
      this.wait = LATER;
    });
  }
}
