/** Puts the windsurfers into the picture: board, sail, sailor and the foam behind them. */
import { SECTIONS, WAVES_NEAR, type Wakes } from '../draw/wake';
import { JOINT } from '../draw/material';
import type { Surfer } from './boards';
import type { Cast } from './cast';

/** Colours of sail and stripe: [first, second]. */
const SAILS = [[0xe4572e, 0xf3f4f0], [0x1f8a8c, 0xf6d24a], [0x6a3fa0, 0xf2f2ee], [0xd7263d, 0x1b2a49], [0x2f6fd6, 0xf4f4f4]] as const;
/** Wetsuits: legs, and chest. */
const SUITS = [[0x17191c, 0x1d2023], [0x17191c, 0x1f3f5c], [0x1a1c1f, 0x6a2a2a], [0x15171a, 0x2f5f57]] as const;
/** Foot of the mast: behind the middle of the board, and height. */
const FOOT = -0.12, DECK = 0.1;

/** The board lies between the waves of the sea and the sailor: everything is placed from its middle. */
export function drawSurfer(cast: Cast, s: Surfer, level: number, lookYaw: number | null, clock: number): void {
  if (s.shown <= 0) return;
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), sp = Math.sin(s.pitch), sr = Math.sin(s.roll);
  // Local place on the board (to the right, up, behind) to the world. The angles are small.
  const X = (x: number, y: number, z: number) => s.x + cos * (x + y * sr) - sin * (z + y * sp), Z = (x: number, y: number, z: number) => s.z + sin * (x + y * sr) + cos * (z + y * sp);
  const Y = (x: number, y: number, z: number) => s.y + y - sr * x - sp * z;
  const n = s.plan.seed, [first, second] = SAILS[n % SAILS.length]!, [legs, chest] = SUITS[(n >> 3) % SUITS.length]!;
  let id = cast.show('board', s.x, s.y, s.z, s.yaw, s.pitch, s.roll, 1, first, s.shown);

  // The sail leans towards the sailor when he hangs out, and lies on the water on the side away from the wind.
  const up = s.rig * s.rig * (3 - 2 * s.rig), side = s.boom > 0 ? 1 : -1, near = Math.cos(s.boom);
  const lean = s.side * (0.1 + 0.2 * s.hang) * up * Math.max(0, near) - side * (1 - up) * 1.5, rake = 0.1 * up + 0.02 * Math.sin(clock * 1.3 + n);
  const full = s.rig > 0.9 && s.speed > 0.6;
  id = cast.show(!full ? 'sailFlat' : side > 0 ? 'sailLeft' : 'sailRight', X(0, DECK, FOOT), Math.max(Y(0, DECK, FOOT), level + 0.06 * (1 - up)), Z(0, DECK, FOOT), s.yaw + s.boom, rake, lean + sr * 0.5, 1, first, s.shown);
  if (id >= 0) cast.batch.colour(id, 2, second, 0);

  // The sailor: feet near the edge on the windy side, body out over the water, hands on the boom.
  const on = s.aboard * s.aboard * (3 - 2 * s.aboard), out = s.hang * on, { stands } = s;
  const fx = stands * (0.16 * on + 0.72 * (1 - on)), fz = 0.3 + 0.1 * s.planing, tall = s.look > 0.5 ? 1 : 0.95;
  const afloat = level - 1.36 * tall + 0.05 * Math.sin(clock * 1.7 + n), y = Y(fx, DECK, fz) * on + afloat * (1 - on);
  const yaw = s.yaw - stands * (1.48 - 0.25 * out), lie = (0.06 + 0.5 * out) * on;
  id = cast.show(s.look > 0.5 ? 'man' : 'woman', X(fx, DECK, fz), y, Z(fx, DECK, fz), yaw, lie, 0, tall, legs, s.shown);
  if (id < 0) return;
  const { batch } = cast, bump = 0.05 * Math.sin(clock * 6.3) * s.planing, crouch = on * (0.16 + 0.2 * out + bump);
  let head = lookYaw === null ? -stands * -0.7 * on : Math.atan2(Math.sin(lookYaw - yaw), Math.cos(lookYaw - yaw));
  head = Math.max(-1.3, Math.min(1.3, head));
  batch.put(id, 0, head, 0, 64, (n % 97) / 97);
  batch.colour(id, 2, chest, s.look * 0.7);
  // Knees bent, the front leg straighter than the other. In the water the legs paddle.
  const kick = (1 - on) * 0.35 * Math.sin(clock * 3.1 + n), front = stands > 0 ? 1 : 0;
  const bend = (k: number) => crouch * (k === front ? 0.7 : 1.3);
  batch.put(id, 3, bend(0) + kick, bend(1) - kick, -bend(0) * 1.9 - (1 - on) * 0.3, -bend(1) * 1.9 - (1 - on) * 0.3);
  // Arms straight to the boom: it is a little lower than the shoulders.
  const reach = on * (1.44 - lie * 0.95) + (1 - on) * 1.25, arm = on * 0.14 + (1 - on) * 0.5;
  batch.put(id, 4, reach, reach, arm, arm);
  batch.put(id, 5, 0.1, 0.1, 0.1 * on * (1 - out) + 0.08 * out, lookYaw === null ? -0.05 - lie * 0.4 : 0.25);
}
/** Height of the head above the feet, for the speech bubble. */
export const HEAD = JOINT.neck + 0.3;

/** Foam from the last places of the board. It is thin: a board is light. */
export function drawWake(wakes: Wakes, s: Surfer, level: number, time: number, far: number): void {
  const { trail } = s;
  if (trail.length < 6 || wakes.full) return;
  wakes.open();
  const near = far < WAVES_NEAR;
  for (let i = 0; i < SECTIONS; i++) {
    const at = (i / (SECTIONS - 1)) * (trail.length - 1), t = trail[Math.round(at)]!, f = at / 43;
    const x = i ? t.x : s.x - Math.sin(s.yaw) * 0.2, z = i ? t.z : s.z + Math.cos(s.yaw) * 0.2;
    const power = Math.min(1, Math.max(0, t.speed - 1) / 5) * s.shown * (1 - f) ** 1.2;
    wakes.section(x, level, z, t.yaw, 0.34 + f * 1.9, power * 0.55, power * (i ? 1.05 : 0), i ? 0.3 + 0.2 * (1 - f) : -0.3, time, near);
  }
}
