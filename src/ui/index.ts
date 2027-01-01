/**
 * The interface: start screen, HUD, panels, postcards, challenges, posters and photo mode. This class joins the parts, owns the
 * keyboard shortcuts and decides when the city stands still.
 */
import { toHayling } from '../core/areas';
import { preferences } from '../bird/input';
import type { GameContext, GameSystem } from '../core/contracts';
import { applyLevel, detectQuality, type QualityLevel } from '../core/quality';
import { festive } from '../festive';
import { areaAt } from './areas';
import { Bubbles } from './bubbles';
import { Challenges } from './challenges';
import { ClockPanel } from './clock';
import { h } from './dom';
import { checkBrowser, watchBoot, watchGraphics } from './failure';
import { EventShows } from './events';
import { FullScreen } from './full-screen';
import { did, Hints } from './hints';
import { Hud } from './hud';
import { NewYearWords } from './new-year';
import { Outings } from './outings';
import { Panels, type PanelName } from './panels';
import { Passport } from './passport';
import { Photo } from './photo';
import { Postcards } from './postcards';
import { Posters } from './posters';
import { Store } from './store';
import { Title } from './title';
import { askToTurn } from './turn-phone';
import type { Ui } from './ui';
import './ui.css';

checkBrowser();
watchBoot();

/** The wind turns the gull back at about this distance from the boundary of the city, metres, and there is more room over water. See src/bird/sim.ts. */
const EDGE = 150;
const SEA_ROOM = 320;

const PANEL_KEYS: Record<string, PanelName> = { KeyM: 'map', KeyH: 'help' };
/** Keys that fly the gull. Shift is not here: with Tab it moves the focus back. */
const FLIGHT_KEYS = /^(Key[WASDXVQC]|Space|Arrow(Up|Down|Left|Right))$/;
/** The four buttons of the cross on a gamepad, from number 12. */
const CROSS = ['up', 'down', 'left', 'right'] as const;
/** So near to the squares of Hayling Island the gull is on its way there, metres. */
const NEAR_ISLAND = 500;
/** The least time between two messages about a snatch without a target, seconds. */
const TELL_AGAIN = 25;

export class Screens implements GameSystem {
  readonly name = 'screens';
  private ui!: Ui;
  private title: Title | null = null;
  private hints!: Hints;
  private newYear!: NewYearWords;
  private readonly bubbles = new Bubbles();
  private last = 0;
  private frames = 0;
  private area = '';
  private areaTime = 0;
  private areaWait = 0;
  private pads = false;
  private padBits = 0;
  private toldReach = -Infinity;
  /** Seconds of a ride that already have their points. */
  private paidRide = { id: -1, seconds: 0 };

  /** The player has pressed start. */
  get started(): boolean {
    return this.ui.started;
  }

  /** The player chose the quality level in the menu, so nothing may change it. */
  get levelChosen(): boolean {
    return this.ui.store.settings.quality !== 'auto';
  }

  /** Pictures of the city per second that are enough now: all of them (null), or fewer while a panel lies over it. */
  get enough(): number | null {
    const { current } = this.ui.panels;
    // The map covers the whole screen. Around the other panels the city is visible, but it stands still.
    return current === null ? null : current === 'map' ? 5 : 20;
  }

  init(ctx: GameContext): void {
    const root = h('div', { class: 'ui' });
    const store = new Store();
    const ui = { ctx, root, store, started: false } as Partial<Ui> as { -readonly [K in keyof Ui]: Ui[K] };
    ui.hold = (reason) => ctx.events.emit('game:pause', { reason });
    ui.release = () => {
      if (ui.started) ctx.events.emit('game:resume', {});
    };
    ui.applySettings = () => this.applySettings();
    this.ui = ui;
    // The HUD opens the clock and the panels, so these exist before the first frame but are used only later.
    ui.hud = new Hud(ui);
    ui.clock = new ClockPanel(ui);
    ui.panels = new Panels(ui);
    ui.postcards = new Postcards(ui);
    ui.challenges = new Challenges(ui);
    ui.posters = new Posters(ui);
    ui.outings = new Outings(ui);
    ui.passport = new Passport(ui);
    ui.photo = new Photo(ui);
    ui.events = new EventShows(ui);
    ui.screen = new FullScreen(ctx.quality.touch, () => ui.panels.raise());
    this.hints = new Hints(ui);
    this.newYear = new NewYearWords(ui);
    root.classList.toggle('touch', ctx.quality.touch);
    root.append(this.bubbles.root, ui.hud.root, ui.clock.root, ui.postcards.root, ui.challenges.root, ui.posters.root, ui.outings.root, ui.photo.root);
    document.getElementById('ui')!.append(root);

    this.applySettings();
    this.listen(ctx);
    if (ctx.options.autostart) this.start(false);
    else {
      this.title = new Title(ui, () => this.start(true));
      root.classList.add('on-title');
      root.prepend(this.title.root);
      this.title.focus();
    }
    this.last = performance.now();
  }

