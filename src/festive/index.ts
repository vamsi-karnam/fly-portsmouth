/**
 * Decor and events: the Christmas decorations, the Bonfire Night display and the New Year fireworks, and at
 * Hayling Island the dinghy races, the Remembrance parade and the Christmas lights. This file is the only part that every player loads.
 * It looks at the calendar and the setting "Decor and events", and fetches the rest only when there is something to see.
 */
import { again, LATER } from '../core/again';
import type { GameContext, GameSystem } from '../core/contracts';
import { NEW_YEAR_SECONDS, programme, type Programme } from './calendar';
import { island, racingWeather } from './island';

export const festive = {
  /** The setting "Decor and events" of the player. The screens write it. */
  on: true,
  /** The player watches an event again, so it shows also with the setting off. The screens write it. */
  replay: false,
  /** Something of this moment is still on its way. */
  waits: false,
  /** The lookout on the boat of the race committee, and the heading with the best view. The boat turns with the wind. */
  look: null as { x: number; z: number; yaw: number } | null,
  /** Seconds since midnight while the New Year fireworks are on, else null. The screens show their words with it. */
  newYear: null as number | null,
  /** The player does not want to see this New Year. The screens write it, and the next year starts again. */
  skipped: false,
};

/** One show: made once, then switched on and off. */
export interface FestivePart {
  /** Builds in small steps, so that the picture never stops. Resolves when the part can be shown at once. */
  init(ctx: GameContext): Promise<void>;
  /** Shows or hides everything, its solids and its sounds included. */
  show(on: boolean, ctx: GameContext): void;
  /** Runs in each frame while the part is shown. dt is 0 while the game is paused. */
  update(dt: number, ctx: GameContext, now: Programme): void;
  /** It is shown, but it needs a moment more before there is something to see. */
  readonly busy?: boolean;
}

interface Slot {
  wanted(p: Programme, ctx: GameContext, shown: boolean): boolean;
  load(): Promise<FestivePart>;
  part: FestivePart | null;
  state: 'none' | 'loading' | 'ready' | 'failed';
  shown: boolean;
  /** Not before this time (performance.now), after a connection that was away for longer. */
  from?: number;
}

/** Milliseconds of game time between two looks at the calendar. */
const LOOK = 1000;
/** The clock runs on while the game is paused. More than this from one picture to the next means that the player moved it. */
const MOVED = 2000;

/**
 * The shows of Hayling Island: only while the island is there, and the gull is not further than so many metres from the
 * place. What is on already stays for some metres more.
 */
const near = ({ areas, camera }: GameContext, x: number, z: number, reach: number, shown: boolean): boolean =>
  areas?.open === true && Math.hypot(camera.position.x - x, camera.position.z - z) < reach * (shown ? 1.1 : 1);

export class Festive implements GameSystem {
  readonly name = 'festive';
  private looked = -Infinity;
  private last = -Infinity;
  private now: Programme = { christmas: false, display: null, newYear: null };
  private readonly slots: Slot[] = [
    { wanted: (p) => p.christmas, load: async () => new (await import('./christmas')).Christmas(), part: null, state: 'none', shown: false },
    { wanted: (p) => p.display !== null, load: async () => new (await import('./bonfire')).Bonfire(), part: null, state: 'none', shown: false },
    { wanted: (p) => p.newYear !== null && !festive.skipped, load: async () => new (await import('./new-year')).NewYear(), part: null, state: 'none', shown: false },
    {
      // Off Sandy Point. Nothing loads for a day on which nobody can race.
      wanted: (p, ctx, shown) => !!p.island?.racing && near(ctx, 12_250, 390, 3400, shown) && (shown || festive.replay || racingWeather(ctx.env)),
      load: async () => new (await import('./racing')).Racers(), part: null, state: 'none', shown: false,
    },
    {
      // Hollow Lane, Elm Grove and St Mary's Road.
      wanted: (p, ctx, shown) => !!p.island?.wreaths && near(ctx, 9200, 450, 1500, shown),
      load: async () => new (await import('./parade')).Remembrance(), part: null, state: 'none', shown: false,
    },
    {
      // From Mengham to Northney.
      wanted: (p, ctx, shown) => !!p.island?.lights && near(ctx, 9650, -1200, 4800, shown),
      load: async () => new (await import('./christmas')).Christmas('island'), part: null, state: 'none', shown: false,
    },
  ];

  update(dt: number, ctx: GameContext): void {
    const ms = ctx.env.now.getTime();
    // A paused display stands still, so that a photograph can wait for the right moment.
    const still = dt === 0 && Math.abs(ms - this.last) < MOVED;
    this.last = ms;
    if (!still && Math.abs(ms - this.looked) >= LOOK) {
      this.looked = ms;
      this.now = { ...programme(ms), island: island(ms) };
    } else {
      if (this.now.display !== null) this.now.display += dt;
      if (this.now.newYear !== null) this.now.newYear += dt;
      const here = this.now.island;
      if (here?.racing) here.racing.t += dt;
      if (here && here.parade !== null) here.parade += dt;
    }
    const on = festive.on || festive.replay;
    const { newYear } = this.now;
    if (newYear === null) festive.skipped = false;
    festive.newYear = newYear !== null && newYear >= 0 && newYear < NEW_YEAR_SECONDS && on && !festive.skipped ? newYear : null;
    festive.waits = false;
    for (const slot of this.slots) {
      const wanted = on && slot.wanted(this.now, ctx, slot.shown);
      // The city comes first: nothing loads before the ground and the first buildings are there.
      if (wanted && slot.state === 'none' && ctx.world.ready && !ctx.paused && performance.now() >= (slot.from ?? 0)) void this.fetch(slot, ctx);
      if (slot.part && slot.state === 'ready' && wanted !== slot.shown) slot.part.show((slot.shown = wanted), ctx);
      if (slot.shown) slot.part!.update(dt, ctx, this.now);
      if (wanted && slot.state !== 'ready' && slot.state !== 'failed') festive.waits = true;
      if (slot.shown && slot.part!.busy) festive.waits = true;
    }
  }

  private async fetch(slot: Slot, ctx: GameContext): Promise<void> {
    slot.state = 'loading';
    try {
      const part = await again(() => slot.load()).catch((error: unknown) => {
        console.warn('Decor and events did not arrive', error);
        return null;
      });
      if (!part) {
        slot.from = performance.now() + LATER * 1000;
        slot.state = 'none';
        return;
      }
      slot.part = part;
      await part.init(ctx);
      slot.state = 'ready';
    } catch (error) {
      // The game is complete without it.
      slot.state = 'failed';
      console.warn('Decor and events did not load', error);
    }
  }
}
