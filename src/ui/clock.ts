/**
 * The small clock panel. The player picks a time and the world runs to it. The game goes on meanwhile, so the panel stays
 * small and leaves the sky free.
 */
import { livesInHayling } from '../core/areas';
import { clockText, h, iconButton } from './dom';
import { did } from './hints';
import { sunTimes, type SunTimes } from './sun-times';
import { skyText, weatherCredit } from './title';
import type { Ui } from './ui';

/** Minutes for one step of the slider. */
const STEP = 5;
const share = (hours: number) => `${((hours / 24) * 100).toFixed(2)}%`;

/** Night, twilight and day of one date as the colours of a slider. */
export function dayColours(t: SunTimes): string {
  const night = '#16233c', glow = '#e08a4a', day = '#79b7dd';
  return `linear-gradient(90deg, ${night} ${share(t.dawn - 0.7)}, ${glow} ${share(t.sunrise)}, ${day} ${share(t.sunrise + 1.3)}, ${day} ${share(t.sunset - 1.3)}, ${glow} ${share(t.sunset)}, ${night} ${share(t.dusk + 0.7)})`;
}

export class ClockPanel {
  readonly root: HTMLElement;
  private readonly time = h('output', { class: 'clock-time', for: 'clock-slider' }, '--:--');
  private readonly state = h('p', { class: 'clock-state' });
  private readonly sun = h('p', { class: 'clock-sun' });
  private readonly sky = h('p', { class: 'clock-sky' });
  private readonly slider: HTMLInputElement;
  private readonly bar = h('div', { class: 'clock-track' });
  private readonly live: HTMLButtonElement;
  private times: SunTimes | null = null;
  private day = -1;
  private shown = '';
  private stateText = '';
  private wait = 0;
  private timer = 0;
  /** True while the player moves the slider: then it does not follow the clock. */
  private held = false;
  private opener: Element | null = null;

