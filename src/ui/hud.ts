/** Everything that stays on the screen during play: buttons, score, compass, guide arrow, hints, names and short messages. */
import { Vector3, type PerspectiveCamera } from 'three';
import { clamp, clockText, distanceText, h, icon, iconButton, replay, sentences, setHidden } from './dom';
import { Score, wordsFor, POINTS, type Deed } from './score';
import { isFree, moveOut, type Rect } from './screen-room';
import type { Ui } from './ui';

/** Pixels for one degree on the compass strip. The CSS uses the same number. */
const DEGREE = 1.55;
const POINTS_OF_COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** A place that the arrow on the screen leads to. */
export interface Guide {
  label: string;
  x: number;
  y: number;
  z: number;
  /** Height of the lower end, for a ring: the arrow can stand below it when there is no room above. */
  foot?: number;
  /** The marker goes away when the gull is this near, metres. Normal: 45. With 0 somebody else takes it away. */
  until?: number;
  /** True when `y` is right already. Otherwise the arrow stands above the roof of the place. */
  fixed?: boolean;
}

/** Everything that the arrow of the guide must not lie on. */
const IN_THE_WAY = '.new-card.on, .result-card.on, .side:not([hidden]), .score:not([hidden]), .top-right .row, .top-right .column, .compass, .place.on, .clock-panel:not([hidden]), .toast.on, .hint.on, .turn-phone.on';

export class Hud {
  readonly root = h('div', { class: 'hud' });
  readonly score = new Score();
  readonly clockButton: HTMLButtonElement;
  private readonly clockText = h('span', { class: 'clock-text' }, '--:--');
  private readonly points = h('output', { class: 'points' });
  private readonly combo = h('span', { class: 'combo' });
  private readonly comboBar = h('span', { class: 'combo-bar' });
  /** Room for the box of a challenge, between the score and the deeds. */
  readonly side = h('div', { class: 'side', hidden: true });
  private readonly deeds = h('div', { class: 'deeds', 'aria-hidden': 'true' });
  private readonly wanted = h('div', { class: 'wanted' });
  private readonly scoreBox = h('div', { class: 'score', hidden: true });
  private readonly strip = h('div', { class: 'strip' });
  private readonly compass = h('div', { class: 'glass compass', 'aria-hidden': 'true' }, h('div', { class: 'compass-view' }, this.strip));
  private readonly place = h('div', { class: 'glass place', 'aria-hidden': 'true' });
  private readonly status = h('div', { class: 'toast', role: 'status' });
  private readonly hintBox = h('div', { class: 'hint', role: 'status' });
  private readonly arrow = h('span', { class: 'guide-arrow', html: '<svg viewBox="0 0 24 24"><path d="M12 3 20 20 12 16 4 20z"/></svg>' });
  private readonly guideText = h('span', { class: 'guide-text' });
  private readonly guideBox = h('div', { class: 'guide', hidden: true, 'aria-hidden': 'true' }, this.arrow, this.guideText);

  /** Set by the challenges. It goes before the marker of the map. */
  guide: Guide | null = null;
  /** The place that the player chose on the map. */
  marker: Guide | null = null;
  private markerWait = 0;
  /** Seconds that the message and the name of the district still stay. They do not run while a panel covers them. */
  private toastLeft = 0;
  private placeLeft = 0;
  private turn = 0;
  private shownPoints = -1;
  private shownLevel = -1;
  private shownYaw = 1e9;
  private shownClock = '';
  private shownGuide = '';
  private shownCombo = 0;
  private shownPlace = '';
  private shownWay = '';
  private clockWait = 0;
  private guideWidth = 0;
  private blocked: Rect[] = [];
  private blockedWait = 0;
  private readonly at = new Vector3();

