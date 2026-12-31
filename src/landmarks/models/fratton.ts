/** Fratton and Kingston: St Mary's Church, the Carnegie Library, the former prison and two supermarkets without a name. */
import { ARCH, BOARDS, BRICK, GLASS, Kit, LANCET, METAL, PLAIN, SASH, STONE, TILES, type Model, type P2, type P3 } from '../kit';
import { arch, battlements, clocks, DARK, lampPost, leanTo, WARM, WHITE } from '../parts';
import { BATH, buttress, crown, FLINT, gothic, hoop, LEAD, pane, parapet, pinnacle, plant, shopfront, stack, trolleys, wallLine } from '../town-parts';

// ---------------------------------------------------------------- St Mary's Church, Fratton
/** Outline: OpenStreetMap way 261092325. Heights: LiDAR surface model. Tower 167 ft, flint with Bath stone. */
const MARY = { x: 2190, z: -850 };
function stMarys(b: Kit): void {
  const g = 8.8, tile = 0x86543f;
  b.at(0, 0, -1.7, 96, () => {
    b.solid("St Mary's Church");
    b.paint(FLINT, STONE, 1).box(0, g, -3, 11, 17, 52, null).paint(FLINT, STONE, 1).gable(0, g + 17, -3, 11, 7, 52, tile, 0.35);
    // Clerestory: two small windows in each bay.
    b.paint(BATH, LANCET, 1.75, 5.4).wall([5.54, 22], [5.54, -28], 20.3, 25.7).wall([-5.54, -28], [-5.54, 22], 20.3, 25.7);
    b.paint(BATH).box(5.6, 25.7, -3, 0.35, 0.5, 52).box(-5.6, 25.7, -3, 0.35, 0.5, 52);
    // Aisles with lean-to roofs. The south aisle is wider, as on the map.
    b.paint(FLINT, STONE, 1);
    leanTo(b, -10.6, -5.5, g, 15.8, 19.6, -14.5, 23.6, tile);
    b.paint(FLINT, STONE, 1);
    leanTo(b, 12.2, 5.5, g, 15.4, 19.8, -9.5, 23.6, tile);
    b.paint(BATH).box(-10.65, 15.3, 4.5, 0.4, 0.5, 38.4).box(12.25, 14.9, 7, 0.4, 0.5, 33.4);
    const bays = 7;
    for (let i = 0; i < bays; i++) {
      const z = 21 - i * 4.72;
      const south = i !== 1 && z > -8;
      gothic(b, -10.6, g + 2.2, z, 270, 2.1, 4.1, 3);
      if (south) gothic(b, 12.2, g + 2, z, 90, 2.1, 4, 3);
      b.paint(FLINT, STONE, 1);
      buttress(b, -10.6, g, z - 2.36, 270, 0.75, 1.3, 6.2);
      if (z > -8) buttress(b, 12.2, g, z - 2.36, 90, 0.75, 1.3, 6);
      if (b.hi) b.paint(BATH).box(5.7, 19.8, z - 2.36, 0.5, 5.9, 0.55).box(-5.7, 19.6, z - 2.36, 0.5, 6.1, 0.55);
    }
    // South porch.
    b.paint(FLINT, STONE, 1).box(13.9, g, 16.3, 3.6, 4.4, 4.4, null);
    b.at(13.9, 0, 16.3, 90, () => b.paint(FLINT, STONE, 1).gable(0, g + 4.4, 0, 4.4, 2.8, 3.6, tile, 0.3));
    arch(b, 15.7, g, 16.3, 90, 2, 3.8, DARK, { pointed: true, rim: [0.3, BATH] });
    // Vestry and organ chamber on the north side of the chancel, chapel on the south side.
    b.paint(FLINT, STONE, 1).box(-8.6, g, -22, 6.2, 9.2, 14, LEAD).box(-8.6, g + 9.2, -19, 6.2, 7.4, 7, null);
    b.at(-8.6, 0, -19, 90, () => b.paint(FLINT, STONE, 1).gable(0, g + 16.6, 0, 7, 1.8, 6.2, tile, 0.2));
    gothic(b, -11.7, g + 10, -19, 270, 2.6, 5.4, 3);
    b.paint(FLINT, STONE, 1).box(9.8, g, -19.2, 8.6, 11, 19.4, LEAD);
    for (const z of [-12.6, -19.2, -25.8]) gothic(b, 14.1, g + 2.6, z, 90, 2.6, 5.6, 3);
    b.paint(FLINT, STONE, 1);
    for (const z of [-9.6, -15.9, -22.5, -28.8]) buttress(b, 14.1, g, z, 90, 0.8, 1.3, 9.6);
    b.paint(BATH);
    battlements(b, [[14, -9.6], [14, -28.8], [5.6, -28.8]], g + 11, 1.1, 1.9, 0.35);
    b.paint(BATH).box(14.05, g + 10.6, -19.2, 0.5, 0.4, 19.6);
    gothic(b, 9.8, g + 2.8, -28.9, 0, 3.6, 6.4, 3);
    // East end: great window, corner turret, cross.
    gothic(b, 0, g + 5.5, -29, 0, 6.2, 12, 5);
    b.paint(FLINT, STONE, 1);
    for (const x of [-4.9, 4.9]) buttress(b, x, g, -29, 0, 1.1, 1.6, 16);
    b.paint(BATH, STONE, 1).cyl(-5.8, g, -28.6, 1.35, 20.5, b.hi ? 8 : 6).cyl(-5.8, g + 20.5, -28.6, 1.55, 0.9, b.hi ? 8 : 6);
    pinnacle(b, 5.6, g + 17, -28.6, 0.6, 5);
    b.paint(BATH).box(0, g + 24, -29.1, 0.28, 2.2, 0.28).box(0, g + 25.2, -29.1, 1.3, 0.28, 0.28);

    // West tower in four stages.
    const tz = 27;
    const stage = (half: number, y0: number, y1: number): void => {
      b.paint(FLINT, STONE, 1).box(0, y0, tz, half * 2, y1 - y0, half * 2, null);
      b.paint(BATH).box(0, y1 - 0.25, tz, half * 2 + 0.55, 0.5, half * 2 + 0.55);
    };
    b.light(WARM, 0.32, g, 40, 0);
    stage(4.9, g, 25.4);
    stage(4.7, 25.4, 36);
    b.dark();
    stage(4.55, 36, 51);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [x, z] = [sx * 4.75, tz + sz * 4.75];
      b.paint(BATH, STONE, 1).box(x, g, z, 1.9, 21, 1.9).box(x * 0.985, g + 21, tz + (z - tz) * 0.985, 1.55, 13, 1.55).box(x * 0.965, g + 34, tz + (z - tz) * 0.965, 1.2, 9, 1.2);
      pinnacle(b, x * 0.955, 51, tz + (z - tz) * 0.955, 0.72, 8.6);
    }
    b.paint(LEAD).box(0, 50.6, tz, 8.9, 0.5, 8.9);
    crown(b, 0, 51.2, tz, 9.1, 9.1, 1.9, BATH, 1.3);
    for (let i = 0; i < 4; i++) {
      b.at(0, 0, tz, i * 90, () => {
        for (const s of [-1, 1]) {
          // Paired belfry openings with louvres, and the small lights below them.
          arch(b, s * 1.55, 38.6, -4.55, 0, 1.75, 10.4, 0x2b2c2c, { pointed: true, rim: [0.34, BATH] });
          if (b.hi) {
            b.paint(0x6e6a60);
            for (let k = 0; k < 8; k++) b.box(s * 1.55, 39 + k * 1.05, -4.62, 1.7, 0.16, 0.12);
            b.paint(BATH).box(s * 1.55, 38.6, -4.66, 0.2, 9, 0.16);
          }
          pane(b, s * 1.55, 34, -4.7, 0, 0.8, 1.6, [1, 1], BATH, 0);
          if (i % 2 || i === 0) pane(b, s * 1.2, 27.4, -4.7, 0, 0.7, 2, [1, 1], BATH, 0);
        }
        b.paint(BATH).box(0, 37.7, -4.6, 8, 0.4, 0.3);
      });
    }
    b.at(0, 31.2, tz, 0, () => {
      b.paint(BATH);
      for (let i = 0; i < 4; i++) b.at(0, 0, 0, i * 90, () => b.box(0, -1.65, -4.68, 3.3, 3.3, 0.16));
    });
    clocks(b, 0, 31.2, tz, 4.78, 1.35);
    gothic(b, 0, 15.6, tz + 4.9, 180, 4.2, 9, 4);
    b.paint(BATH, STONE, 1).box(0, g, tz + 5.1, 5.4, 5.8, 0.7, null);
    b.at(0, 0, tz + 5.1, 0, () => b.paint(BATH).gable(0, g + 5.8, 0, 5.4, 1.7, 0.7, BATH, 0.1, PLAIN));
    arch(b, 0, g, tz + 5.46, 180, 2.5, 5, 0x3a2a20, { pointed: true, rim: [0.45, 0xe0d4b6] });
    b.solid(null);
    lampPost(b, -4, g, tz + 7.4, 3.4);
    lampPost(b, 4, g, tz + 7.4, 3.4);
  });
}

