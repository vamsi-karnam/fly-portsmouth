/**
 * "The lost passport": a surprise at the door of Brunel House that becomes a challenge. This part watches the gull, shows the
 * small prompts and joins the page, the run and the scene at the end. Models, page and scene load when the gull comes near.
 */
import { Vector3 } from 'three';
import type { SnatchTarget } from '../core/contracts';
import { again } from '../core/again';
import type { Officer } from '../life/draw/officer';
import { gesture, keyCaps, keyControl } from './controls';
import { calm, h } from './dom';
import { distance, DIVE, handover, LIES, Look, LOST, NEAR, RING, START, TOUCH, visible } from './passport-rule';
import type { PassportPage } from './passport-page';
import type { HandoverScene } from './passport-scene';
import type { PassportThings } from './passport-things';
import type { Ui } from './ui';

/** Seconds between two looks around. */
const STEP = 0.1;
/** The longest jump takes 1.5 s, and a gull that lands first a little more. */
const JUMP_SECONDS = 3;
/** The models load at this distance from one of the two places, metres. */
const LOAD = 650;
/** Presses in the first moment of the page or the scene still belong to the flight, seconds. */
const DEAF = 0.6;
/** The last words before the station, metres. */
const CLOSE = 70;
/** The least time between two messages that the beak is full, seconds. */
const TELL_AGAIN = 6;

type State = 'lies' | 'page' | 'carried' | 'scene';

interface Parts {
  things: PassportThings;
  officer: Officer;
  Page: typeof PassportPage;
  /** Seconds that the page stays open. */
  stay: number;
  Scene: typeof HandoverScene;
}

export class Passport {
  private state: State = 'lies';
  private parts: Parts | null = null;
  private loading = false;
  private readonly look = new Look();
  private wait = 0;
  /** After the end of a run the gull has to go away from the door once, or press the key, before it takes the passport again. */
  private free = true;
  /** A dive has taken it. The page opens in the next frame. */
  private caught = false;
  /** The gull jumps to it now: seconds in which it has to arrive. The player can break the jump off at any moment. */
  private jumping = 0;
  /** The player asked for it while the gull was landing: it goes there as soon as it stands. */
  private asked = false;
  private page: PassportPage | null = null;
  private play: HandoverScene | null = null;
  /** When the page or the scene began: the real clock, because the city is drawn seldom while it waits. */
  private began = 0;
  private toldFull = -Infinity;
  /** Seconds that the officer still stands at the door after the scene. */
  private waving = 0;
  private words = '';
  private readonly at = new Vector3();
  private readonly note = h('div', { class: 'hint passport-note', role: 'status' });
  private readonly skipNote = h('p', { class: 'scene-skip', 'aria-hidden': 'true', hidden: true });
  private readonly lure: SnatchTarget;

  constructor(private readonly ui: Ui) {
    const { ctx, hud, root } = ui;
    this.lure = {
      id: -4242, kind: 'thing', label: 'little red book',
      position: (out) => this.lies && (out.set(LIES.x, this.ground + 0.05, LIES.z), true),
      grab: () => (this.caught = this.lies),
      carryMesh: () => null,
    };
    this.note.addEventListener('click', () => this.take(true));
    this.skipNote.textContent = ctx.quality.touch ? 'Tap to skip' : 'Any key to skip';
    hud.root.querySelector('.bottom')!.append(this.note);
    root.append(this.skipNote);
    // Before all others: while the page or the scene is on, a key only ends it.
    addEventListener('keydown', (e) => this.onPress(e), { capture: true });
    addEventListener('pointerdown', (e) => this.onPress(e), { capture: true });
  }

  /** It lies at the door and can be taken now. Another challenge comes first. */
  private get lies(): boolean {
    return this.state === 'lies' && (!this.ui.challenges.active || this.ui.challenges.waitsFor(LOST));
  }

