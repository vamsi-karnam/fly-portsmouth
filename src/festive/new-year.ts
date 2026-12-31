/**
 * New Year: two minutes of fireworks over the whole city, from midnight GMT. It uses the stars, the smoke, the light and the
 * sounds of the Bonfire Night display, but the rockets start all over the city. Far shells get fewer stars, and only near ones
 * get smoke, sound and light on the ground.
 */
import { Color, Group, Vector3, type HemisphereLight } from 'three';
import type { FestivePart } from '.';
import type { GameContext } from '../core/contracts';
import { calm } from '../ui/dom';
import { atmosphere, shared } from '../world/atmosphere';
import type { World } from '../world';
import { lightAt, makeLamps } from './bonfire/light';
import { firstAfter, FORM, SMOKE_LIFE } from './bonfire/programme';
import { Puffs, type Look } from './bonfire/puffs';
import { SeaLight } from './bonfire/sea';
import { Rhythm, soundsBetween } from './bonfire/sounds';
import { Sparks } from './bonfire/sparks';
import type { Programme } from './calendar';
import { CITY_BLOCKS, NEW_YEAR_SECONDS, PLACES, richness, shines, writing, type CityFire } from './new-year/programme';

/** Share of the stars and of the smoke that each level draws. */
const STARS = { low: 0.34, medium: 0.68, high: 1 } as const;
const SMOKE = { low: 1 / 3, medium: 1 / 2, high: 1 } as const;
/** Beyond these distances nobody misses the smoke and the sounds. */
const CLOUDS = 1500, HEARD = 2600;
/** Light on the ground and the sea: half of it is left at this distance, metres. */
const LIT = 900;
/** The gull must fly so far before the near places are chosen again. */
const MOVED = 120;
/** A burst this near pushes the gull a little, metres, and the strongest push, m/s. */
const PUSH_REACH = 38, PUSH = 2.2;

const pause = () => new Promise((done) => setTimeout(done, 12));

export class NewYear implements FestivePart {
  private readonly root = new Group();
  private readonly lamps = makeLamps();
  private readonly sparks = new Sparks(CITY_BLOCKS);
  private readonly puffs = new Puffs(shared.uNoise);
  /** The harbours and the Solent. */
  private readonly sea = new SeaLight(shared.uNoise, shared.uTime, { x: 600, z: -2400, reach: 7000, map: 224 });
  private skyLight: HemisphereLight | null = null;
  private list: CityFire[] = [];
  /** The effects near the camera: those that shine, with smoke only from the nearest places, and those that can be heard. */
  private near: CityFire[] = [];
  private loud: CityFire[] = [];
  private readonly eye = new Vector3(Infinity);
  /** Distance of each place, metres. */
  private readonly far = PLACES.map(() => Infinity);
  private clock = NaN;
  private heard = NaN;
  private ordered = 0;
  private readonly rhythm = new Rhythm();
  /** 0 while the clock of the game runs fast, 1 in normal time. */
  private power = 0;
  private readonly wind = new Vector3();
  private readonly look: Look = { wind: this.wind, smoke: 1, lit: true, mist: 0, dark: { r: 0.21, g: 0.19, b: 0.185 }, power: 1, air: 1 };
  private readonly tint = new Color();
  private readonly push = new Vector3();

  async init(ctx: GameContext): Promise<void> {
    const { world, scene } = ctx;
    const work = writing(calm.matches, (x, z) => world.surface(x, z).y);
    for (let step = work.next(), n = 1; ; step = work.next(), n++) {
      if (step.done) {
        this.list = step.value;
        break;
      }
      if (n % 5 === 0) await pause();
    }
    await this.sea.lay(world, pause);
    this.root.name = 'New Year';
    this.root.add(this.sea.mesh, this.puffs.mesh, this.sparks.mesh);
    scene.traverse((o) => {
      if ((o as HemisphereLight).isHemisphereLight) this.skyLight = o as HemisphereLight;
    });
    await pause();
    await (world as World).prepareToDraw(ctx, this.root);
  }

  show(on: boolean, ctx: GameContext): void {
    if (on) ctx.scene.add(this.root);
    else this.root.removeFromParent();
    ctx.player.gaze = 0;
    this.clock = this.heard = NaN;
    this.power = this.ordered = 0;
    this.hush(ctx);
  }

  private hush({ audio }: GameContext): void {
    audio.hushFireworks();
    this.rhythm.clear();
  }

  /** The places near the camera. */
  private choose(at: Vector3): void {
    this.eye.copy(at);
    PLACES.forEach((p, i) => (this.far[i] = Math.hypot(p.x - at.x, p.z - at.z)));
    const { far } = this;
    this.near = [];
    for (const f of this.list) if (shines(f, far[f.place]!)) this.near.push(f.smoke && far[f.place]! > CLOUDS ? { ...f, smoke: 0 } : f);
    this.loud = this.near.filter((f) => far[f.place]! < HEARD);
  }