// ---------------------------------------------------------------- Carnegie Library
/** Outline: OpenStreetMap way 448097367. Heights: LiDAR surface model. */
const LIBRARY = { x: 2095, z: -704 };
function library(b: Kit): void {
  const g = 7.6, brick = 0x9c4a35, stone = 0xcdbf9f, tile = 0x7c5b45;
  b.at(12.7, 0, 1.2, 92, () => {
    b.solid('Carnegie Library');
    b.paint(brick, BRICK).box(0, g, 4.4, 19.2, 7.6, 8.8, null);
    b.paint(stone, STONE).box(0, g, 4.4, 19.4, 0.9, 9);
    // Stone corners.
    if (b.hi) for (const s of [-1, 1]) for (let k = 0; k < 9; k++) b.box(s * (k % 2 ? 9.1 : 9.35), g + 0.95 + k * 0.74, k % 2 ? 0.25 : 0.5, k % 2 ? 1.2 : 0.7, 0.42, k % 2 ? 0.7 : 1.2);
    b.paint(brick, SASH, 2.1, 3.3);
    for (const y of [g + 1, g + 4.3]) b.wall([9.63, 8.4], [9.63, 1], y, y + 3.1).wall([-9.63, 1], [-9.63, 8.4], y, y + 3.1);
    // White eaves with blocks below them, and the hipped roof.
    const eaves = g + 7.6;
    b.paint(WHITE).box(0, eaves - 0.12, 4.4, 20.8, 0.34, 10.4);
    if (b.hi) for (let i = 0; i < 26; i++) if (Math.abs(-9.9 + i * 0.79) > 3.2) b.box(-9.9 + i * 0.79, eaves - 0.42, -0.35, 0.24, 0.32, 0.75);
    b.hip(0, eaves + 0.2, 4.4, 19.2, 4.4, 8.8, tile, 0.8);
    for (const s of [-1, 1]) {
      // Two-storey bay: stone below, brick parapet, tall windows above under a curved white eaves.
      const c = s * 6.2;
      const bay: P2[] = [[c - 2.6, 0], [c + 2.6, 0], [c + 1.7, -1.5], [c - 1.7, -1.5]];
      b.paint(stone, STONE).prism(bay, g, g + 3.9, null).paint(brick, BRICK).prism(bay, g + 3.9, g + 4.7, 0xb7ab90);
      parapet(b, bay, g + 4.6, 0.25, stone, 0.35);
      for (const x of [-0.85, 0.85]) pane(b, c + x, g + 0.95, -1.5, 0, 1.3, 2.6, [1, 2], stone);
      for (const e of [-1, 1]) pane(b, c + e * 2.15, g + 0.95, -0.75, e * 59, 1.1, 2.6, [1, 2], stone);
      b.paint(stone, STONE).box(c, g + 4.7, -0.05, 5, 2.9, 0.3, null);
      arch(b, c, g + 4.9, -0.2, 0, 1.5, 3, 0x222a31, { rim: [0.2, WHITE] });
      for (const e of [-1, 1]) pane(b, c + e * 1.6, g + 4.95, -0.2, 0, 1, 2.1, [1, 2]);
      if (b.hi) {
        b.paint(WHITE).box(c, g + 4.9, -0.3, 0.09, 2.8, 0.05).box(c, g + 6.4, -0.3, 1.5, 0.09, 0.05);
        hoop(b, c, eaves + 0.02, -0.1, 3, 0.85, 1.4, 0.3);
      }
    }
    // Stone centre: door hood, balcony, arched window, tall shaped gable.
    b.paint(stone, STONE).box(0, g, -0.3, 6, 9.2, 1.4, null).box(0, g + 9.2, 0.1, 5.2, 2.7, 0.9);
    b.paint(stone).box(0, g + 9, -0.4, 6.5, 0.35, 1.7).box(0, g + 11.9, 0, 5.7, 0.3, 1.2);
    for (const [z, a] of [[-0.35, 0], [0.55, 180]] as P2[]) arch(b, 0, g + 12.2, z, a, 3.8, 1.9, stone);
    b.paint(stone);
    hoop(b, 0, g + 12.2, 0.1, 3.8, 1.5, 1.2, 0.25);
    if (b.hi) {
      b.ball(-2.6, g + 12.6, 0, 0.38, 8).ball(2.6, g + 12.6, 0, 0.38, 8);
      for (const x of [-2.3, 2.3]) b.paint(0xb5a88a).box(x, g + 5.2, -1.06, 0.7, 3.6, 0.2);
      b.paint(0xb8aa8b).box(0, g + 9.8, -0.4, 3.6, 1.5, 0.12);
    }
    arch(b, 0, g + 5.1, -1, 0, 3.1, 3.5, 0x222a31, { rim: [0.38, 0xe4dabd] });
    if (b.hi) {
      b.paint(WHITE);
      for (const x of [-0.75, 0, 0.75]) b.box(x, g + 5.1, -1.12, 0.1, 3.1, 0.06);
      b.box(0, g + 6.8, -1.12, 3, 0.1, 0.06);
    }
    b.paint(stone).box(0, g + 4, -1.7, 5.8, 0.3, 1.5).box(0, g + 4.95, -2.35, 5.8, 0.16, 0.22);
    if (b.hi) for (let i = 0; i < 15; i++) b.cyl(-2.8 + i * 0.4, g + 4.3, -2.35, 0.09, 0.65, 5);
    hoop(b, 0, g + 3, -1.7, 3.2, 0.8, 1.5, 0.18);
    arch(b, 0, g + 0.3, -1, 0, 1.7, 2.9, 0x2d2119, { rim: [0.25, 0xe4dabd] });
    b.paint(0xb9b3a6).box(0, g, -1.5, 3, 0.3, 1.3);
    // Long rear halls, lower roof with skylights.
    b.paint(brick, SASH, 2.6, 5.2).box(0, g, 14.6, 19, 5.4, 11.8, 0x83807a);
    b.paint(brick, SASH, 2.4, 3.4).prism([[-5.6, 20.5], [-5.6, 27.6], [4.3, 28], [4.3, 20.5]], g, g + 3.5, 0x83807a);
    for (const [x, z] of [[-4.6, 14.2], [4.6, 14.2]] as P2[]) b.at(x, 0, z, 0, () => b.paint(0xd6dcdc).gable(0, g + 5.4, 0, 4, 1.4, 6.4, 0x6d8c9a, 0, GLASS));
    b.paint(brick, BRICK);
    stack(b, -8.6, eaves, 7.6, 1.3, 0.9, 3.4);
    stack(b, 8.6, eaves, 7.6, 1.3, 0.9, 3.4);
    b.solid(null).lamp(0, g + 3.2, -2.2, 3.2, WARM);
  });
}

