/** A small stage for the sound engine: the real engine and the real city data, with a scripted gull and scripted traffic. */
import { PerspectiveCamera, Vector3 } from 'three';
import { Engine } from '../src/audio/engine';
import { RECIPES } from '../src/audio/recipes';
import { Areas } from '../src/core/areas';
import { CityStore, GROUND } from '../src/core/city';
import type { AudioApi, Carrier, GameContext, SoundId, SoundSource, WorldQuery } from '../src/core/contracts';
import { EventBus } from '../src/core/events';
import { readOptions } from '../src/core/options';
import { detectQuality } from '../src/core/quality';

export interface Car extends SoundSource {
  id: number;
  kind: string;
  pose: { x: number; y: number; z: number };
  v: number;
  a: number;
}

/** Height and ground class straight from the city files: no renderer needed. */
function makeWorld(city: CityStore, tide: () => number): WorldQuery {
  const { terrain: t, ground: g } = city;
  const rings: { type: number; hole: boolean; from: number; to: number; x0: number; x1: number; z0: number; z1: number }[] = [];
  for (let i = 0; i < g.type.length; i++) {
    const r = { type: g.type[i]!, hole: g.ring[i] === 1, from: g.rings.start[i]!, to: g.rings.start[i + 1]!, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let k = r.from; k < r.to; k++) {
      r.x0 = Math.min(r.x0, g.rings.xs[k]!); r.x1 = Math.max(r.x1, g.rings.xs[k]!);
      r.z0 = Math.min(r.z0, g.rings.zs[k]!); r.z1 = Math.max(r.z1, g.rings.zs[k]!);
    }
    rings.push(r);
  }
  const groundHeight = (x: number, z: number) => {
    const c = Math.round((x - t.x0) / t.step), r = Math.round((z - t.z0) / t.step);
    return c < 0 || r < 0 || c >= t.nx || r >= t.nz ? -10 : t.h[r * t.nx + c]!;
  };
  const inside = (r: (typeof rings)[0], x: number, z: number) => {
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return false;
    let hit = false;
    const { xs, zs } = g.rings;
    for (let i = r.from, j = r.to - 1; i < r.to; j = i++) if (zs[i]! > z !== zs[j]! > z && x < ((xs[j]! - xs[i]!) * (z - zs[i]!)) / (zs[j]! - zs[i]!) + xs[i]!) hit = !hit;
    return hit;
  };
  return {
    ready: true,
    groundHeight,
    isWater: (x, z) => groundHeight(x, z) < tide(),
    surface: (x, z) => ({ y: groundHeight(x, z), kind: 'ground' }),
    collide: () => false,
    boundaryDistance: () => 1000,
    groundType: (x, z) => {
      for (let i = rings.length - 1; i >= 0; i--) if (!rings[i]!.hole && inside(rings[i]!, x, z)) return rings[i]!.type;
      return groundHeight(x, z) < tide() ? GROUND.sea : GROUND.urban;
    },
  };
}

export class Stage {
  readonly ctx: GameContext;
  readonly engine: Engine;
  readonly cars: Car[] = [];
  readonly boats: Car[] = [];
  readonly player: { position: Vector3; velocity: Vector3; yaw: number; mode: string; view: string; airspeed: number; carrier: Carrier | null };
  readonly env: Record<string, unknown> & { hours: number; weekday: number; rain: number; wetness: number; tide: number; wind: Vector3; gust: number; weather: string; daylight: number; sunElevation: number; now: Date; visibilityM: number; clock: { warping: boolean } };
  readonly life: { bustle: number; stats: { people: number; vehicles: number; boats: number } };
  readonly spoken: string[] = [];

