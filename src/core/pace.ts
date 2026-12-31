/**
 * Keeps the flight smooth. It watches the time between pictures and changes, in this order:
 *
 * 1. The number of pixels, in small steps. On a sharp screen nobody sees the first steps, and most graphics chips spend
 *    their time on pixels. A step that does not help (a slow processor, a phone that saves its battery) is taken back.
 * 2. The shadows of moving things, for every second picture, when the processor and not the pixels take the time.
 * 3. The quality level, when all this is not enough.
 *
 * When there is time to spare, the pixels come back, and once also a level: one that was taken away, or the next one on a phone
 * that began carefully. After a fall to the lowest level at once the way back goes level by level, until one is too much. A
 * step up that was too much makes the next try wait twice as long, so the picture never swings between two sizes.
 */
import { applyLevel, lowerLevel, raiseLevel, type Quality } from './quality';

/** A picture is due every 1/60 s. Faster screens get more pictures when the computer can, but never fewer pixels for that. */
const DUE = 1000 / 60;
/** Slower than this (milliseconds) is worth fewer pixels: on a sharp screen at once, on a normal one only when it is easy to feel. */
const SLOW_SHARP = 18.6;
const SLOW_NORMAL = 21;
/** Slower than this with the fewest pixels costs a quality level. */
const TOO_SLOW = 30;
/** The same, when pixels are not the cause. A phone that saves its battery shows 30 pictures per second on purpose. */
const TOO_SLOW_ANYWAY = 36;
/** Not a game any more: the smallest picture at once. A computer that is busy for a moment does not count, so it needs some time too. */
const HOPELESS = 120;
const HOPELESS_TIME = 1400;
/** The most that one picture counts, milliseconds. A page that was hidden comes back with one very long picture. */
const LONGEST = 250;
/** Smooth flight before a try for more pixels, milliseconds. */
const PATIENCE = 6000;
/** Time that is watched before a decision, milliseconds. */
const WATCH = 700;
const RATIO_STEP = 0.05;

export type Change = 'size' | 'level' | null;

export class Pace {
  private readonly times: number[] = [];
  private readonly works: number[] = [];
  private span = 0;
  /** Frames to leave out after a change. */
  private settle = 0;
  /** Decisions in a row that found the picture slow. */
  private bad = 0;
  private trial: { from: number; mean: number; up: boolean; age: number } | null = null;
  /** Milliseconds of smooth flight, and how much of it a try for more pixels needs. */
  private calm = 0;
  private patience = PATIENCE;
  /** Fewer pixels did not help: do not try again for this time, milliseconds. It doubles with each try. */
  private useless = 0;
  private uselessNext = 45_000;
  /** Levels that this class took away, and how many steps up it may still try. */
  private taken = 0;
  private returns = 1;
  /** A step up was made already. The next fall is the end of the tries. */
  private returned = false;

  /** fixedLevel: the player chose the level in the menu, so only the pixels change. */
  constructor(private readonly quality: Quality, public fixedLevel = false) {}

  /** The player or the menu changed something, or the game stood still: old numbers mean nothing. */
  reset(settle = 6): void {
    this.times.length = this.works.length = 0;
    this.span = this.bad = 0;
    this.settle = settle;
  }

  /** The level was chosen anew: begin with all pixels. */
  restart(): void {
    this.trial = null;
    this.calm = this.useless = this.taken = 0;
    this.patience = PATIENCE;
    this.uselessNext = 45_000;
    this.reset(20);
  }

  /** One picture: time since the one before, and time that the code of the game needed for it, both in milliseconds. */
  frame(time: number, work: number): Change {
    if (this.settle > 0) {
      this.settle--;
      return null;
    }
    this.times.push(time);
    this.works.push(work);
    this.span += Math.min(time, LONGEST);
    const { length } = this.times;
    if (length >= 3 && this.times.reduce((a, b) => a + b, 0) > HOPELESS_TIME && Math.min(...this.times) > HOPELESS) return this.giveUp();
    if (this.span < WATCH || length < 10) return null;

    const middle = median(this.times);
    // One long stop has a cause of its own. It says nothing about the pixels.
    const normal = this.times.filter((t) => t < middle * 2.6);
    const mean = normal.reduce((a, b) => a + b, 0) / normal.length;
    const busy = median(this.works) > mean * 0.72;
    const { span } = this;
    const bad = this.bad;
    this.times.length = this.works.length = 0;
    this.span = this.bad = 0;
    return this.decide(mean, busy, span, bad);
  }