// ---------------------------------------------------------------- Kingston Prison, now The Old Portsmouth Gaol
/** Outline: OpenStreetMap ways 32146765, 1452706713, 1452618787. Heights: LiDAR surface model. Local -z looks east (102 degrees). */
const PRISON = { x: 2945, z: -836 };
const RAG = 0x8c8a86, BAND = 0x8a4f3e, YSTONE = 0xc4ae82, PSLATE = 0x5d554e;

/** Two-storey cell wing over a low basement, with brick bands and small arched windows. */
function wing(b: Kit, x: number, z: number, yaw: number, w: number, l: number, g: number, eaves: number, ridge: number): void {
  b.at(x, 0, z, yaw, () => {
    b.solid('The Old Portsmouth Gaol').paint(RAG, STONE, 1).box(0, g, 0, w, eaves - g, l, null);
    b.gable(0, eaves, 0, w, ridge - eaves, l, PSLATE, 0.35).solid(null);
    const storey = (eaves - g - 0.8) / 2;
    for (let i = 0; i < 2; i++) {
      const y = g + 0.8 + i * storey;
      b.paint(RAG, ARCH, 2.5, storey * 0.72).wall([w / 2 + 0.04, l / 2 - 0.8], [w / 2 + 0.04, -l / 2 + 0.8], y + storey * 0.16, y + storey * 0.88).wall([-w / 2 - 0.04, -l / 2 + 0.8], [-w / 2 - 0.04, l / 2 - 0.8], y + storey * 0.16, y + storey * 0.88);
      b.paint(BAND, BRICK).box(0, y + storey * 0.82, 0, w + 0.14, 0.42, l + 0.14).paint(YSTONE).box(0, y + storey * 0.98, 0, w + 0.2, 0.2, l + 0.2);
    }
    b.paint(DARK);
    if (b.hi) for (let i = 1; i < 4; i++) for (const s of [-1, 1]) b.box(s * (w / 2 + 0.16), g, l / 2 - (i * l) / 4, 0.18, eaves - g, 0.18);
    for (const s of [-1, 1]) {
      // Stone edge and a tall arched window in the end wall.
      b.paint(YSTONE);
      for (const e of [-1, 1]) b.bar([e * (w / 2 + 0.3), eaves, s * (l / 2 + 0.1)], [0, ridge + 0.25, s * (l / 2 + 0.1)], 0.5, 0.3);
      arch(b, 0, eaves - 3.4, (s * l) / 2, s > 0 ? 180 : 0, 3, 4.8, 0x20262b, { rim: [0.35, BAND] });
      if (b.hi) b.paint(0x3a3f42).box(0, eaves - 3.4, s * (l / 2 + 0.1), 0.14, 4.6, 0.06).box(0, eaves - 1.4, s * (l / 2 + 0.1), 3, 0.14, 0.06);
      // Roof windows.
      if (b.hi) {
        const rise = (ridge - eaves) / (w / 2), n = Math.max(2, Math.round(l / 7));
        b.paint(0xaebfc6);
        for (let i = 0; i < n; i++) {
          const c = -l / 2 + ((i + 0.5) * l) / n, at = (d: number): P2 => [s * (w / 2 - d), eaves + d * rise + 0.12];
          const [p, q] = [at(w * 0.2), at(w * 0.36)];
          if (s > 0) b.quad([p[0], p[1], c + 0.8], [p[0], p[1], c - 0.8], [q[0], q[1], c - 0.8], [q[0], q[1], c + 0.8]);
          else b.quad([p[0], p[1], c - 0.8], [p[0], p[1], c + 0.8], [q[0], q[1], c + 0.8], [q[0], q[1], c - 0.8]);
        }
      }
    }
  });
}

