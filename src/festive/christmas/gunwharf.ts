/** Gunwharf Quays: the tall cone tree with its canopy of light strings, the wheel, huts, and lights over Caen Marche. */
import type { Vector3 } from 'three';
import { Kit, mix, type P2, type P3 } from '../../landmarks/kit';
import { Decor, GOLD, PARTY, RED, WARM, WHITE } from './decor';
import { QUAY, SHOW_TREE, SHOW_WHEEL } from './light';
import { stand, street, type Place } from './place';

const O = { x: 214, z: 94 };
/** Height of the tree without its star, half width of its foot. */
const TREE = 12.6, FOOT = 2;
const CREAM = 0xf0e4c4, WINE = 0xa81f2a;

/** Middle of the wheel from the tree, radius of the rim, height of the axle, number of gondolas. */
const WHEEL = { x: 19.4, z: -1, yaw: 268, r: 4.5, axle: 5.7, n: 10 };
const SEAT = 'Wheel gondola';
/** Seconds of one turn. */
const TURN = 70;

function tree(b: Decor): void {
  const y = b.floor(0, 0);
  b.light(WARM, 0.5, 0, y + 14, 0.8).fir(0, y, 0, TREE, FOOT, 11, { hex: 0x38673f, bare: 0.25, rows: 34, label: 'Gunwharf Christmas tree' });
  b.light(WARM, 0.9).baubles(0, y, 0, TREE, FOOT, 110, [0xd9a62e, 0xc9ced2, 0xd9a62e, 0xe8e2d2], 0.12, 0.25);
  b.firLights(0, y, 0, TREE, FOOT, 620, WARM, { size: 0.36, day: 0.3, bare: 0.25, group: SHOW_TREE });
  // Three red ribbons go round it.
  if (b.hi) for (const t of [0.24, 0.48, 0.7]) {
    const r = FOOT * (1 - t) + 0.12;
    b.paint(RED).tube(Array.from({ length: 21 }, (_, i): P3 => [Math.sin(i * 0.314) * r, y + 0.25 + 12.2 * t + (i & 1) * 0.05, Math.cos(i * 0.314) * r]), 0.09, 5);
    for (let i = 0; i < 6; i++) b.star(Math.sin(i * 1.05 + t * 9) * (r - 0.15), y + 0.9 + 12 * t, Math.cos(i * 1.05 + t * 9) * (r - 0.15), 0.2, 0xd6dade, 180 - ((i * 1.05 + t * 9) * 180) / Math.PI, 0.5);
  }
  b.star(0, y + TREE + 0.55, 0, 0.7, 0xffd98a, 40).star(0, y + TREE + 0.55, 0, 0.7, 0xffd98a, 130);
  b.block(Kit.ring(0, 0, 0.35, 6), y + TREE, y + TREE + 1.2, 'Gunwharf Christmas tree');
  b.bulb(0, y + TREE + 0.55, 0, 0xffd48a, { size: 3.2, day: 0.1, group: SHOW_TREE }).pool(0, 0, 9, WARM, 0.3);
  // Barrier of steel bars.
  b.paint(0xaeb4b8).light(WARM, 0.3);
  const ring = Kit.ring(0, 0, 3.1, 12);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    if (!b.hi) return;
    for (const h of [0.15, 1.05]) b.bar([p[0], y + h, p[1]], [q[0], y + h, q[1]], 0.045);
    for (let k = 0; k < 9; k++) b.bar([mix(p[0], q[0], k / 9), y + 0.15, mix(p[1], q[1], k / 9)], [mix(p[0], q[0], k / 9), y + 1.05, mix(p[1], q[1], k / 9)], k ? 0.02 : 0.05);
  });
  b.dark();
}