  private decide(mean: number, busy: boolean, span: number, bad: number): Change {
    const q = this.quality;
    this.useless = Math.max(0, this.useless - span);
    const { trial } = this;
    if (trial) {
      trial.age += span;
      if (trial.up) {
        if (mean > this.slow) {
          // Too much. Back to the size that worked, and the next try waits longer.
          this.trial = null;
          this.patience = Math.min(240_000, this.patience * 2);
          return this.resize(trial.from);
        }
        if (trial.age > 3000) {
          // The scene is easier now, so the next step need not wait long.
          this.trial = null;
          this.patience = PATIENCE;
        }
      } else {
        this.trial = null;
        const pixels = 1 - (q.pixelRatio / trial.from) ** 2;
        if (mean > trial.mean * (1 - pixels * 0.25)) {
          this.useless = this.uselessNext;
          this.uselessNext *= 2;
          return this.resize(trial.from);
        }
        this.uselessNext = 45_000;
      }
    }
    if (mean > this.slow) {
      this.calm = 0;
      this.bad = bad + 1;
      const small = q.pixelRatio <= q.pixelRatioLow + 0.01;
      if (!small && !this.useless) {
        // Some browsers wait for the graphics chip inside the code of the game, so "busy" asks for patience and no more.
        if (this.bad < (busy ? 4 : 2)) return null;
        this.trial = { from: q.pixelRatio, mean, up: false, age: 0 };
        // The time follows the number of pixels, so the ratio follows its root. A little more, to stay clear of the limit.
        return this.resize(Math.min(q.pixelRatio * 0.93, q.pixelRatio * Math.max(0.6, Math.sqrt((DUE * 0.93) / mean))));
      }
      if (busy && !q.sparing && this.bad >= 2 && mean > SLOW_NORMAL) {
        q.sparing = true;
        this.reset();
        return null;
      }
      if (mean > (small ? TOO_SLOW : TOO_SLOW_ANYWAY) && this.bad >= 3) return this.lower();
      return null;
    }
    this.calm += span;
    // A faster screen shows how much time is left.
    if (this.calm < (mean < DUE * 0.75 ? this.patience / 3 : this.patience)) return null;
    if (q.pixelRatio < q.pixelRatioHigh - 0.01) {
      this.calm = 0;
      this.trial = { from: q.pixelRatio, mean, up: true, age: 0 };
      return this.resize(q.pixelRatio * 1.12);
    }
    if ((q.mayRise || this.taken > 0) && this.returns > 0 && !this.fixedLevel && this.calm > 25_000) {
      this.returns--;
      this.returned = true;
      if (!q.mayRise) this.taken--;
      this.calm = 0;
      raiseLevel(q);
      this.reset(30);
      return 'level';
    }
    return null;
  }

  private get slow(): number {
    return this.quality.pixelRatio > 1.01 ? SLOW_SHARP : SLOW_NORMAL;
  }

  private resize(ratio: number): Change {
    const q = this.quality;
    const steps = Math.min(q.pixelRatioHigh, Math.max(q.pixelRatioLow, Math.round(ratio / RATIO_STEP) * RATIO_STEP));
    // The full size and the smallest one are not always whole steps.
    const next = q.pixelRatioHigh - steps < RATIO_STEP / 2 ? q.pixelRatioHigh : steps;
    this.reset();
    if (Math.abs(next - q.pixelRatio) < 0.001) {
      this.trial = null;
      return null;
    }
    q.pixelRatio = next;
    return 'size';
  }

  private lower(): Change {
    if (this.fixedLevel) return null;
    const { pixelRatio } = this.quality;
    if (!lowerLevel(this.quality)) return null;
    this.fell(1);
    this.quality.pixelRatio = Math.min(this.quality.pixelRatioHigh, Math.max(this.quality.pixelRatioLow, pixelRatio));
    this.reset(12);
    return 'level';
  }

  private fell(levels: number): void {
    this.taken += levels;
    this.returns = this.returned ? 0 : Math.max(this.returns, levels);
  }

  private giveUp(): Change {
    const q = this.quality;
    this.reset(1);
    if (!this.fixedLevel && q.level !== 'low') {
      this.fell(q.level === 'high' ? 2 : 1);
      applyLevel(q, 'low');
      q.pixelRatio = q.pixelRatioLow;
      return 'level';
    }
    return this.resize(q.pixelRatioLow);
  }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1]!;
}