  constructor(private readonly ui: Ui) {
    this.slider = h('input', { type: 'range', id: 'clock-slider', min: 0, max: 24 * 60 - STEP, step: STEP, 'aria-label': 'Time of day' });
    this.slider.addEventListener('input', () => {
      this.held = true;
      this.show(Number(this.slider.value) / 60);
      // Arrow keys send many small steps. The world starts to move when they stop.
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.go(Number(this.slider.value) / 60), 350);
    });
    // After the mouse has let go, the arrow keys must turn the gull again and not the clock.
    this.slider.addEventListener('pointerup', () => this.slider.blur());
    // The slider needs only the arrows. The other flight keys go on to the gull, which does not listen while a field has the focus.
    this.slider.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASDXVQC]|Space)$/.test(e.code)) return;
      e.preventDefault();
      this.slider.blur();
      dispatchEvent(new KeyboardEvent('keydown', { code: e.code, key: e.key }));
    });
    const quick = (label: string, hours: () => number) => h('button', { type: 'button', class: 'button', onclick: () => this.go(hours()) }, label);
    this.live = h('button', { type: 'button', class: 'button button-wide', onclick: () => this.goLive() }, 'Back to live');
    this.root = h('section', { class: 'glass clock-panel', 'aria-label': 'Clock', hidden: true },
      h('header', null, this.time, this.state, iconButton('close', 'Close the clock', () => this.toggle(false), { class: 'key-button plain' })),
      h('div', { class: 'clock-slide' }, this.bar, this.slider),
      this.sun,
      h('div', { class: 'button-row' },
        quick('Sunrise', () => this.times!.sunrise + 0.1), quick('Noon', () => this.times!.noon),
        quick('Sunset', () => this.times!.sunset - 0.25), quick('Night', () => 23)),
      this.live,
      h('div', { class: 'clock-weather' }, this.sky, h('p', { class: 'small-credit' }, weatherCredit())));
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      this.toggle(false);
    });
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  /** `byKey`: the T key puts the focus on the slider, so the arrows move the time at once. */
  toggle(open = !this.open, byKey = false): void {
    const { clockButton } = this.ui.hud;
    if (open === this.open) return;
    const inside = this.root.contains(document.activeElement);
    this.root.hidden = !open;
    this.ui.root.classList.toggle('clock-open', open);
    clockButton.setAttribute('aria-expanded', String(open));
    if (open) {
      did('clock');
      this.opener = document.activeElement;
      this.held = false;
      this.day = -1;
      this.wait = 0;
      this.tick(0);
      if (byKey) this.slider.focus({ preventScroll: true });
    } else if (inside && this.opener instanceof HTMLElement && this.opener !== document.body) this.opener.focus({ preventScroll: true });
  }

  /** Runs the world to a local time. A dark time ends "always daylight", because the player asked for the dark. */
  go(hours: number): void {
    clearTimeout(this.timer);
    this.held = false;
    const wrapped = ((hours % 24) + 24) % 24;
    const { dawn, dusk } = this.times ?? sunTimes(this.ui.ctx.env.now.getTime());
    if (wrapped < dawn || wrapped > dusk) this.endDaylight();
    this.ui.ctx.env.clock.fastForwardTo(wrapped);
  }

  goLive(): void {
    clearTimeout(this.timer);
    this.held = false;
    if (this.ui.events.now) return this.ui.events.stop();
    this.endDaylight();
    this.ui.ctx.env.clock.goLive();
  }

  private endDaylight(): void {
    const { settings } = this.ui.store;
    if (!settings.daylight) return;
    settings.daylight = false;
    this.ui.store.save();
  }

  tick(real: number): void {
    const { env } = this.ui.ctx;
    this.keepDaylight();
    if (!this.open) return;
    if (!this.held) this.show(env.hours);
    this.wait -= real;
    if (this.wait > 0) return;
    this.wait = 0.25;
    if (env.now.getDate() !== this.day) this.newDay();
    const { x, z } = this.ui.ctx.player.position;
    // The weather is the one of the place, so the words name it.
    const here = livesInHayling(x, z) ? 'Live on Hayling Island' : 'Live in Portsmouth';
    const text = env.clock.warping ? 'Time flies' : env.clock.visiting ? 'Another day' : env.clock.live ? here : 'Your own time';
    if (text !== this.stateText) {
      this.stateText = this.state.textContent = text;
      this.state.classList.toggle('live', text === here);
    }
    const sky = skyText(env);
    if (sky !== this.sky.textContent) this.sky.textContent = sky;
    this.live.disabled = env.clock.live;
  }

  private show(hours: number): void {
    const text = clockText(hours);
    if (text === this.shown) return;
    this.shown = this.time.textContent = text;
    this.slider.setAttribute('aria-valuetext', text);
    this.slider.style.setProperty('--at', share(hours));
    if (!this.held) this.slider.value = String(Math.round((hours * 60) / STEP) * STEP);
  }

  /** Paints the night, the twilight and the day of this date on the track. */
  private newDay(): void {
    const { env } = this.ui.ctx;
    this.day = env.now.getDate();
    const t = (this.times = sunTimes(env.now.getTime()));
    this.bar.style.background = dayColours(t);
    this.bar.replaceChildren(h('i', { style: `left:${share(t.sunrise)}` }), h('i', { style: `left:${share(t.sunset)}` }));
    this.sun.replaceChildren(h('span', null, `Sunrise ${clockText(t.sunrise)}`), h('span', null, `Sunset ${clockText(t.sunset)}`));
  }

  /** "Always daylight": when the sun gets low, the clock moves on to the next morning. */
  private keepDaylight(): void {
    const { env } = this.ui.ctx;
    // In the photo mode the player asks for the dark.
    if (!this.ui.store.settings.daylight || this.ui.photo.active || env.clock.warping || env.clock.visiting || env.sunElevation > 3) return;
    const { sunrise, noon } = sunTimes(env.now.getTime());
    env.clock.fastForwardTo((sunrise * 2 + noon) / 3);
  }
}
