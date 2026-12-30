/**
 * A Kit that draws later. A large landmark needs up to 140 ms to build, far more than one frame has. A model draws into
 * this kit as into every other, but the calls only go into a list with the paint and the frame of that moment. work()
 * then runs them in small parts between the pictures. The order stays the same, so the result is the same too.
 */
import type { Matrix4 } from 'three';
import { Kit } from './kit';

/** The calls that take time. All others only change the state or use these. */
const SLOW = ['quad', 'tri', 'cap', 'prism', 'lathe', 'loft', 'tube', 'bar', 'gable', 'hip', 'rail', 'flag', 'block', 'mover'] as const;

/** The private state of a Kit. */
interface State { m: Matrix4; c: unknown; pat: number; cu: number; cv: number; g: unknown; hard: string | null }

export class StepKit extends Kit {
  private readonly calls: { state: State; run: () => void }[] = [];
  private next = 0;
  private running = false;

  get done(): boolean {
    return this.next === this.calls.length;
  }

  /** Draws for about this many milliseconds. Returns true when everything is drawn. */
  work(ms: number): boolean {
    const end = performance.now() + ms;
    this.running = true;
    while (!this.done) {
      const { state, run } = this.calls[this.next++]!;
      Object.assign(this, state);
      run();
      if (performance.now() >= end) break;
    }
    this.running = false;
    return this.done;
  }

  /** Runs a call now or puts it on the list. */
  call(run: () => void): this {
    if (this.running) run();
    else {
      // at() changes its matrix in place, so the list needs a copy. The other parts are always replaced as a whole.
      const { m, c, pat, cu, cv, g, hard } = this as unknown as State;
      this.calls.push({ state: { m: m.clone(), c, pat, cu, cv, g, hard }, run });
    }
    return this;
  }
}

for (const name of SLOW) {
  const draw = Kit.prototype[name] as (this: Kit, ...args: unknown[]) => unknown;
  Object.defineProperty(StepKit.prototype, name, {
    value(this: StepKit, ...args: unknown[]) {
      // The far version has no moving parts: the model draws them into this same kit, and its calls go on the list.
      if (name === 'mover' && !this.hi) return draw.apply(this, args);
      return this.call(() => void draw.apply(this, args));
    },
  });
}