  constructor(private readonly ui: Ui) {
    const open = (panel: 'map' | 'sources' | 'help' | 'menu') => () => ui.ctx.events.emit('ui:open', { panel });
    this.clockButton = h('button', { type: 'button', class: 'key-button clock-button', title: 'Clock (T)', 'aria-label': 'Clock', 'aria-expanded': 'false', onclick: () => ui.clock.toggle() }, icon('clock'), this.clockText);
    const touch = ui.ctx.quality.touch;
    const top = h('nav', { class: 'top-right', 'aria-label': 'Game' },
      h('div', { class: 'row' },
        touch ? null : iconButton('map', 'Map (M)', open('map')),
        this.clockButton,
        h('button', { type: 'button', class: 'key-button sources-button', 'aria-label': 'Sources', title: 'Sources', onclick: open('sources') }, icon('sources'), h('span', { class: 'wide-only' }, 'Sources')),
        iconButton('help', 'How to play (H)', open('help')),
        iconButton('menu', 'Menu (Esc)', open('menu'))),
      touch ? h('div', { class: 'column in-play' },
        iconButton('map', 'Map', open('map')),
        iconButton('view', 'Change the view', () => {
          const { player } = ui.ctx;
          player.view = player.view === 'first' ? 'third' : 'first';
        })) : null);
    this.scoreBox.append(h('div', { class: 'score-line' }, this.points, this.combo), this.comboBar, this.wanted);
    for (let d = -180; d <= 540; d += 15) {
      const name = d % 45 === 0 ? POINTS_OF_COMPASS[(((d / 45) % 8) + 8) % 8]! : '';
      this.strip.append(h('span', { class: name ? (name.length === 1 ? 'main' : '') : 'tick', style: `left:${(d + 180) * DEGREE}px` }, name));
    }
    this.root.append(
      h('div', { class: 'top-left in-play' }, this.scoreBox, this.side, this.deeds),
      h('div', { class: 'top-middle in-play' }, this.compass, this.place),
      top, this.guideBox,
      h('div', { class: 'bottom' }, this.status, this.hintBox));
  }

  // ------------------------------------------------------------------ messages

  /** `title` goes above the text in stronger type. */
  toast(text: string, seconds = 4.5, title = ''): void {
    this.status.replaceChildren(...(title ? [h('strong', null, title)] : []), sentences(text));
    this.status.classList.add('on');
    this.toastLeft = seconds;
  }

  /** Takes the message away. */
  hush(): void {
    this.toastLeft = 0;
    this.status.classList.remove('on');
  }

  /** A message is on the screen. */
  get telling(): boolean {
    return this.toastLeft > 0;
  }

  /** Shows one hint until it is replaced or removed with null. */
  hint(content: (Node | string)[] | null): void {
    if (content) this.hintBox.replaceChildren(...content.map((c) => (typeof c === 'string' ? sentences(c) : c)));
    this.hintBox.classList.toggle('on', content !== null);
  }

  /** The name of a district fades in and out. */
  showPlace(name: string): void {
    this.place.textContent = name;
    this.place.classList.add('on');
    this.placeLeft = 4;
    this.placeHigh = this.place.offsetHeight + 8;
  }

  private countDown(real: number): void {
    if (this.ui.panels.current) return;
    if (this.toastLeft > 0 && (this.toastLeft -= real) <= 0) this.status.classList.remove('on');
    if (this.placeLeft > 0 && (this.placeLeft -= real) <= 0) this.place.classList.remove('on');
  }

  /** Lower edge of the compass, and of the place name under it, pixels. Names in the world stay below it. */
  get skyline(): number {
    if (this.edge.w !== innerWidth || this.edge.h !== innerHeight) this.edge = { w: innerWidth, h: innerHeight, y: this.compass.getBoundingClientRect().bottom };
    return this.edge.y + (this.placeLeft > 0 ? this.placeHigh : 0);
  }
  private edge = { w: 0, h: 0, y: 0 };
  private placeHigh = 0;

  // ------------------------------------------------------------------ score

