/** The Bonfire Night display of the council on Southsea Common. */
import { Color, Group, Vector3, type HemisphereLight } from 'three';
import type { FestivePart } from '.';
import type { GameContext } from '../core/contracts';
import { calm } from '../ui/dom';
import { atmosphere, shared } from '../world/atmosphere';
import { compileApart, IN_PLAY } from '../world/render/warm';
import { Lawn } from './bonfire/lawn';
import { lightAt, makeLamps } from './bonfire/light';
import { DISPLAY_SECONDS, SITE, SMOKE_LIFE, writeProgramme, type Fire } from './bonfire/programme';
import { Puffs, type Look } from './bonfire/puffs';
import { SeaLight } from './bonfire/sea';
import { Sparks } from './bonfire/sparks';
import type { Programme } from './calendar';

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
  private skyLight: HemisphereLight | null = null;
  /** Seconds since the first rocket, on a clock of its own: the calendar is only right once per second. */
  private clock = NaN;
  /** 0 while the clock of the game runs fast, 1 in normal time. */
  private power = 0;
  private readonly wind = new Vector3();
  private readonly look: Look = { wind: this.wind, smoke: 1, lit: true, mist: 0, dark: { r: 0, g: 0, b: 0 }, power: 1, air: 1 };
  private readonly tint = new Color();

  async init(ctx: GameContext): Promise<void> {
    this.list = writeProgramme(calm.matches);
    this.root.add(this.sea.mesh, this.lawn.mesh, this.puffs.mesh, this.sparks.mesh);
    this.root.name = 'Bonfire Night';
    ctx.scene.traverse((o) => {
      if ((o as HemisphereLight).isHemisphereLight) this.skyLight = o as HemisphereLight;
    });
    await this.lawn.lay(ctx.world, pause);
    await compileApart(ctx.renderer, () => void ctx.renderer.compile(this.root, ctx.camera, ctx.scene), IN_PLAY);
  }

  show(on: boolean, ctx: GameContext): void {
    if (on) ctx.scene.add(this.root);
    else this.root.removeFromParent();
    this.clock = NaN;
    this.power = 0;
  }

  update(dt: number, ctx: GameContext, now: Programme): void {
    const { env, quality, camera, renderer } = ctx;
    const display = now.display ?? 0;
    // Small differences to the calendar melt away, large ones are a jump of the clock.
    const off = display - this.clock;
    if (!(Math.abs(off) < 0.6)) this.clock = display;
    else if (dt) this.clock += dt + off * Math.min(1, dt * 0.5);
    this.power = env.clock.warping ? 0 : Math.min(1, this.power + dt * 1.6);
    const t = this.clock;
    const { level: q } = quality;

    this.wind.lerp(env.wind, this.power ? Math.min(1, dt * 0.05) : 1);
    const haze = 0.8 * atmosphere.density * Math.exp(-Math.min(120, camera.position.y) / (2 * atmosphere.hazeHeight));
    const s = this.sparks.uniforms;
    s.uWind.value.copy(this.wind);
    s.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    s.uLeast.value = 1.5 * renderer.getPixelRatio();
    s.uHaze.value = haze * 1.6;
    s.uPower.value = this.power;
    const live = t > 0 && t < DISPLAY_SECONDS + 2 && this.power > 0;
    this.sparks.update(live ? this.list : [], t, q === 'high' ? 1 : q === 'medium' ? 0.68 : 0.34);

    const level = live ? lightAt(this.list, t, this.lamps) * this.power : 0;
    const quiet = calm.matches;
    const { look } = this;
    look.mist = Math.min(1, Math.max(0, (6000 - env.visibilityM) / 5500));
    look.smoke = t > 0 && t < DISPLAY_SECONDS + SMOKE_LIFE ? (q === 'low' ? 1 / 3 : q === 'medium' ? 0.5 : 1) : 0;
    look.lit = q !== 'low' && !quiet;
    look.power = live ? this.power : 0;
    look.air = live && !quiet ? this.power : 0;
    // The lamps of the promenade light the smoke a little from below.
    look.dark.r = 0.21; look.dark.g = 0.19; look.dark.b = 0.185;
    this.puffs.uniforms.uHaze.value = haze;
    this.puffs.update(this.list, t, live ? this.lamps : [], look);
    this.sea.uniforms.uTide.value = env.tide;
    this.sea.uniforms.uWind.value.set(this.wind.x, this.wind.z);
    this.sea.uniforms.uHaze.value = haze * 1.6;
    this.sea.update(this.lamps, level, quiet ? 0 : this.power);

    const near = Math.max(0, 1 - Math.hypot(camera.position.x - SITE.x, camera.position.z - SITE.z) / 1100);
    this.lawn.mesh.visible = this.sea.mesh.visible && !quiet && q !== 'low';
    this.sea.uniforms.uLand.value = 0.1 * (1 - 0.8 * near);
    if (level > 0 && this.skyLight && !quiet) this.lightCity(near, level);
  }

  /** The light of the bursts on the ground, the houses and the gull: more light of the sky, for eyes near the show only. */
  private lightCity(near: number, level: number): void {
    if (!near) return;
    let r = 0, g = 0, b = 0;
    for (const l of this.lamps) { r += l.r * l.power; g += l.g * l.power; b += l.b * l.power; }
    const k = (0.13 * near * near * this.power * level) / Math.max(level, 1e-3);
    this.skyLight!.color.add(this.tint.setRGB(r * k, g * k, b * k));
    this.skyLight!.groundColor.add(this.tint.multiplyScalar(0.3));
  }
}
