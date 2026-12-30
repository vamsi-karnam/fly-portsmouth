/** Sunrise, sunset and twilight for the day of a moment, in local clock hours. Uses the sun position of src/env. */
import { Vector3 } from 'three';
import { localTime, sunDirection } from '../env/sky-maths';

const HOUR = 3_600_000;
/** The sun rises when its upper edge appears: the centre is then 0.833 degrees below the horizon, with refraction. */
const HORIZON = -0.833;
const v = new Vector3();
const height = (ms: number) => (Math.asin(sunDirection(ms, v).y) * 180) / Math.PI;

export interface SunTimes {
  sunrise: number;
  sunset: number;
  /** Highest point of the sun. */
  noon: number;
  /** Start and end of civil twilight. */
  dawn: number;
  dusk: number;
}

export function sunTimes(ms: number): SunTimes {
  const midnight = ms - localTime(ms).hours * HOUR;
  const hours = (t: number) => localTime(t).hours;
  let noon = midnight;
  for (let t = midnight; t < midnight + 24 * HOUR; t += HOUR / 12) if (height(t) > height(noon)) noon = t;
  // The sun passes any height only once between the night and noon, so halving the interval always finds it.
  const cross = (low: number, high: number, level: number) => {
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (height(middle) < level) low = middle;
      else high = middle;
    }
    return hours(high);
  };
  return {
    noon: hours(noon),
    sunrise: cross(noon - 12 * HOUR, noon, HORIZON), sunset: cross(noon + 12 * HOUR, noon, HORIZON),
    dawn: cross(noon - 12 * HOUR, noon, -6), dusk: cross(noon + 12 * HOUR, noon, -6),
  };
}
