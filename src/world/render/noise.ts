/** One tiling noise texture for all shaders. R and G: soft noise at two scales, B: white grain, A: cell pattern (pebbles). */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { Rng } from '../../core/rng';

export function noiseTexture(size = 256): DataTexture {
  const rng = new Rng(4711);
  const layer = (cells: number, octaves: number): Float32Array => {
    const out = new Float32Array(size * size);
    let amplitude = 0.5;
    for (let o = 0; o < octaves; o++, cells *= 2, amplitude *= 0.5) {
      const n = Math.min(cells, size);
      const lattice = Float32Array.from({ length: n * n }, () => rng.next());
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * n;
        const iy = Math.floor(fy);
        const ty = smooth(fy - iy);
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * n;
          const ix = Math.floor(fx);
          const tx = smooth(fx - ix);
          const a = lattice[iy * n + ix]!, b = lattice[iy * n + ((ix + 1) % n)]!;
          const c = lattice[((iy + 1) % n) * n + ix]!, d = lattice[((iy + 1) % n) * n + ((ix + 1) % n)]!;
          out[y * size + x]! += amplitude * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
        }
      }
    }
    return stretch(out);
  };
  const soft = layer(4, 6);
  const fine = layer(16, 4);
  const cells = pebbles(size, 26, rng);
  const data = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    data[k * 4] = soft[k]! * 255;
    data[k * 4 + 1] = fine[k]! * 255;
    data[k * 4 + 2] = rng.next() * 255;
    data[k * 4 + 3] = cells[k]! * 255;
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function stretch(values: Float32Array): Float32Array {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < values.length; i++) values[i] = (values[i]! - lo) / (hi - lo);
  return values;
}

/** Distance to the edge of round cells: bright stones with dark gaps. */
function pebbles(size: number, n: number, rng: Rng): Float32Array {
  const px = Float32Array.from({ length: n * n }, () => rng.next());
  const py = Float32Array.from({ length: n * n }, () => rng.next());
  const tone = Float32Array.from({ length: n * n }, () => 0.55 + rng.next() * 0.45);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * n, fy = (y / size) * n;
      const cx = Math.floor(fx), cy = Math.floor(fy);
      let first = 9, second = 9, shade = 1;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = ((cy + j + n) % n) * n + ((cx + i + n) % n);
          const d = Math.hypot(cx + i + px[k]! - fx, cy + j + py[k]! - fy);
          if (d < first) {
            second = first;
            first = d;
            shade = tone[k]!;
          } else if (d < second) second = d;
        }
      }
      out[y * size + x] = Math.min(1, (second - first) * 2.6) * shade;
    }
  }
  return out;
}
