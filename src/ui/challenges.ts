import { h } from './dom';
import type { Ui } from './ui';
export class Challenges {
  readonly root = h('div');
  active = false;
  constructor(readonly ui: Ui) {}
  stop(): void {}
  update(_dt: number): void {}
}
