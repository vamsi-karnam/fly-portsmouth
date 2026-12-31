/**
 * Brings src/landmarks/footprints.json into the packed city files without a new build: a new landmark model needs its plot
 * free, and nothing else in the city changes. The full build (regions.py) comes to the same result, and a second run changes nothing.
 *
 *     node tools/citydata/apply_footprints.ts [folder of the city]
 *
 * Buildings on the ground of a model get the flag "landmark", so the game does not draw them and nobody can stand on them.
 * So does a whole row of houses. Houses at the end of a longer row are left out, and trees too.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { pathToFileURL } from 'node:url';
import { pass, readPlain, unsqueeze, type City } from '../../src/core/squeeze/file.ts';
import { Packer, squeeze } from './squeeze.ts';

const LANDMARK = 1;
/** Bits of a house in a row that tell where its rear wing is. */
const WINGS = 3;
type Ring = [number, number][];
interface Footprint { id: string; osm: string[]; area?: Ring[] }

/** True when the point lies in the ring. */
export function inRing(ring: Ring, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

/** Running totals of a column that holds steps. */
const totals = (c: Int32Array): Int32Array => {
  const out = c.slice();
  for (let i = 1; i < out.length; i++) out[i] = out[i]! + out[i - 1]!;
  return out;
};

/** True when a model stands on the middle of a building, or on more than half of its ground. */
function covered(xs: number[], zs: number[], hit: (x: number, z: number) => boolean): boolean {
  const mean = (v: number[]) => v.reduce((a, w) => a + w, 0) / v.length;
  if (hit(mean(xs), mean(zs))) return true;
  const ring = xs.map((x, i): [number, number] => [x, zs[i]!]);
  const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const step = Math.max(1, Math.max(east - west, south - north) / 24);
  let all = 0, inside = 0;
  for (let x = west + step / 2; x < east; x += step) for (let z = north + step / 2; z < south; z += step) {
    if (!inRing(ring, x, z)) continue;
    all++;
    if (hit(x, z)) inside++;
  }
  return inside * 2 > all;
}

/** Changes the columns of one region. Returns what it changed. */
export function clearPlots(city: City, rings: readonly Ring[]): { buildings: number; houses: number; trees: number } {
  const c = city.columns, changed = { buildings: 0, houses: 0, trees: 0 };
  const plots = rings.map((ring) => {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    return { ring, west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) };
  });
  const hit = (x: number, z: number) => plots.some((p) => x > p.west && x < p.east && z > p.north && z < p.south && inRing(p.ring, x, z));

  const n = c.n!, x0 = totals(c.x!), z0 = totals(c.z!);
  for (let b = 0, d = 0; b < n.length; b++) {
    const xs = [x0[b]! / 10], zs = [z0[b]! / 10], steps: [number, number][] = [];
    for (let k = 0; k < n[b]! - 1; k++) {
      const back = k >= 2 && k < n[b]! - 1 ? steps[k - 2]! : [0, 0];
      steps.push([c.dx![d + k]! - back[0]!, c.dz![d + k]! - back[1]!]);
      xs.push(xs[k]! + steps[k]![0] / 10);
      zs.push(zs[k]! + steps[k]![1] / 10);
    }
    d += n[b]! - 1;
    if (c.flags![b]! & LANDMARK || !covered(xs, zs, hit)) continue;
    c.flags![b] = c.flags![b]! | LANDMARK;
    changed.buildings++;
  }

  if (c.rN?.length) {
    const X = totals(c.rX!), Z = totals(c.rZ!), B = totals(c.rB!), out: number[] = [];
    for (let r = 0, first = 0, many = 0; r < c.rN.length; first += many, r++) {
      many = c.rN[r]!;
      if (c.rL![r]! & LANDMARK) continue;
      const ux = c.rU![r]!, uz = c.rV![r]!, l = Math.hypot(ux, uz) || 1, deep = c.rD![r]! / 2;
      const free = Array.from({ length: many }, (_, q) => {
        const f = (q + 0.5) / many;
        return !hit((X[r]! + ux * f + (uz / l) * deep) / 10, (Z[r]! + uz * f - (ux / l) * deep) / 10);
      });
      const from = free.indexOf(true), to = free.lastIndexOf(true) + 1;
      if (from < 0) {
        c.rL![r] = c.rL![r]! | LANDMARK;
        // The flag of a row does not reach the rear wings, so these go.
        for (let q = first; q < first + many; q++) c.hs![q] = c.hs![q]! & ~WINGS;
        changed.houses += many;
      } else if (to - from < many) {
        // The same line of houses, a few houses shorter.
        X[r] = X[r]! + Math.round((ux * from) / many);
        Z[r] = Z[r]! + Math.round((uz * from) / many);
        c.rU![r] = Math.round((ux * (to - from)) / many);
        c.rV![r] = Math.round((uz * (to - from)) / many);
        for (let q = 0; q < many; q++) if (q < from || q >= to) out.push(first + q);
        B[r] = B[r]! + Math.round((c.rS![r]! * from) / many);
        c.rS![r] = Math.round((c.rS![r]! * (to - from)) / many);
        c.rN[r] = to - from;
        changed.houses += many - to + from;
      }
      if (free.slice(from, to).includes(false)) throw new Error(`a model stands in the middle of the row at ${X[r]! / 10}, ${Z[r]! / 10}`);
    }
    if (out.length) {
      const steps = (v: Int32Array) => v.map((w, i) => w - (i ? v[i - 1]! : 0));
      c.rX = steps(X);
      c.rZ = steps(Z);
      c.rB = steps(B);
      for (const name of ['hw', 'hc', 'hs']) c[name] = c[name]!.filter((_, i) => !out.includes(i));
      for (const s of city.sections) if (['hw', 'hc', 'hs'].includes(s.name)) s.length -= out.length;
    }
  }

  if (c.tx?.length) {
    const X = totals(c.tx), Z = totals(c.tz!);
    const keep = [...X.keys()].filter((i) => !hit(X[i]! / 2, Z[i]! / 2));
    if (keep.length < X.length) {
      changed.trees = X.length - keep.length;
      const steps = (v: Int32Array) => Int32Array.from(keep, (i, k) => v[i]! - (k ? v[keep[k - 1]!]! : 0));
      c.tx = steps(X);
      c.tz = steps(Z);
      c.th = Int32Array.from(keep, (i) => c.th![i]!);
      c.tk = Int32Array.from(keep, (i) => c.tk![i]!);
      for (const s of city.sections) if (s.name in { tx: 1, tz: 1, th: 1, tk: 1 }) s.length = keep.length;
    }
  }
  return changed;
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) {
  const folder = argv[2] ?? 'city';
  const rings = (JSON.parse(readFileSync('src/landmarks/footprints.json', 'utf8')) as Footprint[]).flatMap((f) => f.area ?? []);
  const place = join(folder, 'manifest.json'), manifest = JSON.parse(readFileSync(place, 'utf8')) as { regions: { i: number; j: number; buildings: number }[] };
  let bytes = 0;
  for (const name of readdirSync(folder).filter((f) => /^region_.*\.fpb$/.test(f))) {
    const old = readFileSync(join(folder, name)), city = readPlain(unsqueeze(old));
    const { buildings, houses, trees } = clearPlots(city, rings);
    if (buildings + houses + trees === 0) continue;
    const packer = new Packer();
    pass(packer, city);
    // Through the plain form once more: squeeze() proves that the packed file gives it back byte for byte.
    const file = squeeze(unsqueeze(Uint8Array.from([0x46, 0x50, 0x42, 0x32, ...packer.end()])));
    writeFileSync(join(folder, name), file);
    bytes += file.length - old.length;
    const { i, j } = city.meta as { i: number; j: number }, { n, hs } = city.columns;
    manifest.regions.find((r) => r.i === i && r.j === j)!.buildings = n!.length + (hs?.length ?? 0) + (hs?.filter((h) => h & WINGS).length ?? 0);
    console.log(`${name}: ${buildings} buildings, ${houses} houses in rows, ${trees} trees; ${old.length} -> ${file.length} bytes`);
  }
  writeFileSync(place, `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`all: ${bytes >= 0 ? '+' : ''}${bytes} bytes`);
}