/** Strings from the top of the tree to a ring of masts. */
function canopy(b: Decor): void {
  const y = b.floor(0, 0);
  const masts = Kit.ring(0, 0, 11.6, 12, 11.6, 14, 374);
  const top: P3 = [0, y + TREE + 0.1, 0];
  masts.slice(0, 12).forEach(([x, z], i) => {
    const g = b.floor(x, z);
    b.solid('Mast').paint(0x59636a).cyl(x, g, z, 0.07, 5.4, b.hi ? 7 : 4, 0.045).solid(null).paint(0xd9a62e).ball(x, g + 5.45, z, 0.13, 6);
    const n = masts[(i + 1) % 12]!;
    const g2 = b.floor(n[0], n[1]);
    b.string([x, g + 5.35, z], [n[0], g2 + 5.35, n[1]], 0.35, 0.5, WHITE, { size: 0.34 });
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const end: P3 = [mix(x, n[0], t), mix(g, g2, t) + 5.35 - 1.4 * t * (1 - t), mix(z, n[1], t)];
      b.string(top, end, 1.1, 0.72, WARM, { size: 0.3, group: SHOW_TREE });
    }
  });
}

/** One gondola: an open tub with a round seat, on two arms from the rim. */
function gondola(k: Decor, x: number, y: number, hex: number): void {
  k.at(x, y, 0, 0, () => {
    k.light(WARM, 0.8, -1.6, 0.2, 0.5).paint(CREAM);
    if (k.hi) for (const s of [-1, 1]) k.bar([0, 0, s * 0.5], [0.42, -0.95, s * 0.5], 0.045).bar([0, 0, s * 0.5], [-0.42, -0.95, s * 0.5], 0.045);
    k.paint(hex).lathe(0, 0, [[0.3, -1.6], [0.52, -1.42], [0.58, -1]], k.hi ? 12 : 6).paint(CREAM).lathe(0, 0, [[0.6, -1.02], [0.62, -0.92], [0.56, -0.92]], k.hi ? 12 : 6);
    k.paint(0x7a2a22).cap(Kit.ring(0, 0, 0.5, 8), -1.25);
    // The small roof is a seat for a gull.
    k.paint(hex).lathe(0, 0, [[0.66, -0.06], [0.4, 0.1], [0.03, 0.2]], k.hi ? 12 : 6).paint(CREAM).lathe(0, 0, [[0.66, -0.16], [0.66, -0.06]], k.hi ? 12 : 6).dark();
  });
}

function wheel(b: Decor): void {
  const { r, axle, n } = WHEEL;
  stand(b, WHEEL.x, WHEEL.z, WHEEL.yaw, () => {
    b.light(WARM, 0.5, 0, 6, 0.5);
    b.solid('Wheel').paint(0x6b4a2e).box(0, 0, 0, 6.6, 0.35, 3.6, 0x8a623c).solid(null);
    b.paint(CREAM);
    for (const z of [-0.95, 0.95]) {
      for (const x of [-2.4, 2.4]) b.bar([x, 0.3, z * 1.5], [0, axle, z], 0.16);
      b.bar([-1.55, 2.2, z * 1.33], [1.55, 2.2, z * 1.33], 0.1);
    }
    if (b.hi) {
      b.rail([[-3.2, 0.35, -1.7], [3.2, 0.35, -1.7]], 0.95, 0.8).paint(WINE).box(-3.9, 0, -1, 1.1, 2.1, 1.1, CREAM);
      b.garland([[-3.2, 1.35, -1.75], [-1.6, 1.15, -1.78], [0, 1.35, -1.75], [1.6, 1.15, -1.78], [3.2, 1.35, -1.75]], 0.13, 5, [RED, 0xd9a62e]);
    }
    b.block(Kit.ring(0, 0, 0.7, 6), axle - 0.6, axle + 0.35, 'Wheel');
    // The gondolas get their real places in each picture. The first outline is as large as the whole wheel, so that the
    // world looks for them everywhere on it.
    for (let i = 0; i < n; i++) b.block([[-r - 1, 0.8], [r + 1, 0.8], [r + 1, -0.8], [-r - 1, -0.8]], axle, axle + 0.2, SEAT);
    b.pool(0, 0, 7, WARM, 0.2);
    b.turns('wheel', 0, axle, 0, (k) => {
      const spoke = (i: number, d: number): P2 => [Math.sin((i / n) * Math.PI * 2) * d, Math.cos((i / n) * Math.PI * 2) * d];
      for (const z of [-0.72, 0.72]) {
        k.light(WARM, 0.9).paint(CREAM);
        const sides = k.hi ? 40 : 20;
        for (const d of [r, r - 0.55]) for (let i = 0; i < sides; i++) {
          const [a, c] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
          k.bar([Math.sin(a) * d, Math.cos(a) * d, z], [Math.sin(c) * d, Math.cos(c) * d, z], d === r ? 0.11 : 0.07);
        }
        for (let i = 0; i < n; i++) {
          const [p, q] = [spoke(i, r), spoke(i + 0.5, r - 0.55)];
          k.bar([0, 0, z], [p[0], p[1], z], 0.075);
          if (k.hi) k.bar([p[0], p[1], z], [q[0], q[1], z], 0.05).bar([q[0], q[1], z], [spoke(i + 1, r)[0], spoke(i + 1, r)[1], z], 0.05);
          for (let j = 1; j < 9; j++) k.bulb((p[0] * j) / 9, (p[1] * j) / 9, z * 1.12, j % 2 ? WARM : WHITE, { size: 0.32, day: 0.35, group: SHOW_WHEEL });
        }
        for (let i = 0; i < 60; i++) k.bulb(Math.sin(i * 0.1047) * r, Math.cos(i * 0.1047) * r, z * 1.12, i % 3 ? WARM : 0xff5a3c, { size: 0.36, day: 0.35, group: SHOW_WHEEL });
        k.star(0, 0, z * 1.3, 0.95, 0xf2c04a, 0, 2.2, 0.16).paint(WINE);
        k.bulb(0, 0, z * 1.6, GOLD, { size: 2, day: 0.15, group: SHOW_WHEEL });
      }
      k.paint(CREAM);
      for (let i = 0; i < n; i++) {
        const p = spoke(i, r);
        k.bar([p[0], p[1], -0.75], [p[0], p[1], 0.75], 0.08);
        if (!k.hi) gondola(k, p[0], p[1], i & 1 ? WINE : 0xc8323a);
      }
    });
    if (b.hi) for (let i = 0; i < n; i++) b.turns(`gondola${i}`, 0, axle, 0, (k) => gondola(k, 0, 0, i & 1 ? WINE : 0xc8323a));
  });
}