  /** Adds the points of a deed and shows its line. */
  deed(deed: Deed, times = 1, note?: string): void {
    const base = POINTS[deed] * times;
    const gain = base > 0 ? this.score.add(base) : 0;
    const { progress } = this.ui.store;
    if (this.score.total > progress.bestScore || this.score.combo > progress.bestCombo) {
      progress.bestScore = Math.max(progress.bestScore, this.score.total);
      progress.bestCombo = Math.max(progress.bestCombo, this.score.combo);
      this.ui.store.save();
    }
    const text = note ?? wordsFor(deed, this.turn++);
    this.line(text, gain);
    if (gain) this.ui.ctx.events.emit('score:add', { points: gain, reason: text });
  }

  private line(text: string, gain: number, picture: HTMLElement | null = null): void {
    const node = h('div', { class: 'deed' }, gain ? h('b', null, `+${gain}`) : picture, text);
    this.deeds.prepend(node);
    while (this.deeds.childElementCount > 3) this.deeds.lastElementChild!.remove();
    setTimeout(() => node.remove(), 3200);
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number, real: number): void {
    const { ctx } = this.ui;
    this.countDown(real);
    this.score.tick(dt);
    this.updateScore();
    this.clockWait -= real;
    if (this.clockWait <= 0 || ctx.env.clock.warping) {
      this.clockWait = 0.5;
      const text = clockText(ctx.env.hours);
      if (text !== this.shownClock) {
        this.shownClock = this.clockText.textContent = text;
        this.clockButton.setAttribute('aria-label', `Clock, ${text}`);
      }
      this.clockButton.classList.toggle('shifted', !ctx.env.clock.live);
    }
    const degrees = (((ctx.player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    if (Math.abs(degrees - this.shownYaw) > 0.3) {
      this.shownYaw = degrees;
      this.strip.style.transform = `translate3d(${(-(degrees + 180) * DEGREE).toFixed(1)}px,0,0)`;
    }
    this.followMarker(real);
    this.updateGuide(ctx.camera, real);
  }

  private updateScore(): void {
    const { total, multiplier, left, combo } = this.score;
    const level = Math.round(clamp(this.ui.ctx.life.wanted, 0, 5));
    if (total !== this.shownPoints) {
      this.shownPoints = total;
      this.points.textContent = total.toLocaleString('en-GB');
      if (total) replay(this.points, 'bump');
    }
    if (level !== this.shownLevel) {
      // The row of bills has no room for its name, so the name comes for a moment below it.
      if (this.shownLevel >= 0) this.line(level ? `Most Wanted Gull: level ${level} of 5` : 'Most Wanted Gull: all is forgiven', 0, icon('beak', 'beak'));
      this.shownLevel = level;
      this.wanted.replaceChildren(...Array.from({ length: level }, () => icon('beak', 'beak')));
      this.wanted.setAttribute('aria-label', `Most Wanted Gull, level ${level} of 5`);
      this.wanted.setAttribute('role', 'img');
      setHidden(this.wanted, level === 0);
    }
    setHidden(this.scoreBox, total === 0 && level === 0);
    const run = combo > 1;
    setHidden(this.combo, !run);
    setHidden(this.comboBar, !run);
    if (run) {
      if (multiplier !== this.shownCombo) this.combo.textContent = `x${(this.shownCombo = multiplier)}`;
      this.comboBar.style.transform = `scaleX(${(left / 9).toFixed(3)})`;
    }
  }

  setMarker(marker: Guide | null): void {
    this.marker = marker;
    this.markerWait = 0;
  }

  /** The arrow stands above the roof of the place, and goes away when the gull is there. */
  private followMarker(real: number): void {
    const m = this.marker;
    this.markerWait -= real;
    if (!m || this.markerWait > 0) return;
    this.markerWait = 0.5;
    const { player, world, paused } = this.ui.ctx;
    if (!m.fixed) m.y = world.surface(m.x, m.z).y + 6;
    if (!paused && Math.hypot(player.position.x - m.x, player.position.z - m.z) < (m.until ?? 45)) this.marker = null;
  }

  private updateGuide(camera: PerspectiveCamera, real: number): void {
    const g = this.guide ?? this.marker;
    setHidden(this.guideBox, !g);
    if (!g) return;
    const { position } = this.ui.ctx.player;
    this.at.set(g.x, g.y, g.z).applyMatrix4(camera.matrixWorldInverse);
    const ahead = this.at.z < -0.1;
    // Behind the camera the projection is mirrored, so the direction comes from the camera space.
    let dx = this.at.x;
    let dy = -this.at.y;
    if (ahead) {
      this.at.applyMatrix4(camera.projectionMatrix);
      dx = this.at.x * innerWidth * 0.5;
      dy = -this.at.y * innerHeight * 0.5;
    } else {
      const k = 1e4 / (Math.hypot(dx, dy) || 1);
      dx *= k;
      dy = Math.abs(dy) * k * 0.4 + 1;
    }
    const wide = Math.max(60, innerWidth / 2 - 84);
    const tall = Math.max(60, innerHeight / 2 - (innerHeight < 480 ? 74 : 112));
    const over = Math.max(Math.abs(dx) / wide, Math.abs(dy) / tall);
    const edge = !ahead || over > 1;
    if (edge) {
      dx /= over;
      dy /= over;
    }
    const text = `${g.label}, ${distanceText(Math.hypot(g.x - position.x, g.z - position.z))}`;
    if (text !== this.shownGuide) {
      this.shownGuide = this.guideText.textContent = text;
      this.guideWidth = this.guideText.offsetWidth;
    }
    this.placeGuide(g, camera, innerWidth / 2 + dx, innerHeight / 2 + dy, edge, ahead, real);
  }

  /** The arrow and its text go where nothing else lies: above the place, below it, or at the nearest free spot with the arrow towards it. */
  private placeGuide(g: Guide, camera: PerspectiveCamera, x: number, y: number, edge: boolean, ahead: boolean, real: number): void {
    this.blockedWait -= real;
    if (this.blockedWait <= 0) {
      this.blockedWait = 0.2;
      this.blocked = [...this.ui.root.querySelectorAll(IN_THE_WAY)].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 }));
    }
    const half = Math.max(18, this.guideWidth / 2);
    const box = (cx: number, top: number, bottom: number): Rect => ({ l: cx - half, t: top, r: cx + half, b: bottom });
    const { blocked } = this;
    let mode: 'above' | 'below' | 'edge' = edge ? 'edge' : 'above';
    // On the edge the arrow points outwards, above the place it points down.
    let turn = edge ? Math.atan2(x - innerWidth / 2, innerHeight / 2 - y) : Math.PI;
    if (edge || !isFree(box(x, y - 66, y), blocked)) {
      mode = 'edge';
      // The top of a near ring leaves the screen before the ring does.
      if (ahead && g.foot !== undefined) {
        const foot = this.at.set(g.x, g.foot, g.z).project(camera);
        const fx = (foot.x * 0.5 + 0.5) * innerWidth;
        const fy = (0.5 - foot.y * 0.5) * innerHeight;
        if (fx > half && fx < innerWidth - half && fy > 0 && fy + 72 < innerHeight && isFree(box(fx, fy, fy + 66), blocked)) {
          mode = 'below';
          turn = 0;
          x = fx;
          y = fy;
        }
      }
    }
    if (mode === 'edge') {
      const free = moveOut(box(x, y - 20, y + 50), blocked, { l: 6, t: 6, r: innerWidth - 6, b: innerHeight - 6 });
      if (free && !edge && (free.dx || free.dy)) turn = Math.atan2(-free.dx, free.dy);
      x += free?.dx ?? 0;
      y += free?.dy ?? 0;
    }
    this.guideBox.classList.toggle('at-edge', mode === 'edge');
    this.guideBox.classList.toggle('below', mode === 'below');
    const place = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    const way = `rotate(${((turn * 180) / Math.PI).toFixed(0)}deg)`;
    if (place !== this.shownPlace) this.guideBox.style.transform = this.shownPlace = place;
    if (way !== this.shownWay) this.arrow.style.transform = this.shownWay = way;
  }
}
