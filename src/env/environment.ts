import { Vector3 } from 'three';
import type { ClockApi, EnvironmentState, GameContext, GameSystem, WeatherKind } from '../core/contracts';
import type { GameOptions } from '../core/options';
import { averageWeather } from './climate';
import { blendWeather, emptyMix, haylingShare, hourAt, wordFor } from './field';
import { fetchLive, kindFromCode, PLACES, readCache, REFRESH_MS, type HourWeather, type LiveData } from './live';
import { localTime, moonDirection, parseLocal, sunDirection, tideAt } from './sky-maths';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WARP_SECONDS = 6;
/** No flight goes this far in one frame, metres: the gull was moved. */
const JUMP = 100;
/** After a jump into other weather the sky changes as fast as in a run of the clock, for this many seconds. */
const HURRY = 3;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Whole days from the date of one moment to the date of another, on the calendar of Portsmouth. */
const daysBetween = (from: number, to: number): number => dayNumber(to) - dayNumber(from);
const dayNumber = (ms: number): number => Math.floor((ms + localTime(ms).offset) / DAY);

/** Base values for the weather that a test option forces. */
const TYPICAL: HourWeather = {
  t: 0, code: 2, temperature: 12, rain: 0, snow: 0, cloud: 0.45, visibility: 22_000, wind: 5, windFrom: 235, gust: 8,
};

/** An event again: with the temperature and the wind of the month, but dry and with a wide view. */
const EVENING = { code: 1, cloud: 0.25, rain: 0, snow: 0, visibility: 26_000 };

const OVERRIDES: Record<WeatherKind, Partial<HourWeather>> = {
  clear: { code: 0, cloud: 0.08, visibility: 40_000 },
  cloudy: { code: 2, cloud: 0.5 },
  overcast: { code: 3, cloud: 1, visibility: 16_000 },
  fog: { code: 45, cloud: 1, visibility: 350, wind: 1, gust: 2 },
  drizzle: { code: 53, cloud: 1, rain: 0.6, visibility: 8000 },
  rain: { code: 63, cloud: 1, rain: 4, visibility: 5000, wind: 8, gust: 14 },
  snow: { code: 73, cloud: 1, snow: 1, visibility: 2500, temperature: 0 },
  thunder: { code: 95, cloud: 1, rain: 9, visibility: 4000, wind: 10, gust: 18 },
};

export class Environment implements GameSystem, EnvironmentState {
  readonly name = 'environment';

  now = new Date();
  hours = 12;
  weekday = 0;
  readonly sunDir = new Vector3(0, 1, 0);
  sunElevation = 45;
  readonly moonDir = new Vector3(0, -1, 0);
  moonPhase = 0.5;
  daylight = 1;
  lamps = 0;
  weather: WeatherKind = 'cloudy';
  temperatureC = 12;
  cloudCover = 0.4;
  rain = 0;
  snow = 0;
  visibilityM = 20_000;
  wetness = 0;
  readonly wind = new Vector3();
  gust = 6;
  tide = 0;
  tideRate = 0;
  source: EnvironmentState['source'] = { weather: 'typical', tide: 'typical' };
  readonly clock: ClockApi;

  private live: LiveData | null = readCache();
  private lastFetch = -Infinity;
  /** Game time minus real time, ms. */
  private shift = 0;
  /** The same without a choice of the player: 0, or the way to the day of a test. */
  private today = 0;
  private warp: { from: number; to: number; t: number; live: boolean } | null = null;
  /** An event of another day: the game time there, and the shift that comes back afterwards. */
  private away: { ms: number; back: number } | null = null;
  private readonly frozen: number | null;
  private started = false;
  private readonly forced: HourWeather | null;
  /** Where the gull is. Before its first step it is in Portsmouth. */
  private x: number = PLACES[0].x;
  private z: number = PLACES[0].z;
  /** Seconds of quick change that are left after a jump. */
  private hurry = 0;
  /** The next word for the weather does not depend on the last one. */
  private fresh = true;
  /** The weather of this moment at each of the PLACES, and its blend. Used again in each frame. */
  private readonly spots: (HourWeather | null)[] = PLACES.map(() => null);
  private readonly mix = emptyMix();

  constructor(private readonly options: GameOptions) {
    this.frozen = options.time ? parseLocal(options.time) : null;
    if (this.frozen !== null) this.shift = this.today = this.frozen - Date.now();
    this.forced = options.weather ? { ...TYPICAL, ...OVERRIDES[options.weather] } : null;
    if (this.live) this.source.weather = 'cached';
    const self = this;
    this.clock = {
      get live() {
        return self.warp ? self.warp.live : !self.away && Math.abs(self.shift) < 1000;
      },
      get warping() {
        return self.warp !== null;
      },
      get visiting() {
        return self.away !== null;
      },
      visit(ms: number) {
        if (self.warp) self.run(Infinity);
        self.away = { ms, back: self.away?.back ?? self.shift };
        self.shift = ms - Date.now();
        self.apply(0);
      },
      leave() {
        if (!self.away) return;
        self.shift = self.away.back;
        self.away = null;
        self.apply(0);
      },
      fastForwardTo(hours: number) {
        self.away = null;
        const current = localTime(Date.now() + self.shift).hours;
        const ahead = (((hours - current) % 24) + 24) % 24;
        self.warp = { from: self.shift, to: self.shift + ahead * HOUR, t: 0, live: false };
      },
      goLive() {
        self.away = null;
        // Go forward to the real clock time when that is possible, so the sun always moves the natural way.
        const behind = ((-self.shift % DAY) + DAY) % DAY;
        self.warp = { from: self.shift, to: self.shift + behind, t: 0, live: true };
      },
    };
  }

