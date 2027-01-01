/** Everything that belongs to a place, an hour or the weather: city hum, crowd, rain, thunder, bells, birds, masts, horns. */
import { livesInHayling } from '../core/areas';
import { GROUND, type GroundData } from '../core/city';
import type { GameContext } from '../core/contracts';
import type { Rng } from '../core/rng';
import type { Bank } from './bank';
import { chime } from './chime';
import type { Gulls } from './gulls';
import { Bed, Spot } from './loops';
import type { Murmur } from './murmur';
import { CHURCHES, CLARENCE_PIER, GUILDHALL, SHIPS } from './places';
import type { Sea } from './sea';
import type { Shots } from './shots';
import { smooth, type Ear } from './space';
import { HumMap, songbirds, thunderAt, trafficAt } from './town';

/** Rounds and plain hunt on eight bells, as English ringers do it: each row, neighbours change places. */
export function* plainHunt(bells: number): Generator<number[]> {
  const row = Array.from({ length: bells }, (_, i) => i);
  for (let n = 0; ; n++) {
    yield row.slice();
    // A few rows of rounds first, then the changes.
    if (n < 6) continue;
    for (let i = n % 2; i + 1 < bells; i += 2) [row[i], row[i + 1]] = [row[i + 1]!, row[i]!];
  }
}

/** Major scale down to the tenor, as a speed of the bell sound. */
const SCALE = [12, 11, 9, 7, 5, 4, 2, 0].map((s) => 0.8 * 2 ** (s / 12));

export class Ambience {
  private readonly hum: Bed;
  private readonly wetRoads: Bed;
  private readonly crowd: Bed;
  private readonly rainLight: Bed;
  private readonly rainHeavy: Bed;
  private readonly organ: Spot;
  private readonly map: HumMap;
  private readonly marinas: { x: number; z: number }[] = [];
  private slow = 0;
  private road = 0;
  private green = false;
  private marina = -1;

  private quarter = -1;
  private readonly strikes: { at: number; rate: number }[] = [];
  private rows: Generator<number[]> | null = null;
  private row: number[] = [];
  private ring = 0;
  private church = -1;
  private lead = false;

  private nextBird = 2;
  private nextGull = 4;
  private nextTink = 1;
  private nextShip = 40;
  private nextThunder = 8;
  private flash = 0;

  constructor(audio: BaseAudioContext, private readonly bank: Bank, private readonly shots: Shots, private readonly bells: Shots, private readonly gulls: Gulls, private readonly sea: Sea, murmur: Murmur, private readonly out: AudioNode, private readonly far: AudioNode, hrtf: boolean, private readonly ctx: GameContext, private readonly rng: Rng) {
    this.hum = new Bed(audio, bank, 'city-hum', out);
    this.wetRoads = new Bed(audio, bank, 'tyres-wet', out);
    this.crowd = new Bed(audio, bank, '', out, () => murmur.get());
    this.rainLight = new Bed(audio, bank, 'rain-light', out);
    this.rainHeavy = new Bed(audio, bank, 'rain-heavy', out);
    this.organ = new Spot(audio, bank, 'fairground', out, hrtf, CLARENCE_PIER, 16, 240);
    this.map = new HumMap(ctx.city.roads);
    this.addMarinas(ctx.city.ground, (x, z) => !livesInHayling(x, z));
    ctx.areas.whenHere((hayling) => {
      this.map.add(hayling.roads, livesInHayling);
      this.addMarinas(hayling.ground, livesInHayling);
    });
  }

  /** The masts of the boats at the pontoons. */
  private addMarinas({ rings, type, ring }: GroundData, owns: (x: number, z: number) => boolean): void {
    for (let i = 0; i < type.length; i++) {
      if (type[i] !== GROUND.pontoon || ring[i]) continue;
      let x = 0, z = 0;
      const n = rings.start[i + 1]! - rings.start[i]!;
      for (let k = rings.start[i]!; k < rings.start[i + 1]!; k++) {
        x += rings.xs[k]! / n;
        z += rings.zs[k]! / n;
      }
      if (owns(x, z)) this.marinas.push({ x, z });
    }
  }

  update(dt: number, t: number, ear: Ear): void {
    const { env, life, world, player } = this.ctx;
    const { rng } = this;
    const height = Math.max(0, player.position.y - 3);
    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.5;
      this.road = this.map.at(ear.x, ear.z);
      const type = world.groundType(ear.x, ear.z);
      this.green = type !== GROUND.sea && type !== GROUND.shingle && type !== GROUND.sand && type !== GROUND.mud && type !== GROUND.dock && type !== GROUND.pier;
      this.marina = -1;
      let least = 170;
      for (let i = 0; i < this.marinas.length; i++) {
        const m = this.marinas[i]!;
        const d = Math.hypot(m.x - ear.x, m.z - ear.z, height);
        if (d < least) {
          least = d;
          this.marina = i;
        }
      }
    }
    const wind = Math.hypot(env.wind.x, env.wind.z);

