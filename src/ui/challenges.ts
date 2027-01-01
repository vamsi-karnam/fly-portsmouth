/** Plays the challenges: rings in the world, the small box with the time, and the card with the medal. */
import { AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, TorusGeometry, Vector3 } from 'three';
import type { GameContext } from '../core/contracts';
import { beats, CHALLENGES, lapText, LOW, resultText, Run, through, type Challenge, type Flown, type Spot } from './challenge-rules';
import { button, calm, clamp, h, iconButton, replay, setHidden } from './dom';
import { FoodFinder } from './food-finder';
import type { Medal, Progress } from './store';
import { heading } from './travel';
import type { Ui } from './ui';

type Best = Progress['challenges'][string];

const BILL = 0xf2b632;
/** The start rings can be seen from here, and their names from nearer. */
const SEEN = 900;
const NAMED = 260;
/** From the menu the gull starts so far before the ring. */
const RUN_UP = 70;
const STAY = 12;

export const medalIcon = (medal: Medal | null): HTMLElement =>
  h('span', { class: `medal ${medal ?? 'none'}`, 'aria-hidden': 'true', html: '<svg viewBox="0 0 32 40"><path d="M8 1h7l4 13h-6zM24 1h-7l-4 13h6z" fill="#d8433b"/><circle cx="16" cy="26" r="12.500" fill="currentColor"/><circle cx="16" cy="26" r="9" fill="none" stroke="#1f1602" stroke-opacity=".45" stroke-width="1.500"/><path d="M16 20.200l1.700 3.600 3.900.5-2.900 2.700.8 3.900-3.500-1.900-3.500 1.900.8-3.900-2.900-2.700 3.900-.5z" fill="#1f1602" fill-opacity=".6"/></svg>' });

const MEDAL_NAMES: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };

/** A bright hoop with a soft glow around it. */
class Hoop {
  readonly root = new Group();
  private readonly band: MeshBasicMaterial;
  private readonly light: MeshBasicMaterial;
  private leave = 0;
  private size = 1;

  constructor(torus: TorusGeometry, plane: PlaneGeometry, glow: CanvasTexture) {
    // No haze and no tone mapping: a ring must be easy to find in fog and at night.
    const common = { color: BILL, transparent: true, fog: false, toneMapped: false } as const;
    this.band = new MeshBasicMaterial(common);
    this.light = new MeshBasicMaterial({ ...common, map: glow, blending: AdditiveBlending, depthWrite: false });
    this.light.side = 2;
    const sheet = new Mesh(plane, this.light);
    sheet.renderOrder = 80;
    this.root.add(new Mesh(torus, this.band), sheet);
    this.root.visible = false;
  }

  put(spot: Spot, yaw: number): void {
    this.leave = 0;
    this.size = spot[3];
    this.root.position.set(spot[0], spot[2], spot[1]);
    this.root.rotation.y = -yaw;
    this.root.visible = true;
  }

  /** The gull was here: the ring opens and fades. */
  pass(): void {
    this.leave = 1;
  }

  hide(): void {
    this.root.visible = false;
  }

  update(real: number, time: number, strength: number): void {
    if (!this.root.visible) return;
    let size = this.size;
    if (this.leave) {
      this.leave -= real * 2.2;
      if (this.leave <= 0) return this.hide();
      size *= 1 + (1 - this.leave) * 0.7;
      strength *= this.leave;
    } else if (!calm.matches) size *= 1 + Math.sin(time * 3) * 0.02;
    this.root.scale.setScalar(size);
    this.band.opacity = strength;
    this.light.opacity = strength * 0.75;
  }
}

