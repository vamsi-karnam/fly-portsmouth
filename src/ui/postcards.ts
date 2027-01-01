/** Finds the landmarks that the player looks at, takes the picture and shows the new postcard. */
import { PerspectiveCamera, Vector3 } from 'three';
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { button, clamp, h, iconButton } from './dom';
import { visitDate } from './numbers';
import { postcard } from './postcard';
import { ARRIVED, cropAround, fits, inFrame, Look, staySeconds, WANTED_SECONDS, type Sight } from './postcard-rule';
import { Target } from './sight';
import { photograph } from './snapshot';
import { wish } from './travel';
import type { Ui } from './ui';

/** Seconds between two looks around. */
const STEP = 0.25;
/** The least time before the next card, seconds. The place that the player looks for may push another card away sooner. */
const REST = 5, REST_SOUGHT = 1.5;
const WIDTH = 540;
/** The place at the end of the arrow counts from here at least, metres. */
const ASKED = 110;
/** The arrow goes away just before the place. For this time the place still counts as the one that the player looks for, seconds. */
const SOUGHT = 25;
/** A landmark whose picture is lower than this share of the screen gets a long lens, for example the forts out at sea. */
const SMALL = 0.2;
/** The gull is nearer to the camera than this, metres. */
const GULL = 9;
/** The layout of a small screen: a small card, and a touch on it opens the large one in the album. */
const small = matchMedia('(max-width: 56.25em), (max-height: 30em)');

export class Postcards {
  readonly root = h('div', { class: 'new-card', role: 'status' });
  /** True while a new card is on the screen. */
  showing = false;
  private readonly look = new Look();
  private readonly targets = new Map<string, Target>();
  private wait = 1;
  private rest = 0;
  private stay = 0;
  private flown = false;
  private sought: { x: number; z: number } | null = null;
  private soughtFor = 0;
  private readonly at = new Vector3();
  private card: LandmarkInfo | null = null;

  constructor(private readonly ui: Ui) {
    this.root.addEventListener('click', (e) => {
      if (small.matches && !(e.target as Element).closest('a, button')) this.enlarge();
    });
  }

  get found(): number {
    const { postcards } = this.ui.store.progress;
    return CATALOGUE.filter((l) => l.id in postcards).length;
  }

  update(dt: number): void {
    const { ctx, photo, challenges, posters, outings, clock } = this.ui;
    // The clock lies where the card would be, and its reader is busy. The card waits, and so does its time.
    if (dt <= 0 || clock.open) return;
    if (this.showing && !this.root.matches(':hover, :focus-within')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hide();
    }
    const { marker } = this.ui.hud;
    if (marker) {
      this.sought = marker;
      this.soughtFor = SOUGHT;
    } else if (this.sought && (this.soughtFor -= dt) <= 0) this.sought = null;
    // The first card comes in the air and not on the start place.
    this.flown ||= ctx.player.mode !== 'perched';
    this.rest -= dt;
    this.wait -= dt;
    if (this.wait > 0 || this.rest > REST - REST_SOUGHT || !this.flown || photo.active || challenges.showing || posters.showing || outings.showing) return;
    this.wait = STEP;
    const sights = this.sights();
    // Who follows the arrow to a place wants this card, and not the one of the next building.
    const wanted = sights.find((s) => this.asked(this.targets.get(s.id)!.l));
    const arrived = wanted !== undefined && wanted.distance < ARRIVED && ctx.player.position.y < this.targets.get(wanted.id)!.y1 + ARRIVED;
    const near = wanted && (arrived || inFrame(wanted)) && wanted.clear() ? wanted : null;
    if (!near && this.rest > 0) return;
    const id = near ? this.look.step(STEP, [near], WANTED_SECONDS, arrived) : this.look.step(STEP, sights);
    if (id) this.find(this.targets.get(id)!);
  }

  /** The arrow of the player leads to this place, or did so a moment ago. */
  private asked(l: LandmarkInfo): boolean {
    const { sought } = this;
    return sought !== null && l.x === sought.x && l.z === sought.z;
  }

  private sights(): Sight[] {
    const { ctx, store } = this.ui;
    const out: Sight[] = [];
    for (const l of CATALOGUE) {
      if (l.id in store.progress.postcards) continue;
      let t = this.targets.get(l.id);
      if (!t) this.targets.set(l.id, (t = new Target(l, ctx.world)));
      // A statue is easy to miss for somebody who does not look for it. With the arrow it counts from further away.
      const sight = t.look(ctx.player.position, ctx.camera, ctx.env.tide, this.asked(l) ? ASKED : 0);
      if (sight) out.push(sight);
    }
    return out;
  }