/** Round or eight-sided turret with a battlement ring. */
function turret(b: Kit, x: number, y0: number, z: number, r: number, y1: number, hex = RAG): void {
  const n = b.hi ? 8 : 6;
  b.paint(hex, STONE, 1).cyl(x, y0, z, r, y1 - y0, n);
  b.paint(YSTONE, STONE, 1).cyl(x, y1, z, r + 0.25, 0.7, n);
  const ring = Kit.ring(x, z, r + 0.05, n) as P2[];
  battlements(b, [...ring, ring[0]!], y1 + 0.7, 0.8, r * 0.75, 0.3);
}

function prison(b: Kit): void {
  const g = 5.4;
  b.at(0, 0, 0, 102, () => {
    // Four wings from the hub.
    wing(b, 0.3, 27.7, 0, 14.4, 39.6, g, 13.6, 17.4);
    wing(b, -22, -19.5, -45, 14.4, 30, g, 14, 18.4);
    wing(b, 21.6, -17.4, 48, 14, 31, g, 14, 18.6);
    // Hub with a cone roof and a lantern.
    b.solid('The Old Portsmouth Gaol').paint(RAG, STONE, 1).cyl(0.5, g, -1.5, 9.2, 10.6, 8).cyl(0.5, g + 10.6, -1.5, 6.6, 4, 8);
    b.paint(YSTONE).cyl(0.5, g + 10.4, -1.5, 9.5, 0.5, 8).cyl(0.5, g + 14.4, -1.5, 6.9, 0.45, 8);
    b.paint(PSLATE, TILES).cyl(0.5, g + 14.8, -1.5, 7.1, 2.8, 8, 1.6);
    b.paint(0x3f464a, SASH, 1, 1.6).cyl(0.5, g + 17.6, -1.5, 1.6, 1.4, 8).paint(PSLATE).cyl(0.5, g + 19, -1.5, 1.9, 1.3, 8, 0.05, null);
    if (b.hi) b.paint(DARK).box(0.5, g + 20, -1.5, 0.08, 1.6, 0.08).box(0.5, g + 21.1, -1.5, 0.9, 0.08, 0.08);
    // Tall ventilation tower beside the hub.
    turret(b, -7.4, g + 9, -2.2, 1.5, 24.6, 0x55524f);
    // Front block: governor's house and chapel, with the clock tower at its south corner.
    b.paint(RAG, STONE, 1).box(3.6, g, -26, 13, 14.4, 25, 0x75716a);
    b.paint(YSTONE).box(3.6, g + 5.2, -26, 13.3, 0.35, 25.3).box(3.6, g + 13.6, -26, 13.5, 0.4, 25.5);
    crown(b, 3.6, g + 14.4, -26, 13, 25, 1.7, YSTONE, 1.9);
    b.paint(RAG, STONE, 1).box(3.2, g + 14.4, -38.4, 3, 3, 0.7);
    for (const x of [-0.2, 3.6, 7.2]) {
      const middle = x === 3.6;
      arch(b, x, g + 8, -38.5, 0, middle ? 3 : 2, middle ? 4.4 : 4.6, 0x222a31, { rim: [0.35, YSTONE] });
      pane(b, x, g + 6.2, -38.5, 0, middle ? 2.6 : 1.8, 1.2, [2, 1], YSTONE);
      if (!middle) pane(b, x, g + 1.4, -38.5, 0, 1.8, 2.8, [3, 1], YSTONE);
      if (b.hi) b.paint(0x33393d).box(x, g + 8, -38.63, 0.12, 4.2, 0.05).box(x, g + 10, -38.63, middle ? 3 : 2, 0.12, 0.05);
    }
    b.paint(YSTONE, STONE, 1).box(3.6, g, -38.7, 3.6, 5.6, 0.4, null);
    arch(b, 3.6, g, -38.9, 0, 1.3, 3.6, DARK, { pointed: true, rim: [0.2, 0xddcfa8] });
    b.paint(RAG, SASH, 3.2, 4.6);
    for (const y of [g + 1, g + 7.6]) b.wall([10.13, -14.5], [10.13, -36], y, y + 4.6).wall([-2.93, -38], [-2.93, -14.5], y, y + 4.6);
    turret(b, 10.8, g, -38.2, 2.15, 24.6);
    b.paint(YSTONE);
    for (const y of [g + 5.2, g + 11, g + 15.6]) b.cyl(10.8, y, -38.2, 2.35, 0.35, b.hi ? 8 : 6);
    clocks(b, 10.8, 22.4, -38.2, 2.02, 0.95, 0x2c2f31);
    for (const y of [g + 2, g + 7.4]) for (const a of [0, 90]) b.at(10.8, y, -38.2, a, () => pane(b, 0, 0, -2, 0, 0.6, 2.2, [1, 1], YSTONE));
    // Modern block at the south-west, dark brick.
    b.at(30.9, 0, 10.2, -66.5, () => {
      b.paint(RAG, STONE, 1).box(0, g, 0, 15, 2.2, 23, null).paint(0x55504e, SASH, 2.9, 2.9).box(0, g + 2.2, 0, 15, 5.8, 23, 0x77797a);
    });

    // Gatehouse to Milton Road.
    // The drive runs through it below a pointed arch.
    b.paint(RAG, STONE, 1).box(-3.2, 4.2, -60, 2.8, 6, 9.4, null).box(3.6, 4.2, -60, 2.8, 6, 9.4, null).box(0.2, 10.2, -60, 9.6, 10, 9.4, 0x75716a);
    crown(b, 0.2, 20.2, -60, 9.6, 9.4, 1.8, YSTONE, 1.6);
    turret(b, -4.2, 18, -64.3, 1.3, 23.2, YSTONE);
    b.paint(YSTONE).box(0.2, 12.4, -60, 9.9, 0.35, 9.7);
    b.paint(YSTONE, STONE, 1).box(-2.35, 4.2, -64.9, 1.1, 7.8, 0.8, null).box(2.75, 4.2, -64.9, 1.1, 7.8, 0.8, null).box(0.2, 10.2, -64.9, 4, 1.8, 0.8, null);
    b.paint(0x5d5a54).quad([-1.8, 10.19, -65.2], [2.2, 10.19, -65.2], [2.2, 10.19, -55.3], [-1.8, 10.19, -55.3]);
    b.paint(0xd9c99c);
    for (const z of [-65.28, -55.32]) for (const x of [-1.8, 2.2]) {
      const [top, foot, tip]: P3[] = [[x, 10.2, z], [x, 7.4, z], [0.2, 10.2, z]];
      b.tri(top!, foot!, tip!).tri(top!, tip!, foot!);
    }
    if (b.hi) for (const x of [-1.5, 1.9]) b.paint(0x2a2c2d).box(x, 14, -64.75, 0.18, 2.6, 0.1).box(x, 15.3, -64.75, 1, 0.18, 0.1);
    for (const s of [-1, 1]) {
      const [x0, x1] = s > 0 ? [5.2, 23] : [-18.9, -4.9];
      const c = (x0 + x1) / 2, w = x1 - x0;
      b.paint(RAG, STONE, 1).box(c, 4.6, -67.6, w, 7.2, 11, null);
      b.at(c, 0, -67.6, 90, () => b.gable(0, 11.8, 0, 11, 3.6, w, PSLATE, 0.3));
      b.paint(RAG, SASH, 2.6, 3.3);
      for (const y of [5, 8.4]) b.wall([x1, -73.14], [x0, -73.14], y, y + 3.2);
      b.paint(YSTONE).box(c, 8.2, -67.6, w + 0.2, 0.25, 11.2).box(c, 11.5, -67.6, w + 0.3, 0.3, 11.3);
      b.paint(RAG, STONE, 1);
      stack(b, c - w * 0.3, 12.6, -67.6, 1, 2.2, 5.2, 3, 0xc9a878);
      stack(b, c + w * 0.3, 12.6, -67.6, 1, 2.2, 5.2, 3, 0xc9a878);
    }
    b.solid(null);
    lampPost(b, -8, 4.6, -52, 4.5);
    lampPost(b, 8, 4.6, -52, 4.5);
    lampPost(b, -4, g, -43, 4.5);
  });
  // The old outer wall: flint panels between dark brick piers. It stands on the west and south sides.
  const off = (p: P2): P2 => [p[0] - PRISON.x, p[1] - PRISON.z];
  const parts: P2[][] = [[[2904, -935], [2855.6, -793.4], [2934, -776.4]], [[2949, -773], [2984, -765.6], [2995.6, -779], [3000.4, -800]]];
  for (const part of parts) {
    const path = part.map(off);
    b.paint(0x8d8a83, STONE, 0.6);
    wallLine(b, path, 4, 10.4, 0.5, 'Old prison wall');
    b.paint(0x4b423e, BRICK);
    wallLine(b, path, 10.4, 10.75, 0.7, null);
    for (let i = 0; i + 1 < path.length; i++) {
      const [p, q] = [path[i]!, path[i + 1]!];
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6));
      if (b.hi) b.row(n + 1, [p[0], 4, p[1]], [q[0], 4, q[1]], () => b.box(0, 0, 0, 0.8, 6.5, 0.9), (Math.atan2(q[0] - p[0], p[1] - q[1]) * 180) / Math.PI);
    }
  }
}

