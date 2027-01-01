/** Public holidays in England: some boats, buses and trains run as on a Sunday then. Dates are counted in UTC, as the clock of the game does. */

/** Easter Sunday of a year, as the milliseconds of Date. The rule of Meeus, Jones and Butcher. */
export function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** https://www.gov.uk/bank-holidays: also the free weekday for a holiday at the weekend. Extra days, as for a coronation, are not known here. */
export function isBankHoliday(date: Date): boolean {
  const [y, m, d, w] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCDay()];
  if (m === 1) return d === 1 || (w === 1 && d <= 3);
  // Christmas Day and Boxing Day. On a weekend the next free weekdays follow.
  if (m === 12) return d === 25 || d === 26 || (d === 27 && (w === 1 || w === 2)) || (d === 28 && (w === 1 || w === 2));
  // First and last Monday in May; last Monday in August.
  if (w === 1 && ((m === 5 && (d <= 7 || d >= 25)) || (m === 8 && d >= 25))) return true;
  const e = easter(y), day = Date.UTC(y, m - 1, d);
  return day === e - 2 * 864e5 || day === e + 864e5;
}