  private get ground(): number {
    return this.ui.ctx.world.surface(LIES.x, LIES.z).y;
  }

  /** The page or the scene is on the screen: the keys of the game wait. */
  get busy(): boolean {
    return this.state === 'page' || this.state === 'scene';
  }

  /** Seconds since the page or the scene began. */
  private get shown(): number {
    return (performance.now() - this.began) / 1000;
  }

  /** Its words are where the hints would be. */
  get showing(): boolean {
    return this.busy || this.words !== '';
  }

  // ------------------------------------------------------------------ what the player does

  private onPress(e: KeyboardEvent | PointerEvent): void {
    if (!this.busy || this.ui.panels.current) return;
    if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Control|Alt|Meta|Tab|F\d+)/.test(e.key))) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (!(e instanceof KeyboardEvent) || !e.repeat) this.skip();
  }

  /** Ends the page or the scene early. */
  skip(): void {
    if (this.shown < DEAF) return;
    if (this.state === 'page') this.closePage();
    else if (this.state === 'scene') this.play?.skip();
  }

  /**
   * The snatch key, its button on a gamepad, or a tap on the prompt. Returns true when it was for the passport. In the air the
   * key is the normal dive when something is in the crosshair. The house often stands in the way of a dive, and then the gull
   * lands beside the passport.
   */
  take(tap = false): boolean {
    const { player, time, paused } = this.ui.ctx;
    if (paused || this.busy) return this.busy;
    if (this.state === 'carried') {
      if (this.arrival() === 'passes') this.hand();
      else if (time - this.toldFull > TELL_AGAIN) {
        this.toldFull = time;
        this.ui.hud.toast('The passport first, the chips later.', 3.5, 'Your beak is full');
      }
      return true;
    }
    if (!this.lies || (!this.words && !player.lure) || (!tap && player.target)) return false;
    this.free = true;
    if (this.away() <= TOUCH) this.pick();
    else this.reach();
    return true;
  }

  /** The gull jumps to the passport. It stops a little before it, so that it does not stand on it. */
  private reach(): void {
    const { player } = this.ui.ctx;
    const { x, z } = player.position;
    const k = 0.42 / Math.max(0.42, Math.hypot(x - LIES.x, z - LIES.z));
    this.jumping = player.hop(LIES.x + (x - LIES.x) * k, LIES.z + (z - LIES.z) * k) ? JUMP_SECONDS : 0;
    this.asked = !this.jumping && player.mode === 'flying';
    this.say(null);
  }

  private away(): number {
    const { x, y, z } = this.ui.ctx.player.position;
    return distance([x, y, z], [LIES.x, this.ground, LIES.z]);
  }

  // ------------------------------------------------------------------ the parts of the story

  /** From the list of challenges: the gull stands before the door, and the passport lies there. */
  place(): void {
    this.home();
    this.free = true;
    const { player, world } = this.ui.ctx;
    player.teleport(START.x, world.surface(START.x, START.z).y, START.z, START.yaw);
  }

  /** The passport is at the door again. Nothing else changes. */
  private home(): void {
    const { player } = this.ui.ctx;
    if (this.state === 'page') this.endPage();
    if (this.play) this.endScene();
    if (this.state !== 'lies') player.load = null;
    player.hungry = true;
    this.state = 'lies';
    this.caught = this.asked = this.free = false;
    this.jumping = 0;
    this.look.forget();
    this.say(null);
  }

  private pick(): void {
    const { ui } = this;
    const { player, audio } = ui.ctx;
    this.caught = this.asked = false;
    this.jumping = 0;
    this.say(null);
    player.lure = null;
    player.load = this.parts?.things.carried ?? null;
    ui.store.progress.passport = true;
    ui.store.save();
    ui.postcards.hide();
    ui.posters.hide();
    ui.outings.clear();
    ui.challenges.hideCard();
    audio.play('postcard');
    this.state = 'page';
    this.began = performance.now();
    if (!this.parts) return this.carry();
    this.page = new this.parts.Page(calm.matches);
    ui.root.append(this.page.root);
    ui.root.classList.add('reading-passport');
    ui.hold('panel');
  }

  private endPage(): void {
    this.page?.close();
    this.page = null;
    this.ui.root.classList.remove('reading-passport');
  }

  private closePage(): void {
    this.endPage();
    // A panel that opened over it has the game in its hands now, and lets it go on later.
    if (!this.ui.panels.current) this.ui.release();
    this.carry();
  }

  private carry(): void {
    this.state = 'carried';
    this.ui.challenges.carry(LOST);
    this.ui.hud.toast('Take it to the police in Highland Road. The arrow shows the way.', 7, 'Recover the lost passport');
  }

  private arrival(): ReturnType<typeof handover> {
    const { player, world } = this.ui.ctx;
    const { x, y, z } = player.position;
    return handover({ x, z, up: y - world.surface(RING.x, RING.z).y, speed: player.airspeed, sits: player.mode === 'perched' });
  }

  private hand(): void {
    const { ui, parts } = this;
    const { player } = ui.ctx;
    this.say(null);
    ui.challenges.deliver();
    player.hungry = true;
    if (!parts) {
      player.load = null;
      return this.reward();
    }
    this.state = 'scene';
    this.began = performance.now();
    this.waving = 0;
    this.play = new parts.Scene(ui.ctx, parts.officer, { given: parts.things.given, still: calm.matches, done: () => this.reward() });
    player.scene = this.play;
    ui.root.classList.add('in-scene');
    this.skipNote.hidden = false;
  }

  private endScene(): void {
    const { player } = this.ui.ctx;
    this.play = null;
    player.scene = null;
    this.ui.root.classList.remove('in-scene');
    this.skipNote.hidden = true;
  }

  private reward(): void {
    if (this.play) {
      this.endScene();
      this.waving = 14;
    }
    this.home();
    this.ui.challenges.award();
  }

  /** Another challenge begins while the scene plays. */
  cancel(): void {
    if (this.state === 'scene') this.play?.skip();
    if (this.state !== 'lies') this.home();
  }

  // ------------------------------------------------------------------ words

  /** The small prompt at the lower edge. null takes it away. */
  private say(text: string | null, action = false): void {
    const words = text ?? '';
    if (words === this.words) return;
    this.words = words;
    if (text) {
      const touch = this.ui.ctx.quality.touch;
      this.note.replaceChildren(...(action ? [touch ? gesture('tap') : keyCaps(keyControl('snatch'), true)] : []), text);
      this.note.classList.toggle('can-press', action);
    }
    this.note.classList.toggle('on', text !== null);
  }

  // ------------------------------------------------------------------ every frame

  private async load(): Promise<void> {
    const { ctx } = this.ui;
    this.loading = true;
    /** Gives the next picture its turn. */
    const pause = () => new Promise((done) => setTimeout(done, 24));
    try {
      const [a, b, c, d] = await Promise.all([
        again(() => import('./passport-things')), again(() => import('./passport-page')), again(() => import('./passport-scene')), again(() => import('../life/draw/officer')),
      ]);
      await pause();
      const things = await a.PassportThings.make(ctx, pause);
      await pause();
      const body = d.officerBody();
      await pause();
      const shape = d.officerShape(body);
      await pause();
      const officer = new d.Officer(shape.build());
      await pause();
      await things.ready(ctx, [things.carried, things.given, officer.batch.mesh]);
      this.parts = { things, Page: b.PassportPage, stay: b.STAY, Scene: c.HandoverScene, officer };
    } catch (error) {
      console.warn('The passport did not load', error);
      // The next try when the gull comes back.
      setTimeout(() => (this.loading = false), 20000);
    }
  }

  update(dt: number, real: number): void {
    const { ui, parts } = this;
    const { ctx, challenges, photo } = ui;
    const { player } = ctx;
    if (this.state === 'page') {
      if (ui.panels.current || this.shown >= this.parts!.stay) this.closePage();
      return;
    }
    if (this.state === 'scene' && ui.panels.current) this.play?.skip();
    parts?.things.update(real, ctx, this.state === 'lies', this.state === 'carried', photo.active);
    this.farewell(dt);
    if (dt <= 0) return;
    if (this.state === 'carried') {
      player.hungry = false;
      parts?.things.tilt(player.view === 'first');
      // Stopped, or everything was deleted in the menu.
      if (challenges.run?.c !== LOST) return this.home();
      if (!ui.store.progress.passport) return challenges.stop();
      const how = this.arrival();
      if (how === 'lands') return this.hand();
      const { x, z } = player.position;
      if (how === 'passes') this.say('Hand it over', true);
      else this.say(!photo.active && Math.hypot(x - RING.x, z - RING.z) < CLOSE ? 'Land in the ring' : null);
      return;
    }
    if (this.state !== 'lies') return;
    if (this.caught) return this.pick();
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    const { x, z } = player.position;
    const home = Math.hypot(x - LIES.x, z - LIES.z);
    if (!parts) {
      if (!this.loading && ctx.world.ready && Math.min(home, Math.hypot(x - RING.x, z - RING.z)) < LOAD) void this.load();
      return;
    }
    this.watch(home);
  }

  /** Has the gull seen it, and is it near enough? */
  private watch(home: number): void {
    const { ctx, photo } = this.ui;
    const { player, camera, world } = ctx;
    if (home > DIVE + 5 || !this.lies || photo.active) {
      if (home > 3) this.free = true;
      this.asked = false;
      this.jumping = 0;
      if (player.lure) player.lure = null;
      this.look.forget();
      player.hungry = true;
      return this.say(null);
    }
    const y = this.ground;
    const ahead = this.at.set(LIES.x, y + 0.08, LIES.z).applyMatrix4(camera.matrixWorldInverse).z < -0.1;
    this.at.applyMatrix4(camera.projectionMatrix);
    const eye = camera.position;
    const seen = visible(this.at.x, this.at.y, ahead, [eye.x, eye.y, eye.z], [LIES.x, y, LIES.z], (a, b) => world.surface(a, b).y);
    this.look.step(STEP, seen);
    const d = this.away();
    if (d > 3) this.free = true;
    const sits = player.mode === 'perched';
    player.lure = !sits && seen && d <= DIVE ? this.lure : null;
    if (d <= TOUCH && (this.jumping ? sits : this.free && this.look.fresh)) return this.pick();
    this.jumping = sits ? 0 : Math.max(0, this.jumping - STEP);
    if (d > NEAR) this.asked = false;
    else if (this.asked && sits) this.reach();
    // The words come after a moment and stay while it is in the picture.
    const on = !this.jumping && !this.asked && d <= NEAR && (this.words ? this.look.gone < 1 : this.look.noticed);
    player.hungry = !(on && sits);
    this.say(on ? 'Something lies by the door' : null, true);
  }

  /** The officer waves for a while, and then goes in. */
  private farewell(dt: number): void {
    const { parts } = this;
    if (!parts || this.play || parts.officer.shown <= 0 || dt <= 0) return;
    const { officer } = parts;
    this.waving -= dt;
    const { time, player } = this.ui.ctx;
    const near = officer.at.distanceTo(player.position) < 22;
    if (!near) this.waving = Math.min(this.waving, 0);
    if (this.waving <= 0) officer.shown = Math.max(0, officer.shown - dt / 0.8);
    officer.figure.update(dt, 'stand', this.waving > 10 ? 'wave' : 'free', 0, 0, time, 1, 0, 0, 0.055);
    officer.write();
    if (officer.shown <= 0) officer.batch.mesh.removeFromParent();
  }
}
