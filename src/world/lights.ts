/** Sun or moon, light of the sky, and the shadow map that follows the player. */
import { DirectionalLight, Group, HemisphereLight, Vector3 } from 'three';
import type { GameContext } from '../core/contracts';
import { atmosphere } from './atmosphere';

/** Radius of the shadow area for flight heights. Fixed steps, so the shadows do not swim while the bird climbs. */
const RADII: readonly [below: number, radius: number][] = [[22, 95], [60, 190], [140, 420], [Infinity, 800]];

export class Lights {
  readonly group = new Group();
  readonly sun = new DirectionalLight(0xffffff, 3);
  readonly sky = new HemisphereLight(0xffffff, 0x888888, 1);
  private radius = 0;
  private frame = 0;
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly focus = new Vector3();

  constructor() {
    this.group.add(this.sun, this.sun.target, this.sky);
    this.sun.name = 'sun';
    const camera = this.sun.shadow.camera;
    camera.near = 10;
    camera.far = 2600;
  }

  update(ctx: GameContext, ground: number): void {
    const a = atmosphere;
    this.sky.color.copy(a.skyLight);
    this.sky.groundColor.copy(a.groundLight);
    this.sky.intensity = a.ambient;
    this.sun.color.copy(a.keyColour);
    this.sun.intensity = a.keyIntensity;

    const { quality, renderer, player } = ctx;
    if (this.sun.castShadow !== quality.shadows) this.sun.castShadow = quality.shadows;
    if (quality.shadows && this.sun.shadow.mapSize.x !== quality.shadowMapSize) {
      this.sun.shadow.mapSize.setScalar(quality.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    const height = Math.max(0, player.position.y - ground);
    let k = 0;
    while (height > RADII[k]![0] * (this.radius > RADII[k]![1] ? 0.85 : 1)) k++;
    const radius = RADII[k]![1];
    if (radius !== this.radius) {
      this.radius = radius;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -radius;
      c.right = c.top = radius;
      c.updateProjectionMatrix();
      const texel = (2 * radius) / Math.max(256, quality.shadowMapSize);
      this.sun.shadow.normalBias = texel * 1.6;
      this.sun.shadow.bias = -0.00012 - texel * 0.0002;
      this.sun.shadow.radius = 1.6;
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
    this.sun.position.copy(f).addScaledVector(d, 1300);

    // From high up nothing in the shadow moves fast, so it need not be drawn in every frame.
    this.frame++;
    renderer.shadowMap.autoUpdate = height < 45;
    if (height >= 45 && this.frame % (height > 120 ? 4 : 2) === 0) renderer.shadowMap.needsUpdate = true;
  }
}