    // ---- beds
    const traffic = trafficAt(env.hours, env.weekday);
    const lifted = Math.exp(-Math.max(0, height - 25) / 340);
    const hush = 1 - 0.45 * Math.min(1, env.snow);
    this.hum.set(0.38 * (0.05 + 0.85 * this.road * traffic + 0.3 * life.bustle * traffic) * lifted * hush, t, 500 + 2600 * Math.exp(-height / 90), 0, 0.8);
    this.wetRoads.set(0.22 * env.wetness * this.road * traffic * Math.exp(-height / 110), t, 5200, 0, 0.8);
    const people = Math.min(1, life.stats.people / 22);
    this.crowd.set(0.32 * people * Math.min(1, life.bustle * 1.2) * Math.exp(-height / 24), t, 900 + 3600 * Math.exp(-height / 14), 0, 0.8);
    this.rainLight.set(0.4 * smooth(0.03, 0.7, env.rain) * (1 - 0.55 * smooth(2, 7, env.rain)), t, 9000, 0, 0.8);
    this.rainHeavy.set(0.36 * smooth(0.7, 8, env.rain), t, 8000, 0, 0.8);
    const open = env.hours > 11 && env.hours < 20.5 ? 1 - smooth(1, 4, env.rain) : 0;
    this.organ.update(ear, 0.3 * open, t);

    this.thunder(dt);
    this.clock(dt, ear);
    this.churches(dt, ear);

