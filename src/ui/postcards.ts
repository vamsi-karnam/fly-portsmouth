/** Finds the landmarks that the player looks at, takes the picture and shows the new postcard. */
import { PerspectiveCamera, Vector3 } from 'three';
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { lampView } from '../landmarks/material';
import { pointScale } from '../world/render/glow';
import { clamp, h, iconButton, pad } from './dom';
import { postcard } from './postcard';
import { cropAround, fits, Look, type Sight } from './postcard-rule';
import { sightRadius } from './travel';
import type { Ui } from './ui';

/** Seconds between two looks around. */
const STEP = 0.25;
/** Seconds that a new card stays, and the least time before the next one. */
const STAY = 8;
const REST = 5;
const WIDTH = 540;
/** A landmark whose picture is lower than this share of the screen gets a long lens, for example the forts out at sea. */
const SMALL = 0.2;
/** The gull is nearer to the camera than this, metres. */
const GULL = 9;

interface Target {
  l: LandmarkInfo;
  radius: number;
  /** Lowest and highest point. */
  y0: number;
  y1: number;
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

  constructor(private readonly ui: Ui) {}

  get found(): number {
    const { postcards } = this.ui.store.progress;
    return CATALOGUE.filter((l) => l.id in postcards).length;
  }

  update(dt: number): void {
    const { ctx, photo, challenges } = this.ui;
    if (dt <= 0) return;
    if (this.showing && !this.root.matches(':hover, :focus-within')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hide();
    }
    // The first card comes in the air and not on the start place.
    this.flown ||= ctx.player.mode !== 'perched';
    this.rest -= dt;
    this.wait -= dt;
    if (this.wait > 0 || this.rest > 0 || !this.flown || photo.active || challenges.showing) return;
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
      if (!t) this.targets.set(l.id, (t = { l, radius: sightRadius(l, ctx.world.boundaryDistance(l.x, l.z)), y0: 0, y1: 0 }));
      if (distance > t.radius) continue;
      t.y0 = Math.max(ctx.world.groundHeight(l.x, l.z), ctx.env.tide);
      t.y1 = Math.max(t.y0 + 6, ctx.world.surface(l.x, l.z).y);
      const s = this.screenOf(t);
      out.push({ id: l.id, distance, radius: t.radius, sx: s.x, sy: s.y, ahead: s.z < 1, clear: () => this.clear(t) });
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

  /** Walks from the camera to the landmark and looks for roofs and ground above the line. */
  private clear(t: Target): boolean {
    const { camera, world } = this.ui.ctx;
    const from = camera.position;
    const y = t.y0 + (t.y1 - t.y0) * 0.7;
    const length = Math.hypot(t.l.x - from.x, t.l.z - from.z);
    // The landmark itself is not in its own way.
    const end = length - Math.min(length * 0.4, 45);
    const steps = Math.min(48, Math.ceil(end / 7));
    for (let i = 1; i <= steps; i++) {
      const s = (i / steps) * (end / length);
      const line = from.y + (y - from.y) * s;
      if (world.surface(from.x + (t.l.x - from.x) * s, from.z + (t.l.z - from.z) * s).y > line + 0.5) return false;
    }
    return true;
  }

  private find(t: Target): void {
    const { ctx, store } = this.ui;
    const now = ctx.env.now;
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
    // Ships are longer than high. The distance of sight in the catalogue tells how large a place is.
    const metres = Math.max((t.y1 - t.y0) * 1.25 + 15, t.l.radius * 0.32);
    const size = (metres / camera.position.distanceTo(this.at.set(t.l.x, t.y0, t.l.z))) * focus;
    const small = size < source.height * SMALL;
    const cut = cropAround(source.width, source.height, cx, cy, clamp(size, source.height * 0.32, source.height));
    // A place at the edge, or one that is too large for an upright phone, gets a picture of its own too.
    const lens = small || !fits(cut, cx, cy, size);
    const c = lens ? cropAround(source.width, source.height, source.width / 2, source.height / 2, source.height) : cut;
    const out = h('canvas', { width: WIDTH, height: (WIDTH * 2) / 3 });
    try {
      // On an upright phone the picture is only a part of the height of the screen.
      if (lens) this.longLens(t, (metres * (small ? 0.65 : 1) * source.height) / c.h);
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
    lens.position.copy(camera.position).y += Math.min(4, distance * 0.004);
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
    this.root.replaceChildren(card);
    this.root.classList.add('on');
    this.showing = true;
    this.stay = STAY;
  }

  hide(): void {
    this.showing = false;
    this.root.classList.remove('on');
  }
}
