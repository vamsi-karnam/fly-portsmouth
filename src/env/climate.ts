/**
 * Average Portsmouth weather, used when the live feed is not available.
 *
 * Monthly values are ten-year means (2016 to 2025) computed from the Open-Meteo historical weather
 * archive (ERA5 reanalysis, Copernicus Climate Change Service, CC BY 4.0). Within a month the weather changes in blocks of
 * three hours. The blocks come from a seed made of the date, so every player sees the same day.
 */
import { hash2 } from '../core/rng';
import type { HourWeather } from './live';

const HOUR = 3_600_000;
const BLOCK = 3 * HOUR;

/** temperature, daily swing, share of clear hours, share of overcast hours, share of wet hours, wind, gust, wind from */
const MONTHS: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
  [5.8, 2.7, 0.27, 0.56, 0.132, 5.0, 9.3, 252],
  [6.7, 3.1, 0.26, 0.57, 0.131, 5.6, 10.5, 238],
  [7.7, 4.3, 0.27, 0.54, 0.128, 5.1, 9.8, 233],
  [9.6, 5.9, 0.35, 0.43, 0.096, 4.4, 8.5, 90],
  [13.1, 6.2, 0.32, 0.43, 0.091, 4.1, 8.2, 269],
  [16.2, 6.0, 0.34, 0.44, 0.11, 4.2, 8.4, 239],
  [18.1, 5.6, 0.34, 0.4, 0.104, 4.2, 8.5, 244],
  [17.9, 5.5, 0.35, 0.4, 0.101, 4.3, 8.5, 247],
  [15.9, 4.9, 0.33, 0.45, 0.113, 4.4, 8.5, 247],
  [13.0, 3.4, 0.24, 0.54, 0.145, 4.8, 9.2, 236],
  [9.2, 2.5, 0.26, 0.55, 0.144, 5.0, 9.4, 247],
  [7.6, 2.0, 0.22, 0.63, 0.155, 5.3, 9.8, 239],
];

/** Weather for one three-hour block. */
function blockWeather(index: number): HourWeather {
  const t = index * BLOCK;
  const date = new Date(t);
  const [temperature, swing, clear, overcast, wet, wind, gust, windFrom] = MONTHS[date.getUTCMonth()]!;
  const r = (salt: number) => hash2(index, salt);
  const hour = date.getUTCHours() + 1.5;
  const warm = Math.cos(((hour - 15) / 24) * 2 * Math.PI) * (swing / 2);
  const strength = 0.6 + r(4) * 0.8;
  const base = {
    t, temperature: temperature + warm + (r(5) - 0.5) * 3, snow: 0, visibility: 14_000 + r(6) * 16_000,
    wind: wind * strength, windFrom: (windFrom + (r(7) - 0.5) * 90 + 360) % 360, gust: gust * strength,
  };
  const pick = r(1);
  if (pick < wet) {
    const heavy = r(2) > 0.7;
    return { ...base, code: heavy ? 63 : 53, rain: heavy ? 2.5 : 0.5, cloud: 0.98, visibility: heavy ? 6000 : 9000 };
  }
  // The wet blocks come out of the overcast share, because rain needs cloud.
  if (pick < Math.max(wet, overcast)) return { ...base, code: 3, rain: 0, cloud: 0.92 };
  if (pick < 1 - clear) return { ...base, code: 2, rain: 0, cloud: 0.55 };
  return { ...base, code: r(3) > 0.5 ? 0 : 1, rain: 0, cloud: 0.15 };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Averaged weather at a time, with smooth changes between the blocks. */
export function averageWeather(ms: number): HourWeather {
  const position = ms / BLOCK - 0.5;
  const index = Math.floor(position);
  const a = blockWeather(index);
  const b = blockWeather(index + 1);
  const f = position - index;
  // Hold each block, then change over the last third.
  const k = f < 0.66 ? 0 : ((f - 0.66) / 0.34) ** 2 * (3 - (2 * (f - 0.66)) / 0.34);
  const turn = ((b.windFrom - a.windFrom + 540) % 360) - 180;
  return {
    t: ms, code: k < 0.5 ? a.code : b.code,
    temperature: mix(a.temperature, b.temperature, f), rain: mix(a.rain, b.rain, k), snow: 0,
    cloud: mix(a.cloud, b.cloud, k), visibility: mix(a.visibility, b.visibility, k),
    wind: mix(a.wind, b.wind, k), windFrom: (a.windFrom + turn * k + 360) % 360, gust: mix(a.gust, b.gust, k),
  };
}