  init(): void {
    this.refresh();
    this.apply(0);
  }

  update(dt: number, ctx: GameContext): void {
    this.follow(ctx);
    if (this.warp) this.run(dt);
    else if (this.away) this.shift = (this.away.ms += dt * 1000) - Date.now();
    if (performance.now() - this.lastFetch > REFRESH_MS) this.refresh();
    this.apply(dt);
    this.hurry = Math.max(0, this.hurry - dt);
  }

  /** The weather belongs to the place of the gull. */
  private follow(ctx: GameContext): void {
    const at = ctx.player?.position;
    if (!at || !Number.isFinite(at.x + at.z)) return;
    const dx = at.x - this.x, dz = at.z - this.z;
    if (this.live?.hayling && dx * dx + dz * dz > JUMP * JUMP && (haylingShare(at.x) > 0 || haylingShare(this.x) > 0)) {
      this.hurry = HURRY;
      this.fresh = true;
    }
    this.x = at.x;
    this.z = at.z;
  }

  private run(dt: number): void {
    const warp = this.warp!;
    warp.t += dt / WARP_SECONDS;
    if (warp.t >= 0.5) {
      // The run always goes forward, and the date stays today: the extra day falls away in the fastest moment, when nobody
      // sees the step. Else each earlier hour would lead one day further, out of the season and away from the forecast.
      const extra = warp.live ? warp.to : daysBetween(Date.now() + this.today, Date.now() + warp.to) * DAY;
      warp.from -= extra;
      warp.to -= extra;
    }
    this.shift = warp.from + (warp.to - warp.from) * smooth(0, 1, warp.t);
    if (warp.t >= 1) this.warp = null;
  }

  private refresh(): void {
    this.lastFetch = performance.now();
    if (this.forced && this.options.tide !== null) return;
    void fetchLive(this.live).then((data) => {
      this.live = data;
      if ((data.now || data.hayling?.some((p) => p?.now)) && Date.now() - data.fetched < REFRESH_MS * 2) this.source.weather = 'live';
      if (data.tide && Date.now() - data.tide.t < 3 * HOUR) this.source.tide = 'live';
    });
  }

  /** Weather at a game time and at the place of the gull: the live value now, or the forecast hour when the clock is shifted. */
  private weatherAt(ms: number): HourWeather {
    if (this.forced) return this.forced;
    if (this.away) return { ...averageWeather(ms), ...EVENING };
    const live = this.live;
    if (!live) return averageWeather(ms);
    const { spots } = this;
    for (let i = 0; i < spots.length; i++) spots[i] = hourAt(i ? live.hayling?.[i - 1] : live, ms);
    return blendWeather(spots, this.x, this.z, this.mix) ?? averageWeather(ms);
  }

  private apply(dt: number): void {
    // With a fixed test time the clock still runs, but only during unpaused play.
    if (this.frozen !== null && !this.warp && dt >= 0 && !this.started) this.shift = this.today = this.frozen - Date.now();
    this.started = true;
    const ms = Date.now() + this.shift;
    this.now.setTime(ms);
    const local = localTime(ms);
    this.hours = local.hours;
    this.weekday = local.weekday;
    sunDirection(ms, this.sunDir);
    this.moonPhase = moonDirection(ms, this.moonDir);
    this.sunElevation = (Math.asin(this.sunDir.y) * 180) / Math.PI;

    const w = this.weatherAt(ms);
    const first = dt === 0;
    const ease = (from: number, to: number, seconds: number) => (first ? to : from + (to - from) * Math.min(1, dt / (this.warp || this.hurry > 0 ? 0.6 : seconds)));
    this.weather = w === this.mix ? wordFor(this.mix, this.fresh ? null : this.weather) : kindFromCode(w.code, w.cloud);
    this.fresh = false;
    this.temperatureC = ease(this.temperatureC, w.temperature, 20);
    this.cloudCover = ease(this.cloudCover, w.cloud, 20);
    this.rain = ease(this.rain, w.rain, 12);
    this.snow = ease(this.snow, w.snow, 12);
    this.visibilityM = ease(this.visibilityM, w.visibility, 20);
    this.gust = ease(this.gust, w.gust, 15);
    this.wetness = ease(this.wetness, clamp01(w.rain * 0.8 + (w.snow > 0 ? 0.3 : 0)), w.rain > 0 ? 30 : 180);
    if (this.options.wind) this.wind.set(this.options.wind[0], 0, this.options.wind[1]);
    else {
      // "windFrom" is the compass direction the wind comes from, so the air moves the opposite way.
      const angle = (w.windFrom * Math.PI) / 180;
      this.wind.set(ease(this.wind.x, -Math.sin(angle) * w.wind, 15), 0, ease(this.wind.z, Math.cos(angle) * w.wind, 15));
    }

    // Civil twilight ends at -6 degrees, nautical at -12.
    this.daylight = smooth(-9, 6, this.sunElevation);
    this.lamps = 1 - smooth(-3.5, 2.5, this.sunElevation + (0.5 - this.cloudCover) * 2);

    if (this.options.tide !== null) {
      this.tide = this.options.tide;
      this.tideRate = 0;
      this.source.tide = 'override';
    } else {
      const reading = this.live?.tide;
      // The gauge also shows the weather surge. Keep it near the reading time and fade it over a day.
      const surge = reading ? (reading.level - tideAt(reading.t)) * Math.exp(-Math.abs(ms - reading.t) / DAY) : 0;
      this.tide = tideAt(ms) + surge;
      this.tideRate = (tideAt(ms + 600_000) - tideAt(ms - 600_000)) * 3;
    }
    if (this.forced) this.source.weather = 'override';
  }
}