    // ---- single sounds of nature and harbour
    this.nextGull -= dt * (env.daylight > 0.3 ? 1 : 0.12) * (this.sea.distance < 900 ? 1 : 0.35);
    if (this.nextGull <= 0) {
      this.nextGull = rng.range(5, 17);
      const dice = rng.next();
      const month = env.now.getUTCMonth();
      const nesting = month >= 3 && month <= 7;
      this.wildGull(ear, dice < 0.52 ? 'flight' : dice < (nesting ? 0.86 : 0.74) ? 'cry' : dice < 0.93 ? 'mew' : 'alarm');
    }
    if (this.green && height < 110) {
      const song = songbirds(env.now.getUTCMonth(), env.sunElevation, env.hours < 12, env.rain, wind);
      this.nextBird -= dt * song * 1.6;
      if (this.nextBird <= 0) {
        this.nextBird = rng.range(0.7, 3.2);
        this.songbird(ear, song);
      }
    }
    if (this.marina >= 0) {
      this.nextTink -= dt * Math.min(3, (wind / 5) ** 1.3);
      if (this.nextTink <= 0) {
        this.nextTink = rng.range(0.15, 1.6);
        const m = this.marinas[this.marina]!;
        const buffer = this.bank.take('halyard', 5, rng);
        if (buffer) this.shots.at(buffer, this.out, m.x + rng.range(-45, 45), env.tide + rng.range(6, 12), m.z + rng.range(-45, 45), { gain: rng.range(0.1, 0.34), rate: rng.range(0.85, 1.2), full: 8, reach: 190 });
      }
    }
    this.ships(dt, ear);
  }

  /** Another gull calls somewhere near. */
  wildGull(ear: Ear, call: 'flight' | 'cry' | 'mew' | 'alarm', least = 35, most = 190): void {
    const angle = this.rng.range(0, Math.PI * 2), d = this.rng.range(least, most);
    const y = Math.max(6, Math.min(60, ear.y) + this.rng.range(-8, 22));
    this.gulls.wild(call, this.out, ear.x + Math.cos(angle) * d, y, ear.z + Math.sin(angle) * d, this.rng.range(0.88, 1.12), { gain: 0.62, full: 14, reach: 420 });
  }

  private songbird(ear: Ear, song: number): void {
    const { rng } = this;
    const { env, world } = this.ctx;
    const month = env.now.getUTCMonth();
    const dawn = Math.abs(env.sunElevation) < 9;
    const angle = rng.range(0, Math.PI * 2), d = rng.range(10, 65);
    const x = ear.x + Math.cos(angle) * d, z = ear.z + Math.sin(angle) * d;
    const type = world.groundType(x, z);
    if (type === GROUND.sea || type === GROUND.shingle || type === GROUND.mud) return;
    const dice = rng.next();
    const spring = month >= 1 && month <= 6;
    const buffer = spring && dice < (dawn ? 0.5 : 0.25) ? this.bank.take('blackbird', 4, rng)
      : dice < 0.68 && (dawn || month > 7) ? this.bank.take('robin', 3, rng)
      : dice < 0.78 && month <= 4 ? this.bank.get('great-tit')
      : dice < 0.86 && month >= 2 && month <= 8 ? this.bank.get('wood-pigeon')
      : this.bank.take('sparrows', 2, rng);
    if (buffer) this.shots.at(buffer, this.out, x, world.groundHeight(x, z) + rng.range(3, 9), z, { gain: rng.range(0.1, 0.22) * (0.7 + 0.5 * song), rate: rng.range(0.93, 1.08), full: 9, reach: 110 });
  }

  /** Thunder follows the flash of the sky. Without a flash value the storm keeps its own time. */
  private thunder(dt: number): void {
    const { env } = this.ctx;
    this.nextThunder -= dt;
    if (env.weather !== 'thunder') return;
    const now = env.flash;
    const struck = now === undefined ? this.nextThunder <= 0 : now > 0.35 && this.flash < 0.1 && this.nextThunder <= 0;
    this.flash = now ?? 0;
    if (!struck) return;
    this.nextThunder = now === undefined ? this.rng.range(11, 30) : 5;
    this.roll(this.rng.range(0.5, 4.5));
  }

  roll(km: number): void {
    const { delay, take, gain } = thunderAt(km);
    const buffer = this.bank.get(`thunder-${take}`);
    if (!buffer) return;
    const { position: p } = this.ctx.player;
    const angle = this.rng.range(0, Math.PI * 2);
    this.shots.at(buffer, this.far, p.x + Math.cos(angle) * 30, p.y + 30, p.z + Math.sin(angle) * 30, { gain: 0.95 * gain, delay, full: 5000, reach: 50000, dull: 9000 / km, rate: this.rng.range(0.9, 1.08) });
  }

  /** The Guildhall clock: the quarters, and the hour. */
  private clock(dt: number, ear: Ear): void {
    const { env } = this.ctx;
    const quarter = Math.floor(env.hours * 4);
    if (quarter !== this.quarter) {
      const next = this.quarter >= 0 && quarter === (this.quarter + 1) % 96;
      this.quarter = quarter;
      if (next && !env.clock.warping && ear.look(GUILDHALL.x, GUILDHALL.y, GUILDHALL.z) < 2300) this.strike(quarter % 4, Math.floor(quarter / 4));
    }
    for (const s of this.strikes) s.at -= dt;
    while (this.strikes.length && this.strikes[0]!.at <= 0) {
      const { rate } = this.strikes.shift()!;
      const buffer = this.bank.get('bell-tower');
      if (buffer) this.bells.at(buffer, this.far, GUILDHALL.x, GUILDHALL.y, GUILDHALL.z, { gain: rate === 1 ? 0.7 : 0.5, rate, full: 260, reach: 2300 });
    }
  }

  /** Orders the bells of a quarter: 0 is the full hour. */
  strike(quarter: number, hour: number): void {
    this.bank.want('bell-tower');
    this.strikes.length = 0;
    for (const { at, semitones } of chime(quarter, hour)) this.strikes.push({ at: at + 0.6, rate: 2 ** (semitones / 12) });
  }

  /** Bells before the Sunday service, and for a wedding on Saturday afternoon. */
  private churches(dt: number, ear: Ear): void {
    const { hours, weekday, clock } = this.ctx.env;
    const ringing = !clock.warping && ((weekday === 0 && hours > 9.5 && hours < 10.05) || (weekday === 6 && hours > 14 && hours < 14.3));
    if (!ringing) {
      this.rows = null;
      return;
    }
    this.ring -= dt;
    if (this.ring > 0) return;
    this.rows ??= plainHunt(8);
    if (!this.row.length) {
      this.row = this.rows.next().value as number[];
      // A short gap after every second row: the hand stroke lead.
      if ((this.lead = !this.lead)) this.ring += 0.235;
      this.church = CHURCHES.findIndex((c) => ear.look(c.x, c.y, c.z) < 950);
    }
    const bell = this.row.shift()!;
    this.ring += 0.235;
    const c = CHURCHES[this.church];
    const buffer = c ? this.bank.get('bell-church') : null;
    if (c && buffer) this.bells.at(buffer, this.far, c.x, c.y, c.z, { gain: 0.32, rate: SCALE[bell]!, full: 40, reach: 950 });
    if (this.ring < -0.3) this.ring = 0;
  }

  /** A ship sounds far away: often in fog, sometimes at night, seldom by day. */
  private ships(dt: number, ear: Ear): void {
    const { env } = this.ctx;
    const fog = env.visibilityM < 1500;
    this.nextShip -= dt * (fog ? 2.6 : env.daylight < 0.4 ? 1 : 0.55);
    if (this.nextShip > 0) return;
    this.nextShip = this.rng.range(140, 300);
    this.shipHorn(ear);
  }

  shipHorn(ear: Ear): void {
    const s = this.rng.pick(SHIPS);
    const buffer = this.bank.get('horn-ship');
    // A ship that lies almost under the gull would be too loud for a far voice.
    const d = Math.max(700, ear.look(s.x, s.y, s.z));
    if (buffer) this.shots.at(buffer, this.far, s.x, s.y, s.z, { gain: 0.55 * Math.min(1, d / 1400), rate: this.rng.range(0.88, 1.12), full: 900, reach: 8000, dull: 2600 });
    else this.nextShip = 3;
  }
}
