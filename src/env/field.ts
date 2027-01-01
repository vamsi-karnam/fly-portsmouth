/**
 * One weather for the whole map, which changes with the place. Portsmouth counts alone in the city. From Eastney to the
 * east the three places on Hayling Island take over, little by little and never in a step.
 *
 * The amounts blend. The word for the weather cannot, so it follows from the blend: half a thunderstorm is rain.
 */
import type { WeatherKind } from '../core/contracts';
import { kindFromCode, PLACES, type HourWeather, type PlaceWeather } from './live';

const HOUR = 3_600_000;

/** Portsmouth counts alone up to this x, near Eastney, and not at all from the next one on, at the south shore of Hayling. */
const WEST = 4300, EAST = 8600;
/** Makes the blend round at each place of the island, metres. Without it the weather there would have a peak. */
const ROUND = 1000;

/** Share of Hayling Island in the weather, 0 to 1. */
export function haylingShare(x: number): number {
  const t = Math.min(1, Math.max(0, (x - WEST) / (EAST - WEST)));
  return t * t * (3 - 2 * t);
}

/** A blend, with what the word for it needs. The shares are 0 to 1. */
export interface Mix extends HourWeather {
  thunder: number;
  fog: number;
  snowy: number;
  /** All places where something falls. */
  wet: number;
  /** From a clear sky to rain, as in WORDS. */
  level: number;
  /** What falls out of the places with rain or snow, and the part from those with more than drizzle. */
  falling: number;
  heavy: number;
}

export const emptyMix = (): Mix => ({
  t: 0, code: 0, temperature: 0, rain: 0, snow: 0, cloud: 0, visibility: 0, wind: 0, windFrom: 0, gust: 0,
  thunder: 0, fog: 0, snowy: 0, wet: 0, level: 0, falling: 0, heavy: 0,
});

const WORDS = ['clear', 'cloudy', 'overcast', 'drizzle', 'rain'] as const;
const LEVEL: Record<WeatherKind, number> = { clear: 0, cloudy: 1, overcast: 2, fog: 2, drizzle: 3, rain: 4, snow: 4, thunder: 4 };

/** The weather of a place at a time: the value of now, or an hour of the forecast. */
export function hourAt(place: PlaceWeather | null | undefined, ms: number): HourWeather | null {
  if (!place) return null;
  const { now, hours } = place;
  if (now && Math.abs(ms - now.t) < 1.5 * HOUR) return now;
  const index = hours.length ? Math.round((ms - hours[0]!.t) / HOUR) : -1;
  return hours[index] ?? null;
}

const weights = new Float64Array(PLACES.length);

/**
 * The weather at a point. `spots` has one entry for each of PLACES, and null where nothing is known: then the others take
 * over. Returns the entry of Portsmouth itself where only that counts, else `out`, and null when nothing is known at all.
 */
export function blendWeather(spots: readonly (HourWeather | null)[], x: number, z: number, out: Mix): HourWeather | null {
  const home = spots[0] ?? null;
  let island = 0;
  for (let i = 1; i < weights.length; i++) {
    const dx = x - PLACES[i]!.x, dz = z - PLACES[i]!.z;
    island += weights[i] = spots[i] ? 1 / (dx * dx + dz * dz + ROUND * ROUND) : 0;
  }
  const share = island === 0 ? 0 : home ? haylingShare(x) : 1;
  if (share === 0) return home;
  weights[0] = 1 - share;
  for (let i = 1; i < weights.length; i++) weights[i] = (weights[i]! / island) * share;

  let temperature = 0, rain = 0, snow = 0, cloud = 0, sight = 0, east = 0, north = 0, gust = 0;
  let thunder = 0, fog = 0, snowy = 0, wet = 0, level = 0, falling = 0, heavy = 0, most = 0;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]!, s = spots[i];
    if (!s || w === 0) continue;
    temperature += w * s.temperature;
    rain += w * s.rain;
    snow += w * s.snow;
    cloud += w * s.cloud;
    // In equal steps of "twice as far". With plain metres a fog would be gone after the first few hundred metres of the way.
    sight += w * Math.log(Math.max(20, s.visibility));
    // Where the wind comes from, as a vector: 350 and 10 degrees make north and not south.
    east += w * s.wind * Math.sin((s.windFrom * Math.PI) / 180);
    north += w * s.wind * Math.cos((s.windFrom * Math.PI) / 180);
    gust += w * s.gust;

    const kind = kindFromCode(s.code, s.cloud);
    level += w * LEVEL[kind];
    if (kind === 'fog') fog += w;
    if (LEVEL[kind] > 2) {
      wet += w;
      falling += w * (s.rain + s.snow);
      if (kind !== 'drizzle') heavy += w * (s.rain + s.snow);
      if (kind === 'snow') snowy += w;
      if (kind === 'thunder') thunder += w;
    }
    if (w > most) {
      most = w;
      out.t = s.t;
      out.code = s.code;
    }
  }
  out.temperature = temperature;
  out.rain = rain;
  out.snow = snow;
  out.cloud = cloud;
  out.visibility = Math.exp(sight);
  // Math.hypot would leave a small object behind in each frame.
  out.wind = Math.sqrt(east * east + north * north);
  out.windFrom = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  out.gust = gust;
  out.thunder = thunder;
  out.fog = fog;
  out.snowy = snowy;
  out.wet = wet;
  out.level = level;
  out.falling = falling;
  out.heavy = heavy;
  return out;
}

/**
 * The word for a blend. At a place itself it is the word of that place. `before` is the word until now: it stays until the
 * weather is clearly different, so it does not flicker where two kinds of weather meet.
 */
export function wordFor(mix: Mix, before: WeatherKind | null): WeatherKind {
  if (mix.thunder > (before === 'thunder' ? 0.45 : 0.55)) return 'thunder';
  // Fog needs most of the share, because the view opens early on the way out of it.
  if (mix.fog > (before === 'fog' ? 0.65 : 0.75)) return 'fog';
  const last = before ? LEVEL[before] : 9;
  let level = Math.abs(mix.level - last) < 0.6 ? last : Math.round(mix.level);
  // Where drops fall on the gull, the word must not be "some cloud".
  if (mix.falling > (last > 2 && before ? 0.05 : 0.2)) level = Math.max(level, 3);
  if (mix.heavy > (last > 3 && before ? 0.6 : 1)) level = 4;
  if (level > 2 && mix.snowy > (before === 'snow' ? 0.45 : 0.55) * mix.wet) return 'snow';
  return WORDS[level]!;
}