  update(dt: number, ctx: GameContext, now: Programme): void {
    const { env, quality, camera, renderer } = ctx;
    const time = now.newYear ?? 0;
    // Small differences to the calendar melt away, large ones are a jump of the clock.
    const off = time - this.clock;
    if (!(Math.abs(off) < 0.6)) {
      this.clock = time;
      this.hush(ctx);
    } else if (dt) this.clock += dt + off * Math.min(1, dt * 0.5);
    const { warping } = env.clock;
    this.power = warping ? 0 : Math.min(1, this.power + dt * 1.6);
    const t = this.clock, { level: q } = quality, quiet = calm.matches;
    if (!(camera.position.distanceTo(this.eye) < MOVED)) this.choose(camera.position);
    const { far } = this;

    this.wind.lerp(env.wind, this.power ? Math.min(1, dt * 0.05) : 1);
    const live = t > -8 && t < NEW_YEAR_SECONDS + 2 && this.power > 0;
    const haze = 0.8 * atmosphere.density * Math.exp(-Math.min(120, camera.position.y) / (2 * atmosphere.hazeHeight));
    const s = this.sparks.uniforms;
    s.uWind.value.copy(this.wind);
    s.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    s.uLeast.value = 1.5 * renderer.getPixelRatio();
    s.uHaze.value = haze * 1.4;
    s.uPower.value = this.power;
    const stars = STARS[q];
    this.sparks.update(live ? this.list : [], t, (f) => richness(f, far[f.place]!) * (f.form === FORM.one ? 1 : stars));
    // The view goes up to the sky a little, and comes back after the last spark.
    ctx.player.gaze = live && t > -1.5 && t < NEW_YEAR_SECONDS ? 1 : 0;

    const level = lightAt(live ? this.near : [], t, this.lamps, (f) => 1 / (1 + (far[f.place]! / LIT) ** 3)) * this.power;
    const { look } = this;
    const mist = Math.min(1, Math.max(0, (6000 - env.visibilityM) / 5500));
    look.mist = mist;
    look.smoke = t > 0 && t < NEW_YEAR_SECONDS + SMOKE_LIFE && !warping ? SMOKE[q] : 0;
    look.lit = q !== 'low' && !quiet;
    look.power = live ? this.power : 0;
    look.air = live && !quiet ? this.power * 0.8 : 0;
    this.puffs.uniforms.uHaze.value = haze * (1 - 0.6 * mist);
    this.puffs.update(this.near, t, this.lamps, look);

    const { sea } = this;
    sea.uniforms.uTide.value = env.tide;
    sea.uniforms.uWind.value.set(this.wind.x, this.wind.z);
    sea.uniforms.uHaze.value = haze * 1.6;
    sea.update(this.lamps, level, quiet ? 0 : this.power);
    if (level > 0 && this.skyLight && !quiet) this.lightCity();
    if (dt && !warping) this.follow(ctx, t);
    else this.heard = t;
  }

  /** What happens at one moment: the sounds, and the push of a very near burst. */
  private follow({ audio, player, camera, quality }: GameContext, t: number): void {
    // The sounds are made when somebody asks for them. Silent calls order them before the first rocket.
    if (this.ordered < 8 && !audio.muted) {
      this.ordered++;
      for (const id of ['firework-lift', 'firework-burst', 'firework-boom', 'firework-crackle'] as const) audio.play(id, this.push.copy(player.position), 0);
    }
    const from = t - this.heard < 0.5 ? this.heard : t;
    this.heard = t;
    if (!(from < t) || t < -8 || t > NEW_YEAR_SECONDS) return;
    const cues = soundsBetween(this.loud, from, t);
    const away = cues.length ? camera.position.distanceTo(this.push.copy(cues[0]!)) : 0;
    for (const { id, x, y, z, gain } of this.rhythm.take(cues, t, away, quality.touch || quality.level === 'low' ? 10 : 20)) audio.play(id, new Vector3(x, y, z), gain);
    for (let i = firstAfter(this.loud, from + 1e-9); i < this.loud.length && this.loud[i]!.t <= t; i++) {
      const f = this.loud[i]!;
      if (f.form === FORM.one || !f.light) continue;
      const p = this.push.copy(player.position).sub(f), d = p.length();
      if (d < PUSH_REACH && player.mode !== 'perched' && player.mode !== 'riding') player.impulse(p.multiplyScalar((PUSH * (1 - d / PUSH_REACH)) / Math.max(1, d)));
    }
  }

  /** The light of the near bursts on the ground, the houses and the gull: more light of the sky. */
  private lightCity(): void {
    let r = 0, g = 0, b = 0;
    for (const l of this.lamps) {
      r += l.r * l.power; g += l.g * l.power; b += l.b * l.power;
    }
    const k = 0.1 * this.power;
    this.skyLight!.color.add(this.tint.setRGB(r * k, g * k, b * k));
    this.skyLight!.groundColor.add(this.tint.multiplyScalar(0.3));
  }
}
