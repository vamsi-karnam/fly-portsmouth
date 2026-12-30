/** PLACEHOLDER screens: only a start button. The screens agent replaces this file. Keep the export names. */
import type { GameContext, GameSystem } from '../core/contracts';

export class Screens implements GameSystem {
  readonly name = 'screens';
  init(ctx: GameContext): void {
    if (ctx.options.autostart) queueMicrotask(() => ctx.events.emit('game:start', {}));
    else addEventListener('pointerdown', () => ctx.events.emit('game:start', {}), { once: true });
  }
}
