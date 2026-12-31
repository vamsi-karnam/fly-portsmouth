/**
 * Photo mode. The city stands still while the player walks the camera around the gull, chooses lens, time of day and colours,
 * and saves the picture as a postcard. The picture is drawn again in its own size, so it is sharp on small screens too.
 */
import { Euler, Vector2, Vector3 } from 'three';
import type { GameSystem } from '../core/contracts';
import { CATALOGUE } from '../landmarks/catalogue';
import { lampView } from '../landmarks/material';
import { pointScale } from '../world/render/glow';
import { areaAt } from './areas';
import { dayColours } from './clock';
import { button, calm, clamp, clockText, h, icon, iconButton, replay } from './dom';
import { DISPLAY, fontsReady, PLAIN } from './fonts';
import { visitDate } from './numbers';
import { ICONS } from './icons';
import { applyLook, cssOf, LENS, lensAt, lensHalf, lensShare, LOOKS, pictureOn, sheetIn, type Box, type LookOf } from './photo-look';
import { IDEAS, lightNow } from './photo-ideas';
import { dateText } from './postcard';
import { sunTimes } from './sun-times';
import type { Ui } from './ui';

const CREDIT = '© OpenStreetMap contributors';
const NEAR = 0.7;
const FAR = 90;
/** Long side of the saved picture in pixels. */
const LONG = { low: 1600, medium: 2000, high: 2400 } as const;
/** Radians for one pixel of a drag, and radians in a second for a key. */
const TURN = 0.005;
const KEY_TURN = 1.3;

/** What the hand moves. The camera follows it softly. */
interface Pose {
  yaw: number;
  /** Positive when the camera looks down on the gull. */
  down: number;
  distance: number;
  /** Place of the gull in the picture: 0 = middle, 1 = right or upper edge. */
  x: number;
  y: number;
  lens: number;
}
const KEYS = ['yaw', 'down', 'distance', 'x', 'y', 'lens'] as const;

/** The sheet around the picture and the credit. The screen and the saved file use the same drawing. */
function drawSheet(g: CanvasRenderingContext2D, w: number, height: number, frame: boolean, place: string, date: string, gull: HTMLImageElement): void {
  const p = pictureOn(w, height, frame);
  const side = Math.min(w, height);
  const text = (words: string, x: number, y: number, font: string, colour: string) => {
    g.font = font;
    g.fillStyle = colour;
    g.fillText(words, x, y);
  };
  if (frame) {
    g.fillStyle = '#fdf9ee';
    g.beginPath();
    g.rect(0, 0, w, height);
    g.rect(p.x, p.y, p.w, p.h);
    g.fill('evenodd');
    const top = p.y + p.h;
    const strip = height - top;
    const r = strip * 0.36;
    g.save();
    g.fillStyle = '#2f7f9d';
    g.beginPath();
    g.arc(p.x + r, top + strip * 0.5, r, 0, 7);
    g.fill();
    g.clip();
    if (gull.complete && gull.naturalWidth) g.drawImage(gull, p.x + r * 0.24, top + strip * 0.5 - r * 0.72, r * 1.72, r * 1.72);
    g.restore();
    const left = p.x + strip * 0.9;
    g.textAlign = 'left';
    text('Greetings from Portsmouth', left, top + strip * 0.51, `italic 650 ${strip * 0.4}px ${DISPLAY}`, '#1a2a35');
    text(`${place}, ${date}`, left, top + strip * 0.8, `500 ${strip * 0.19}px ${PLAIN}`, '#4d5b64');
  }
  g.save();
  g.textAlign = 'right';
  g.shadowColor = 'rgba(4, 12, 18, .85)';
  g.shadowBlur = side * 0.006;
  text(CREDIT, p.x + p.w - side * 0.012, p.y + p.h - side * 0.014, `500 ${Math.max(side * 0.0165, 8)}px ${PLAIN}`, 'rgba(255, 255, 255, .9)');
  g.restore();
}

