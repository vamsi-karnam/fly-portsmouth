/** Live weather (Open-Meteo, CC BY 4.0) and sea level (Environment Agency, OGL v3), read by the browser. */
import type { WeatherKind } from '../core/contracts';

export interface HourWeather {
  /** Start of the hour, ms. */
  t: number;
  code: number;
  temperature: number;
  rain: number;
  snow: number;
  cloud: number;
  visibility: number;
  wind: number;
  windFrom: number;
  gust: number;
}

export interface LiveData {
  fetched: number;
  now: HourWeather | null;
  hours: HourWeather[];
  tide: { t: number; level: number } | null;
}

const WEATHER_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=50.80&longitude=-1.09&timeformat=unixtime&timezone=UTC&wind_speed_unit=ms' +
  '&forecast_days=3&past_days=1' +
  '&current=weather_code,temperature_2m,rain,snowfall,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
  '&hourly=weather_code,temperature_2m,rain,snowfall,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const GAUGE = 'https://environment.data.gov.uk/flood-monitoring/id/measures/E71839-level-tidal_level-Mean-15_min-mAOD/readings';
/** Two forms of the same question. On 31 December 2026 the service began to refuse "_sorted" without a value, so there is one in reserve. */
const TIDE_URLS = [`${GAUGE}?latest`, `${GAUGE}?_sorted=true&_limit=1`];
const CACHE_KEY = 'fp.live.v1';
export const REFRESH_MS = 15 * 60_000;

const finite = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

type Series = Record<string, unknown[]>;

function toHour(t: number, pick: (name: string) => unknown): HourWeather {
  return {
    t,
    code: finite(pick('weather_code'), 2),
    temperature: finite(pick('temperature_2m'), 11),
    rain: finite(pick('rain'), 0),
    snow: finite(pick('snowfall'), 0),
    cloud: finite(pick('cloud_cover'), 50) / 100,
    visibility: finite(pick('visibility'), 20_000),
    wind: finite(pick('wind_speed_10m'), 4),
    windFrom: finite(pick('wind_direction_10m'), 230),
    gust: finite(pick('wind_gusts_10m'), 7),
  };
}

const patience = (): AbortSignal => AbortSignal.timeout(8000);

async function getJson(url: string, signal = patience()): Promise<unknown> {
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

type Reading = { dateTime?: string; value?: number };

/** The newest reading of the gauge, in metres above Ordnance Datum. Both questions share one time limit, because the weather waits for this. */
async function getTide(): Promise<LiveData['tide']> {
  const signal = patience();
  for (const url of TIDE_URLS) {
    const items = await getJson(url, signal).then((body) => (body as { items?: Reading | Reading[] } | null)?.items, () => undefined);
    const item = Array.isArray(items) ? items[0] : items;
    const t = Date.parse(item?.dateTime ?? '');
    if (Number.isFinite(t) && typeof item?.value === 'number' && Math.abs(item.value) < 5) return { t, level: item.value };
  }
  return null;
}

export function readCache(): LiveData | null {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as LiveData | null;
    return data && Date.now() - data.fetched < 12 * 3_600_000 && Array.isArray(data.hours) ? data : null;
  } catch {
    return null;
  }
}

/** Never throws. Parts that fail stay as they were in the previous data. */
export async function fetchLive(previous: LiveData | null): Promise<LiveData> {
  const [weather, tide] = await Promise.allSettled([getJson(WEATHER_URL), getTide()]);
  const data: LiveData = previous ? { ...previous } : { fetched: 0, now: null, hours: [], tide: null };
  if (weather.status === 'fulfilled') {
    const body = weather.value as { current?: Record<string, unknown>; hourly?: Series } | null;
    if (body?.current) data.now = toHour(finite(body.current.time, Date.now() / 1000) * 1000, (name) => body.current![name]);
    const times = body?.hourly?.time;
    if (Array.isArray(times)) data.hours = times.map((t, i) => toHour(finite(t, 0) * 1000, (name) => body!.hourly![name]?.[i]));
    data.fetched = Date.now();
  }
  if (tide.status === 'fulfilled' && tide.value) data.tide = tide.value;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // Private browsing can refuse storage. The game continues without the cache.
  }
  return data;
}

/** World Meteorological Organization weather codes (WMO 4677 subset used by Open-Meteo). */
export function kindFromCode(code: number, cloud: number): WeatherKind {
  if (code >= 95) return 'thunder';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code === 45 || code === 48) return 'fog';
  if (code === 3 || cloud > 0.85) return 'overcast';
  return code === 2 || cloud > 0.35 ? 'cloudy' : 'clear';
}
