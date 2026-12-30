/** Finds the next snack for the arrow of the "Five-chip dash". No screen code here. */
import { Vector3 } from 'three';
import type { SnatchTarget } from '../core/contracts';

/** A new snack must be nearer than this share of the way to the old one, so the arrow does not jump. */
const NEARER = 0.65;
/** The gull circles so long around one snack without a crosshair. Then it is behind a wall or below a roof. */
const PATIENCE = 6;
const CLOSE = 22;
const FORGET = 25;

export class FoodFinder {
  /** Where the arrow goes. Valid when `target` is set. */
  readonly at = new Vector3();
  target: SnatchTarget | null = null;
  private readonly skip = new Map<number, number>();
  private readonly spot = new Vector3();
  private time = 0;
  private tries = 0;

  reset(): void {
    this.target = null;
    this.tries = 0;
    this.skip.clear();
  }

  /** `locked`: the crosshair is on a snack now. Call it a few times each second. */
  update(dt: number, from: Vector3, list: readonly SnatchTarget[], locked: boolean): SnatchTarget | null {
    this.time += dt;
    let old = Infinity;
    if (this.target?.position(this.at) && list.some((t) => t.id === this.target!.id)) {
      old = Math.hypot(this.at.x - from.x, this.at.z - from.z);
      this.tries = old < CLOSE && !locked ? this.tries + dt : 0;
      if (this.tries > PATIENCE) {
        this.skip.set(this.target.id, this.time + FORGET);
        old = Infinity;
      }
    }
    if (old === Infinity) {
      this.target = null;
      this.tries = 0;
    }
    let least = old * NEARER;
    for (const t of list) {
      if (t.id === this.target?.id || (this.skip.get(t.id) ?? -1) > this.time || !t.position(this.spot)) continue;
      const away = Math.hypot(this.spot.x - from.x, this.spot.z - from.z);
      if (away >= least) continue;
      least = away;
      this.target = t;
      this.tries = 0;
      this.at.copy(this.spot);
    }
    return this.target;
  }
}