export class Photo {
  readonly root: HTMLElement;
  active = false;
  private readonly stage: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly sheet = h('canvas', { class: 'photo-sheet', 'aria-hidden': 'true' });
  private readonly flash = h('div', { class: 'photo-flash' });
  private readonly note = h('div', { class: 'toast photo-note', role: 'status' });
  private readonly time = h('input', { type: 'range', id: 'photo-time', min: 0, max: 24 * 60 - 5, step: 5 });
  private readonly timeText = h('output', { for: 'photo-time' });
  private readonly timeTrack = h('div', { class: 'clock-track' });
  private readonly lens = h('input', { type: 'range', id: 'photo-lens', min: 0, max: 1, step: 0.01 });
  private readonly lensText = h('output', { for: 'photo-lens' });
  private readonly frame = h('input', { type: 'checkbox', role: 'switch', class: 'switch' });
  private readonly buttons: HTMLButtonElement[];
  private readonly gull = new Image();

  private look: LookOf = LOOKS[0]!;
  private readonly goal: Pose = { yaw: 0, down: 0, distance: 3, x: 0, y: 0, lens: LENS.normal };
  private readonly now: Pose = { ...this.goal };
  private readonly keys = new Set<string>();
  private readonly fingers = new Map<number, { x: number; y: number; shift: boolean }>();
  /** The sheet and the picture on it, in pixels of the screen. */
  private box: Box = { x: 0, y: 0, w: 1, h: 1 };
  private place = '';
  private date = '';
  private before = { view: 'third' as 'third' | 'first', live: true, hours: 12, visit: null as number | null, focus: null as Element | null };
  private busy = false;
  private noteTimer = 0;
  private padBits = 0;
  private readonly pivot = new Vector3();
  private readonly spot = new Vector3();
  private readonly normal = new Vector3();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');

  constructor(private readonly ui: Ui) {
    this.gull.src = `data:image/svg+xml,${encodeURIComponent(ICONS.gull.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" '))}`;
    this.gull.onload = () => this.active && this.paint();
    this.frame.checked = true;
    this.frame.addEventListener('change', () => this.paint());
    this.time.addEventListener('input', () => this.setTime(Number(this.time.value) / 60));
    this.lens.addEventListener('input', () => {
      this.goal.lens = lensAt(Number(this.lens.value));
      this.showLens();
    });
    const looks = h('div', { class: 'choice photo-looks', role: 'radiogroup', 'aria-label': 'Colours' }, ...LOOKS.map((look) => {
      const input = h('input', { type: 'radio', name: 'look', value: look.id, checked: look === this.look });
      input.addEventListener('change', () => this.setLook(look));
      return h('label', null, input, h('span', null, look.name));
    }));
    const probe = new File([''], 'a.jpg', { type: 'image/jpeg' });
    const canShare = navigator.canShare?.({ files: [probe] }) ?? false;
    this.buttons = [
      button('Save', () => void this.shoot('save'), { class: 'button main' }, icon('save')),
      ...(canShare ? [button('Share', () => void this.shoot('share'), { class: 'button' }, icon('share'))] : []),
    ];
    this.panel = h('div', { class: 'glass photo-panel' },
      h('header', null, h('h2', null, 'Photo mode'), iconButton('close', 'Close the photo mode (Esc)', () => this.close(), { class: 'key-button plain' })),
      looks,
      h('label', { class: 'photo-row' }, h('span', null, 'Time'), h('span', { class: 'clock-slide' }, this.timeTrack, this.time), this.timeText),
      h('label', { class: 'photo-row' }, h('span', null, 'Lens'), this.lens, this.lensText),
      h('div', { class: 'photo-foot' }, h('label', { class: 'photo-frame' }, h('span', null, 'Frame'), this.frame), ...this.buttons));
    this.stage = h('div', { class: 'photo-stage', tabindex: 0, role: 'group', 'aria-label': 'Camera. The arrow keys walk around the gull, plus and minus change the distance.' }, this.sheet);
    this.root = h('section', { class: 'photo', 'aria-label': 'Photo mode', hidden: true }, this.stage, this.panel, this.flash, this.note);
    this.listen();
  }

  // ------------------------------------------------------------------ open and close

