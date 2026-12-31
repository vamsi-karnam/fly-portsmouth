/** The start screen over the live picture of the gull on the tower. */
import type { EnvironmentState, GameContext, WeatherKind } from '../core/contracts';
import { KEYBOARD, keyCap, gesture } from './controls';
import { button, clamp, clockText, h, icon, link, oneLine, setHidden } from './dom';
import type { Ui } from './ui';

export const WEATHER: Record<WeatherKind, string> = {
  clear: 'clear sky', cloudy: 'some cloud', overcast: 'overcast', fog: 'foggy', drizzle: 'drizzle', rain: 'rain', snow: 'snow', thunder: 'thunderstorm',
};

/** Open-Meteo asks for this link beside each place that shows its values. */
export const weatherCredit = (): HTMLAnchorElement => link('Weather data by Open-Meteo.com', 'https://open-meteo.com/');

const degrees = (v: number) => `${Math.round(v) === 0 ? 0 : Math.round(v)}\u00a0°C`;

const FROM = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

const tideText = (env: EnvironmentState): string =>
  Math.abs(env.tideRate) < 0.12 ? (env.tide > 0.4 ? 'high tide' : 'low tide') : env.tideRate > 0 ? 'tide rising' : 'tide falling';

/** Two lines for the clock panel: "10 °C, overcast, tide falling" and "Wind 12 mph from the south-west". */
export function skyText(env: EnvironmentState): string {
  const mph = Math.round(Math.hypot(env.wind.x, env.wind.z) * 2.237);
  // The vector points to where the air goes; people say where the wind comes from.
  const from = FROM[Math.round((((Math.atan2(-env.wind.x, env.wind.z) / Math.PI) * 4) + 8) % 8) % 8]!;
  return `${degrees(env.temperatureC)}, ${WEATHER[env.weather]}, ${tideText(env)}\n${mph < 2 ? 'No wind' : `Wind ${mph} mph from the ${from}`}`;
}

/**
 * "Live in Portsmouth: 09:42, 10 °C, overcast, tide falling". Says so when the weather is only typical for the month.
 * The short text is for a screen where the long one does not fit on one line.
 */
export function conditions(env: EnvironmentState): { live: boolean; text: string; short: string } {
  const live = env.source.weather === 'live' || env.source.weather === 'cached';
  const values = `${clockText(env.hours)}, ${degrees(env.temperatureC)}, ${WEATHER[env.weather]}, ${tideText(env)}`;
  if (live && env.clock.live) return { live: true, text: `Live in Portsmouth: ${values}`, short: `Live: ${values}` };
  if (env.source.weather === 'typical') return { live: false, text: `Portsmouth, typical for the month: ${values}`, short: `Typical: ${values}` };
  return { live: false, text: `Portsmouth: ${values}`, short: values };
}

/** Where the middle of the gull is without a shift, from the top. Share of the height of a tall screen. */
const GULL_AT = 0.6;

/**
 * The gull stands beside the text on wide screens. On tall ones it stands in the free strip between the texts, and `strip` is the
 * middle of that strip. All values are shares of the screen size.
 */
export function titleShift(width: number, height: number, strip: number): { x: number; y: number } {
  if (width / height > 1.15) return { x: -Math.min(0.2, 0.09 + (width / height) * 0.05), y: height < 480 ? 0.06 : 0 };
  return { x: 0, y: clamp(GULL_AT - strip, 0.04, 0.2) };
}

/** Below this share of daylight the city is hard to see. */
const DARK = 0.4;

const caps = (id: string) => KEYBOARD.find((c) => c.id === id)!.keys[0]!.map(keyCap);

export class Title {
  readonly root: HTMLElement;
  private readonly line = h('p', { class: 'conditions' });
  private readonly start: HTMLButtonElement;
  private readonly dark: HTMLButtonElement;
  private wait = 0;
  /** 1 on the start screen, then runs to 0 while the picture moves to its normal place. */
  private share = 1;
  private strip = 0.5;
  private note = 0;
  private said = '';
  private readonly tagline = h('p', { class: 'tagline' }, 'Be a Herring Gull. Steal some chips. See the city.');

