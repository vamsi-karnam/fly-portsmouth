/**
 * The outer layer of a city file: "FPB2" and then one stream of the coder with the header and all columns. unsqueeze() gives
 * back the plain "FPB1" file, byte for byte, as the build wrote it. See docs/data-format.md.
 */
import { Coder } from './coder.ts';
import { columns, text, type Columns } from './columns.ts';

/** The sections of each kind of file, in their order. A digit: numbers in so many byte columns ("x3" = xl, xh, xt). */
const SECTIONS: Record<string, string> = {
  terrain: 'h2 far2',
  roads: 'n dx2 dz2 a2 b3 nodeX3 nodeZ3 cls width lanesF lanesB speed layer flags2 flow2 name2 cEdge2 cAt2 cType cDir cGroup2',
  ground: 'n x3 z3 dx2 dz2 type ring cn cx3 cz3 cdx2 cdz2 ckind bx bz',
  places: 'type yaw x3 z3 name2',
  region: 'n x3 z3 dx2 dz2 base2 eaves2 rise roof ridge type wall roofColour flags rX3 rZ3 rU2 rV2 rB2 rD rN rE rR rF rT rL rG rH rS hw hc hs tx3 tz3 th tk',
};
const KINDS = Object.keys(SECTIONS);
const TYPES = [['i8', 1], ['u8', 1], ['i16', 2], ['u16', 2], ['i32', 4]] as const;
const MAGIC = 0x46504231;

interface Section {
  name: string;
  /** Number of byte columns, or 0 for a plain section. */
  split: number;
  /** Place in TYPES. */
  type: number;
  /** -1: the file does not have this section. */
  length: number;
  /** Bits of the largest number, for columns of codes. */
  bits: number;
}
export interface City {
  kind: string;
  meta: unknown;
  sections: Section[];
  columns: Columns;
}

const list = (kind: string): Section[] => SECTIONS[kind]!.split(' ').map((word) => {
  const split = Number(/\d$/.exec(word)?.[0] ?? 0);
  return { name: split ? word.slice(0, -1) : word, split, type: 1, length: -1, bits: 0 };
});

/** The whole file goes through the coder. Unpacking starts with an empty city, packing with a full one. */
export function pass(coder: Coder, city?: City): City {
  const kind = KINDS[coder.plain(city ? KINDS.indexOf(city.kind) : 0, 3)]!;
  const words = city ? new TextEncoder().encode(JSON.stringify(city.meta)) : new Uint8Array(0);
  const letters = coder.plain(words.length, 24);
  const bytes = city ? words : new Uint8Array(letters);
  text(coder, bytes);
  const meta: unknown = JSON.parse(new TextDecoder().decode(bytes));
  const sections = list(kind), cols: Columns = {};
  let before = 0;
  for (const [i, s] of sections.entries()) {
    const from = city?.sections[i];
    const same = coder.plain(from && from.length === before ? 1 : 0, 1);
    s.length = before = same ? before : coder.plain((from?.length ?? 0) + 1, 24) - 1;
    if (!s.split) {
      s.type = coder.plain(from?.type ?? 0, 3);
      s.bits = coder.plain(from?.bits ?? 0, 4);
    }
    if (s.length >= 0) cols[s.name] = city ? city.columns[s.name]!.slice() : new Int32Array(s.length);
  }
  columns(coder, kind, meta, cols, (name) => sections.find((s) => s.name === name)!.bits);
  return { kind, meta, sections, columns: cols };
}

/** Unpacks an "FPB2" file. */
export function unsqueeze(data: Uint8Array): ArrayBuffer {
  if (data[0] !== 0x46 || data[1] !== 0x50 || data[2] !== 0x42 || data[3] !== 0x32) throw new Error('not an FPB2 file');
  return plainFile(pass(new Coder(data.subarray(4))));
}

function plainFile({ kind, meta, sections, columns: cols }: City): ArrayBuffer {
  const parts: { type: number; from: Int32Array; shift: number; at: number }[] = [];
  const header: Record<string, [string, number, number]> = {};
  let size = 0;
  for (const s of sections) {
    if (s.length < 0) continue;
    const [code, wide] = TYPES[s.type]!;
    for (let k = 0; k < Math.max(1, s.split); k++) {
      size = (size + 3) & ~3;
      header[s.split ? s.name + 'lht'[k] : s.name] = [code, size, s.length];
      parts.push({ type: s.type, from: cols[s.name]!, shift: k * 8, at: size });
      size += s.length * wide;
    }
  }
  const head = new TextEncoder().encode(JSON.stringify({ kind, meta, sections: header }));
  const start = (8 + head.length + 3) & ~3;
  const out = new ArrayBuffer(start + size), view = new DataView(out);
  view.setUint32(0, MAGIC);
  view.setUint32(4, head.length, true);
  new Uint8Array(out, 8).set(head);
  for (const { type, from, shift, at } of parts) {
    const n = from.length, place = start + at;
    if (type < 2) {
      const to = new Uint8Array(out, place, n);
      for (let i = 0; i < n; i++) to[i] = from[i]! >> shift;
    } else if (type < 4) new Uint16Array(out, place, n).set(from);
    else new Int32Array(out, place, n).set(from);
  }
  return out;
}

/** Reads a plain "FPB1" file for the packer. */
export function readPlain(raw: ArrayBuffer): City {
  const view = new DataView(raw);
  if (view.getUint32(0) !== MAGIC) throw new Error('not an FPB1 file');
  const length = view.getUint32(4, true), start = (8 + length + 3) & ~3;
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, length))) as { kind: string; meta: unknown; sections: Record<string, [string, number, number]> };
  const sections = list(header.kind), cols: Columns = {};
  const read = (name: string): [Int32Array, number] | null => {
    const entry = header.sections[name];
    if (!entry) return null;
    const type = TYPES.findIndex((t) => t[0] === entry[0]);
    const Kind = [Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array][type]!;
    return [Int32Array.from(new Kind(raw, start + entry[1], entry[2])), type];
  };
  for (const s of sections) {
    const found = read(s.split ? `${s.name}l` : s.name);
    if (!found) continue;
    const [low] = found;
    s.type = found[1];
    s.length = low.length;
    if (s.split) {
      const high = read(`${s.name}h`)![0], top = s.split > 2 ? read(`${s.name}t`)![0] : null;
      for (let i = 0; i < low.length; i++) low[i] = top ? ((low[i]! | (high[i]! << 8) | (top[i]! << 16)) << 8) >> 8 : ((low[i]! | (high[i]! << 8)) << 16) >> 16;
    } else s.bits = low.reduce((most, v) => Math.max(most, 32 - Math.clz32(v)), 1) & 15;
    cols[s.name] = low;
  }
  return { kind: header.kind, meta: header.meta, sections, columns: cols };
}