/** Gate at the way in: striped pole with garland rings, an arch of green and round bulbs. */
function gate(b: Decor): void {
  stand(b, -12.6, -7, 305, () => {
    const pole = (x: number, h: number): void => {
      if (b.hi) {
        // Two spirals, red and white.
        for (const [hex, turn] of [[WINE, 0], [0xf4f1ea, 1]] as const) {
          b.paint(hex).light(WARM, 0.5);
          const n = 40;
          for (let i = 0; i < n; i++) for (let s = 0; s < 5; s++) {
            const p = (u: number, v: number): P3 => {
              const a = (turn * 0.5 + v * 3.2 + u * 0.5) * Math.PI * 2;
              return [x + Math.sin(a) * 0.16, v * h, Math.cos(a) * 0.16];
            };
            b.quad(p(s / 5, i / n), p((s + 1) / 5, i / n), p((s + 1) / 5, (i + 1) / n), p(s / 5, (i + 1) / n));
          }
        }
      } else b.paint(0xd98a86).cyl(x, 0, 0, 0.16, h, 5);
      b.paint(0xd9a62e).light(WARM, 1).ball(x, h + 0.2, 0, 0.26, 10).block(Kit.ring(x, 0, 0.3, 6), 0, h + 0.42, 'Striped pole');
      for (const y of [h * 0.5, h * 0.78, h * 0.97]) {
        const g = Kit.ring(x, 0, 0.42 - y * 0.02, 8).map((p): P3 => [p[0], y, p[1]]);
        b.garland([...g, g[0]!], 0.15, 7 + y, [RED, 0xd9a62e]);
        for (let i = 0; i < 6; i++) b.bulb(x + Math.sin(i) * 0.55, y, Math.cos(i) * 0.55, WHITE, { size: 0.34, day: 0.3 });
      }
    };
    pole(-2.7, 5.2);
    pole(2.7, 5.2);
    const arch = Decor.sag([-2.6, 3.4, 0], [2.6, 3.4, 0], -0.9, 10);
    b.garland(arch, 0.24, 31, [RED, 0xd9a62e, RED, 0xc9ced2]);
    arch.forEach(([x, y], i) => void (b.bulb(x, y - 0.12, -0.3, WARM, { size: 0.5, day: 0.35 }), b.bulb(x + 0.2, y + 0.2, 0.28, i & 1 ? WARM : RED, { size: 0.45, day: 0.35 })));
    b.star(0, 5, 0, 0.55, 0xf2c04a).bulb(0, 5, 0, GOLD, { size: 1.8, day: 0.1 });
    b.string([-2.7, 5.1, 0], [2.7, 5.1, 0], 0.3, 0.45, WARM, { size: 0.5, day: 0.3 });
  });
}

