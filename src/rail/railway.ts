/** Tracks, trains and the level crossing together. Loaded after the city, and built in small steps. */
import type { Vector3 } from 'three';
import type { GameContext, SurfaceHit } from '../core/contracts';
import { wallClock } from '../life/sim/boats';
import type { World } from '../world';
import { inCrossing } from '../world/build/railway';
import { Bed } from './bed';
import { LevelCrossing } from './crossing';
import { inSteps, lines, linesInSteps } from './line';
import { unpackInSteps } from './timetable';
import { doorSide, Trains } from './trains';

/** Short ways of the map that lead onto a track or so close below a bridge that heads touch it: x, z of the middle. */
const SHUT = [[2341, -52], [-1233, -5845], [1978, -5362], [3638, -4166], [3632, -4155]] as const;
/** Outlines of the places where nobody walks. */
export const shutWays = (crossing: LevelCrossing): (readonly number[])[] => [crossing.outline, ...SHUT.map(([x, z]) => [x - 4, z - 4, x + 4, z - 4, x + 4, z + 4, x - 4, z + 4])];

export class Railway {
  private bed!: Bed;
  private trains!: Trains;
  crossing!: LevelCrossing;

  async init(ctx: GameContext): Promise<void> {
    const { env } = ctx;
    await inSteps(linesInSteps());
    await inSteps(unpackInSteps(wallClock(env.now, env.hours)));
    const net = lines();
    this.bed = new Bed(net, inCrossing);
    await inSteps(this.bed.build(ctx));
    this.trains = await inSteps(Trains.make());
    this.crossing = new LevelCrossing(net, ctx);
    const life = ctx.life as GameContext['life'] & { closeWays?(outlines: readonly (readonly number[])[], owner: string): void };
    // People use the footbridge beside the crossing.
    life.closeWays?.(shutWays(this.crossing), 'railway');
    this.makeSolid(life);
    life.trains = this.trains.sounds;
    const world = ctx.world as World;
    await world.prepareToDraw(ctx, this.trains.group);
    await world.prepareToDraw(ctx, this.bed.group);
    ctx.scene.add(this.bed.group, this.trains.group);
  }

  /** Seconds to the next look at the birds. */
  private birds = 0;

  /** Birds on the ground fly up before a train that moves. */
  private scare(dt: number, ctx: GameContext): void {
    this.birds -= dt;
    if (this.birds > 0) return;
    this.birds = 0.4;
    const { nature } = ctx.life as { nature?: { wild: { scare(x: number, z: number, radius: number): void } } | null };
    if (nature) for (const c of this.trains.cars) if (c.v > 1.5) nature.wild.scare(c.x, c.z, 7);
  }

  /** The bird meets a train in the same way as a bus. */
  private makeSolid(life: GameContext['life']): void {
    const { surfaces } = life, { trains } = this;
    if (!surfaces) return;
    const { surfaceAt, collide } = surfaces;
    surfaces.surfaceAt = (x: number, z: number, maxY: number): SurfaceHit | null => {
      const a = surfaceAt(x, z, maxY), b = trains.surfaceAt(x, z, maxY);
      return !a || (b && b.y > a.y) ? b : a;
    };
    surfaces.collide = (at: Vector3, radius: number, normal: Vector3): boolean => trains.collide(at, radius, normal) || (collide?.(at, radius, normal) ?? false);
  }

  update(dt: number, ctx: GameContext): void {
    const { env, camera, quality } = ctx, p = camera.position;
    const clock = wallClock(env.now, env.hours);
    this.bed.update(p.x, p.z, quality.level);
    this.trains.update(clock, ctx, doorSide);
    this.crossing.update(clock, dt, ctx, this.trains.batch, this.trains.glow);
    this.trains.finish(this.crossing.drawn);
    this.scare(dt, ctx);
  }
}