  private start(byPlayer: boolean): void {
    if (this.ui.started) return;
    this.ui.started = true;
    this.ui.clock.toggle(false);
    this.title?.leave();
    this.ui.root.classList.remove('on-title');
    (document.activeElement as HTMLElement | null)?.blur();
    this.ui.ctx.events.emit('game:start', {});
    void this.stayAwake();
    // The button says "Take off", so the gull does. A moment of rest first, while the camera moves behind it.
    if (byPlayer) setTimeout(() => !this.ui.ctx.paused && this.ui.ctx.player.launch('input'), 1300);
    setTimeout(() => this.ui.panels.preload(), 6000);
  }

  // ------------------------------------------------------------------ messages from the other systems

  private listen(ctx: GameContext): void {
    const { ui } = this;
    const { events } = ctx;
    events.on('ui:open', ({ panel }) => {
      ui.clock.toggle(false);
      if (panel === 'photo') return ui.photo.open();
      did(panel);
      void ui.panels.open(panel);
    });
    events.on('ui:close', () => ui.panels.close(true));
    events.on('game:pause', ({ reason }) => {
      // The player comes back to the menu, not to a gull that already flies on.
      if (reason === 'hidden' && !ui.panels.current && !ui.photo.active) void ui.panels.open('menu');
    });
    events.on('snatch:start', () => did('snatch'));
    events.on('player:squawk', () => did('squawk'));
    events.on('player:dropping', () => did('dropping'));
    events.on('snatch:contact', ({ target, success }) => target.kind !== 'thing' && ui.hud.deed(success ? target.kind : 'miss'));
    events.on('life:splat', ({ on }) => ui.hud.deed(on));
    events.on('life:startled', ({ count }) => count > 0 && ui.hud.deed('startled', Math.min(8, count)));
    events.on('life:ride', ({ carrier, seconds }) => {
      // The message can come once at the end or again and again: only the new seconds count.
      const before = this.paidRide.id === carrier.id && seconds > this.paidRide.seconds ? this.paidRide.seconds : 0;
      if (seconds - before < 3) return;
      this.paidRide = { id: carrier.id, seconds };
      ui.hud.deed('ride', Math.round(seconds - before));
    });
    events.on('postcard:found', () => ui.hud.deed('postcard'));
    events.on('player:perch', () => did('perch'));
    let warned = -Infinity;
    events.on('player:boundary', () => {
      const { x, z } = ctx.player.position;
      // After a jump over water the wind pushes for a second although the gull is far from the edge. No words for that.
      if (ctx.time - warned < 20 || ctx.world.boundaryDistance(x, z) + (ctx.world.isWater(x, z) ? SEA_ROOM : 0) > EDGE) return;
      warned = ctx.time;
      if (!ctx.areas.open && toHayling(x, z) < NEAR_ISLAND) return ui.hud.toast('Fly a circle and try again in a moment.', 6, 'Hayling Island is still loading');
      ui.hud.toast('The wind turns you back to the city here.', 6, 'This area is coming soon');
    });
    events.on('speech', ({ text, at, who, by }) => this.bubbles.say(text, at, who, by));
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('gamepadconnected', () => (this.pads = true));
    document.addEventListener('visibilitychange', () => !document.hidden && void this.stayAwake());
    watchGraphics(ctx.renderer, () => ui.hold('panel'), (text) => ui.hud.toast(text));
  }

