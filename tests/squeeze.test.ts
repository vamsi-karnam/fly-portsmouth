/** The coder of the city files: what goes in comes out, also at the edges, and in the same way in every browser. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { Coder } from '../src/core/squeeze/coder';
import { unsqueeze } from '../src/core/squeeze/file';
import { Packer, squeeze } from '../tools/citydata/squeeze';

const EDGES = [0, 1, -1, 2, 3, -3, 4, 7, -7, 8, 9, -8, 15, 16, 127, -128, 255, 256, 32767, -32768, 65535, 262143, -262143];

describe('the coder', () => {
  it('gives back numbers, codes and plain bits', () => {
    const random = new Rng(5), values = [...EDGES, ...Array.from({ length: 4000 }, () => Math.round((random.next() - 0.5) * 2 ** (random.next() * 17)) + 0)];
    const run = (coder: Coder, v: readonly number[]) => v.map((n, i) => {
      coder.look(i % 7, 1 + (i % 5), i % 3, v.length, i & 1, 0, 9);
      const back = coder.number(n);
      coder.look(20, 2, i % 5, 1);
      const code = coder.symbol(Math.abs(n) & 255, 8), small = coder.symbol(Math.abs(n) & 7, 3);
      return [back, code, small, coder.plain(Math.abs(n) & 1023, 10), coder.flag(n === 0 ? 1 : 0, 3)];
    });
    const packer = new Packer(), wrote = run(packer, values);
    const read = run(new Coder(packer.end()), values.map(() => 0));
    expect(read).toEqual(wrote);
    expect(read.map((r) => r[0])).toEqual(values);
  });

  it('packs what repeats to almost nothing', () => {
    const packer = new Packer();
    for (let i = 0; i < 20_000; i++) {
      packer.look(0, 2, i % 4, 0);
      packer.number([5, -3, 0, 12][i % 4]!);
    }
    expect(packer.end().length).toBeLessThan(160);
  });

  it('carries through long rows of full bytes', () => {
    // Chances at the limit push the lower end of the range close to the next byte again and again.
    for (let seed = 1; seed < 40; seed++) {
      const random = new Rng(seed), bits = Array.from({ length: 3000 }, () => (random.next() < 0.004 ? 1 : 0));
      const packer = new Packer();
      for (const b of bits) packer.flag(b, 1);
      const reader = new Coder(packer.end());
      expect(bits.map(() => reader.flag(0, 1))).toEqual(bits);
    }
  });
});

describe('a packed file', () => {
  it('is the same again after unpacking and packing', () => {
    for (const name of ['places', 'region_-3_-2', 'region_3_0']) {
      const file = new Uint8Array(readFileSync(`city/${name}.fpb`));
      expect(Buffer.compare(squeeze(unsqueeze(file)), file)).toBe(0);
    }
  });

  it('has the content that the build wrote', () => {
    // The hash of the plain places file. A change of the coder must not change it; a new build of the city does.
    expect(createHash('sha256').update(new Uint8Array(unsqueeze(new Uint8Array(readFileSync('city/places.fpb'))))).digest('hex').slice(0, 16)).toBe('3fcbb61a90196276');
  });

  it('refuses other files', () => {
    expect(() => unsqueeze(new Uint8Array([1, 2, 3, 4, 5]))).toThrow('FPB2');
  });
});
