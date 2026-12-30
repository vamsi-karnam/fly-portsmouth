import type { QualityLevel } from './quality';
import type { WeatherKind } from './contracts';

/**
 * Test and debug options from the address bar. They make a scene repeatable:
 *   ?at=x,y,z&yaw=deg&view=first&time=2026-07-01T14:00&weather=rain&tide=1.2&quality=low&seed=7&debug=1&autostart=1
 * "time" is Portsmouth local time.
 */
export interface GameOptions {
  debug: boolean;
  autostart: boolean;
  at: [number, number, number] | null;
  yaw: number | null;
  view: 'first' | 'third' | null;
  time: string | null;
  weather: WeatherKind | null;
  wind: [number, number] | null;
  tide: number | null;
  quality: QualityLevel | null;
  seed: number;
  /** Turns off people and vehicles (for still pictures). */
  empty: boolean;
}

/** Numbers from the address bar, kept inside the limits, so that a bad link cannot break the picture. */
function numbers(text: string | null, limits: readonly (readonly [number, number])[]): number[] | null {
  if (!text) return null;
  const values = text.split(',').map(Number);
  return values.length === limits.length && values.every(Number.isFinite) ? values.map((v, i) => Math.min(limits[i]![1], Math.max(limits[i]![0], v))) : null;
}

export function readOptions(search: string): GameOptions {
  const q = new URLSearchParams(search);
  const num = (key: string, low: number, high: number) => numbers(q.get(key), [[low, high]])?.[0] ?? null;
  const time = q.get('time') ?? '';
  const pick = <T extends string>(key: string, allowed: readonly T[]) => {
    const value = q.get(key) as T | null;
    return value && allowed.includes(value) ? value : null;
  };
  return {
    debug: q.get('debug') === '1',
    autostart: q.get('autostart') === '1',
    at: numbers(q.get('at'), [[-20_000, 20_000], [-10, 2000], [-20_000, 20_000]]) as [number, number, number] | null,
    yaw: num('yaw', -720, 720),
    view: pick('view', ['first', 'third'] as const),
    time: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) && Number.isFinite(Date.parse(time)) ? time : null,
    weather: pick('weather', ['clear', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'thunder'] as const),
    wind: numbers(q.get('wind'), [[-40, 40], [-360, 360]]) as [number, number] | null,
    tide: num('tide', -4, 4),
    quality: pick('quality', ['low', 'medium', 'high'] as const),
    seed: num('seed', -1e9, 1e9) ?? 1,
    empty: q.get('empty') === '1',
  };
}
