/** The railway. This file is the only part that comes with the start of the game; the trains and tracks follow later. */
import { again } from '../core/again';
import type { GameContext, GameSystem } from '../core/contracts';
import type { Railway } from './railway';

export class Rail implements GameSystem {
  readonly name = 'rail';
  part: Railway | null = null;
  private state: 'none' | 'loading' | 'ready' = 'none';

  update(dt: number, ctx: GameContext): void {
    if (this.state === 'ready') return this.part!.update(dt, ctx);
    // The city comes first.
    if (this.state === 'loading' || !ctx.world.ready || ctx.paused) return;
    this.state = 'loading';
    void again(() => import('./railway')).then(async ({ Railway }) => {
      const part = new Railway();
      await part.init(ctx);
      this.part = part;
      this.state = 'ready';
    }).catch((error: unknown) => console.warn('The railway did not load', error));
  }
}