/** Cream stretch tent with tables under it. */
function tent(b: Decor): void {
  stand(b, -9.4, 9.2, 40, () => {
    const [w, d] = [3.2, 2.5];
    b.light(WARM, 0.3, 0, 3.4, 0.16).paint(0xf0e4c4);
    const n = b.hi ? 8 : 4;
    const top = (i: number, j: number): P3 => {
      const [u, v] = [(i / n) * 2 - 1, (j / n) * 2 - 1];
      // Cloth between a middle mast and four pulled corners.
      return [u * w, 2.1 + 1.25 * (1 - Math.min(1, Math.hypot(u, v))) ** 1.4 + 0.45 * u * u * v * v - 0.12 * Math.abs(u * u - v * v), v * d];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const [p, q, r, s] = [top(i, j + 1), top(i + 1, j + 1), top(i + 1, j), top(i, j)];
      b.quad(p, q, r, s).quad(q, p, s, r);
    }
    b.block([[-w, d], [w, d], [w, -d], [-w, -d]], 1.9, 2.3, 'Tent').block(Kit.ring(0, 0, 1.1, 6), 2, 3.2, 'Tent').dark().paint(0x7a5a3a).cyl(0, 0, 0, 0.07, 3.3, 5);
    for (const x of [-w, w]) for (const z of [-d, d]) b.bar([x * 0.98, 0, z * 0.98], [x, 2.25, z], 0.07);
    for (const x of [-1.5, 1.5]) b.block([[x - 0.9, 0.9], [x + 0.9, 0.9], [x + 0.9, -0.9], [x - 0.9, -0.9]], -0.3, 0.75, 'Table');
    if (b.hi) for (const x of [-1.5, 1.5]) table(b, x, 0);
    b.string([-w, 2.3, -d], [w, 2.3, -d], 0.18, 0.4, WARM, { size: 0.4, group: QUAY, day: 0.3 }).string([-w, 2.3, d], [w, 2.3, d], 0.18, 0.4, WARM, { size: 0.4, group: QUAY, day: 0.3 });
  });
}

/** Beer table with two benches along x. */
export function table(b: Decor, x: number, z: number): void {
  b.at(x, 0, z, 0, () => {
    b.light(WARM, 0.4).paint(0xc58a4c).box(0, 0.72, 0, 1.7, 0.05, 0.55).box(0, 0.42, -0.62, 1.7, 0.05, 0.26).box(0, 0.42, 0.62, 1.7, 0.05, 0.26).paint(0x2c4a38);
    for (const s of [-0.65, 0.65]) b.box(s, 0, 0, 0.05, 0.72, 0.45).box(s, 0, -0.62, 0.05, 0.42, 0.22).box(s, 0, 0.62, 0.05, 0.42, 0.22);
  });
}

