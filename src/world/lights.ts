/** Sun or moon, light of the sky, and the shadow map that follows the player. */
import { DirectionalLight, Group, HemisphereLight, Vector3 } from 'three';
import type { GameContext } from '../core/contracts';
import { atmosphere } from './atmosphere';

/** Radius of the shadow area for flight heights. Fixed steps, so the shadows do not swim while the bird climbs. */
const RADII: readonly [below: number, radius: number][] = [[22, 95], [60, 190], [140, 420], [Infinity, 800]];

/** Distance of the light from the middle of the shadow area, metres. */
const AWAY = 1300;
/** Height of the tallest building, metres. */
const TALLEST = 175;

export class Lights {
  readonly group = new Group();
  readonly sun = new DirectionalLight(0xffffff, 3);
  readonly sky = new HemisphereLight(0xffffff, 0x888888, 1);
  private radius = 0;
  /** Row of RADII in use. */
  private step = 0;
  private frame = 0;
  /** False until the shadow map is drawn with the present settings. */
  private shown = false;
  /** Frames until the first shadow map. */
  private wait = 0;
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly focus = new Vector3();

  constructor() {
    this.group.add(this.sun, this.sun.target, this.sky);
    this.sun.name = 'sun';
  }

  /**
   * Shadows from now on. The shadow pass takes the number of lights with a shadow from the frame before, and this number
   * is a part of its programs. So the first frame only counts.
   */
  start(): void {
    this.sun.castShadow = true;
    this.wait = 1;
  }

  update(ctx: GameContext, ground: number): void {
    const a = atmosphere;
    this.sky.color.copy(a.skyLight);
    this.sky.groundColor.copy(a.groundLight);
    this.sky.intensity = a.ambient;
    this.sun.color.copy(a.keyColour);
    this.sun.intensity = a.keyIntensity;

    const { quality, renderer, player } = ctx;
    // The shadow code is part of every shader. When the quality goes down during play the shaders stay as they are and
    // the shadow only becomes invisible: to compile all of them again would stop the game for some seconds.
    renderer.shadowMap.enabled = this.sun.castShadow;
    const shadows = quality.shadows && this.wait-- <= 0;
    this.sun.shadow.intensity = shadows ? 1 : 0;
    if (!shadows) {
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      this.shown = false;
    } else if (this.sun.shadow.mapSize.x !== quality.shadowMapSize) {
      this.sun.shadow.mapSize.setScalar(quality.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.shown = false;
    }
    const height = Math.max(0, player.position.y - ground);
    let k = 0;
    while (height > RADII[k]![0] * (this.step > k ? 0.85 : 1)) k++;
    this.step = k;
    // A small shadow map covers a smaller area: its shadows stay sharp, and fewer houses are drawn into it.
    const radius = RADII[k]![1] * (quality.shadowMapSize < 2048 ? 0.75 : 1);
    if (radius !== this.radius) {
      this.radius = radius;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -radius;
      c.right = c.top = radius;
      c.updateProjectionMatrix();
      this.sun.shadow.radius = 1.6;
    }
    // The shadow camera starts just above the highest roof that can throw a shadow into the area, so it does not
    // draw the whole city between the sun and the player. Coarse steps keep the depth range steady.
    const near = Math.max(10, AWAY - Math.ceil((radius * 1.6 + TALLEST / Math.max(0.08, a.keyDirection.y)) / 60) * 60);
    const camera = this.sun.shadow.camera;
    if (camera.near !== near || camera.far !== AWAY + radius * 1.6 + 60) {
      camera.near = near;
      camera.far = AWAY + radius * 1.6 + 60;
      camera.updateProjectionMatrix();
      const pixel = (2 * radius) / Math.max(256, quality.shadowMapSize);
      this.sun.shadow.normalBias = pixel * 1.6;
      this.sun.shadow.bias = -(0.3 + pixel * 0.5) / (camera.far - camera.near);
    }

    // Look ahead a little, then move in whole shadow pixels.
    const d = a.keyDirection;
    const f = this.focus.set(player.position.x + Math.sin(player.yaw) * radius * 0.45, ground, player.position.z - Math.cos(player.yaw) * radius * 0.45);
    const flat = Math.hypot(d.x, d.z) || 1;
    this.right.set(-d.z / flat, 0, d.x / flat);
    this.up.crossVectors(d, this.right);
    const texel = (2 * radius) / Math.max(256, quality.shadowMapSize);
    const u = f.dot(this.right), v = f.dot(this.up), w = f.dot(d);
    f.set(0, 0, 0).addScaledVector(this.right, Math.round(u / texel) * texel).addScaledVector(this.up, Math.round(v / texel) * texel).addScaledVector(d, w);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(d, AWAY);

    // From high up nothing in the shadow moves fast, so it need not be drawn in every frame.
    this.frame++;
    if (!shadows) return;
    const every = height > 120 ? 4 : height >= 45 || quality.sparing ? 2 : 1;
    renderer.shadowMap.autoUpdate = every === 1;
    if (every > 1 && (!this.shown || this.frame % every === 0)) renderer.shadowMap.needsUpdate = true;
    this.shown = true;
  }
}
