/**
 * Fish near the gull: shoals that wander below the surface, make it rough, and let single fish come up and jump.
 * There is more to catch at dawn and dusk and with the rising tide. No rendering here.
 */
import { Rng } from '../../core/rng';

export type FishKind = 'mackerel' | 'bass' | 'mullet' | 'sand eel';

export interface Water {
  /** Metres of sea water at a place now, 0 or less on dry land and in lakes. */
  depth(x: number, z: number): number;
  /** Height of the surface with its waves. */
  height(x: number, z: number): number;
}

export interface FishTime {
  /** Degrees above the horizon. */
  sun: number;
  /** m/h, positive when the tide rises. */
  rising: number;
  /** 0 = January. */
  month: number;
}

export class Fish {
  x = 0;
  y = 0;
  z = 0;
  /** Heading, and nose up. */
  yaw = 0;
  tilt = 0;
  scale = 1;
  /** Seconds until it goes down again. */
  left = 0;
  /** 0 = deep, 1 = at the surface. */
  up = 0;
  /** Vertical speed while it is in the air. */
  vy = 0;
  over = 0;
  flying = false;
  jumpIn = 0;
  ringIn = 0;
  gone = false;
  constructor(readonly id: number, readonly kind: FishKind, readonly shoal: Shoal) {}
}

export class Shoal {
  x = 0;
  z = 0;
  yaw = 0;
  radius = 6;
  left = 60;
  shown = 0;
  next = 0.5;
  readonly fish: Fish[] = [];
  constructor(readonly kind: FishKind, readonly seed: number) {}
}

/** How active the fish are, about 0.3 to 1.6. */
export function bite(t: FishTime): number {
  const dusk = Math.max(0, 1 - Math.abs(t.sun - 1) / 11);
  return (t.sun < -9 ? 0.3 : 0.55) + dusk * 0.6 + Math.min(0.4, Math.max(0, t.rising * 0.5));
}

export class Shoals {
  readonly all: Shoal[] = [];
  /** A fish breaks the surface: size 0.4 for a small ring, 1 for a jump. */
  onSplash: ((x: number, z: number, size: number) => void) | null = null;
  onGone: ((f: Fish) => void) | null = null;
  private readonly rng: Rng;
  private look = 0;
  private id = 3e9;

  constructor(private readonly water: Water, seed: number) {
    this.rng = new Rng(seed * 311 + 7);
  }

  clear(): void {
    for (const s of this.all) for (const f of s.fish) this.lose(f);
    this.all.length = 0;
  }

  private lose(f: Fish): void {
    f.gone = true;
    this.onGone?.(f);
  }

  /** The gull has caught this fish. The others are frightened for some seconds. */
  caught(f: Fish): void {
    const s = f.shoal;
    this.lose(f);
    s.fish.splice(s.fish.indexOf(f), 1);
    s.next = 2.5;
    for (const o of s.fish) o.left = Math.min(o.left, 1.2);
  }

