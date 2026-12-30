/**
 * Vehicles are solid for the bird. This part looks at the traffic around the bird and finds the vehicle that would hit
 * it next. It knows nothing about the landing on roofs: a bird that is higher than the roof is never in the way.
 */
import type { Vector3 } from 'three';
import type { SoundSource } from '../core/contracts';
import { clamp } from './gull/shape';

/** Room that the bird needs around it, metres: to the side of its way, and above the roof. */
const SIDE = 0.4;
export const OVER = 0.6;
/** Vehicles further away than this are never a danger, metres. The longest lorry fits in. */
const NEAR = 34;

export interface Threat {
  /** Seconds until the contact, 0 when the bird is inside the shape of the vehicle. */
  time: number;
  /** Height of the roof. */
  top: number;
  /** Heading of the vehicle, and the side of it with the shortest way out: 1 right, -1 left. */
  yaw: number;
  side: 1 | -1;
  source: SoundSource;
}

/** A boat gives no height. The bird only has to clear the hull. */
const HULL = 3;

/** A standing bird waits until the vehicle is very close, a little longer for a low car than for a bus. */
export const patience = (height: number): number => clamp(0.45 + height * 0.12, 0.6, 0.95);

const found: Threat = { time: 0, top: 0, yaw: 0, side: 1, source: null! };

/**
 * The next contact within "seconds", or null. "p" is the middle of the bird, "v" its velocity, "feet" the distance from
 * the middle to the lowest point. The result object is shared: read it at once.
 */
export function threat(list: readonly SoundSource[] | undefined, p: Vector3, v: Vector3, feet: number, seconds: number | typeof patience): Threat | null {
  let best = Infinity;
  if (!list) return null;
  for (const source of list) {
    const { pose, info } = source;
    if (!info || pose.yaw === undefined || (source.shown ?? 1) < 0.4) continue;
    if (Math.abs(pose.x - p.x) > NEAR || Math.abs(pose.z - p.z) > NEAR) continue;
    const limit = Math.min(best, typeof seconds === 'number' ? seconds : seconds(info.height ?? HULL));
    const time = meet(source, pose, info.length, p, v, feet, limit);
    if (time < limit) best = keep(source, pose, time);
    const { tail } = source;
    if (!tail || !info.trailer) continue;
    const late = meet(source, tail, info.trailer.length, p, v, feet, Math.min(best, limit));
    if (late < Math.min(best, limit)) best = keep(source, tail, late);
  }
  return best < Infinity ? found : null;

  function keep(source: SoundSource, pose: SoundSource['pose'], time: number): number {
    const yaw = pose.yaw!;
    found.time = time;
    found.top = pose.y + (source.info!.height ?? HULL);
    found.yaw = yaw;
    found.side = (p.x - pose.x) * Math.cos(yaw) + (p.z - pose.z) * Math.sin(yaw) >= 0 ? 1 : -1;
    found.source = source;
    return time;
  }
}

/** Seconds until the bird and one body touch, Infinity when they do not within the limit. */
function meet(source: SoundSource, pose: SoundSource['pose'], length: number, p: Vector3, v: Vector3, feet: number, limit: number): number {
  const { height = HULL, width } = source.info!;
  const top = pose.y + height;
  // Under a bridge or on it: another level.
  if (p.y - feet > top && v.y >= 0) return Infinity;
  if (p.y + 0.3 < pose.y - 0.8) return Infinity;
  const s = Math.sin(pose.yaw!), c = Math.cos(pose.yaw!);
  const dx = p.x - pose.x, dz = p.z - pose.z;
  // A vehicle that brakes comes less far.
  const pace = Math.max(0, source.v + (Math.min(0, source.a ?? 0) * limit) / 2);
  const along = dx * s - dz * c, across = dx * c + dz * s;
  const forward = v.x * s - v.z * c - pace, sideways = v.x * c + v.z * s;
  // Beside a vehicle that stands still there is no danger, so the box is exact then.
  const still = Math.hypot(forward, sideways) < 0.3;
  let from = 0, to = limit;
  for (let i = 0; i < 2; i++) {
    const at = i ? across : along, speed = i ? sideways : forward;
    const half = (i ? width : length) / 2 + (still ? -0.05 : i ? SIDE : 0.3);
    if (Math.abs(speed) < 1e-3) {
      if (Math.abs(at) > half) return Infinity;
      continue;
    }
    const a = (-half - at) / speed, b = (half - at) / speed;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  if (from >= to) return Infinity;
  // The lowest point of the bird on its way over the vehicle.
  const low = p.y - feet + Math.min(v.y * from, v.y * to);
  return low > top ? Infinity : from;
}
