/** All models of the shore in one batch. The list is made again in each frame: begin(), then show() for each thing, then end(). */
import { Batch } from '../draw/batch';
import { LAMP } from '../draw/material';
import { ANIMALS, animalShape, type Animal } from './animal-shapes';
import { GEAR, gearShape, type Gear } from './board-shapes';

export type Model = Animal | Gear;
const MODELS: readonly Model[] = [...ANIMALS, ...GEAR];
const NUMBER = new Map(MODELS.map((m, i) => [m, i]));
const MOST = 300;

export class Cast {
  private n = 0;
  private last = 0;

  static *make(): Generator<void, Cast> {
    return new Cast(yield* Batch.make('shore', MOST, [...ANIMALS.map((k) => () => animalShape(k)), ...GEAR.map((k) => () => gearShape(k))]));
  }
  private constructor(readonly batch: Batch) {}

  begin(): void {
    this.n = 0;
  }
  /** Returns the place in the table for joints and a second colour, or -1 when there is no room. */
  show(model: Model, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, size: number, rgb: number, shown: number): number {
    if (this.n >= MOST || shown <= 0) return -1;
    const { batch } = this, id = this.n++, shape = NUMBER.get(model)!;
    if (id >= batch.mesh.instanceCount) batch.add(shape);
    else {
      batch.shape(id, shape);
      batch.show(id, true);
    }
    batch.place(id, x, y, z, yaw, pitch, roll, size);
    batch.put(id, 0, 0, 0, LAMP.sea, 0);
    batch.colour(id, 1, rgb, shown);
    return id;
  }
  end(): void {
    const { batch, n } = this;
    for (let i = n; i < this.last; i++) batch.show(i, false);
    this.last = n;
    batch.mesh.visible = n > 0;
    batch.flush();
  }
  get count(): number {
    return this.last;
  }
}
