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

function numbers(text: string | null, count: number): number[] | null {
  if (!text) return null;
  const values = text.split(',').map(Number);
  return values.length === count && values.every(Number.isFinite) ? values : null;
}

export function readOptions(search: string): GameOptions {
  const q = new URLSearchParams(search);
  const num = (key: string) => (q.has(key) && Number.isFinite(Number(q.get(key))) ? Number(q.get(key)) : null);
  const pick = <T extends string>(key: string, allowed: readonly T[]) => {
    const value = q.get(key) as T | null;
    return value && allowed.includes(value) ? value : null;
  };
  return {
    debug: q.get('debug') === '1',
    autostart: q.get('autostart') === '1',
    at: numbers(q.get('at'), 3) as [number, number, number] | null,
    yaw: num('yaw'),
    view: pick('view', ['first', 'third'] as const),
    time: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(q.get('time') ?? '') ? q.get('time') : null,
    weather: pick('weather', ['clear', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'snow', 'thunder'] as const),
    wind: numbers(q.get('wind'), 2) as [number, number] | null,
    tide: num('tide'),
    quality: pick('quality', ['low', 'medium', 'high'] as const),
    seed: num('seed') ?? 1,
    empty: q.get('empty') === '1',
  };
}