  /** The player snatched at nothing. Says once in a while what is missing. */
  private emptyBeak(): void {
    const { ui } = this;
    const { player } = ui.ctx;
    if (!ui.started || ui.ctx.paused || player.target || ui.ctx.time - this.toldReach < TELL_AGAIN) return;
    // A press a moment before the ring appears still counts, so wait for it.
    setTimeout(() => {
      if (ui.ctx.paused || player.target || player.mode === 'swooping' || player.mode === 'returning' || ui.ctx.time - this.toldReach < TELL_AGAIN) return;
      this.toldReach = ui.ctx.time;
      ui.hud.toast(ui.challenges.run?.c.kind === 'snatch' ? 'Nothing in reach yet. Follow the arrow to the next snack.' : 'No ring, no snack. Fly low over people or fish.', 4);
    }, 600);
  }

  private onKey(e: KeyboardEvent): void {
    const { ui } = this;
    // A real key: the device has a keyboard, so the menu shows the setting for it. Keys on the glass have no code.
    if (e.code && !(e.target instanceof HTMLInputElement)) ui.root.classList.add('has-keys');
    // The flight goes on, so a button of the screen that still has the focus must not keep its ring.
    const button = document.activeElement;
    if (ui.started && FLIGHT_KEYS.test(e.code) && button instanceof HTMLElement && ui.hud.root.contains(button)) button.blur();
    if (e.code === 'KeyX' && !e.repeat && !ui.panels.current && !ui.photo.active && !e.ctrlKey && !e.metaKey && !ui.passport.take()) this.emptyBeak();
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (ui.screen.takeEscape()) return;
      if (ui.photo.active) ui.photo.close();
      else if (ui.panels.current) ui.panels.close();
      else if (ui.clock.open) ui.clock.toggle(false);
      else if (ui.started) ui.ctx.events.emit('ui:open', { panel: 'menu' });
      return;
    }
    const target = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && (target as HTMLInputElement).type !== 'range') return;
    if (ui.photo.active) {
      if (e.code === 'KeyP') ui.photo.close();
      return;
    }
    // "?" sits on different keys around the world, so the character counts and not the place of the key.
    const panel = e.key === '?' ? 'help' : PANEL_KEYS[e.code];
    if (panel) {
      if (ui.panels.current === panel) ui.panels.close(true);
      else ui.ctx.events.emit('ui:open', { panel });
    } else if (ui.panels.current) return;
    else if (e.code === 'KeyT') ui.clock.toggle(undefined, true);
    else if (e.code === 'KeyP' && ui.started) ui.photo.open();
    else return;
    e.preventDefault();
  }

  /** The gamepad opens and closes panels and moves the focus. The flight buttons belong to the bird. */
  private readPad(real: number): void {
    if (!this.pads) return;
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (!pad) return;
    if (this.ui.panels.current) {
      const stick = (i: number) => (Math.abs(pad.axes[i] ?? 0) > 0.2 ? pad.axes[i]! : 0);
      this.ui.panels.stick(stick(0) + stick(2), stick(1) + stick(3), real);
    }
    const bits = pad.buttons.reduce((sum, b, i) => (b.pressed ? sum | (1 << i) : sum), 0);
    const fresh = bits & ~this.padBits;
    this.padBits = bits;
    if (!fresh) return;
    const { ui } = this;
    if (ui.passport.busy && !ui.panels.current) return ui.passport.skip();
    const { current } = ui.panels;
    const pressed = (i: number) => (fresh & (1 << i)) !== 0;
    if (!ui.started && !current) {
      if (pressed(0) || pressed(9)) this.start(true);
      return;
    }
    if (ui.photo.active) {
      if (pressed(1)) ui.photo.close();
      return;
    }
    if (pressed(0) && !current && !ui.passport.take()) this.emptyBeak();
    if (pressed(9)) current ? ui.panels.close(true) : ui.ctx.events.emit('ui:open', { panel: 'menu' });
    else if (pressed(8)) current === 'map' ? ui.panels.close(true) : ui.ctx.events.emit('ui:open', { panel: 'map' });
    else if (!current) return;
    else if (pressed(1)) ui.panels.close();
    else if (pressed(0)) (document.activeElement as HTMLElement | null)?.click();
    else CROSS.forEach((way, i) => pressed(12 + i) && ui.panels.move(way));
  }

  // ------------------------------------------------------------------ settings

  private applySettings(): void {
    const { ctx, store } = this.ui;
    const s = store.settings;
    preferences.invert = s.invert;
    preferences.distance = s.distance;
    festive.on = s.decor;
    ctx.audio.volume = s.volume;
    ctx.audio.muted = s.muted;
    // An address with "quality=" is a test and wins over the menu.
    const wanted = s.quality === 'auto' ? null : s.quality;
    if (!ctx.options.quality && (wanted ? wanted !== ctx.quality.level : this.forced)) {
      applyLevel(ctx.quality, wanted ?? detectQuality(null).level);
      ctx.renderer.shadowMap.enabled = ctx.quality.shadows;
      // main.ts sets the size of the picture when the window changes.
      dispatchEvent(new Event('resize'));
    }
    this.forced = wanted !== null;
    store.save();
  }
  private forced = false;
  private level: QualityLevel | null = null;

  /** Keeps the screen of a phone on during play: holding a finger still counts as doing nothing on some of them. */
  private async stayAwake(): Promise<void> {
    if (!this.ui.started || !this.ui.ctx.quality.touch) return;
    try {
      await navigator.wakeLock?.request('screen');
    } catch {
      // Low battery mode refuses it. Not important.
    }
  }

  // ------------------------------------------------------------------ every frame

  /** The moments between two pictures of the city while a panel is open: the panel itself stays smooth. */
  between(): void {
    const real = this.pass();
    this.readPad(real);
    this.ui.panels.tick(real);
  }

  /** Real seconds since the last call. */
  private pass(): number {
    const now = performance.now();
    const real = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    return real;
  }

  update(dt: number, ctx: GameContext): void {
    const real = this.pass();
    const { ui } = this;
    // The level can also change by itself, when the computer is too slow or gets faster again.
    if (this.level !== ctx.quality.level) {
      this.level = ctx.quality.level;
      ui.root.classList.toggle('lite', this.level === 'low');
    }
    // The first frames of a phone can take seconds. The message must not lose that time.
    if (this.frames < 4 && ++this.frames === 4) askToTurn(ui.root);
    this.readPad(real);
    // The city waits on the start screen, but the player can already choose the time of day there.
    if (!ui.started && ctx.env.clock.warping) (ctx.env as unknown as GameSystem).update?.(real, ctx);
    if (this.title) {
      this.title.update(real, ctx);
      if (ui.started && !ctx.camera.view?.enabled) this.title = null;
    }
    ui.clock.tick(real);
    ui.panels.tick(real);
    ui.hud.update(dt, real);
    if (!ui.started) return;
    ui.photo.update(real);
    ui.challenges.update(dt);
    ui.passport.update(dt, real);
    ui.posters.update(dt);
    ui.outings.update(dt);
    if (!ui.events.seated) ui.postcards.update(dt);
    this.bubbles.update(dt, ctx.camera, ui.store.settings.bubbles && !ui.photo.active, ui.passport.busy ? 8 : undefined);
    this.hints.update(ctx.paused ? 0 : dt);
    ui.events.update(real);
    this.newYear.update(dt);
    this.findArea(dt, ctx);
  }

  private findArea(dt: number, ctx: GameContext): void {
    this.areaTime += dt;
    this.areaWait -= dt;
    if (this.areaWait > 0 || dt <= 0) return;
    this.areaWait = 0.5;
    const { x, z } = ctx.player.position;
    const far = 90;
    const water = ctx.world.isWater(x, z) && ctx.world.isWater(x + far, z) && ctx.world.isWater(x - far, z) && ctx.world.isWater(x, z + far) && ctx.world.isWater(x, z - far);
    const name = areaAt(x, z, water);
    if (name === this.area) {
      this.areaTime = 0;
      return;
    }
    // A short visit across a border does not count.
    if (this.areaTime < 2) return;
    this.area = name;
    this.areaTime = 0;
    if (!this.ui.challenges.active && !this.ui.postcards.showing && !this.ui.posters.showing && !this.ui.outings.showing) this.ui.hud.showPlace(name);
  }
}
