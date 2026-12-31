/** Which sounds of the show start between two moments. The mix makes them late, dull and quiet with the distance. */
import type { SoundId } from '../../core/contracts';
import { firstAfter, FORM, TRICK, type Fire } from './programme';

export interface Cue { id: SoundId; x: number; y: number; z: number; gain: number }

/** At most so many in one frame: the finale has more than the ear can tell apart. */
const MOST = 4;

export function soundsBetween(list: readonly Fire[], from: number, to: number): Cue[] {
  const out: Cue[] = [];
  const cue = (id: SoundId, f: Fire, gain: number): void => void (out.length < MOST && out.push({ id, x: f.x, y: f.y, z: f.z, gain }));
  for (let i = firstAfter(list, from + 1e-9); i < list.length && list[i]!.t <= to; i++) {
    const f = list[i]!;
    if (f.sound === 'burst') cue('firework-burst', f, 0.75 + 0.35 * f.light);
    else if (f.sound === 'boom') cue('firework-boom', f, 1);
    else if (f.sound === 'lift') cue('firework-lift', f, f.form === FORM.one ? 0.8 : 1.1);
  }
  for (let i = firstAfter(list, from - 3); i < list.length && list[i]!.t <= to; i++) {
    const f = list[i]!;
    if (f.trick === TRICK.crackle && f.t + f.tricked > from && f.t + f.tricked <= to) cue('firework-crackle', f, f.form === FORM.cone ? 0.6 : 1);
  }
  return out;
}

/**
 * Lets through as many sounds as there are voices. A sound keeps its voice also while it is on its way through the air,
 * and in the finale, heard from the Spinnaker Tower, forty of them would be on the way.
 */
export class Rhythm {
  private next = -Infinity;
  private nextLift = -Infinity;
  /** When each voice is free again. */
  private busy: number[] = [];

  take(cues: readonly Cue[], t: number, distance: number, voices: number): Cue[] {
    const long = distance / 343 + 2.6, gap = long / (0.8 * voices);
    // After a jump back in time nothing counts any more.
    if (this.next > t + 2 * gap) this.clear();
    this.busy = this.busy.filter((end) => end > t);
    return cues.filter(({ id }) => {
      const small = id === 'firework-lift';
      if (this.busy.length >= voices || (id !== 'firework-boom' && t < this.next)) return false;
      // The thumps of the mortars never take the place of a burst.
      if (small && (distance > 1500 || t < this.nextLift || this.busy.length > voices * 0.6)) return false;
      this.busy.push(t + long);
      if (small) this.nextLift = t + 1.5 * gap;
      else this.next = t + gap;
      return true;
    });
  }

  clear(): void {
    this.next = this.nextLift = -Infinity;
    this.busy = [];
  }
}
