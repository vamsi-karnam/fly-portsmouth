/** The sea: a bed of far water, single waves on the beach where they really break, and slaps against the harbour walls. */
import { inHayling } from '../core/areas';
import type { GameContext } from '../core/contracts';
import type { Rng } from '../core/rng';
import type { Bank } from './bank';
import { CoastMap, type Shore } from './coast';
import { Bed } from './loops';
import type { Shots } from './shots';
import { carry, type Ear } from './space';

/** Strength of the waves, below 0.1 in a calm harbour, up to 1.7 in a storm on the open beach. */
export function waveEnergy(exposure: number, wind: number, onshore: number): number {
  return (0.13 + 0.87 * exposure) * (0.45 + Math.min(1.25, wind / 11) * (0.55 + 0.45 * Math.max(0, onshore)));
}

export class Sea {
  /** The shores near the ear: of Portsmouth, or of Hayling Island. */
  coast: CoastMap;
  private readonly city: CoastMap;
  private island: CoastMap | null = null;
  private readonly bed: Bed;
  private near = -1;
  private shore: Shore = 'shingle';
  private energy = 0.4;
  private fetch = 1;
  private look = 0;
  private nextWave = 0.5;
  private nextSlap = 0.5;
  /** Distance to the nearest shore, metres, for the gulls and the horns. */
  distance = Infinity;
  private readonly isWater: (x: number, z: number) => boolean;
  private readonly groundType: (x: number, z: number) => number;

  constructor(audio: BaseAudioContext, private readonly bank: Bank, private readonly shots: Shots, private readonly out: AudioNode, private readonly ctx: GameContext, private readonly rng: Rng) {
    this.coast = this.city = new CoastMap(ctx.city.ground);
    ctx.areas.whenHere((hayling) => (this.island = new CoastMap(hayling.ground)));
    this.bed = new Bed(audio, bank, 'sea-bed', out);
    this.isWater = (x, z) => ctx.world.isWater(x, z);
    this.groundType = (x, z) => ctx.world.groundType(x, z);
  }

  update(dt: number, t: number, ear: Ear): void {
    const { env } = this.ctx;
    const { rng } = this;
    const near = this.island && inHayling(ear.x, ear.z) ? this.island : this.city;
    if (near !== this.coast) {
      this.coast = near;
      this.look = 0;
    }
    const { coast } = this;
    const height = Math.max(0, ear.y - env.tide);
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.4;
      this.near = height < 450 ? coast.nearest(ear.x, ear.z, 700) : -1;
      if (this.near >= 0) {
        const k = this.near;
        const wind = Math.hypot(env.wind.x, env.wind.z);
        const onshore = -(env.wind.x * coast.seaX[k]! + env.wind.z * coast.seaZ[k]!) / Math.max(1, wind);
        this.shore = coast.shore(k, this.groundType);
        this.fetch = coast.exposure(k, this.isWater);
        this.energy = waveEnergy(this.fetch, wind, onshore);
      } else this.fetch = 1;
    }
    const k = this.near;
    this.distance = k < 0 ? Infinity : Math.hypot(coast.x[k]! - ear.x, coast.z[k]! - ear.z);
    const over = this.isWater(ear.x, ear.z);
    if (k < 0 && !over) return this.bed.set(0, t);

    const wind = Math.hypot(env.wind.x, env.wind.z);
    // Over the water the sea is everywhere; on land it comes from the shore.
    const open = over ? Math.exp(-height / 75) * 0.75 * waveEnergy(this.fetch, wind, 0) : 0;
    let side = 0;
    let shoreBed = 0;
    if (k >= 0) {
      const d = ear.look(coast.x[k]!, env.tide, coast.z[k]!);
      shoreBed = this.energy * (this.shore === 'mud' ? 0.3 : 1) * carry(d, 25, 620);
      if (!over) side = (ear.right / Math.max(1, d)) * Math.min(1, d / 90) * 0.7;
    }
    // Groups of waves: sines without a common period, so nobody hears a loop.
    const swell = 1 + 0.2 * Math.sin(t * 0.71) + 0.13 * Math.sin(t * 1.13 + 2) + 0.09 * Math.sin(t * 0.37 + 4);
    this.bed.set(0.3 * swell * Math.max(open, shoreBed), t, 700 + 7000 * Math.exp(-Math.min(height, this.distance) / 120), side);
    if (k < 0) return;

    if (this.shore !== 'wall') {
      this.nextWave -= dt * (0.8 + 0.4 * this.energy);
      if (this.nextWave <= 0) {
        this.nextWave = rng.range(1.5, 3.1);
        const stones = this.shore === 'shingle';
        const at = coast.along(k, rng.range(-75, 75));
        const buffer = stones ? this.bank.take('shingle', 4, rng) : this.bank.take('sand', 2, rng);
        const gain = (stones ? 0.6 : 0.4) * (this.shore === 'mud' ? 0.35 : 1) * Math.min(1.15, this.energy) * rng.range(0.65, 1.1);
        // A strong wave is slow and deep, a small one is quick.
        if (buffer) this.shots.at(buffer, this.out, coast.x[at]!, env.tide, coast.z[at]!, { gain, rate: rng.range(0.96, 1.16) - 0.12 * this.energy, full: 14, reach: 300 });
      }
    } else if (this.distance < 70) {
      this.nextSlap -= dt * (0.5 + this.energy);
      if (this.nextSlap <= 0) {
        this.nextSlap = rng.range(0.3, 1.5);
        const at = coast.along(k, rng.range(-30, 30));
        const buffer = this.bank.take('slap', 5, rng);
        if (buffer) this.shots.at(buffer, this.out, coast.x[at]!, env.tide, coast.z[at]!, { gain: rng.range(0.25, 0.6) * (0.35 + this.energy), rate: rng.range(0.8, 1.2), full: 5, reach: 80 });
      }
    }
  }
}