  constructor(city: CityStore, quality: 'low' | 'high', seed = 1) {
    const env = (this.env = {
      now: new Date('2026-05-20T11:00:00Z'), hours: 12, weekday: 3, sunElevation: 50, daylight: 1, lamps: 0, weather: 'cloudy', temperatureC: 15, cloudCover: 0.4,
      rain: 0, snow: 0, visibilityM: 20000, wetness: 0, wind: new Vector3(3.5, 0, -4), gust: 9, tide: 0.6, tideRate: 0, moonPhase: 0.5,
      clock: { live: true, warping: false, fastForwardTo() {}, goLive() {} },
    } as never as Stage['env']);
    const player = (this.player = { position: new Vector3(-69, 170.5, 64), velocity: new Vector3(), yaw: 0, mode: 'perched', view: 'third', airspeed: 0, carrier: null });
    const life = (this.life = { bustle: 0, stats: { people: 0, vehicles: 0, boats: 0 } });
    const audio = { muted: false, volume: 0.8, unlock() {}, play: (id: SoundId, at?: Vector3, gain?: number) => this.engine.play(id, at, gain), say: () => null, hushFireworks() {} } as AudioApi;
    this.ctx = {
      camera: new PerspectiveCamera(), city, areas: new Areas(), events: new EventBus(), quality: { ...detectQuality(quality), touch: quality === 'low' }, options: { ...readOptions(''), seed },
      time: 0, paused: false, env, world: makeWorld(city, () => env.tide), player,
      life: Object.assign(life, { wanted: 0, targets: () => [], surfaces: { surfaceAt: () => null }, vehicles: this.cars, boats: this.boats }), audio,
    } as never;
    this.engine = new Engine(this.ctx);
    this.engine.live = () => true;
  }

  /** Puts the gull at a place. yaw in degrees, 0 = north. */
  go(x: number, y: number, z: number, yaw: number): void {
    this.player.position.set(x, y, z);
    this.turn(yaw);
  }

  turn(yaw: number): void {
    this.player.yaw = (yaw * Math.PI) / 180;
    this.ctx.camera.rotation.set(0, -this.player.yaw, 0);
    this.ctx.camera.updateMatrixWorld(true);
  }

  say(group: Parameters<Engine['say']>[0], at: { x: number; y: number; z: number }, voice: number): string | null {
    const text = this.engine.say(group, at, voice, true);
    this.spoken.push(`${this.ctx.time.toFixed(1)} s ${group}: ${text ?? '(silent)'}`);
    return text;
  }

  /** Loads everything, so that an offline render never waits for a sound. */
  async ready(): Promise<void> {
    const { bank, gulls, voices, murmur } = this.engine;
    bank.want(...Object.keys(RECIPES));
    await Promise.all([gulls.pack.load(), ...voices.packs.map((p) => p.load())]);
    for (let i = 0; i < 4; i++) void gulls.pack.clip(i);
    const until = performance.now() + 40000;
    while ((bank.waiting || !murmur.get()) && performance.now() < until) await new Promise((r) => setTimeout(r, 30));
    if (bank.waiting || !murmur.get()) throw new Error('sounds are not ready');
  }

  step(dt: number): void {
    this.ctx.time += dt;
    for (const list of [this.cars, this.boats]) for (const c of list) c.v = Math.max(0, c.v + c.a * dt);
    this.engine.tick(dt);
  }
}

export const STEP = 0.05;

/** Plays a script into memory with the real engine. `each` runs before every step. */
export async function render(city: CityStore, seconds: number, quality: 'low' | 'high', each: (stage: Stage, t: number) => void, seed = 1, solo?: string): Promise<{ channels: Float32Array[]; spoken: string[]; ms: number; tick: number }> {
  const audio = new OfflineAudioContext(2, Math.round(44100 * seconds), 44100);
  const stage = new Stage(city, quality, seed);
  stage.engine.connect(audio);
  stage.engine.fetch();
  stage.engine.mixer!.volume(0.8);
  stage.engine.mixer!.run(true);
  const buses = ['flight', 'beds', 'world', 'voices'] as const;
  // Only one part of the mix, for measurements.
  if (solo) for (const b of buses) if (b !== solo) stage.engine.mixer![b].disconnect();
  await stage.ready();
  let spoken = 0;
  let tick = 0;
  let ticks = 0;
  const step = async (at: number) => {
    each(stage, at);
    const t = performance.now();
    stage.step(STEP);
    tick += performance.now() - t;
    ticks++;
    // A voice clip is decoded in the background; the clock of this render must wait for it.
    if (stage.spoken.length !== spoken) {
      spoken = stage.spoken.length;
      await new Promise((r) => setTimeout(r, 60));
    } else await new Promise((r) => setTimeout(r, 0));
  };
  await step(0);
  for (let n = 1; n * STEP < seconds - 0.01; n++) void audio.suspend(n * STEP).then(() => step(n * STEP)).catch((e: unknown) => console.error(String(e))).then(() => audio.resume());
  const start = performance.now();
  const out = await audio.startRendering();
  return { channels: [out.getChannelData(0), out.getChannelData(1)], spoken: stage.spoken, ms: performance.now() - start, tick: tick / ticks };
}

export async function loadCity(): Promise<CityStore> {
  const city = new CityStore();
  await city.loadBase();
  return city;
}
