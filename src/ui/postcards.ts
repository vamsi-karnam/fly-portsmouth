/** Finds the landmarks that the player looks at, takes the picture and shows the new postcard. */
import { PerspectiveCamera, Vector3 } from 'three';
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { lampView } from '../landmarks/material';
import { pointScale } from '../world/render/glow';
import { button, clamp, h, iconButton } from './dom';
import { visitDate } from './numbers';
import { postcard } from './postcard';
import { cropAround, fits, lineFree, Look, shows, staySeconds, type Picture, type Sight } from './postcard-rule';
import { sightRadius, wish } from './travel';
import type { Ui } from './ui';

/** Seconds between two looks around. */
const STEP = 0.25;
/** The least time before the next card, seconds. */
const REST = 5;
const WIDTH = 540;
/** A landmark whose picture is lower than this share of the screen gets a long lens, for example the forts out at sea. */
const SMALL = 0.2;
/** The gull is nearer to the camera than this, metres. */
const GULL = 9;
/** Heights above the gull from which the picture can be taken, metres. A wall at the quay is often no longer in the way. */
const LIFTS = [0, 3, 6];
/** The layout of a small screen: a small card, and a touch on it opens the large one in the album. */
const small = matchMedia('(max-width: 56.25em), (max-height: 30em)');

