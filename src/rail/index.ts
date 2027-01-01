/** The railway. This file is the only part that comes with the start of the game; the trains and tracks follow later. */
import { again, LATER } from '../core/again';
import type { GameContext, GameSystem } from '../core/contracts';
import type { Railway } from './railway';
import type { Seafront } from './seafront';

/** The train on the sea front loads when the gull is this near, metres. */
const SEASIDE = 2500;

export class Rail implements GameSystem {
  readonly name = 'rail';
  part: Railway | null = null;
  /** Seconds until the next try, after a connection that was away for longer. */
  private wait = 0;
  private state: 'none' | 'loading' | 'ready' = 'none';

  update(dt: number, ctx: GameContext): void {
    if (this.state === 'ready') {
      this.part!.update(dt, ctx);
      this.seaside(dt, ctx);
      return;
    }
    // The city comes first.
    this.wait -= dt;
    if (this.state === 'loading' || this.wait > 0 || !ctx.world.ready || ctx.paused) return;
    this.state = 'loading';
    void again(() => import('./railway')).then(async ({ Railway }) => {
      const part = new Railway();
      await part.init(ctx);
      this.part = part;
      this.state = 'ready';
    }, (error: unknown) => {
      console.warn('The railway did not load', error);
      this.state = 'none';
      this.wait = LATER;
    }).catch((error: unknown) => console.warn('The railway did not start', error));
  }

  /** The small railway on the sea front of Hayling Island comes with the first visit there, after the main line. */
  seafront: Seafront | null = null;
  private early = 0;
  private asked = false;

  private seaside(dt: number, ctx: GameContext): void {
    if (this.seafront) return this.seafront.update(dt, ctx);
    const { areas, camera: { position: p } } = ctx, city = areas.hayling;
    this.early -= dt;
    if (this.asked || this.early > 0 || !areas.open || !city || Math.hypot(Math.max(0, 8485 - p.x, p.x - 9950), p.z - 1350) > SEASIDE) return;
    this.asked = true;
    void again(() => import('./seafront')).then(async ({ Seafront }) => {
      const part = new Seafront();
      if (await part.init(ctx, city)) this.seafront = part;
    }, (error: unknown) => {
      console.warn('The seafront railway did not load', error);
      this.asked = false;
      this.early = LATER;
    }).catch((error: unknown) => console.warn('The seafront railway did not start', error));
  }
}