// ---------------------------------------------------------------- Two supermarkets, without a name
/**
 * Very large supermarket on legs, with the car park below it. Outline: OpenStreetMap way 506232559. The car park roads run
 * through below the shop on the map, and the LiDAR model shows the floor of the yard at 10 m.
 */
const BIG = { x: 2902, z: -98 };
function bigShop(b: Kit): void {
  const g = 6.3, deck = 10.6, wood = 0x8d6a4c, light = 0xdfe2e2, roof = 0xcfd2d0;
  b.at(0, 0, 0, 7, () => {
    // Legs in rows, clear of the lanes.
    b.paint(0xa9adae);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 9; k++) if (k > 1 || i > 3) b.cyl(-33 + i * 13, g - 0.3, -56 + k * 13.6, 0.36, deck - g + 0.3, b.hi ? 8 : 4, 0.36, null);
    b.solid('Supermarket');
    // Upper floor.
    const hall: P2[] = [[-37.4, 57], [34.9, 57], [34.9, 14.3], [33.6, -5.7], [33.6, -59.5], [-37.4, -59.5]];
    b.paint(0x8f9492).cap(hall, deck - 0.9, true).solid(null);
    b.block(hall, deck - 0.9, 16.4, 'Supermarket');
    b.block([[-37.4, 57], [19.5, 57], [19.5, -59.5], [-37.4, -59.5]], 16.4, 19.9, 'Supermarket');
    // Walls: timber boards, glass and pale panels in turn. West front to the road.
    const west = -37.4;
    b.paint(wood, BOARDS, 4, 0.35).wall([west, -59.5], [west, 57], deck - 0.9, 19.2);
    for (const [z0, z1] of [[-52, -36], [27, 44]] as P2[]) shopfront(b, west - 0.04, deck, (z0 + z1) / 2, 270, z1 - z0, 7.4, 2);
    b.paint(light, METAL, 1.2).wall([19.5, 57], [19.5, -59.5], 16.4, 19.8);
    b.paint(0x4a4f52, BOARDS, 6, 0.6).wall([-37.4, 57], [19.5, 57], deck - 0.9, 19.4).paint(light, METAL, 1.2).wall([19.5, 57], [34.9, 57], deck - 0.9, 16.4);
    b.paint(0x5a5f62, BOARDS, 6, 0.6).wall([33.6, -59.5], [-37.4, -59.5], deck - 0.9, 19.4);
    shopfront(b, -10, deck, -59.55, 0, 26, 4.6, 2);
    b.paint(light, METAL, 1.2).wall([33.6, -5.7], [33.6, -59.5], deck - 0.9, 16.4).wall([34.9, 57], [34.9, 14.3], deck - 0.9, 16.4).wall([34.9, 14.3], [33.6, -5.7], deck - 0.9, 16.4);
    // White fins at the two western corners.
    b.paint(WHITE);
    const fins = b.hi ? 12 : 5;
    for (const s of [-1, 1]) for (let i = 0; i < fins; i++) {
      const y = deck + 0.4 + (i * 8) / fins;
      b.box(west + 3.4, y, s > 0 ? 57.5 : -60, 8.4, 0.28, 0.7).box(west - 0.45, y, s > 0 ? 53.2 : -55.7, 0.7, 0.28, 8.4);
    }
    // Big roof: slight ridge, wide edge, fan housings and skylights in rows.
    const e: P2[] = [[-39.6, 58.8], [20.2, 58.8], [20.2, -61.3], [-39.6, -61.3]];
    b.paint(0xeceeed).loft([e.map((p): P3 => [p[0], 19.3, p[1]]).reverse(), e.map((p): P3 => [p[0], 20, p[1]]).reverse()]);
    b.paint(0xb8bcbc).cap(e, 19.3, true);
    b.paint(roof, METAL, 1.4).quad([-39.6, 20, -61.3], [-39.6, 20, 58.8], [-6, 21.1, 58.8], [-6, 21.1, -61.3]).quad([20.2, 20, 58.8], [20.2, 20, -61.3], [-6, 21.1, -61.3], [-6, 21.1, 58.8]);
    b.paint(0xeceeed).tri([-39.6, 20, 58.8], [20.2, 20, 58.8], [-6, 21.1, 58.8]).tri([20.2, 20, -61.3], [-39.6, 20, -61.3], [-6, 21.1, -61.3]);
    b.paint(0xc3c7c6).quad([20.2, 16.5, -59.5], [20.2, 16.5, 57], [34.8, 16.5, 57], [34.8, 16.5, -59.5]);
    for (const x of [-28, -15, 0, 11]) for (const z of [-44, -20, 6, 32]) {
      const y = x < -6 ? 20 + ((x + 39.6) / 33.6) * 1.1 : 20 + ((20.2 - x) / 26.2) * 1.1;
      b.paint(0xe3e6e6).cyl(x, y - 0.2, z, 1.3, 1.5, b.hi ? 12 : 6, 1.1).paint(0x4c7f9e).cyl(x, y + 1.3, z, 1.35, 0.5, b.hi ? 12 : 6, 0.9);
    }
    for (const z of [-50, -32, -14, 24, 42]) plant(b, 27.5, 16.5, z, 4.4, 1.7, 7);
    // Low entrance strip in the west with stairs and lifts, down to the street.
    b.solid('Supermarket').paint(wood, BOARDS, 4, 0.35).box(-41.6, g - 0.3, -4.9, 8.4, 11.1, 61.6, 0xd4d7d6);
    b.solid(null).paint(0xeceeed).box(-42.4, 16.8, -4.9, 10.6, 0.5, 63.6);
    for (const [z, w] of [[-26, 14], [-4, 20], [18, 12]] as P2[]) shopfront(b, -45.8, g, z, 270, w, 9.4, 2);
    // Doors with a canopy.
    b.paint(0xeceeed).box(-47.4, g + 3.3, -4, 3.4, 0.3, 9);
    if (b.hi) for (const z of [-8, 0]) b.paint(0x8b9194).cyl(-48.7, g, z, 0.12, 3.3, 6);
    // Delivery yard on the upper level: open deck, gate wall, ramp.
    b.solid('Delivery yard').paint(0x9b9d9b).prism([[33.7, -5.8], [59.6, -5.8], [59.6, 14.3], [34.9, 14.3]], deck - 0.9, 15, 0xb9bdbc);
    b.prism([[34.9, 36.7], [52.4, 36.7], [52.4, 57], [34.9, 57]], deck - 0.9, 15.2, 0xb9bdbc).prism([[33.7, -55], [58, -55], [58, -5.8], [33.7, -5.8]], deck - 0.9, deck);
    b.solid(null).paint(light, METAL, 1.2).box(58, deck, -30, 0.3, 2.4, 49).box(46, deck, -55, 24, 2.4, 0.3);
    for (const x of [40, 50, 58]) for (const z of [-50, -34, -18, 8, 46]) if (x < 55 || z < 10) b.paint(0xa9adae).cyl(x, g - 0.3, z, 0.4, deck - g, b.hi ? 8 : 4, 0.4, null);
    b.paint(0x59636a, METAL, 0.5);
    for (const z of [-44, -36, -28, -20]) b.wall([33.75, z + 2.4], [33.75, z - 2.4], deck, deck + 4.2);
    // Lights under the shop, so that the car park is not a black hole at night.
    for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) b.lamp(-24 + i * 24, deck - 1.2, -46 + k * 23, 3, 0xf2f4ff);
    if (b.hi) {
      b.paint(0xf5f5f0).light(0xffffff, 2.4);
      for (let i = 0; i < 3; i++) for (let k = 0; k < 5; k++) b.box(-24 + i * 24, deck - 1.05, -46 + k * 23, 0.3, 0.1, 3);
      b.dark();
    }
  });
}

