/**
 * Second step of the railway data: smooth lines with heights.
 *
 *   node tools/rail/heights.mjs C:/tmp/fp/rail-tmp/plan.json
 *
 * Reads the plan of track.py and the packed city files, and writes src/rail/tables/track.ts. The heights come from the drawn
 * ground and bridge decks: the line never goes below them, fills the dips under short bridges and has gentle slopes. Two
 * places are set by hand, because their station models stand higher than the ground: the harbour pier and the viaduct of
 * Portsmouth & Southsea. At the level crossing of Cosham the rails lie in the road.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'vite';

const STEP = 8, KNOT = 40;
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const load = (name) => vite.ssrLoadModule(name);
const { readCity } = await load('/tests/city-file.ts');
const { decodeGround, decodePlaces, decodeRoads, decodeTerrain, ROAD } = await load('/src/core/city.ts');
const { prepare } = await load('/src/world/build/prepare.ts');
const { triangleHeight } = await load('/src/world/build/heights.ts');
const file = (name) => readCity(`city/${name}.fpb`);
const roads = decodeRoads(file('roads')), terrain = decodeTerrain(file('terrain'));
const { land, deck } = prepare({ terrain, roads, ground: decodeGround(file('ground')), places: decodePlaces(file('places')) });
terrain.h = land;
await vite.close();
const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));

// Decks of railway bridges.
const { start, xs, zs } = roads.lines;
const spans = [];
for (let e = 0; e < roads.count; e++) {
  if (roads.cls[e] !== ROAD.rail || Number.isNaN(deck[start[e]])) continue;
  for (let k = start[e]; k < start[e + 1] - 1; k++) spans.push([xs[k], zs[k], xs[k + 1], zs[k + 1], deck[k], deck[k + 1]]);
}
function deckAt(x, z) {
  let near = 2.2, y = NaN;
  for (const [ax, az, bx, bz, ya, yb] of spans) {
    const ex = bx - ax, ez = bz - az;
    const u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    const d = Math.hypot(x - ax - ex * u, z - az - ez * u);
    if (d < near) [near, y] = [d, ya + (yb - ya) * u];
  }
  return y;
}

// The network as points every 8 m. Points at the ends of the pieces are shared.
const points = [], at = new Map();
const add = (x, z, share) => {
  const key = `${x.toFixed(1)},${z.toFixed(1)}`;
  if (share && at.has(key)) return at.get(key);
  points.push({ x, z, to: [] });
  if (share) at.set(key, points.length - 1);
  return points.length - 1;
};
const link = (a, b) => { points[a].to.push(b); points[b].to.push(a); };
const pieces = plan.pieces.map((line) => {
  const s = [0];
  for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = s.at(-1), n = Math.max(1, Math.round(total / STEP));
  const ids = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (i < line.length - 2 && s[i + 1] < d) i++;
    const t = (d - s[i]) / (s[i + 1] - s[i] || 1);
    ids.push(add(line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t, k === 0 || k === n));
    if (k) link(ids[k - 1], ids[k]);
  }
  return ids;
});

/** Mean of the neighbours: at a switch the two branches count as one side. */
function mean(p, get) {
  if (p.to.length < 2) return get(p);
  if (p.to.length === 2) return (get(points[p.to[0]]) + get(points[p.to[1]])) / 2;
  const q = p.to.map((i) => points[i]);
  let side = q[0], best = 2;
  for (const a of q) {
    // The stem is the neighbour that lies opposite to all the others.
    const worst = Math.max(...q.filter((b) => b !== a).map((b) => ((a.x - p.x) * (b.x - p.x) + (a.z - p.z) * (b.z - p.z)) / (Math.hypot(a.x - p.x, a.z - p.z) * Math.hypot(b.x - p.x, b.z - p.z))));
    if (worst < best) [best, side] = [worst, a];
  }
  const rest = q.filter((a) => a !== side);
  return (get(side) + rest.reduce((sum, a) => sum + get(a), 0) / rest.length) / 2;
}
const relax = (keys, share) => {
  const next = points.map((p) => keys.map((k) => p[k] + (mean(p, (q) => q[k]) - p[k]) * share));
  points.forEach((p, i) => keys.forEach((k, j) => { p[k] = next[i][j]; }));
};
for (let pass = 0; pass < 5; pass++) relax(['x', 'z'], 0.5);

/** Height of the rail head where a station model gives it. */
const pinned = (x, z) =>
  x < 175 && z < -40 && z > -140 ? 5.0
  : x > 1085 && x < 1250 && z > (x < 1190 ? -262 : -253) && z < -230 ? 9.72
  : NaN;