/** Lights over Caen Marche: hanging cylinders of white strings between the shops, and a slim tree. */
function avenue(b: Decor): void {
  const way = street([113 - O.x, 34 - O.z], [158 - O.x, 68 - O.z]);
  for (const [s, wall] of [[17, 1.9], [27, 2.6], [37, 3.4], [47, 4.1]] as const) {
    const [p, q] = [way.at(s, -15), way.at(s, wall)];
    const y = 11.2;
    const [mx, mz] = way.at(s, -4);
    b.string([p[0], y, p[1]], [mx, y - 0.4, mz], 0.2, 0.6, WHITE, { size: 0.3 }).string([mx, y - 0.4, mz], [q[0], y, q[1]], 0.15, 0.6, WHITE, { size: 0.3 });
    b.at(mx, 0, mz, 0, () => {
      b.paint(0xd9b45a).light(WARM, 1.2);
      for (const h of [y - 0.6, y - 1.9, y - 3.2]) {
        const ring = Kit.ring(0, 0, 0.62, b.hi ? 14 : 6);
        ring.forEach((c, i) => b.bar([c[0], h, c[1]], [ring[(i + 1) % ring.length]![0], h, ring[(i + 1) % ring.length]![1]], 0.05));
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        b.string([Math.sin(a) * 0.62, y - 0.6, Math.cos(a) * 0.62], [Math.sin(a) * 0.62, y - 3.3, Math.cos(a) * 0.62], 0, 0.3, 0xfff0dc, { size: 0.28, wire: 0x8a8f94 });
      }
      b.star(0, y - 1.9, 0, 0.42, 0xf2c04a, 40, 2.4).bulb(0, y - 1.9, 0, WHITE, { size: 1.9 }).dark();
    });
  }
  const [x, z] = way.at(24, -8.6);
  const y = b.floor(x, z);
  b.light(WARM, 0.5).fir(x, y, z, 4, 0.75, 23, { hex: 0x3c6b44, rows: 13 }).firLights(x, y, z, 4, 0.75, 110, WARM, { size: 0.34, day: 0.3 }).baubles(x, y, z, 4, 0.75, 24, [0xd9a62e, RED], 0.08);
  b.star(x, y + 4.2, z, 0.25, 0xf2c04a).pool(x, z, 3, WARM, 0.25);
}

/** Timber huts look at the tree from the west: x, z, yaw, trade. */
const HUTS = ([[-17.2, -3, 88, 0], [-16.2, 2.6, 84, 3], [12.8, -12.6, 215, 2]] as const).map(([x, z, yaw, trade], i) => (b: Decor) => stand(b, x, z, yaw, () => {
  b.hut(trade, 40 + i, { roof: 0x6b4a30, wall: 0x8a5a34, group: QUAY }).pool(0, -3, 3.2, WARM, 0.22);
  b.string([-2, 2.6, -1.6], [2, 2.6, -1.6], 0.12, 0.4, PARTY, { size: 0.36, group: QUAY, day: 0.3 });
}));

/** Turn of the wheel, and its speed: 1 = full. */
const turning = { angle: 0, speed: 1 };

export const gunwharf: Place = {
  id: 'gunwharf', ...O, size: 76, hours: [12, 20], parts: [(b) => void (b.foot = 4.2), tree, canopy, wheel, gate, tent, ...HUTS, avenue],
  move(far, near, dt, { player }, solids) {
    const { r, n } = WHEEL;
    const [cx, cz] = [O.x + WHEEL.x, O.z + WHEEL.z];
    // The wheel stops for a gull that comes to land, and waits as long as it sits there.
    const guest = Math.hypot(player.position.x - cx, player.position.z - cz) < 7 && player.position.y < 20;
    turning.speed += ((guest ? 0 : 1) - turning.speed) * Math.min(1, dt * (guest ? 2.5 : 0.5));
    turning.angle = (turning.angle + (dt * turning.speed * Math.PI * 2) / TURN) % (Math.PI * 2);
    for (const built of [far, near]) {
      const rotor = built?.turners.get('wheel');
      if (rotor) rotor.rotation.z = -turning.angle;
    }
    const yaw = (WHEEL.yaw * Math.PI) / 180;
    let i = 0;
    for (const { solid, top } of solids) {
      if (solid.label !== SEAT) continue;
      const a = (i / n) * Math.PI * 2 + turning.angle;
      const along = Math.sin(a) * r, up = Math.cos(a) * r;
      const x = Math.cos(yaw) * along, z = Math.sin(yaw) * along;
      const pivot = near?.turners.get(`gondola${i}`);
      if (pivot) {
        const home = (pivot.userData.home ??= pivot.position.clone()) as Vector3;
        pivot.position.set(home.x + x, home.y + up, home.z + z);
      }
      for (let k = 0; k < 4; k++) {
        solid.xs[k] = cx + x + (k === 1 || k === 2 ? 0.55 : -0.55);
        solid.zs[k] = cz + z + (k < 2 ? 0.55 : -0.55);
      }
      solid.top = top + up;
      solid.bottom = top + up - 1.8;
      i++;
    }
  },
};
