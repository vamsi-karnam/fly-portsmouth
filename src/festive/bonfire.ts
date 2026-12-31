/**
 * The Bonfire Night display of the council on Southsea Common: twenty minutes of fireworks from the promenade, and the
 * crowd, the stalls and the big wheel of the evening. The show is a function of its own time (bonfire/programme.ts), so
 * a jump of the clock always lands in the right scene.
 */
import { Color, Group, Vector3, type HemisphereLight } from 'three';
import type { FestivePart } from '.';
import type { GameContext } from '../core/contracts';
import { buildNear } from '../landmarks';
import type { Mover } from '../landmarks/kit';
import { StepKit } from '../landmarks/step-kit';
import { calm } from '../ui/dom';
import { atmosphere, shared } from '../world/atmosphere';
import type { Solid } from '../world/query';
import { compileApart, IN_PLAY } from '../world/render/warm';
import { attendance, Crowd, CROWD, ramp, standing } from './bonfire/crowd';
import { fair } from './bonfire/ground';
import { Lawn } from './bonfire/lawn';
import { lightAt, makeLamps } from './bonfire/light';
import { DISPLAY_SECONDS, firstAfter, FORM, SITE, SMOKE_LIFE, writing, type Fire } from './bonfire/programme';
import { Puffs, type Look } from './bonfire/puffs';
import { SeaLight } from './bonfire/sea';
import { Rhythm, soundsBetween } from './bonfire/sounds';
import { Sparks } from './bonfire/sparks';
import type { Programme } from './calendar';

/** Share of the stars that each level draws. */
const STARS = { low: 0.34, medium: 0.68, high: 1 } as const;
/** Share of the smoke, as one of so many clouds. */
const SMOKE = { low: 1 / 3, medium: 1 / 2, high: 1 } as const;
/** From this distance nobody sees the people, and nobody the stalls, metres. */
const CROWD_REACH = 750, FAIR_REACH = 2200;
/** A burst this near pushes the gull a little, metres, and the strongest push, m/s. */
const PUSH_REACH = 38, PUSH = 2.2;
/** Milliseconds of building in one frame. */
const SLICE = 4;

/** Gives the next picture its turn. */
const pause = () => new Promise((done) => setTimeout(done, 12));

export class Bonfire implements FestivePart {
  private readonly root = new Group();
  private list: Fire[] = [];
  private readonly lamps = makeLamps();
  private readonly sparks = new Sparks();
  private readonly puffs = new Puffs(shared.uNoise);
  private readonly sea = new SeaLight(shared.uNoise, shared.uTime);
  private readonly lawn = new Lawn(shared.uNoise, this.sea);
  private crowd!: Crowd;
  private readonly fair = new Group();
  private readonly movers: { pivot: Group; mover: Mover }[] = [];
  /** The world has no way to take a solid out, so they sink below the ground while the site is closed. */
  private readonly solids: { solid: { bottom: number; top: number }; bottom: number; top: number }[] = [];
  private skyLight: HemisphereLight | null = null;
  /** Seconds since the first rocket, on a clock of its own: the calendar is only right once per second. */
  private clock = NaN;
  /** The sounds up to this moment are done. */
  private heard = NaN;
  private ordered = 0;
  private readonly rhythm = new Rhythm();
  /** 0 while the clock of the game runs fast, 1 in normal time. */
  private power = 0;
  private cheer = 0;
  private turned = 0;
  private readonly wind = new Vector3();
  private readonly look: Look = { wind: this.wind, smoke: 1, lit: true, mist: 0, dark: { r: 0.21, g: 0.19, b: 0.185 }, power: 1, air: 1 };
  private readonly tint = new Color();
  private readonly push = new Vector3();

