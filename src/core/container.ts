/**
 * Reader for the ".fpb" container (Fly Portsmouth binary). See docs/data-format.md.
 * File = gzip( "FPB1" | uint32 headerLength | JSON header | padding to 4 | sections ).
 */
import { again } from './again';

export type Column = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array;

const TYPES = {
  i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array,
} as const;
type TypeCode = keyof typeof TYPES;

export interface Container<M = Record<string, unknown>> {
  kind: string;
  meta: M;
  col<T extends Column = Column>(name: string): T;
  has(name: string): boolean;
}

export async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Response(data).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export function parseContainer<M>(raw: ArrayBuffer): Container<M> {
  const view = new DataView(raw);
  if (view.getUint32(0, false) !== 0x46504231) throw new Error('not an FPB1 file');
  const headerLength = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, headerLength))) as {
    kind: string; meta: M; sections: Record<string, [TypeCode, number, number]>;
  };
  const start = (8 + headerLength + 3) & ~3;
  return {
    kind: header.kind,
    meta: header.meta,
    has: (name) => name in header.sections,
    col<T extends Column>(name: string): T {
      const section = header.sections[name];
      if (!section) throw new Error(`section "${name}" is missing in ${header.kind}`);
      const [type, offset, length] = section;
      return new TYPES[type](raw, start + offset, length) as unknown as T;
    },
  };
}

export function loadContainer<M>(url: string): Promise<Container<M>> {
  return again(async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return parseContainer<M>(await gunzip(await response.arrayBuffer()));
  });
}

/** Lines or rings stored as: first point absolute (decimetres), then int16 deltas. Output is in metres. */
export interface Lines {
  /** Start index of each line in xs and zs; one extra entry at the end. */
  start: Uint32Array;
  xs: Float32Array;
  zs: Float32Array;
}

export function decodeLines(n: Column, x0: Column, z0: Column, dx: Column, dz: Column): Lines {
  const count = n.length;
  const start = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i]! + n[i]!;
  const xs = new Float32Array(start[count]!);
  const zs = new Float32Array(start[count]!);
  let d = 0;
  for (let i = 0; i < count; i++) {
    let x = x0[i]!;
    let z = z0[i]!;
    let k = start[i]!;
    xs[k] = x / 10;
    zs[k] = z / 10;
    for (k++; k < start[i + 1]!; k++, d++) {
      x += dx[d]!;
      z += dz[d]!;
      xs[k] = x / 10;
      zs[k] = z / 10;
    }
  }
  return { start, xs, zs };
}