  /** x, z and yaw of the gull. "most" shoals may exist; "wanted" is false when the gull is high up. */
  update(dt: number, x: number, z: number, yaw: number, most: number, wanted: boolean, time: FishTime): void {
    const active = bite(time);
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.4;
      const number = wanted ? Math.min(most, Math.round(0.8 + active * most * 0.75)) : 0;
      if (this.all.length < number) this.start(x, z, yaw, time);
    }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const s = this.all[i]!;
      this.move(s, dt, active);
      const away = Math.hypot(s.x - x, s.z - z) > 170 || !wanted;
      if (away) s.left = Math.min(s.left, 4);
      if (s.left > 0) continue;
      for (const f of s.fish) this.lose(f);
      this.all.splice(i, 1);
    }
  }

  private start(x: number, z: number, yaw: number, time: FishTime): void {
    const { rng } = this;
    // Mostly in front of the gull, where the player looks.
    const a = yaw + (rng.next() + rng.next() - 1) * 1.9, d = rng.range(24, 105);
    const px = x + Math.sin(a) * d, pz = z - Math.cos(a) * d;
    const depth = this.water.depth(px, pz);
    if (depth < 0.8 || this.all.some((s) => Math.hypot(s.x - px, s.z - pz) < 28)) return;
    const summer = time.month >= 3 && time.month <= 9, harbour = pz < 1100 || px > 4800;
    const r = rng.next();
    const kind: FishKind = harbour ? (r < 0.65 ? 'mullet' : 'bass') : summer ? (r < 0.5 ? 'mackerel' : r < 0.75 ? 'bass' : r < 0.9 ? 'sand eel' : 'mullet') : r < 0.5 ? 'bass' : r < 0.8 ? 'mullet' : 'mackerel';
    const s = new Shoal(kind, rng.next());
    s.x = px;
    s.z = pz;
    s.yaw = rng.range(0, 6.28);
    s.radius = rng.range(4.5, 8.5) * (kind === 'bass' ? 0.8 : 1);
    s.left = rng.range(45, 110);
    this.all.push(s);
  }

  private move(s: Shoal, dt: number, active: number): void {
    const { rng, water } = this;
    s.left -= dt;
    s.shown = s.left < 4 ? Math.min(s.shown, Math.max(0, s.left / 4)) : Math.min(1, s.shown + dt / 3);
    s.yaw += (rng.next() - 0.5) * dt * 1.6;
    const vx = Math.sin(s.yaw) * 0.55, vz = -Math.cos(s.yaw) * 0.55;
    // Turns round before the water becomes shallow.
    if (water.depth(s.x + vx * 14, s.z + vz * 14) < 0.8) s.yaw += dt * 2.2;
    else {
      s.x += vx * dt;
      s.z += vz * dt;
    }
    s.next -= dt;
    const quick = s.kind === 'mackerel' || s.kind === 'sand eel';
    if (s.next <= 0 && s.shown > 0.6 && s.left > 7) {
      s.next = rng.range(0.9, 2.6) / active * (quick ? 0.75 : 1.2);
      if (s.fish.length < 4) this.rise(s, quick);
    }
    for (let i = s.fish.length - 1; i >= 0; i--) {
      const f = s.fish[i]!;
      this.swim(f, dt, quick);
      if (!f.gone) continue;
      this.onGone?.(f);
      s.fish.splice(i, 1);
    }
  }

  private rise(s: Shoal, quick: boolean): void {
    const { rng } = this;
    const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * s.radius;
    const f = new Fish(this.id++, s.kind, s);
    f.x = s.x + Math.cos(a) * d;
    f.z = s.z + Math.sin(a) * d;
    f.yaw = s.yaw + rng.range(-0.9, 0.9);
    f.left = rng.range(5.5, 9);
    f.scale = rng.range(0.95, 1.35);
    f.jumpIn = rng.range(0.3, quick ? 1.4 : 2.6);
    f.y = this.water.height(f.x, f.z) - 0.4;
    s.fish.push(f);
  }

  private swim(f: Fish, dt: number, quick: boolean): void {
    const { rng, water } = this;
    f.left -= dt;
    const surface = water.height(f.x, f.z);
    if (f.flying) {
      f.vy -= 9.81 * dt;
      f.over += f.vy * dt;
      f.x += Math.sin(f.yaw) * dt * 1.5;
      f.z -= Math.cos(f.yaw) * dt * 1.5;
      f.y = surface + f.over;
      f.tilt = Math.atan2(f.vy, 1.7);
      if (f.over > -0.03 || f.vy > 0) return;
      f.flying = false;
      f.up = 0.4;
      f.jumpIn = rng.range(1.2, 3.2);
      this.onSplash?.(f.x, f.z, 1);
      return;
    }
    f.up += ((f.left > 0.7 ? 1 : 0) - f.up) * Math.min(1, dt * 3.5);
    f.yaw += (rng.next() - 0.5) * dt * 4;
    f.x += Math.sin(f.yaw) * dt * 0.5;
    f.z -= Math.cos(f.yaw) * dt * 0.5;
    // Only the back is out of the water.
    f.y = surface - 0.012 - (1 - f.up) * 0.4;
    f.tilt += (0.05 - f.tilt) * Math.min(1, dt * 6);
    f.ringIn -= dt;
    if (f.ringIn <= 0 && f.up > 0.8) {
      f.ringIn = rng.range(0.7, 1.3);
      this.onSplash?.(f.x, f.z, 0.4);
    }
    f.jumpIn -= dt;
    if (f.jumpIn <= 0 && f.up > 0.9 && f.left > 1.6) {
      f.flying = true;
      f.vy = rng.range(2.3, 3.4) * (quick ? 1 : 1.12);
      f.over = 0;
      this.onSplash?.(f.x, f.z, 0.8);
    }
    if (f.left <= 0) f.gone = true;
  }
}
