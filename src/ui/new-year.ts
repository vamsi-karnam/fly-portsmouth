/** The words for the New Year fireworks. The show itself is in src/festive/new-year.ts, and the button that ends it in events.ts. */
import { festive } from '../festive';
import { h } from './dom';
import type { Ui } from './ui';

/** Seconds that the greeting stays, counted while the player can see it. */
const GREETS = 9;

export class NewYearWords {
  private readonly words = h('p', { class: 'new-year', role: 'status' });
  private seen = 0;
  private on = false;

  constructor(private readonly ui: Ui) {
    ui.root.append(this.words);
  }

  update(dt: number): void {
    const { ui } = this;
    const on = festive.newYear !== null && ui.started && !ui.photo.active && !ui.panels.current && !ui.passport.busy && !ui.events.busy;
    if (festive.newYear === null) this.seen = 0;
    if (on) this.seen += dt;
    const greets = on && this.seen < GREETS;
    if (greets === this.on) return;
    this.on = greets;
    // The text comes with the moment, so that a screen reader says it then.
    if (greets) this.words.textContent = 'Happy New Year!';
    this.words.classList.toggle('on', greets);
    // It fades out first.
    if (!greets) setTimeout(() => !this.on && (this.words.textContent = ''), 900);
  }
}
