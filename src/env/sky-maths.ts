/**
 * Sun and moon positions, tide model and Portsmouth clock.
 * Sun and moon: low-precision formulas from the Astronomical Almanac / J. Meeus, "Astronomical
 * Algorithms" (error below 0.02 degrees for the sun and about 0.5 degrees for the moon).
 */
import { Vector3 } from 'three';

const RAD = Math.PI / 180;
export const LAT = 50.7961;
export const LON = -1.1075;

/** Days since J2000.0. */
const days = (ms: number) => ms / 86_400_000 - 10_957.5;

/** Local hour angle and declination to a world direction (x east, y up, z south). */
function toWorld(rightAscension: number, declination: number, d: number, out: Vector3): Vector3 {
  const sidereal = (280.46061837 + 360.98564736629 * d + LON) * RAD;
  const hourAngle = sidereal - rightAscension;
  const lat = LAT * RAD;
  const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const north = Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  return out.set(east, up, -north).normalize();
}

function sunLongitude(d: number): number {
  const g = (357.529 + 0.98560028 * d) * RAD;
  return (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
}

export function sunDirection(ms: number, out: Vector3): Vector3 {
  const d = days(ms);
  const l = sunLongitude(d);
  const e = (23.439 - 0.00000036 * d) * RAD;
  return toWorld(Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), Math.asin(Math.sin(e) * Math.sin(l)), d, out);
}

/** Writes the moon direction and returns the lit fraction, 0 to 1. */
export function moonDirection(ms: number, out: Vector3): number {
  const d = days(ms);
  const meanLongitude = (218.316 + 13.176396 * d) * RAD;
  const anomaly = (134.963 + 13.064993 * d) * RAD;
  const node = (93.272 + 13.22935 * d) * RAD;
  const l = meanLongitude + 6.289 * RAD * Math.sin(anomaly);
  const b = 5.128 * RAD * Math.sin(node);
  const e = 23.439 * RAD;
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  toWorld(ra, dec, d, out);
  const elongation = Math.acos(Math.cos(b) * Math.cos(l - sunLongitude(d)));
  return (1 - Math.cos(elongation)) / 2;
}

/**
 * Tide at Portsmouth in metres above Ordnance Datum. Harmonic constants were fitted by least squares
 * to 21 days of readings from Environment Agency gauge E71839 (December 2026, residual 0.19 m RMS,
 * mostly weather). Phases are relative to the Unix epoch.
 */
const TIDE_MEAN = 0.336;
const TIDE: readonly [period: number, cos: number, sin: number][] = [
  [12.4206012, -1.269, 0.508], // M2
  [12.0, 0.278, 0.135], // S2
  [12.65834751, 0.232, 0.206], // N2
  [23.93447213, -0.02, 0.121], // K1
  [6.210300601, 0.154, 0.087], // M4
  [4.140200401, 0.142, -0.014], // M6
  [6.103339275, 0.003, -0.09], // MS4
];

export function tideAt(ms: number): number {
  const hours = ms / 3_600_000;
  let level = TIDE_MEAN;
  for (const [period, c, s] of TIDE) {
    const phase = (2 * Math.PI * hours) / period;
    level += c * Math.cos(phase) + s * Math.sin(phase);
  }
  return level;
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', hourCycle: 'h23', weekday: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface LocalTime {
  hours: number;
  weekday: number;
  /** Local time minus UTC, in milliseconds. */
  offset: number;
}

/** Portsmouth local time, with summer time handled by the browser's time zone data. */
export function localTime(ms: number): LocalTime {
  const p: Record<string, string> = {};
  for (const part of clock.formatToParts(ms)) p[part.type] = part.value;
  const [h, m, s] = [Number(p.hour), Number(p.minute), Number(p.second)];
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), h, m, s);
  return { hours: h + m / 60 + s / 3600, weekday: WEEKDAYS.indexOf(p.weekday!), offset: asUtc - Math.floor(ms / 1000) * 1000 };
}

/** Turns "2026-07-01T14:00" in Portsmouth local time into an absolute time. */
export function parseLocal(text: string): number {
  const guess = Date.parse(`${text}:00Z`);
  return guess - localTime(guess - localTime(guess).offset).offset;
}