  constructor(private readonly ui: Ui, onStart: () => void) {
    const { touch } = ui.ctx.quality;
    const inverted = ui.store.settings.invert;
    const item = (picture: (Node | string)[], text: string) => h('li', null, h('span', { class: 'caps' }, ...picture), h('span', null, text));
    const controls = touch
      ? [item([gesture('hold')], 'Hold to fly'), item([gesture('drag')], 'Drag to steer, climb and dive'), item([gesture('aim')], 'Tap to snatch')]
      : [item(caps('forward'), 'Fly'), item(caps('turn'), 'Turn'), item(caps('snatch'), 'Snatch'), item(caps(inverted ? 'down' : 'up'), 'Down'), item(caps(inverted ? 'up' : 'down'), 'Up'), item(caps('brake'), 'Land')];
    this.start = h('button', { type: 'button', class: 'button button-start', onclick: onStart }, 'Take off');
    this.dark = button('Too dark? Choose Noon in the clock.', () => ui.clock.toggle(true), { class: 'dark-line', hidden: true });
    this.root = h('main', { class: `title${touch ? ' title-touch' : ''}` },
      h('div', { class: 'title-top' },
        h('h1', null, icon('gull', 'gull-mark'), h('span', null, 'Fly Portsmouth')),
        this.tagline),
      h('div', { class: 'title-bottom' },
        this.start, h('div', { class: 'title-now' }, this.line, this.dark),
        h('ul', { class: 'title-controls', 'aria-label': 'Controls' }, ...controls),
        h('p', { class: 'credit' }, h('span', null, 'Map data from ', link('OpenStreetMap', 'https://www.openstreetmap.org/copyright'), '.'), ' ', h('span', null, weatherCredit()))));
  }

  /** With a keyboard, Enter starts the game at once. A finger needs no focus ring. */
  focus(): void {
    if (!this.ui.ctx.quality.touch) this.start.focus({ preventScroll: true });
  }

  leave(): void {
    this.root.classList.add('leaving');
    this.root.inert = true;
    setTimeout(() => this.root.remove(), 300);
  }

  /** Every frame, also after the start until the picture is back in its normal place. */
  update(real: number, ctx: GameContext): void {
    if (this.share <= 0) return;
    if (this.ui.started) this.share = Math.max(0, this.share - real / 1.6);
    const k = this.share * this.share * (3 - 2 * this.share);
    if (this.share <= 0) ctx.camera.clearViewOffset();
    else {
      const { x, y } = titleShift(innerWidth, innerHeight, this.strip);
      ctx.camera.setViewOffset(innerWidth, innerHeight, innerWidth * x * k, innerHeight * y * k, innerWidth, innerHeight);
    }
    if (this.ui.started) return;
    this.wait -= real;
    if (this.wait > 0) return;
    this.wait = 1;
    // Measured, because the height of the texts depends on the phone, its bars and the text size of the reader.
    // The note about landscape mode has the upper part of the strip. The gull keeps its place when the note goes.
    const note = this.root.parentElement?.querySelector<HTMLElement>('.turn-phone');
    if (note) this.note = note.offsetHeight;
    const top = this.tagline.getBoundingClientRect().bottom + 6;
    this.root.parentElement?.style.setProperty('--strip', `${top.toFixed(0)}px`);
    this.strip = (top + this.note * 0.55 + this.start.getBoundingClientRect().top) / 2 / innerHeight;
    const { live, text, short } = conditions(ctx.env), room = this.root.querySelector('.title-top')!.clientWidth;
    this.line.classList.toggle('live', live);
    if (this.said !== text + room) {
      this.said = text + room;
      oneLine(this.line, room - 2 * parseFloat(getComputedStyle(this.line.parentElement!).paddingLeft), text, short);
    }
    setHidden(this.dark, ctx.env.daylight > DARK);
  }
}
