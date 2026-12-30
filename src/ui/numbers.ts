/** Numbers and their texts. No browser needed, so workers and tests can use this too. */

export const pad = (n: number): string => String(n).padStart(2, '0');

/** 13.5 to "13:30". Rounds down to the minute, like a clock. */
export function clockText(hours: number): string {
  const minutes = Math.floor((((hours % 24) + 24) % 24) * 60 + 1e-6);
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** In steps of 10 m, and never "0 m": a snack can lie right below the gull. */
export function distanceText(metres: number): string {
  return metres < 995 ? `${Math.max(1, Math.round(metres / 10)) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** A phone and not a tablet or a computer with a touch screen: a finger is the main pointer, and the short side is small. */
export const isPhone = (coarse: boolean, touchPoints: number, width: number, height: number): boolean =>
  coarse && touchPoints > 0 && Math.min(width, height) < 500;

export const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

const DAY_IN_PORTSMOUTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * The date for postcards and photos, "2026-12-30": the day of the visit in Portsmouth, also when the player has moved the
 * clock of the game past midnight. The test option "time" brings its own date.
 */
export function visitDate(testTime: string | null, now: number = Date.now()): string {
  if (testTime) return testTime.slice(0, 10);
  const part = Object.fromEntries(DAY_IN_PORTSMOUTH.formatToParts(now).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
}