/**
 * Discount supermarket in a row of three equal shops under two round roofs. Outline: OpenStreetMap ways 1225293494 to
 * 1225293496. The roofs are at 11 m on the long sides and at 17 m in the middle of each half (LiDAR).
 */
const SMALL = { x: 2698.8, z: -131.4 };
function smallShop(b: Kit): void {
  const g = 6.2, half = 39, base = 0xc9b893, panel = 0xe6e7e4;
  b.at(0, 0, 0, 45, () => {
    const [z0, z1] = [-52, 51.8];
    b.solid('Shops').paint(base, BRICK).box(0, g, 0, half * 2, 4.6, z1 - z0, null).solid(null);
    // Two round roofs side by side, highest at the quarter points.
    const n = b.hi ? 9 : 4;
    const h = (t: number): number => (t < 0.5 ? 11.2 : 15) + (t < 0.5 ? Math.sin(t * Math.PI) * 5.9 : Math.sin((1 - t) * Math.PI) * 0 + (Math.sin(t * Math.PI) * 2.1));
    for (const s of [-1, 1]) {
      const at = (i: number): P2 => [s * (half * (1 - i / n) + (i === 0 ? 1.4 : 0)), i === 0 ? 11 : h(i / n)];
      for (let i = 0; i < n; i++) {
        const [p, q] = [at(i), at(i + 1)];
        b.paint(0xb9bfc1, METAL, 1.3);
        if (s > 0) b.quad([p[0], p[1], z1 + 0.8], [p[0], p[1], z0 - 0.8], [q[0], q[1], z0 - 0.8], [q[0], q[1], z1 + 0.8]);
        else b.quad([p[0], p[1], z0 - 0.8], [p[0], p[1], z1 + 0.8], [q[0], q[1], z1 + 0.8], [q[0], q[1], z0 - 0.8]);
        // End walls in pale panels below the curve, with a silver edge.
        b.paint(panel, METAL, 2.4);
        const [l, r] = s > 0 ? [q, p] : [p, q];
        const x = (v: number) => Math.max(-half, Math.min(half, v));
        b.quad([x(l[0]), g + 4.6, z1], [x(r[0]), g + 4.6, z1], [x(r[0]), r[1], z1], [x(l[0]), l[1], z1]).quad([x(r[0]), g + 4.6, z0], [x(l[0]), g + 4.6, z0], [x(l[0]), l[1], z0], [x(r[0]), r[1], z0]);
        b.paint(0xd7dbdc);
        for (const z of [z0 - 0.8, z1 + 0.8]) b.bar([p[0], p[1], z], [q[0], q[1], z], 0.5, 0.6);
        b.block([[Math.min(l[0], r[0]), z1], [Math.max(l[0], r[0]), z1], [Math.max(l[0], r[0]), z0], [Math.min(l[0], r[0]), z0]], g + 4.6, (p[1] + q[1]) / 2, 'Shops');
      }
      b.paint(panel, METAL, 2.4);
      if (s > 0) b.wall([half + 0.02, z1], [half + 0.02, z0], g + 4.6, 11.2);
      else b.wall([-half - 0.02, z0], [-half - 0.02, z1], g + 4.6, 11.2);
    }
    // Skylight strips.
    b.paint(0xdfe6e8);
    if (b.hi) for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.box(s * 24, 16.75, -46 + i * 11.5, 5, 0.35, 1.3);
    // Fronts to the car park in the south-east. The first unit is the discount shop: a wide glass corner and a dark blue-grey band.
    for (const [i, tone] of [[-1, 0x2f4858], [0, 0x6c4a5e], [1, 0x3c5a48]] as P2[]) {
      const z = i * 34.6;
      b.solid('Shops').paint(panel, METAL, 1.6).box(half + 1, g, z, 3, 6.4, 24, 0xc9cdcd).solid(null);
      shopfront(b, half + 2.5, g + 0.1, z, 90, 18, 3.4, 1.8);
      b.paint(tone).box(half + 2.6, g + 4.1, z, 0.3, 1.7, 24.2);
      b.paint(0xd7dbdc).box(half + 4, g + 3.75, z, 3.4, 0.25, 24.2);
      if (b.hi) for (const e of [-11, -4, 4, 11]) b.paint(0x8b9194).cyl(half + 5.4, g, z + e, 0.11, 3.75, 6);
      b.lamp(half + 4, g + 3.6, z - 6, 2.6, 0xfff0d8).lamp(half + 4, g + 3.6, z + 6, 2.6, 0xfff0d8);
      b.paint(0x59636a, METAL, 0.5).wall([-half - 0.08, z - 4], [-half - 0.08, z + 4], g, g + 4.2);
    }
    // Trolley shelter beside the first door.
    trolleys(b, half + 4.2, g, -49.5, 0, 6);
  });
}

export const models: Model[] = [
  { id: 'st-marys-church', ...MARY, size: 40, build: stMarys },
  { id: 'carnegie-library', ...LIBRARY, size: 22, build: library },
  { id: 'kingston-prison', ...PRISON, size: 80, build: prison },
  { id: 'fratton-superstore', ...BIG, size: 70, build: bigShop },
  { id: 'fratton-shops', ...SMALL, size: 65, build: smallShop },
];
