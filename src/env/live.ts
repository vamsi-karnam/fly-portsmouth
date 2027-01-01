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

export interface PlaceWeather {
  now: HourWeather | null;
  hours: HourWeather[];
}

/** The weather of Portsmouth, and what came with it. */
export interface LiveData extends PlaceWeather {
  fetched: number;
  /** The places of Hayling Island in the order of PLACES, from the second on. Not there in an answer stored before the island came. */
  hayling?: (PlaceWeather | null)[];
  tide: { t: number; level: number } | null;
}

/** Where the weather is asked for. x and z are the same points in the frame of the game. The forecast has squares of about 2 km, and each point has its own. */
export const PLACES = [
  { name: 'Portsmouth', lat: '50.80', lon: '-1.09', x: 1225, z: -444 },
  { name: 'Hayling Island, south shore', lat: '50.785', lon: '-0.985', x: 8648, z: 1127 },
  { name: 'Langstone', lat: '50.835', lon: '-0.980', x: 8923, z: -4438 },
  { name: 'Sandy Point', lat: '50.787', lon: '-0.936', x: 12098, z: 856 },
] as const;

const WEATHER_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${PLACES.map((p) => p.lat).join()}&longitude=${PLACES.map((p) => p.lon).join()}` +
  '&timeformat=unixtime&timezone=UTC&wind_speed_unit=ms' +
  '&forecast_days=3&past_days=1' +
  '&current=weather_code,temperature_2m,rain,snowfall,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
  '&hourly=weather_code,temperature_2m,rain,snowfall,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const GAUGE = 'https://environment.data.gov.uk/flood-monitoring/id/measures/E71839-level-tidal_level-Mean-15_min-mAOD/readings';
/** Two forms of the same question. On 31 December 2026 the service began to refuse "_sorted" without a value, so there is one in reserve. */
const TIDE_URLS = [`${GAUGE}?latest`, `${GAUGE}?_sorted=true&_limit=1`];
const CACHE_KEY = 'fp.live.v2';
/** Portsmouth alone, from before Hayling Island. It still counts until the first new answer. */
const OLD_KEY = 'fp.live.v1';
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

function readStored(key: string): LiveData | null {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as LiveData | null;
    if (!data || !(Date.now() - data.fetched < 12 * 3_600_000) || !Array.isArray(data.hours)) return null;
    if (!Array.isArray(data.hayling) || !data.hayling.every((p) => p === null || Array.isArray(p?.hours))) delete data.hayling;
    return data;
  } catch {
    return null;
  }
}

export const readCache = (): LiveData | null => readStored(CACHE_KEY) ?? readStored(OLD_KEY);

type Answer = { current?: Record<string, unknown>; hourly?: Series } | null | undefined;

/** The answer for several places is a list in the order of the question, and for one place it is that place. Parts that are not there stay as they were. */
function takeWeather(data: LiveData, body: unknown): void {
  const answers = (Array.isArray(body) ? body : [body]) as Answer[];
  /** One value of a place. Where it has a gap, the first place with a value helps out, Portsmouth before the others. */
  const pick = (own: Answer, read: (answer: Answer) => unknown): unknown =>
    [own, ...answers].map(read).find((value) => typeof value === 'number' && Number.isFinite(value));
  const place = (answer: Answer, before: PlaceWeather | null): PlaceWeather | null => {
    const current = answer?.current, times = answer?.hourly?.time;
    if (!current && !Array.isArray(times)) return before;
    return {
      now: current ? toHour(finite(current.time, Date.now() / 1000) * 1000, (name) => pick(answer, (a) => a?.current?.[name])) : before?.now ?? null,
      hours: Array.isArray(times) ? times.map((t, i) => toHour(finite(t, 0) * 1000, (name) => pick(answer, (a) => a?.hourly?.[name]?.[i]))) : before?.hours ?? [],
    };
  };
  const before = data.hayling;
  Object.assign(data, place(answers[0], data));
  data.hayling = PLACES.slice(1).map((_, i) => place(answers[i + 1], before?.[i] ?? null));
}

/** Never throws. Parts that fail stay as they were in the previous data. */
export async function fetchLive(previous: LiveData | null): Promise<LiveData> {
  const [weather, tide] = await Promise.allSettled([getJson(WEATHER_URL), getTide()]);
  const data: LiveData = previous ? { ...previous } : { fetched: 0, now: null, hours: [], tide: null };
  if (weather.status === 'fulfilled') {
    takeWeather(data, weather.value);
    data.fetched = Date.now();
  }
  if (tide.status === 'fulfilled' && tide.value) data.tide = tide.value;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    localStorage.removeItem(OLD_KEY);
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
