/**
 * The number coder behind the city files. gzip looks for repeated text, but the city is numbers: steps between houses, heights,
 * colours. This coder guesses each bit from what it saw in similar places before, mixes several guesses, and stores only how
 * wrong the mix was ("context mixing" with an arithmetic coder). The files are a third smaller than with gzip.
 *
 * The packer in tools/citydata/squeeze.ts runs the same code and must reach the same guesses, bit for bit, in every browser.
 * So this file uses integers, + - * / and tables made from them, and never Math.exp, Math.log or Math.pow.
 */

/** Size of the table of guesses: 2^19 entries. */
const TABLE = 19;
/** The most contexts for one value, and the sets of mixer weights for one kind of value. */
export const MOST = 5;
const SETS = 16;
const KINDS = 80;
/** How fast the mixer learns. */
const PACE = 0.02;
/** A guess rests on at most this many observations, so it can still follow a change. */
const MEMORY = 255;
const PHI = 0x9e3779b1 | 0;

/** p = 1 / (1 + e^-x) for x = (i - 4096) / 256. */
const SQUASH = new Float64Array(8193);
/** The inverse for p = (i + 0.5) / 4096. */
const STRETCH = new Float64Array(4096);
{
  let root = 1;
  for (let k = 12, term = 1 / 256; k > 0; k--) root = 1 + (root * term) / k;
  for (let i = 0, power = 1; i <= 4096; i++, power *= root) {
    SQUASH[4096 + i] = power / (1 + power);
    SQUASH[4096 - i] = 1 / (1 + power);
  }
  for (let i = 0, at = 0; i < 4096; i++) {
    const p = (i + 0.5) / 4096;
    while (SQUASH[at + 1]! < p) at++;
    STRETCH[i] = (at + (p - SQUASH[at]!) / (SQUASH[at + 1]! - SQUASH[at]!) - 4096) / 256;
  }
}
/** Step of a guess after n observations, for 22-bit chances. See update in bit(). */
const STEP = Int32Array.from({ length: MEMORY + 1 }, (_, n) => 16384 / (2 * n + 3));

const RANGE = 0, CODE = 1, AT = 2;

export class Coder {
  /** Chance of a 1 in the upper 22 bits, number of observations in the lower 10. */
  private readonly table = new Int32Array(1 << TABLE).fill(1 << 31);
  private readonly weights = new Float64Array(KINDS * SETS * MOST).fill(0.3);
  private readonly quick = new Int32Array(64).fill(1 << 31);
  private readonly key = new Int32Array(MOST);
  private readonly place = new Int32Array(MOST);
  private readonly input = new Float64Array(MOST);
  private contexts = 0;
  private first = 0;
  /** The state of the arithmetic coder. */
  protected readonly state = new Int32Array(3);

  // Node runs this file as it is, without a build, so it uses only types that can be left out.
  private readonly data: Uint8Array;

  constructor(data: Uint8Array) {
    this.data = data;
    const { state } = this;
    state[RANGE] = 0x7fffffff;
    for (state[AT] = 0; state[AT]! < 4; state[AT]!++) state[CODE] = (state[CODE]! << 8) | (data[state[AT]!] ?? 0);
  }

  /** Reads one bit with this chance of a 1 (of 65536). The packer writes b instead. */
  protected code(_b: number, chance: number): number {
    const { state } = this;
    let range = state[RANGE]!, code = state[CODE]!;
    const bound = Math.imul(range >>> 16, chance);
    let b = 1;
    if (code < bound) range = bound;
    else {
      code -= bound;
      range -= bound;
      b = 0;
    }
    while (range < 0x800000) {
      range <<= 8;
      code = (code << 8) | (this.data[state[AT]!++] ?? 0);
    }
    state[RANGE] = range;
    state[CODE] = code;
    return b;
  }