function glowPicture(): CanvasTexture {
  const c = h('canvas', { width: 256, height: 256 });
  const g = c.getContext('2d')!;
  const light = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  // The band of the ring lies at 0.77 of the picture.
  for (const [at, a] of [[0, 0.05], [0.5, 0.07], [0.7, 0.3], [0.77, 0.75], [0.84, 0.28], [1, 0]] as const) light.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = light;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

export class Challenges {
  readonly root = h('div', { class: 'challenge in-play' });
  /** The attempt that runs now. */
  run: Run | null = null;
  /** Chosen in the menu, but the gull has not reached the start ring. */
  private armed: Challenge | null = null;

  private readonly scene = new Group();
  private readonly starts: { c: Challenge; hoop: Hoop; yaw: number }[] = [];
  private readonly hoops: Hoop[] = [];
  private readonly from = new Vector3();
  private readonly at = new Vector3();
  private snacks = 0;
  private readonly food = new FoodFinder();
  private foodWait = 0;
  /** The vehicle that has moved with the gull on it. A parked car also carries the gull, but that is no ride. */
  private rolling = -1;
  private rest = 2;
  private stay = 0;
  /** The player moves through the card with the Tab key, so it waits. */
  private reading = false;
  private shown = '';

  private nameSize = { w: 0, h: 0 };
  private readonly name = h('div', { class: 'guide-text ring-name', 'aria-hidden': 'true', hidden: true });
  private readonly title = h('p', { class: 'run-name' });
  private readonly clock = h('output', { class: 'run-time' });
  private readonly count = h('span', { class: 'run-count' });
  private readonly goal = h('p', { class: 'run-goal' });
  private readonly box = h('section', { class: 'glass run-box', 'aria-label': 'Challenge' });
  private readonly card = h('section', { class: 'glass result-card', role: 'status' });

  constructor(private readonly ui: Ui) {
    const torus = new TorusGeometry(1, 0.035, 12, 72);
    const plane = new PlaneGeometry(2.6, 2.6);
    const glow = glowPicture();
    const hoop = () => {
      const made = new Hoop(torus, plane, glow);
      this.scene.add(made.root);
      return made;
    };
    for (const c of CHALLENGES) this.starts.push({ c, hoop: hoop(), yaw: heading(c.towards[0] - c.start[0], c.towards[1] - c.start[1]) });
    for (const s of this.starts) s.hoop.put(s.c.start, s.yaw);
    for (let i = 0; i < 3; i++) this.hoops.push(hoop());
    this.scene.name = 'challenge rings';
    ui.ctx.scene.add(this.scene);

    this.box.append(
      h('div', { class: 'run-main' }, this.title, h('p', { class: 'run-line' }, this.clock, this.count), this.goal),
      iconButton('close', 'Stop the challenge', () => this.stop(), { class: 'key-button plain' }));
    ui.hud.side.append(this.box);
    this.card.addEventListener('keydown', (e) => void (e.key === 'Tab' && (this.reading = true)));
    this.root.append(this.name, this.card);
    ui.ctx.events.on('snatch:contact', ({ target, success }) => void (success && target.kind !== 'thing' && this.snacks++));
  }

  get active(): boolean {
    return this.run !== null || this.armed !== null;
  }

  /** The box or the card with the result is on the screen. */
  get showing(): boolean {
    return this.active || this.stay > 0;
  }

  // ------------------------------------------------------------------ start and end

  /** From the menu: puts the gull in the air before the start ring. */
  play(c: Challenge): void {
    this.ui.passport.cancel();
    this.stop(true);
    this.hideCard();
    this.ui.posters.hide();
    this.ui.outings.clear();
    const { player } = this.ui.ctx;
    const [x, z, y] = c.start;
    const yaw = heading(c.towards[0] - x, c.towards[1] - z);
    if (c.kind === 'deliver') this.ui.passport.place();
    else player.teleport(x - Math.sin(yaw) * RUN_UP, y + 1, z + Math.cos(yaw) * RUN_UP, yaw);
    this.from.copy(player.position);
    this.armed = c;
    this.ui.postcards.hide();
    this.arrow(c.start, 'Start');
    this.title.textContent = c.name;
    this.clock.textContent = '';
    this.count.textContent = c.kind === 'deliver' ? 'Pick up the passport' : 'Fly through the ring';
    this.goal.textContent = c.text;
    this.shown = '';
    this.box.classList.add('waiting');
    this.ui.hud.side.hidden = false;
  }

  /** The gull has chosen this one in the list, but not started it. */
  waitsFor(c: Challenge): boolean {
    return this.armed === c;
  }

  /** The gull has the thing in its beak: the clock starts, and the arrow leads to the place. */
  carry(c: Challenge): void {
    this.stop(true);
    this.begin(c);
    const [x, z] = c.towards;
    const foot = this.ui.ctx.world.surface(x, z).y;
    this.ui.hud.guide = { label: 'Police station', x, y: foot + 5, z, foot };
  }

  /** The thing is there: the clock stops, and the result is safe. The medal comes with award(), after the scene. */
  deliver(): void {
    const { run } = this;
    if (!run) return;
    run.deliver();
    this.clear();
    this.done = { run, old: this.keep(run) };
  }

  award(): void {
    const { done } = this;
    this.done = null;
    if (done) this.finish(done.run, done.old);
  }
  private done: { run: Run; old: Best | undefined } | null = null;

  private begin(c: Challenge): void {
    this.hideCard();
    this.ui.postcards.hide();
    this.ui.posters.hide();
    this.ui.outings.clear();
    this.armed = null;
    this.run = new Run(c);
    this.snacks = 0;
    this.food.reset();
    this.foodWait = 0;
    this.title.textContent = c.name;
    this.goal.textContent = '';
    this.box.classList.remove('waiting');
    this.ui.hud.side.hidden = false;
    this.shown = '';
    for (const s of this.starts) if (s.c === c) s.hoop.pass();
    this.ui.hud.guide = null;
    this.next();
    this.ui.ctx.events.emit('challenge:start', { id: c.id });
  }

  /** The player gives up. `quiet` = another challenge starts at once. */
  stop(quiet = false): void {
    const { run } = this;
    if (!this.active) return;
    this.clear();
    if (run) this.ui.ctx.events.emit('challenge:end', { id: run.c.id, success: false, score: 0 });
    if (quiet) return;
    if (run?.c.kind === 'deliver') this.ui.hud.toast('The passport lies by the door again.', 4.5, 'Challenge stopped');
    else this.ui.hud.toast('Challenge stopped');
  }

  private clear(): void {
    this.run = this.armed = null;
    this.rest = 4;
    this.ui.hud.side.hidden = true;
    this.ui.hud.guide = null;
    for (const hoop of this.hoops) hoop.hide();
  }

  /** Saves a result that is better than the best one, and returns the best one from before. */
  private keep({ c, medal, result }: Run): Best | undefined {
    const { store } = this.ui;
    const old = store.progress.challenges[c.id];
    if (medal && result > 0 && Number.isFinite(result) && (!old || beats(c, result, old.best))) {
      store.progress.challenges[c.id] = { best: Math.round(result * 10) / 10, medal };
      store.save();
    }
    return old;
  }

  private finish(run: Run, old = this.keep(run)): void {
    const { c, medal, result } = run;
    const { ctx, hud } = this.ui;
    this.clear();
    const counts = Number.isFinite(result) && result > 0;
    const best = counts && (!old || beats(c, result, old.best));
    if (medal) hud.deed(medal);
    ctx.events.emit('challenge:end', { id: c.id, success: medal !== null, score: medal ? { bronze: 100, silver: 200, gold: 300 }[medal] : 0 });

    const g = c.seconds;
    const step = medal === 'gold' ? null : medal === 'silver' ? 2 : medal === 'bronze' ? 1 : 0;
    const names = ['Bronze', 'Silver', 'Gold'];
    const word = c.kind === 'streak' ? 'from' : 'below';
    this.card.replaceChildren(
      medalIcon(medal),
      h('div', { class: 'result-text' },
        h('h3', null, medal ? `${MEDAL_NAMES[medal]} medal` : counts && c.kind !== 'streak' ? 'Finished' : 'Not this time'),
        h('p', null, c.name),
        counts ? h('p', { class: 'result-time' }, resultText(c, result), best && medal && old ? h('small', null, 'Your best') : old && !best ? h('small', null, `Best ${resultText(c, old.best)}`) : null) : null,
        step === null ? null : h('p', { class: 'soft' }, `${names[step]} ${word} ${resultText(c, g[step]!, false)}`)),
      h('div', { class: 'button-row' }, button('Again', () => this.play(c), { class: 'button main' }), button('Close', () => this.hideCard(), { class: 'button' })));
    this.card.classList.add('on');
    this.stay = STAY;
    this.reading = false;
    // Enter does not fly the gull, so one press starts the next attempt.
    if (!ctx.quality.touch && document.activeElement === document.body) this.card.querySelector('button')!.focus({ preventScroll: true });
  }

  hideCard(): void {
    this.stay = 0;
    this.card.classList.remove('on');
    if (this.card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number): void {
    const { ctx, photo } = this.ui;
    const { player, world } = ctx;
    // No rings in the pictures of the player.
    this.scene.visible = !photo.active;
    if (dt <= 0) return;
    if (this.stay > 0 && !this.reading && !this.card.matches(':hover')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hideCard();
    }
    const { x, y, z } = player.position;
    const f: Flown = {
      dt, at: [x, y, z], from: [this.from.x, this.from.y, this.from.z],
      low: player.clearance < LOW && world.isWater(x, z) && (player.mode === 'flying' || player.mode === 'swooping' || player.mode === 'returning'),
      riding: this.rides(), snacks: this.snacks,
    };
    this.snacks = 0;
    const jump = player.position.distanceTo(this.from) > 40;
    this.from.copy(player.position);
    this.rest -= dt;
    if (jump) {
      // The map took the gull to another place.
      if (this.run) this.stop();
    } else if (this.run) this.step(this.run, f);
    else this.waitForStart(f);
    this.draw(dt, ctx);
  }

  private rides(): boolean {
    const { carrier, mode } = this.ui.ctx.player;
    if (mode !== 'riding' || !carrier) this.rolling = -1;
    else if (this.rolling !== carrier.id) {
      const roof = carrier.roof(this.at);
      if (roof && Math.abs(roof.speed) > 0.5) this.rolling = carrier.id;
    }
    return this.rolling !== -1;
  }

  private step(run: Run, f: Flown): void {
    const good = run.step(f);
    if (good && run.c.kind === 'rings') {
      // The drawings move up: the second ring becomes the first.
      this.hoops[0]!.pass();
      this.hoops.push(this.hoops.shift()!);
      if (!run.over) {
        this.next();
        this.ui.ctx.audio.play('postcard', undefined, 0.35);
      }
    }
    if (good) replay(this.count, 'bump');
    if (run.over) return this.finish(run);
    if (run.c.kind === 'snatch') this.leadToFood(run.c, f.dt);
    this.show(run);
  }

  /** The arrow goes to the nearest snack, or back to the crowd when there is none. */
  private leadToFood(c: Challenge, dt: number): void {
    const { hud, ctx } = this.ui;
    const { player, life, quality } = ctx;
    this.foodWait -= dt;
    if (this.foodWait <= 0) {
      this.foodWait = 0.25;
      this.food.update(0.25, player.position, life.targets(player.position.x, player.position.z, quality.lifeRadius), player.target !== null);
    }
    const { target, at } = this.food;
    // The crosshair marks the snack itself.
    if (player.target || player.mode === 'swooping' || player.mode === 'returning') hud.guide = null;
    else if (target?.position(at)) hud.guide = { label: target.label.replace(/^./, (l) => l.toUpperCase()), x: at.x, y: at.y + 0.6, z: at.z };
    else hud.guide = { label: 'Back to the crowd', x: c.towards[0], y: 8, z: c.towards[1] };
  }

  private waitForStart(f: Flown): void {
    for (const s of this.starts) {
      if (this.armed ? s.c !== this.armed : this.rest > 0) continue;
      if (through(s.c.start, s.yaw, f.from, f.at)) return this.begin(s.c);
    }
  }

  /** Puts the next two rings into the world, and the arrow on the first. */
  private next(): void {
    const { run } = this;
    if (!run || run.c.kind !== 'rings') return;
    const { rings } = run.c;
    for (let i = 0; i < 2; i++) {
      const ring = rings[run.count + i];
      if (ring) this.hoops[i]!.put(ring, run.heading(run.count + i));
      else this.hoops[i]!.hide();
    }
    this.arrow(rings[run.count]!, run.count === rings.length - 1 ? 'Finish' : `Ring ${run.count + 1}`);
  }

  private arrow(spot: Spot, label: string): void {
    this.ui.hud.guide = { label, x: spot[0], y: spot[2] + spot[3], z: spot[1], foot: spot[2] - spot[3] };
  }

  private show(run: Run): void {
    const { c } = run;
    const { aim } = run;
    const streak = c.kind === 'streak';
    const time = streak ? `${run.streak.toFixed(1)} s` : lapText(run.time);
    const deliver = c.kind === 'deliver';
    const count = streak ? `${lapText(run.limit - run.time)} left` : deliver ? '' : `${run.count} of ${run.need}`;
    const goal = aim ? `${MEDAL_NAMES[aim]} ${resultText(c, c.seconds[['bronze', 'silver', 'gold'].indexOf(aim)]!, false)}` : deliver ? 'Better late than never' : 'Gold is yours';
    const all = time + count + goal;
    if (all === this.shown) return;
    this.shown = all;
    this.clock.textContent = time;
    this.count.textContent = count;
    this.goal.textContent = goal;
    if (aim || !deliver) this.goal.dataset.medal = aim ?? 'gold';
    else delete this.goal.dataset.medal;
  }

  private draw(dt: number, ctx: GameContext): void {
    const { position } = ctx.player;
    let near: { c: Challenge; d: number } | null = null;
    for (const s of this.starts) {
      const [x, z, y] = s.c.start;
      const d = Math.hypot(x - position.x, y - position.y, z - position.z);
      const wanted = this.armed ? s.c === this.armed : !this.run;
      if (wanted && !s.hoop.root.visible) s.hoop.put(s.c.start, s.yaw);
      // Far rings fade in, so the city is not full of yellow dots.
      const strength = wanted ? Math.min(1, Math.max(0, (SEEN - d) / 300)) * 0.9 : this.run?.c === s.c ? 0.9 : 0;
      s.hoop.update(dt, ctx.time, strength);
      if (strength <= 0) s.hoop.hide();
      if (wanted && !this.armed && d < NAMED && (!near || d < near.d)) near = { c: s.c, d };
    }
    this.hoops.forEach((hoop, i) => hoop.update(dt, ctx.time, i === 1 ? 0.45 : 1));
    this.label(near?.c ?? null, ctx);
  }

  /** The name of a challenge above its start ring. */
  private label(c: Challenge | null, ctx: GameContext): void {
    let on = false;
    if (c && !this.ui.postcards.showing) {
      this.at.set(c.start[0], c.start[2] + c.start[3] * 1.25, c.start[1]).project(ctx.camera);
      on = this.at.z < 1 && Math.abs(this.at.x) < 0.95 && Math.abs(this.at.y) < 0.9;
      if (on) {
        setHidden(this.name, false);
        if (this.name.textContent !== c.name) {
          this.name.textContent = c.name;
          this.nameSize = { w: this.name.offsetWidth / 2 + 6, h: this.name.offsetHeight + 6 };
        }
        // The whole name stays on the screen, below the compass and the buttons.
        const x = clamp((this.at.x * 0.5 + 0.5) * innerWidth, this.nameSize.w, innerWidth - this.nameSize.w);
        const y = Math.max((0.5 - this.at.y * 0.5) * innerHeight, this.ui.hud.skyline + this.nameSize.h);
        this.name.style.transform = `translate(-50%, -100%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      }
    }
    setHidden(this.name, !on);
  }
}