  private find(t: Target): void {
    const { ctx, store } = this.ui;
    const date = visitDate(ctx.options.time);
    store.progress.postcards[t.l.id] = date;
    store.save();
    this.rest = REST;
    const { camera, renderer, scene } = ctx;
    // The card shows the place and not the back of the gull in front of it. The picture is drawn at once and only its data comes later.
    const own = [scene.getObjectByName('gull')?.parent, scene.getObjectByName('gull-shadow')].filter((o) => o?.visible);
    for (const o of own) o!.visible = false;
    const taken = photograph(renderer, scene, this.lens(t, camera, renderer.domElement), WIDTH, (WIDTH * 2) / 3, 0.78);
    for (const o of own) o!.visible = true;
    void taken.then((picture) => {
      if (picture) store.keepPicture(t.l.id, picture);
      this.show(t.l, date, picture);
      ctx.events.emit('postcard:found', { id: t.l.id });
    });
  }

  /** A camera for the picture: a part of what the player sees, or a long lens for a place that is small, hidden or too large. */
  private lens(t: Target, camera: PerspectiveCamera, screen: { width: number; height: number }): PerspectiveCamera {
    const { width, height } = screen;
    const spot = t.spot(camera);
    if (spot) return this.longLens(t, camera, t.metres * 0.85, spot);
    const s = t.screen(camera);
    const cx = (s.x * 0.5 + 0.5) * width;
    const cy = (0.5 - s.y * 0.5) * height;
    const focus = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const metres = t.metres;
    const size = (metres / camera.position.distanceTo(this.at.set(t.l.x, t.y0, t.l.z))) * focus;
    const tiny = size < height * SMALL;
    const cut = cropAround(width, height, cx, cy, clamp(size, height * 0.32, height));
    // A place at the edge, or one that is too large for an upright phone, gets a picture of its own too.
    if (tiny || t.lift > 0 || s.z >= 1 || !fits(cut, cx, cy, size)) return this.longLens(t, camera, metres * (tiny ? 0.65 : 1));
    const part = camera.clone();
    part.setViewOffset(width, height, cut.x, cut.y, cut.w, cut.h);
    part.updateMatrixWorld();
    return part;
  }

  /** Shows the landmark from the eye of the player or from another spot, with so many metres from the lower to the upper edge. */
  private longLens(t: Target, camera: PerspectiveCamera, metres: number, spot?: readonly [number, number, number]): PerspectiveCamera {
    const aim = this.at.set(...t.middle);
    const eye = spot ? new Vector3(...spot) : camera.position;
    const distance = eye.distanceTo(aim);
    const lens = new PerspectiveCamera((Math.atan(metres / 2 / distance) * 360) / Math.PI, 1.5, Math.max(GULL, distance * (spot ? 0.3 : 0.03)), camera.far);
    // The near limit of the lens leaves out the boat that the gull stands on, and at another spot a mast or a lamp post.
    // From a little higher, a wave is not in the way either.
    lens.position.copy(eye);
    if (!spot) lens.position.y += Math.max(t.lift, Math.min(4, distance * 0.004));
    lens.lookAt(aim);
    lens.updateMatrixWorld();
    return lens;
  }

  private show(l: LandmarkInfo, date: string, picture: string | null): void {
    const card = postcard(l, date, picture, `Postcard ${this.found} of ${CATALOGUE.length}`);
    card.append(iconButton('close', 'Close', () => this.hide(), { class: 'postcard-close' }));
    card.querySelector('.postcard-foot')!.append(button('Open the card', () => this.enlarge(), { class: 'postcard-more' }));
    this.root.replaceChildren(card);
    this.root.classList.add('on');
    this.card = l;
    this.showing = true;
    this.stay = staySeconds(`${l.name} ${l.text}`);
  }

  /** Shows the card in large, in the album. */
  private enlarge(): void {
    if (!this.card || !this.showing) return;
    this.hide();
    wish.card = this.card;
    this.ui.ctx.events.emit('ui:open', { panel: 'postcards' });
  }

  hide(): void {
    this.showing = false;
    this.root.classList.remove('on');
  }
}