interface Target {
  l: LandmarkInfo;
  radius: number;
  /** Lowest and highest point. */
  y0: number;
  y1: number;
  /** How much higher than the gull the camera must be for a good picture, metres. */
  lift: number;
}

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
    const { ctx, photo, challenges, posters, clock } = this.ui;
    // The clock lies where the card would be, and its reader is busy. The card waits, and so does its time.
    if (dt <= 0 || clock.open) return;
    if (this.showing && !this.root.matches(':hover, :focus-within')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hide();
    }
    // The first card comes in the air and not on the start place.
    this.flown ||= ctx.player.mode !== 'perched';
    this.rest -= dt;
    this.wait -= dt;
    if (this.wait > 0 || this.rest > 0 || !this.flown || photo.active || challenges.showing || posters.showing) return;
    this.wait = STEP;
    const id = this.look.step(STEP, this.sights());
    if (id) this.find(this.targets.get(id)!);
  }

  private sights(): Sight[] {
    const { ctx, store } = this.ui;
    const { position } = ctx.player;
    const out: Sight[] = [];
    for (const l of CATALOGUE) {
      if (l.id in store.progress.postcards) continue;
      const distance = Math.hypot(position.x - l.x, position.z - l.z);
      let t = this.targets.get(l.id);
      if (!t) this.targets.set(l.id, (t = { l, radius: sightRadius(l, ctx.world.boundaryDistance(l.x, l.z)), y0: 0, y1: 0, lift: 0 }));
      if (distance > t.radius) continue;
      t.y0 = Math.max(ctx.world.groundHeight(l.x, l.z), ctx.env.tide);
      t.y1 = Math.max(t.y0 + 6, ctx.world.surface(l.x, l.z).y);
      const s = this.screenOf(t);
      out.push({ id: l.id, distance, radius: t.radius, sx: s.x, sy: s.y, ahead: s.z < 1, clear: () => this.clear(t), picture: () => this.possible(t) });
    }
    return out;
  }

  private screenOf(t: Target): Vector3 {
    const { camera } = this.ui.ctx;
    this.at.set(t.l.x, t.y0 + (t.y1 - t.y0) * 0.55, t.l.z);
    const behind = this.at.clone().applyMatrix4(camera.matrixWorldInverse).z > -0.5;
    this.at.project(camera);
    if (behind) this.at.z = 2;
    return this.at;
  }

  private readonly surface = (x: number, z: number): number => this.ui.ctx.world.surface(x, z).y;

  /** Can the player see the landmark at all? */
  private clear(t: Target): boolean {
    const { x, y, z } = this.ui.ctx.camera.position;
    return lineFree([x, y, z], [t.l.x, t.y0 + (t.y1 - t.y0) * 0.7, t.l.z], this.surface);
  }

  /** Height of the part that the picture shows, metres. Ships are longer than high, so the distance of sight in the catalogue counts too. */
  private metres(t: Target): number {
    return Math.max((t.y1 - t.y0) * 1.25 + 15, t.l.radius * 0.32);
  }

  /** Looks for the lowest camera from which most of the picture is free. */
  private possible(t: Target): boolean {
    const { x, y, z } = this.ui.ctx.camera.position;
    const p: Picture = { middle: [t.l.x, t.y0 + (t.y1 - t.y0) * 0.55, t.l.z], metres: this.metres(t), low: t.y0 };
    const roof = this.surface(x, z);
    // Below a bridge or a roof the camera cannot go up.
    const lift = LIFTS.find((up) => (up === 0 || roof < y + 0.5) && shows(p, [x, y + up, z], this.surface));
    t.lift = lift ?? 0;
    return lift !== undefined;
  }

  private find(t: Target): void {
    const { ctx, store } = this.ui;
    const date = visitDate(ctx.options.time);
    store.progress.postcards[t.l.id] = date;
    store.save();
    this.rest = REST;
    // This runs directly after the picture of this frame is drawn. A frame later the drawing buffer is empty.
    queueMicrotask(() => {
      const picture = this.snap(t);
      if (picture) store.keepPicture(t.l.id, picture);
      this.show(t.l, date, picture);
      ctx.events.emit('postcard:found', { id: t.l.id });
    });
  }

  private snap(t: Target): string | null {
    const { camera, renderer, scene } = this.ui.ctx;
    const source = renderer.domElement;
    const s = this.screenOf(t);
    const cx = (s.x * 0.5 + 0.5) * source.width;
    const cy = (0.5 - s.y * 0.5) * source.height;
    const focus = source.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const metres = this.metres(t);
    const size = (metres / camera.position.distanceTo(this.at.set(t.l.x, t.y0, t.l.z))) * focus;
    const tiny = size < source.height * SMALL;
    const cut = cropAround(source.width, source.height, cx, cy, clamp(size, source.height * 0.32, source.height));
    // A place at the edge, or one that is too large for an upright phone, gets a picture of its own too.
    const lens = tiny || t.lift > 0 || !fits(cut, cx, cy, size);
    const c = lens ? cropAround(source.width, source.height, source.width / 2, source.height / 2, source.height) : cut;
    const out = h('canvas', { width: WIDTH, height: (WIDTH * 2) / 3 });
    try {
      // On an upright phone the picture is only a part of the height of the screen.
      if (lens) this.longLens(t, (metres * (tiny ? 0.65 : 1) * source.height) / c.h);
      const g = out.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(source, c.x, c.y, c.w, c.h, 0, 0, out.width, out.height);
      return out.toDataURL('image/jpeg', 0.78);
    } catch {
      return null;
    } finally {
      // The browser has not shown this frame yet, so the player never sees the other picture.
      if (lens) renderer.render(scene, camera);
    }
  }

  /** Draws the landmark from here with a lens that shows so many metres from the lower to the upper edge. */
  private longLens(t: Target, metres: number): void {
    const { camera, renderer, scene } = this.ui.ctx;
    const aim = this.at.set(t.l.x, t.y0 + (t.y1 - t.y0) * 0.55, t.l.z);
    const distance = camera.position.distanceTo(aim);
    const lens = new PerspectiveCamera((Math.atan(metres / 2 / distance) * 360) / Math.PI, camera.aspect, Math.max(GULL, distance * 0.03), camera.far);
    // The near limit of the lens leaves out the gull and the boat that it stands on. From a little higher, a wave is not in the way either.
    lens.position.copy(camera.position).y += Math.max(t.lift, Math.min(4, distance * 0.004));
    lens.lookAt(aim);
    lens.updateMatrixWorld();
    const before = pointScale.value;
    const lamps = lampView.uScale.value;
    pointScale.value = lampView.uScale.value = lens.projectionMatrix.elements[5]! * renderer.domElement.height * 0.5;
    renderer.render(scene, lens);
    pointScale.value = before;
    lampView.uScale.value = lamps;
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
