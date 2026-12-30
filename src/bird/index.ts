/** PLACEHOLDER bird: a free camera (WASD, arrows). The bird agent replaces this file. Keep the export names. */
import { Vector3 } from 'three';
import type { Carrier, GameContext, GameSystem, PlayerApi, PlayerMode, SnatchTarget, ViewMode } from '../core/contracts';
import { SPAWN } from '../core/geo';

export class Bird implements GameSystem, PlayerApi {
  readonly name = 'bird';
  readonly position = new Vector3(SPAWN.x, SPAWN.y, SPAWN.z);
  readonly velocity = new Vector3();
  yaw = 2.4;
  pitch = -0.25;
  roll = 0;
  mode: PlayerMode = 'flying';
  view: ViewMode = 'first';
  speed = 0;
  clearance = 0;
  target: SnatchTarget | null = null;
  carrier: Carrier | null = null;
  private readonly keys = new Set<string>();

  init(ctx: GameContext): void {
    const at = ctx.options.at;
    if (at) this.position.set(...at);
    if (ctx.options.yaw !== null) this.yaw = (ctx.options.yaw * Math.PI) / 180;
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  update(dt: number, ctx: GameContext): void {
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    this.yaw += (k('KeyD') - k('KeyA')) * dt * 1.4;
    const v = (k('KeyW') - k('KeyS')) * 60;
    this.velocity.set(Math.sin(this.yaw) * v, (k('ArrowUp') - k('ArrowDown')) * 40, -Math.cos(this.yaw) * v);
    this.position.addScaledVector(this.velocity, dt);
    this.speed = Math.abs(v);
    ctx.camera.position.copy(this.position);
    ctx.camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ');
  }

  launch(): void {}
  teleport(x: number, y: number, z: number, yaw = this.yaw): void {
    this.position.set(x, y, z);
    this.yaw = yaw;
  }
  impulse(v: Vector3): void {
    this.velocity.add(v);
  }
}