  async init(ctx: GameContext): Promise<void> {
    const { world, scene, renderer, camera } = ctx;
    const work = writing(calm.matches);
    for (let step = work.next(); ; step = work.next()) {
      if (step.done) {
        this.list = step.value;
        break;
      }
      await pause();
    }
    await pause();
    this.root.name = 'Bonfire Night';
    const people = standing(CROWD.high);
    await pause();
    this.crowd = new Crowd();
    await pause();
    await this.crowd.gather(world, people, pause);
    await pause();
    await this.lawn.lay(world, pause);
    await this.sea.lay(world, pause);
    for (const model of fair(world)) {
      const kit = new StepKit(true, model.x, model.z);
      model.build(kit);
      do await pause();
      while (!kit.work(SLICE));
      await pause();
      const { group, movers } = buildNear(model, kit);
      this.fair.add(group);
      this.movers.push(...movers);
      for (const solid of kit.solids) {
        this.solids.push({ solid, bottom: solid.bottom, top: solid.top });
        (world as { addSolid?(solid: Solid): void }).addSolid?.(solid);
      }
      await pause();
    }
    this.sink(true);
    this.root.add(this.fair, this.crowd.mesh, this.sea.mesh, this.lawn.mesh, this.puffs.mesh, this.sparks.mesh);
    scene.traverse((o) => {
      if ((o as HemisphereLight).isHemisphereLight) this.skyLight = o as HemisphereLight;
    });
    await pause();
    await compileApart(renderer, () => void renderer.compile(this.root, camera, scene), IN_PLAY);
  }

  private sink(down: boolean): void {
    for (const s of this.solids) {
      s.solid.bottom = down ? -999 : s.bottom;
      s.solid.top = down ? -998 : s.top;
    }
  }

  show(on: boolean, ctx: GameContext): void {
    if (on) ctx.scene.add(this.root);
    else this.root.removeFromParent();
    this.sink(!on);
    this.clock = this.heard = NaN;
    this.power = this.cheer = this.ordered = 0;
    this.hush(ctx);
  }

  private hush({ audio }: GameContext): void {
    audio.hushFireworks();
    this.rhythm.clear();
  }

  update(dt: number, ctx: GameContext, now: Programme): void {
    const { env, quality, camera, renderer } = ctx;
    const display = now.display ?? 0;
    // Small differences to the calendar melt away, large ones are a jump of the clock.
    const off = display - this.clock;
    if (!(Math.abs(off) < 0.6)) {
      this.clock = display;
      this.hush(ctx);
    } else if (dt) this.clock += dt + off * Math.min(1, dt * 0.5);
    const { warping } = env.clock;
    this.power = warping ? 0 : Math.min(1, this.power + dt * 1.6);
    const t = this.clock;
    const { level: q } = quality;
    const quiet = calm.matches;
    const live = t > 0 && t < DISPLAY_SECONDS + 2 && this.power > 0;
    const away = Math.hypot(camera.position.x - SITE.x, camera.position.z - SITE.z);

    this.wind.lerp(env.wind, this.power ? Math.min(1, dt * 0.05) : 1);
    // Thin haze takes a lamp slower than a wall, and high shells stand above a part of a low mist.
    const haze = 0.8 * atmosphere.density * Math.exp(-Math.min(120, camera.position.y) / (2 * atmosphere.hazeHeight));
    // Inside the show the light comes from all sides. Less of each keeps the dark between the stars, and the picture is never white.
    const open = ramp(60, 320, away);
    const s = this.sparks.uniforms;
    s.uWind.value.copy(this.wind);
    s.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    s.uLeast.value = 1.5 * renderer.getPixelRatio();
    s.uHaze.value = haze * 1.8;
    s.uPower.value = this.power * (0.5 + 0.5 * open);
    this.sparks.update(live ? this.list : [], t, STARS[q]);

    const level = lightAt(live ? this.list : [], t, this.lamps) * this.power;
    const { look } = this;
    const mist = Math.min(1, Math.max(0, (6000 - env.visibilityM) / 5500));
    look.mist = mist * (0.1 + 0.9 * open);
    look.smoke = t > 0 && t < DISPLAY_SECONDS + SMOKE_LIFE && !warping ? SMOKE[q] : 0;
    look.lit = q !== 'low' && !quiet;
    look.power = live ? this.power : 0;
    look.air = live && !quiet ? this.power * (0.4 + 0.6 * open) : 0;
    // In mist the light goes round the drops: the glow comes further than the picture of the stars.
    this.puffs.uniforms.uHaze.value = haze * (1 - 0.6 * mist);
    this.puffs.update(this.list, t, this.lamps, look);

    const near = Math.max(0, 1 - away / 1100);
    const { sea } = this;
    sea.uniforms.uTide.value = env.tide;
    sea.uniforms.uWind.value.set(this.wind.x, this.wind.z);
    sea.uniforms.uHaze.value = haze * 1.6;
    sea.uniforms.uLand.value = 0.1 * Math.max(0, 1 - 1.25 * near);
    sea.update(this.lamps, level, quiet ? 0 : this.power);
    this.lawn.mesh.visible = sea.mesh.visible && q !== 'low' && sea.uniforms.uLand.value > 0;
    if (level > 0 && near && this.skyLight && !quiet) this.lightCity(near);

    this.fair.visible = away < FAIR_REACH;
    if (this.fair.visible && dt) {
      this.turned += dt;
      for (const { pivot, mover } of this.movers) mover.move(pivot, this.turned, env);
    }
    this.crowd.mesh.visible = away < CROWD_REACH;
    this.cheer = Math.max(0, this.cheer - dt * 0.4);
    if (dt && !warping) this.follow(ctx, t);
    else this.heard = t;
    this.crowd.update(dt, attendance(t), CROWD[q], quiet ? 0 : Math.min(1, this.cheer));
  }

