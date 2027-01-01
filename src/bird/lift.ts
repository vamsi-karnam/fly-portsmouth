/** Rising air: wind over the sea wall and against tall buildings, and weak thermals over the city on sunny days. */
import type { CityStore } from '../core/city';
import type { EnvironmentState, WorldQuery } from '../core/contracts';
import { hash2 } from '../core/rng';
import { clamp01, smooth } from './gull/shape';

const CELL = 80;
const THERMAL_CELL = 520;
const REACH = [4, 12, 24] as const;
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

export class LiftField {
  /** Sea wall pieces by cell: x, z, direction x, direction z, length. The land is on the left of the direction. */
  private readonly walls = new Map<number, number[]>();

  constructor(city: Pick<CityStore, 'ground'> | null) {
    this.add(city);
  }

  /** The sea walls of an area of the game. */
  add(city: Pick<CityStore, 'ground'> | null): void {
    if (!city?.ground?.coast) return;
    const { coast, coastKind } = city.ground;
    for (let line = 0; line < coastKind.length; line++) {
      if (coastKind[line] !== 1) continue;
      for (let i = coast.start[line]!; i < coast.start[line + 1]! - 1; i++) {
        const x = coast.xs[i]!, z = coast.zs[i]!;
        const dx = coast.xs[i + 1]! - x, dz = coast.zs[i + 1]! - z;
        const length = Math.hypot(dx, dz);
        if (length < 2) continue;
        const k = key(Math.floor((x + dx / 2) / CELL), Math.floor((z + dz / 2) / CELL));
        let list = this.walls.get(k);
        if (!list) this.walls.set(k, (list = []));
        list.push(x, z, dx / length, dz / length, length);
      }
    }
  }

  /** Vertical air speed at a position, m/s, 0 to about 4. */
  at(x: number, y: number, z: number, world: Pick<WorldQuery, 'surface' | 'groundHeight' | 'isWater'>, env: Pick<EnvironmentState, 'wind' | 'cloudCover' | 'sunElevation' | 'rain' | 'now' | 'tide'>): number {
    const wind = Math.hypot(env.wind.x, env.wind.z);
    const above = y - Math.max(world.groundHeight(x, z), env.tide);
    let lift = 0;
    if (wind > 1.5) lift = Math.max(this.seaWall(x, z, above, env.wind.x, env.wind.z), this.buildings(x, y, z, above, wind, env.wind.x / wind, env.wind.z / wind, world));
    return Math.min(4.2, lift + this.thermal(x, z, above, world, env));
  }

  private seaWall(x: number, z: number, above: number, wx: number, wz: number): number {
    if (above > 55) return 0;
    let best = 0;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const list = this.walls.get(key(i, j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 5) {
          const dx = list[k + 2]!, dz = list[k + 3]!;
          const px = x - list[k]!, pz = z - list[k + 1]!;
          const along = px * dx + pz * dz;
          if (along < -8 || along > list[k + 4]! + 8) continue;
          // Seen from above with z to the south, the left side of (dx, dz) is (dz, -dx).
          const inland = px * dz - pz * dx;
          const onshore = wx * dz - wz * dx;
          if (onshore <= 1 || inland < -26 || inland > 34) continue;
          const zone = inland < 0 ? smooth(-26, -3, inland) : smooth(34, 6, inland);
          best = Math.max(best, 0.30 * onshore * zone * Math.exp(-Math.max(0, above - 8) / 16));
        }
      }
    }
    return Math.min(3, best);
  }

  /** Air that hits a wall must go up. Look down the wind for a building that stands higher than its surroundings. */
  private buildings(x: number, y: number, z: number, above: number, wind: number, nx: number, nz: number, world: Pick<WorldQuery, 'surface' | 'groundHeight'>): number {
    let best = 0;
    for (const reach of REACH) {
      const sx = x + nx * reach;
      const sz = z + nz * reach;
      const hit = world.surface(sx, sz);
      if (hit.kind !== 'roof') continue;
      const height = hit.y - world.groundHeight(sx, sz);
      if (height < 6) continue;
      const level = above / height;
      const zone = smooth(0.1, 0.55, level) * smooth(1.9, 1.05, level) * smooth(30, 3, reach);
      best = Math.max(best, wind * 0.34 * zone * clamp01(height / 26));
    }
    return Math.min(3.5, best * (y > 0 ? 1 : 0));
  }

  private thermal(x: number, z: number, above: number, world: Pick<WorldQuery, 'isWater'>, env: Pick<EnvironmentState, 'cloudCover' | 'sunElevation' | 'rain' | 'now'>): number {
    const sun = smooth(14, 38, env.sunElevation) * smooth(0.85, 0.35, env.cloudCover) * (env.rain > 0.1 ? 0 : 1);
    if (sun <= 0.01 || above < 25 || above > 430) return 0;
    const cx = Math.floor(x / THERMAL_CELL);
    const cz = Math.floor(z / THERMAL_CELL);
    // Every thermal lives for about 12 minutes, then a new one starts at another place in its cell.
    const age = env.now.getTime() / 720_000 + hash2(cx, cz);
    const life = Math.floor(age);
    const px = (cx + 0.2 + 0.6 * hash2(cx * 31 + life, cz)) * THERMAL_CELL;
    const pz = (cz + 0.2 + 0.6 * hash2(cx, cz * 17 + life)) * THERMAL_CELL;
    const radius = 42 + above * 0.10;
    const distance = Math.hypot(x - px, z - pz);
    if (distance > radius || world.isWater(px, pz)) return 0;
    const pulse = Math.sin(Math.PI * (age - life)) ** 0.5;
    return 2.3 * sun * pulse * (1 - (distance / radius) ** 2) * smooth(25, 70, above) * smooth(430, 330, above);
  }
}
