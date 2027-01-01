/** Puts the seals, the dolphins and the birds of the shore into the picture. */
import type { Decals } from '../draw/decals';
import type { Critter } from '../sim/wildlife';
import { moults } from './almanac';
import type { Cast } from './cast';
import type { Pod } from './cetaceans';
import type { Seal } from './seals';
import type { Waders } from './waders';

const QUARTER = Math.PI / 2;
/** Spots and whiskers only near the eye, metres. */
const CLOSE = 45;
/** Coats: from silver over fawn to dark. */
const HARBOUR = [0xcfc9b8, 0xb9ad94, 0x9b9484, 0xd9d6cb, 0x8a7f6c, 0xc2b18f] as const, GREY = [0xa8a398, 0x75706a, 0xb9b5a9, 0x5c5650] as const;
/** In the month of the new coat the old one is dull and brown. */
const OLD = [0xa08a66, 0x8f7a59] as const;

export function drawSeals(cast: Cast, shadows: Decals, seals: readonly Seal[], month: number, eyeX: number, eyeZ: number, reach: number): void {
  for (const s of seals) {
    if (s.shown <= 0) continue;
    const far = Math.hypot(s.x - eyeX, s.z - eyeZ);
    if (far > reach) continue;
    const old = moults(month) && s.kind === 'harbour' && s.seed > 0.35, coats = old ? OLD : s.kind === 'harbour' ? HARBOUR : GREY;
    const model = far < CLOSE ? s.kind : s.kind === 'harbour' ? 'harbourFar' : 'greyFar', rgb = coats[Math.floor(s.seed * 97) % coats.length]!;
    if (s.ashore) {
      if (far < 130) shadows.add(s.x, s.y, s.z, s.yaw, 0.36 * s.size, (s.kind === 'harbour' ? 0.95 : 1.3) * s.size, 0.62 * s.shown, 0);
      const id = cast.show(model, s.x, s.y, s.z, s.yaw - QUARTER, 0, -s.pitch, s.size, rgb, s.shown);
      if (id >= 0) cast.batch.put(id, 3, s.bend, 0.08 + s.look * (s.kind === 'harbour' ? 0.58 : 0.48), 0, 0);
    } else {
      // It stands in the water like a bottle, with the head out and level.
      const tilt = 1.2, deep = (s.kind === 'harbour' ? 0.45 : 0.63) * s.size;
      const id = cast.show(model, s.x, s.y - deep + 0.02 * Math.sin(s.wait * 1.9), s.z, s.yaw - QUARTER, 0, -tilt, s.size, rgb, s.shown);
      if (id >= 0) cast.batch.put(id, 3, 0, 0.12 * s.look - 1.1, 0, 0);
    }
  }
}

export function drawPods(cast: Cast, pods: readonly Pod[]): void {
  for (const p of pods) {
    for (const w of p.whales) {
      if (!w.up) continue;
      const id = cast.show(w.kind, w.x, w.y, w.z, w.yaw - QUARTER, w.lean, -w.pitch, w.size, 0xffffff, 1);
      if (id >= 0) cast.batch.put(id, 3, w.bend, 0, 0, 0);
    }
  }
}

function bird(cast: Cast, shadows: Decals, c: Critter, stand: 'goose' | 'curlew' | 'oystercatcher', dip: number): void {
  if (!c.air) shadows.add(c.x, c.y, c.z, c.yaw, 0.13, 0.2, 0.5 * c.shown, 0);
  const id = c.air
    ? cast.show(`${stand}Fly`, c.x, c.y, c.z, c.yaw, c.pitch, c.roll, 0.94 + c.seed * 0.14, 0xffffff, c.shown)
    : cast.show(stand, c.x, c.y, c.z, c.yaw, -c.peck * dip, 0, 0.94 + c.seed * 0.14, 0xffffff, c.shown);
  if (id >= 0 && c.air) cast.batch.put(id, 3, c.wing, c.tip, 0, 0);
}
/** How far each of them tips to feed. The feet stay near their place. */
const DIP = { goose: 0.5, curlew: 0.62, oystercatcher: 0.7 } as const;

export function drawWaders(cast: Cast, shadows: Decals, { groups, terns }: Waders): void {
  for (const g of groups) for (const c of g.birds) bird(cast, shadows, c, g.kind, DIP[g.kind]);
  for (const t of terns) {
    const id = cast.show('tern', t.x, t.y, t.z, t.yaw, t.pitch, t.roll, 1, 0xffffff, t.shown);
    if (id >= 0) cast.batch.put(id, 3, t.wing, t.tip, 0, 0);
  }
}
