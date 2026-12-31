/** Reads a city file from the disk: the packed one of the game, or the plain one of a new build (gzip). */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseContainer, type Container } from '../src/core/container';
import { unsqueeze } from '../src/core/squeeze/file';

export function readCity<M>(path: string | URL): Container<M> {
  const data = readFileSync(path);
  if (data[0] !== 0x1f) return parseContainer<M>(unsqueeze(data));
  const raw = gunzipSync(data);
  return parseContainer<M>(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
}