  /** Says what is known about the next value. kind: which column it is. Equal numbers mean "a similar place". */
  look(kind: number, n: number, a: number, b = 0, c = 0, d = 0, e = 0): void {
    const { key } = this;
    this.first = kind * SETS * MOST;
    this.contexts = n;
    let salt = Math.imul(kind + 1, 0x3c6ef372);
    key[0] = scramble(a + salt);
    if (n > 1) key[1] = scramble(b + (salt = (salt + PHI) | 0));
    if (n > 2) key[2] = scramble(c + (salt = (salt + PHI) | 0));
    if (n > 3) key[3] = scramble(d + (salt = (salt + PHI) | 0));
    if (n > 4) key[4] = scramble(e + ((salt + PHI) | 0));
  }

  /** One bit of a value. node: its place in the value. set: the weights for this kind of place. */
  private bit(b: number, node: number, set: number): number {
    const { table, weights, key, place, input, contexts } = this;
    const w = this.first + set * MOST;
    let sum = 0;
    for (let i = 0; i < contexts; i++) {
      const at = Math.imul(key[i]! + node, PHI) >>> (32 - TABLE);
      const x = STRETCH[table[at]! >>> 20]!;
      place[i] = at;
      input[i] = x;
      sum += weights[w + i]! * x;
    }
    const p = SQUASH[sum > 15.9 ? 8166 : sum < -15.9 ? 26 : (sum * 256 + 4096.5) | 0]!;
    const chance = (p * 65536) | 0;
    b = this.code(b, chance < 24 ? 24 : chance > 65512 ? 65512 : chance);
    const wrong = (b - p) * PACE;
    for (let i = 0; i < contexts; i++) {
      weights[w + i]! += wrong * input[i]!;
      const at = place[i]!;
      const old = table[at]!;
      const n = old & 1023;
      // Moves the chance by 1 / (n + 1.5) of the way to the bit.
      table[at] = ((old + (Math.imul(((b << 22) - (old >>> 10)) >> 3, STEP[n]!) & -1024)) | 0) + (n < MEMORY ? 1 : 0);
    }
    return b;
  }

  /** A yes or no that is nearly always the same: one guess and no mix, five times faster. */
  flag(b: number, slot: number): number {
    const old = this.quick[slot]!;
    const chance = old >>> 16;
    b = this.code(b, chance < 24 ? 24 : chance > 65512 ? 65512 : chance);
    const n = old & 1023;
    this.quick[slot] = ((old + (Math.imul(((b << 22) - (old >>> 10)) >> 3, STEP[n]!) & -1024)) | 0) + (n < MEMORY ? 1 : 0);
    return b;
  }

  /** A signed number below 2^30: is it 0, its sign, its length in bits, then the bits. Only the first three bits have a pattern. */
  number(v: number): number {
    if (!this.bit(v ? 1 : 0, 1, 0)) return 0;
    const minus = this.bit(v < 0 ? 1 : 0, 2, 1);
    const size = v < 0 ? -v : v;
    const side = minus << 9;
    const long = 31 - Math.clz32(size);
    let tree = 1;
    for (let k = 3; k >= 0; k--) tree = (tree << 1) | this.bit(((long > 14 ? 15 : long) >> k) & 1, 16 + tree + side, 5 - k);
    let bits = tree - 16;
    if (bits === 15) bits += this.plain(long - 15, 4);
    let value = 1;
    let k = bits - 1;
    for (let top = 0; k >= 0 && top < 3; k--, top++) value = (value << 1) | this.bit((size >> k) & 1, 64 + bits * 8 + value + side, 6 + top);
    if (k >= 0) value = (value << (k + 1)) | this.plain(size & ((2 << k) - 1), k + 1);
    return minus ? -value : value;
  }

  /** A code of so many bits: a kind, a colour. */
  symbol(v: number, bits: number): number {
    let tree = 1;
    for (let k = bits - 1; k >= 0; k--) tree = (tree << 1) | this.bit((v >> k) & 1, 1024 + tree, bits - 1 - k);
    return tree - (1 << bits);
  }

  /** Bits without any pattern. */
  plain(v: number, bits: number): number {
    let out = 0;
    for (let k = bits - 1; k >= 0; k--) out = (out << 1) | this.code((v >> k) & 1, 32768);
    return out;
  }
}

function scramble(v: number): number {
  v = Math.imul(v ^ (v >>> 15), 0x85ebca6b);
  return v ^ (v >>> 13);
}