  /** What happens at one moment: sounds, the joy of the crowd and the push of a very near burst. */
  private follow({ audio, player, camera, quality }: GameContext, t: number): void {
    // The sounds are made when somebody asks for them. Silent calls order them before the first rocket.
    if (this.ordered < 8 && t > -600 && !audio.muted) {
      this.ordered++;
      for (const id of ['firework-lift', 'firework-burst', 'firework-boom', 'firework-crackle'] as const) audio.play(id, this.push.set(SITE.x, SITE.y, SITE.z), 0);
    }
    const from = t - this.heard < 0.5 ? this.heard : t;
    this.heard = t;
    if (!(from < t) || t < 0 || t > DISPLAY_SECONDS) return;
    const cues = soundsBetween(this.list, from, t);
    const far = cues.length ? camera.position.distanceTo(this.push.copy(cues[0]!)) : 0;
    for (const { id, x, y, z, gain } of this.rhythm.take(cues, t, far, quality.touch || quality.level === 'low' ? 10 : 20)) audio.play(id, new Vector3(x, y, z), gain);
    for (let i = firstAfter(this.list, from + 1e-9); i < this.list.length && this.list[i]!.t <= t; i++) {
      const f = this.list[i]!;
      if (f.form === FORM.one || !f.light) continue;
      if (f.sound === 'boom') this.cheer = Math.min(1.6, this.cheer + 0.9);
      else if (f.sound === 'burst') this.cheer = Math.min(1.2, this.cheer + 0.16);
      const p = this.push.copy(player.position).sub(f);
      const d = p.length();
      if (d < PUSH_REACH && player.mode !== 'perched' && player.mode !== 'riding') player.impulse(p.multiplyScalar((PUSH * (1 - d / PUSH_REACH)) / Math.max(1, d)));
    }
  }

  /** The light of the bursts on the ground, the houses and the gull: more light of the sky, for eyes near the show only. */
  private lightCity(near: number): void {
    let r = 0, g = 0, b = 0;
    for (const l of this.lamps) {
      r += l.r * l.power; g += l.g * l.power; b += l.b * l.power;
    }
    const k = 0.13 * near * near * this.power;
    this.skyLight!.color.add(this.tint.setRGB(r * k, g * k, b * k));
    this.skyLight!.groundColor.add(this.tint.multiplyScalar(0.3));
  }
}
