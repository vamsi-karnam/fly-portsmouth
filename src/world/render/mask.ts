import { DataTexture, LinearFilter, RGFormat } from 'three';

/** Two-channel picture with the coast distance and the sea bed. See SEA_MASK_GLSL in materials.ts. */
export function maskTexture(data: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h, RGFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.onUpdate = () => void (t.image = { data: null, width: w, height: h } as never);
  t.needsUpdate = true;
  return t;
}