  open(): void {
    const { ui } = this;
    const { ctx } = ui;
    if (this.active || !ui.started) return;
    ui.clock.toggle(false);
    ui.panels.close(true);
    ui.postcards.hide();
    ui.challenges.hideCard();
    this.active = true;
    ui.hold('photo');
    const { player, env, camera } = ctx;
    this.before = { view: player.view, live: env.clock.live, hours: env.hours, visit: env.clock.visiting ? env.now.getTime() : null, focus: document.activeElement };
    // A clock that still runs to its time gets there now.
    if (env.clock.warping) this.pump();

    this.euler.setFromQuaternion(camera.quaternion);
    const first = player.view === 'first';
    this.pivot.copy(player.position).y += 0.12;
    Object.assign(this.goal, {
      // From the eyes of the gull the camera goes round to its face.
      yaw: first ? player.yaw + 2.6 : -this.euler.y, down: first ? 0.12 : clamp(-this.euler.x, -0.3, 1.2),
      distance: first ? 2.4 : clamp(camera.position.distanceTo(this.pivot), 1.4, 8), x: 0, y: 0, lens: LENS.normal,
    });
    Object.assign(this.now, this.goal);
    player.view = 'third';

    const { x, z } = player.position;
    this.place = areaAt(x, z, ctx.world.isWater(x, z) && ctx.world.surface(x, z).kind === 'water');
    this.lens.value = String(lensShare(this.goal.lens));
    this.showLens();
    this.newDay();
    this.showTime();
    ui.root.classList.add('photo-on');
    this.root.hidden = false;
    this.setLook(this.look);
    this.fit();
    // The words on the frame are in italics, and this file of the font is only needed here and on the map.
    void fontsReady('italic', 'plain').then(() => this.active && this.paint());
    this.stage.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.active) return;
    const { ctx, root } = this.ui;
    this.active = false;
    this.root.hidden = true;
    root.classList.remove('photo-on');
    this.keys.clear();
    this.fingers.clear();
    ctx.renderer.domElement.style.filter = '';
    ctx.player.view = this.before.view;
    const { clock } = ctx.env;
    const { visit } = this.before;
    if (visit !== null) {
      // The event stood still for the photo, and goes on from there.
      if (!clock.visiting) clock.visit(visit);
    } else if (Math.abs(ctx.env.hours - this.before.hours) > 0.02) this.setTime(this.before.hours, this.before.live);
    const { focus } = this.before;
    if (focus instanceof HTMLElement && focus.isConnected && focus.checkVisibility?.()) focus.focus({ preventScroll: true });
    this.ui.release();
  }

  // ------------------------------------------------------------------ choices

  private setLook(look: LookOf): void {
    this.look = look;
    this.ui.ctx.renderer.domElement.style.filter = cssOf(look);
  }

  private showLens(): void {
    const text = `${Math.round(this.goal.lens)} mm`;
    this.lensText.textContent = text;
    this.lens.setAttribute('aria-valuetext', text);
    this.lens.style.setProperty('--at', `${Number(this.lens.value) * 100}%`);
  }

  /** The city is asleep in photo mode, so the clock gets its time from here. A large step ends the run at once. */
  private pump(): void {
    (this.ui.ctx.env as unknown as GameSystem).update!(1000, this.ui.ctx);
  }

  private setTime(hours: number, live = false): void {
    const { env, options } = this.ui.ctx;
    // Always start from today: moving the slider back and forth must not add days.
    if (!options.time) {
      env.clock.goLive();
      this.pump();
    }
    if (!live) {
      env.clock.fastForwardTo(hours);
      this.pump();
    }
    this.showTime();
  }

  private showTime(): void {
    const { env, options } = this.ui.ctx;
    const text = clockText(env.hours);
    this.timeText.textContent = text;
    this.time.setAttribute('aria-valuetext', text);
    if (document.activeElement !== this.time) this.time.value = String(Math.round((env.hours * 60) / 5) * 5);
    const words = dateText(visitDate(options.time));
    if (words === this.date) return;
    this.date = words;
    if (this.active && !this.root.hidden) this.paint();
  }

  private newDay(): void {
    this.timeTrack.style.background = dayColours(sunTimes(this.ui.ctx.env.now.getTime()));
  }

  // ------------------------------------------------------------------ hands

  private listen(): void {
    const { stage, fingers, goal } = this;
    addEventListener('resize', () => this.active && this.fit());
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, shift: e.button > 0 || e.shiftKey });
    });
    stage.addEventListener('pointermove', (e) => {
      const before = fingers.get(e.pointerId);
      if (!before) return;
      const dx = e.clientX - before.x, dy = e.clientY - before.y;
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, shift: before.shift });
      if (other) {
        const ratio = Math.hypot(before.x - other.x, before.y - other.y) / (Math.hypot(e.clientX - other.x, e.clientY - other.y) || 1);
        goal.distance = clamp(goal.distance * ratio, NEAR, FAR);
        // Both fingers send their own part of the move.
        this.shift(dx / 2, dy / 2);
      } else if (before.shift) this.shift(dx, dy);
      else this.turn(-dx * TURN, dy * TURN);
    });
    const lift = (e: PointerEvent) => void fingers.delete(e.pointerId);
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      goal.distance = clamp(goal.distance * Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * 0.0012), NEAR, FAR);
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
      // The ring around the picture is for people who move with the Tab key. Else it looks like a part of the frame.
      if (e.key === 'Tab') this.root.classList.add('tabbed');
      // On a slider or a choice the arrows belong to it.
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'Enter' && e.target === stage) return void this.shoot('save');
      if (!/^(Arrow|Key[WASD]$|Equal|Minus|Numpad(Add|Subtract))/.test(e.code)) return;
      e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  private turn(yaw: number, down: number): void {
    this.goal.yaw += yaw;
    this.goal.down = clamp(this.goal.down + down, -1.3, 1.5);
  }

  private shift(dx: number, dy: number): void {
    const p = this.picture();
    this.goal.x = clamp(this.goal.x + (2 * dx) / p.w, -0.9, 0.9);
    this.goal.y = clamp(this.goal.y - (2 * dy) / p.h, -0.9, 0.9);
  }

  private readKeys(real: number): void {
    const { keys, goal } = this;
    const on = (...codes: string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0);
    let yaw = on('ArrowLeft', 'KeyA') - on('ArrowRight', 'KeyD');
    let down = on('ArrowUp', 'KeyW') - on('ArrowDown', 'KeyS');
    let away = on('Minus', 'NumpadSubtract') - on('Equal', 'NumpadAdd');
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (pad) {
      const stick = (i: number) => (Math.abs(pad.axes[i] ?? 0) > 0.15 ? pad.axes[i]! : 0);
      yaw -= stick(0) + stick(2);
      down -= stick(1) + stick(3);
      away += (pad.buttons[6]?.value ?? 0) - (pad.buttons[7]?.value ?? 0);
      const bits = pad.buttons[0]?.pressed ? 1 : 0;
      if (bits && !this.padBits) void this.shoot('save');
      this.padBits = bits;
    }
    if (yaw || down) this.turn(yaw * KEY_TURN * real, down * KEY_TURN * real);
    if (away) goal.distance = clamp(goal.distance * Math.exp(away * 1.4 * real), NEAR, FAR);
  }

  // ------------------------------------------------------------------ camera

  /** Every frame, after the camera of the bird has set its own place. */
  update(real: number): void {
    if (!this.active) return;
    const { ctx } = this.ui;
    const { camera } = ctx;
    this.readKeys(real);
    const ease = calm.matches ? 1 : 1 - Math.exp(-real * 13);
    for (const k of KEYS) this.now[k] += (this.goal[k] - this.now[k]) * ease;
    const { yaw, down } = this.now;
    this.pivot.copy(ctx.player.position).y += 0.12;
    const c = Math.cos(down);
    this.normal.set(-Math.sin(yaw) * c, Math.sin(down), Math.cos(yaw) * c);
    const away = this.normal.clone();
    camera.position.copy(this.pivot).addScaledVector(away, this.room(away, this.now.distance));
    camera.quaternion.setFromEuler(this.euler.set(-down, -yaw, 0));
    camera.updateMatrixWorld();
    const p = this.picture();
    this.project({ x: this.box.x + p.x, y: this.box.y + p.y, w: p.w, h: p.h }, innerWidth, innerHeight, ctx.renderer.domElement.height);
  }

  /** The camera stays on this side of walls and roofs, and above the ground and the water. */
  private room(away: Vector3, wanted: number): number {
    const { world, env } = this.ui.ctx;
    let free = 0;
    while (free < wanted) {
      const next = Math.min(wanted, free + Math.max(0.25, free * 0.05));
      this.spot.copy(this.pivot).addScaledVector(away, next);
      const { x, y, z } = this.spot;
      if ((y < env.tide + 0.3 && world.isWater(x, z)) || world.collide(this.spot, 0.2, this.normal)) return Math.max(0.45, free);
      free = next;
    }
    return wanted;
  }

  private picture(): Box {
    return pictureOn(this.box.w, this.box.h, this.frame.checked);
  }

  /** Sets the lens so that the picture `p` on a surface of w x h shows the chosen part of the world. `pixels` = height of the drawing. */
  private project(p: Box, w: number, height: number, pixels: number): void {
    const { camera } = this.ui.ctx;
    const { distance, x, y, lens } = this.now;
    const k = (2 * lensHalf(lens)) / Math.min(p.w, p.h);
    const near = clamp(distance * 0.2, 0.1, 1.2);
    const left = (-(p.w / 2) * (1 + x) - p.x) * k * near;
    const top = ((p.h / 2) * (1 - y) + p.y) * k * near;
    camera.projectionMatrix.makePerspective(left, left + w * k * near, top, top - height * k * near, near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // Lamps are points of light: their size in pixels depends on the lens and on the size of the drawing.
    pointScale.value = lampView.uScale.value = camera.projectionMatrix.elements[5]! * pixels * 0.5;
  }

  // ------------------------------------------------------------------ the sheet on the screen

  /** Finds the free space beside or above the controls and puts the sheet there. */
  private fit(): void {
    const panel = this.panel.getBoundingClientRect();
    const gap = Math.max(8, Math.min(innerWidth, innerHeight) * 0.02);
    const beside = panel.left > innerWidth * 0.3;
    // The padding holds the edges that a notch or a round corner takes away.
    const { paddingLeft, paddingTop, paddingRight, paddingBottom } = getComputedStyle(this.root);
    const [left, top] = [Math.max(gap, parseFloat(paddingLeft)), Math.max(gap, parseFloat(paddingTop))];
    const right = beside ? panel.left - gap : innerWidth - Math.max(gap, parseFloat(paddingRight));
    const bottom = beside ? innerHeight - Math.max(gap, parseFloat(paddingBottom)) : panel.top - gap;
    this.box = sheetIn({ x: left, y: top, w: right - left, h: bottom - top });
    this.note.style.left = `${this.box.x + this.box.w / 2}px`;
    this.note.style.top = `${this.box.y + this.box.h * 0.84}px`;
    this.paint();
  }

  private paint(): void {
    const { sheet, box } = this;
    const ratio = Math.min(3, devicePixelRatio || 1);
    sheet.width = Math.round(box.w * ratio);
    sheet.height = Math.round(box.h * ratio);
    Object.assign(sheet.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    drawSheet(sheet.getContext('2d')!, sheet.width, sheet.height, this.frame.checked, this.place, this.date, this.gull);
  }

  // ------------------------------------------------------------------ the picture

  /** Draws the picture in its own size and puts the drawing of the screen back, all before the browser shows the next frame. */
  render(w: number, height: number): HTMLCanvasElement {
    const { renderer, scene, camera } = this.ui.ctx;
    const p = pictureOn(w, height, this.frame.checked);
    const at = { x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.w), h: Math.round(p.h) };
    const out = h('canvas', { width: w, height });
    const g = out.getContext('2d', { willReadFrequently: true })!;
    const size = renderer.getSize(new Vector2());
    const ratio = renderer.getPixelRatio();
    // Without smooth edges in the renderer, a larger drawing that is made smaller gives them.
    const fine = renderer.getContextAttributes()?.antialias ? 1 : 1.6;
    try {
      renderer.setDrawingBufferSize(at.w, at.h, fine);
      this.project({ x: 0, y: 0, w: at.w, h: at.h }, at.w, at.h, at.h * fine);
      renderer.render(scene, camera);
      g.imageSmoothingQuality = 'high';
      g.drawImage(renderer.domElement, at.x, at.y, at.w, at.h);
    } finally {
      renderer.setDrawingBufferSize(size.x, size.y, ratio);
      this.update(0);
      renderer.render(scene, camera);
    }
    if (this.look.steps.length) {
      const data = g.getImageData(at.x, at.y, at.w, at.h);
      applyLook(data.data, this.look);
      g.putImageData(data, at.x, at.y);
    }
    drawSheet(g, w, height, this.frame.checked, this.place, this.date, this.gull);
    return out;
  }

  private async shoot(way: 'save' | 'share'): Promise<void> {
    if (this.busy) return;
    const { ctx } = this.ui;
    const pressed = this.buttons[way === 'save' ? 0 : 1]!;
    const words = pressed.lastChild!;
    const label = words.textContent;
    this.busy = true;
    // Not `disabled`: that would take the focus away from a player who uses the keyboard.
    for (const b of this.buttons) b.setAttribute('aria-disabled', 'true');
    pressed.style.minWidth = `${pressed.offsetWidth}px`;
    pressed.classList.add('working');
    words.textContent = way === 'save' ? 'Saving…' : 'One moment…';
    try {
      ctx.audio.play('shutter');
      replay(this.flash, 'on');
      // The large drawing holds the page for a moment. The flash and the new words must be on the screen before it.
      await new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)));
      await fontsReady('italic', 'plain');
      if (!this.active) return;
      const long = LONG[ctx.quality.level];
      const { w, h: high } = this.box;
      const k = long / Math.max(w, high);
      const canvas = this.render(Math.round(w * k), Math.round(high * k));
      const idea = this.ideaIn();
      // A PNG of this size takes the browser seven seconds and is too large to send to a friend.
      const type = 'image/jpeg';
      // `toBlob` waits until the page has nothing to do, and with a city to draw that can take seconds. This one works at once.
      const text = atob(canvas.toDataURL(type, 0.93).split(',')[1] ?? '');
      if (!text) throw new Error('No picture');
      const blob = new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type });
      const name = `fly-portsmouth-${this.place.toLowerCase().replace(/[^a-z]+/g, '-')}.jpg`;
      if (way === 'save') {
        const href = URL.createObjectURL(blob);
        h('a', { href, download: name }).click();
        setTimeout(() => URL.revokeObjectURL(href), 60_000);
        this.say(idea ? `Picture saved. Photo idea done: ${idea}` : 'Picture saved');
      } else await navigator.share({ files: [new File([blob], name, { type })], title: 'Greetings from Portsmouth' });
    } catch (error) {
      // The player closed the share sheet.
      if ((error as Error).name !== 'AbortError') {
        console.error(error);
        this.say('Sorry, that picture did not work. Please try again.');
      }
    } finally {
      this.busy = false;
      for (const b of this.buttons) b.removeAttribute('aria-disabled');
      pressed.classList.remove('working');
      pressed.style.minWidth = '';
      words.textContent = label;
    }
  }

  /** Name of a new photo idea that this picture fulfils, or null. */
  private ideaIn(): string | null {
    const { env, player, world } = this.ui.ctx;
    const { progress } = this.ui.store;
    const light = lightNow(env);
    for (const idea of IDEAS) {
      const l = CATALOGUE.find((c) => c.id === idea.place);
      if (!l || idea.light !== light || progress.photos.includes(idea.id) || Math.hypot(player.position.x - l.x, player.position.z - l.z) > l.radius * 1.5) continue;
      const foot = Math.max(world.groundHeight(l.x, l.z), env.tide);
      if (!this.sees(l.x, foot + (world.surface(l.x, l.z).y - foot) * 0.5, l.z)) continue;
      progress.photos.push(idea.id);
      this.ui.store.save();
      return idea.name;
    }
    return null;
  }

  /** Is a place of the world inside the picture? */
  private sees(x: number, y: number, z: number): boolean {
    const { camera } = this.ui.ctx;
    const p = this.picture();
    const v = this.spot.set(x, y, z).project(camera);
    const sx = (v.x * 0.5 + 0.5) * innerWidth - this.box.x - p.x, sy = (0.5 - v.y * 0.5) * innerHeight - this.box.y - p.y;
    return v.z < 1 && v.z > -1 && sx > 0 && sx < p.w && sy > 0 && sy < p.h;
  }

  private say(text: string): void {
    clearTimeout(this.noteTimer);
    this.note.textContent = text;
    this.note.classList.add('on');
    this.noteTimer = window.setTimeout(() => this.note.classList.remove('on'), 3500);
  }
}