for (const p of points) {
  let g = -Infinity;
  for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) g = Math.max(g, triangleHeight(terrain, p.x + dx, p.z + dz));
  const d = deckAt(p.x, p.z);
  p.pin = pinned(p.x, p.z);
  // The level crossing at Cosham: the rails lie in the road.
  if (Math.hypot(p.x - 2721, p.z + 5127) < 14) p.pin = g + 0.1;
  p.raw = (Number.isNaN(d) ? g : Math.max(d + 0.04, g)) + 0.34;
  p.ground = p.raw;
}
// Tracks that lie side by side get the same height, unless one of them is on the viaduct.
points.forEach((p) => { p.beside = points.filter((q) => Math.abs(q.x - p.x) < 13 && Math.abs(q.z - p.z) < 13 && Math.hypot(q.x - p.x, q.z - p.z) < 9); });
for (const p of points) p.high = Math.max(...p.beside.map((q) => q.raw));
for (const p of points) p.y = Number.isNaN(p.pin) ? p.high : p.pin;
for (let pass = 0; pass < 160; pass++) {
  relax(['y'], 0.5);
  for (const p of points) p.y = Number.isNaN(p.pin) ? Math.max(p.y, p.high - 0.1) : p.pin;
}
for (let pass = 0; pass < 3; pass++) {
  const next = points.map((p) => p.beside.reduce((sum, q) => sum + q.y, 0) / p.beside.length);
  points.forEach((p, i) => { if (Number.isNaN(p.pin)) p.y = next[i]; });
  for (let k = 0; k < 3; k++) relax(['y'], 0.5);
}
for (const p of points) if (!Number.isNaN(p.pin)) p.y = p.pin;
for (let k = 0; k < 6; k++) relax(['y'], 0.5);

let low = 0, steep = 0;
for (const p of points) {
  low = Math.max(low, p.ground - 0.34 - p.y);
  for (const i of p.to) if (p.x < 6700) steep = Math.max(steep, Math.abs(points[i].y - p.y) / Math.hypot(points[i].x - p.x, points[i].z - p.z));
}
console.log(`${points.length} points, ${pieces.length} pieces, ground above the rail by ${low.toFixed(2)} m at most, steepest slope ${(steep * 100).toFixed(1)} %`);

// Knots about every 40 m. Steps of steps are small, so most of them need one or two characters.
const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
/** Signed number in groups of five bits, the last group first; the sixth bit says that more follow. */
const code = (n) => {
  let v = n < 0 ? -n * 2 - 1 : n * 2, out = '';
  do { out += ABC[(v & 31) | (v > 31 ? 32 : 0)]; v >>= 5; } while (v);
  return out;
};
const knots = pieces.map((ids) => {
  const n = Math.max(1, Math.round(((ids.length - 1) * STEP) / KNOT));
  return Array.from({ length: n + 1 }, (_, k) => {
    const f = ((ids.length - 1) * k) / n, i = Math.min(ids.length - 2, Math.floor(f)), t = f - i;
    return ['x', 'z', 'y'].map((c, j) => Math.round((points[ids[i]][c] * (1 - t) + points[ids[i + 1]][c] * t) * (j === 2 ? 20 : 20)));
  });
});
const text = knots.map((line) => [0, 1, 2].map((c) => {
  let last = 0, step = 0;
  return line.map((k, i) => {
    const d = k[c] - last, out = code(i > 1 && c < 2 ? d - step : d);
    [last, step] = [k[c], d];
    return out;
  }).join('');
}).join(' '));
const routes = Object.entries(plan.routes).map(([name, list]) => `${name}:${list.join(',')}`).join(' ');
mkdirSync('src/rail/tables', { recursive: true });
writeFileSync('src/rail/tables/track.ts', `/**
 * Railway lines of the city. Made by tools/rail/track.py and tools/rail/heights.mjs; do not edit by hand.
 * Lines: (c) OpenStreetMap contributors, ODbL. Heights: from the terrain of the game (Environment Agency LIDAR).
 *
 * One entry per piece: x, z and rail head height of its knots in 1/20 m, as steps (x and z: steps of steps).
 */
export const PIECES = ${JSON.stringify(text.join('|'))};
/** Pieces of each running line; ~n is piece n backwards. */
export const ROUTES = ${JSON.stringify(routes)};
`);
console.log(`${knots.reduce((s, k) => s + k.length, 0)} knots, ${text.join('|').length} characters, routes ${routes.length}`);
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(pieces.map((ids) => ids.map((i) => { const p = points[i]; return [p.x, p.z, p.y, p.ground - 0.34]; }))));
