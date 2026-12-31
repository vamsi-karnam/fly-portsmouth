/**
 * Packs the city files of a build for the game: from gzip ("FPB1") to the coder in src/core/squeeze ("FPB2"). Unpacks each
 * result again and compares it with the source, byte for byte, so a file that would lose something is never written.
 *
 *     node tools/citydata/squeeze.ts <folder of the build> <folder for the packed files>
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Coder } from '../../src/core/squeeze/coder.ts';
import { pass, readPlain, unsqueeze } from '../../src/core/squeeze/file.ts';

/** Writes bits where the coder of the game reads them. */
export class Packer extends Coder {
  private readonly out: number[] = [];
  private low = 0;
  private range = 0x7fffffff;
  private held = 0;
  private waiting = 0;

  constructor() {
    super(new Uint8Array(0));
  }

  protected override code(b: number, chance: number): number {
    const bound = Math.imul(this.range >>> 16, chance);
    if (b) this.range = bound;
    else {
      this.low += bound;
      this.range -= bound;
    }
    while (this.range < 0x800000) {
      this.range <<= 8;
      this.shift();
    }
    return b;
  }

  /** The top byte leaves when no carry can change it any more. */
  private shift(): void {
    if (this.low < 0xff000000 || this.low > 0xffffffff) {
      const carry = this.low > 0xffffffff ? 1 : 0;
      if (this.waiting) this.out.push((this.held + carry) & 255);
      for (; this.waiting > 1; this.waiting--) this.out.push((255 + carry) & 255);
      this.waiting = 0;
      this.held = Math.floor(this.low / 0x1000000) & 255;
    }
    this.waiting++;
    this.low = (this.low % 0x1000000) * 256;
  }

  end(): Uint8Array {
    for (let k = 0; k < 5; k++) this.shift();
    // The reader takes missing bytes as 0.
    while (this.out.at(-1) === 0) this.out.pop();
    return Uint8Array.from(this.out);
  }
}

export function squeeze(raw: ArrayBuffer): Uint8Array {
  const packer = new Packer();
  pass(packer, readPlain(raw));
  const body = packer.end(), file = new Uint8Array(4 + body.length);
  file.set([0x46, 0x50, 0x42, 0x32]);
  file.set(body, 4);
  if (Buffer.compare(Buffer.from(unsqueeze(file)), Buffer.from(raw))) throw new Error('the packed file does not give back the source');
  return file;
}

if (import.meta.url === pathToFileURL(argv[1] ?? '').href) {
  const [from, to] = argv.slice(2);
  if (!from || !to) throw new Error('usage: node tools/citydata/squeeze.ts <from> <to>');
  mkdirSync(to, { recursive: true });
  let before = 0, after = 0;
  for (const name of readdirSync(from).filter((f) => f.endsWith('.fpb'))) {
    const source = readFileSync(join(from, name)), plain = gunzipSync(source);
    const packed = squeeze(plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.length) as ArrayBuffer);
    writeFileSync(join(to, name), packed);
    before += source.length;
    after += packed.length;
    console.log(`${name}: ${source.length} -> ${packed.length}`);
  }
  console.log(`all: ${before} -> ${after} bytes, each file compared with its source`);
}
