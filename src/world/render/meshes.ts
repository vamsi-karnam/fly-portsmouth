/** Turns the arrays from the workers into geometry and textures for the graphics card. */
import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RedFormat, Sphere, Vector3, type TypedArray, type WebGLRenderer,
} from 'three';
import type { FacadeMesh } from '../build/facade-buffer';
import { FAR_EDGE, FAR_XZ, FAR_Y, FAR_Y0, type FarMesh } from '../build/far-buildings';
import type { MarkingMesh } from '../build/markings';
import type { SolidMesh } from '../build/solid-buffer';

/** The copy in main memory goes away as soon as the graphics card has the data. */
function release(this: BufferAttribute): void {
  this.array = new (this.array.constructor as new (n: number) => TypedArray)(0);
}

export function attribute(array: TypedArray, size: number, normalised = false, keep = false): BufferAttribute {
  const a = new BufferAttribute(array, size, normalised);
  if (!keep) a.onUpload(release);
  return a;
}

/** Ball around a square column of the city. "margin" covers parts that reach over the border of the square. */
export function bounds(x0: number, z0: number, side: number, yMin: number, yMax: number, margin: number): Sphere {
  return new Sphere(new Vector3(x0 + side / 2, (yMin + yMax) / 2, z0 + side / 2), Math.hypot(side / 2 + margin, side / 2 + margin, (yMax - yMin) / 2));
}

/** Ball around box number k of a list. */
export function ballOf(boxes: readonly number[], k = 0): Sphere {
  const [x0, y0, z0, x1, y1, z1] = boxes.slice(k * 6, k * 6 + 6) as [number, number, number, number, number, number];
  return new Sphere(new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
}

/** Half the longer side of a box, seen from above. */
export const reachOf = (boxes: readonly number[], k = 0): number => Math.max(boxes[k * 6 + 3]! - boxes[k * 6]!, boxes[k * 6 + 5]! - boxes[k * 6 + 2]!) / 2;

/** One geometry for each part of the mesh. They share the data on the graphics card, so dispose of them together. */
export function facadeParts(m: FacadeMesh): { geometry: BufferGeometry; first: number; fine: number; end: number; reach: number }[] {
  const g = new BufferGeometry();
  g.setAttribute('position', attribute(m.position, 3));
  g.setAttribute('normal', attribute(m.normal, 4, true));
  g.setAttribute('aPlace', attribute(m.place, 4));
  g.setAttribute('aStyle', attribute(m.style, 4));
  g.setAttribute('aOption', attribute(m.option, 4));
  g.setAttribute('aTint', attribute(m.colour, 4, true));
  g.setIndex(attribute(m.index, 1));
  return Array.from({ length: m.parts.length / 3 }, (_, k) => {
    const geometry = k ? new BufferGeometry() : g;
    if (k) {
      for (const [name, a] of Object.entries(g.attributes)) geometry.setAttribute(name, a);
      geometry.setIndex(g.index);
    }
    const first = m.parts[k * 3]!, fine = m.parts[k * 3 + 1]!, end = m.parts[k * 3 + 2]!;
    geometry.setDrawRange(first, end - first);
    geometry.boundingSphere = ballOf(m.boxes, k);
    return { geometry, first, fine, end, reach: reachOf(m.boxes, k) };
  });
}

/** Geometry for solidMaterial(). */
export function solidGeometry(m: SolidMesh, sphere: Sphere): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', attribute(m.position, 3));
  g.setAttribute('normal', attribute(m.normal, 4, true));
  g.setAttribute('tint', attribute(m.colour, 4, true));
  g.setIndex(attribute(m.index, 1));
  g.boundingSphere = sphere;
  return g;
}

export function markingGeometry(m: Omit<MarkingMesh, 'box'>, sphere: Sphere): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', attribute(m.position, 3));
  // Lambert light needs a normal. The strips lie almost flat, so one value is enough.
  const normal = new Int8Array((m.position.length / 3) * 4);
  for (let i = 1; i < normal.length; i += 4) normal[i] = 127;
  g.setAttribute('normal', attribute(normal, 4, true));
  g.setAttribute('aMark', attribute(m.mark, 4));
  g.setIndex(attribute(m.index, 1));
  g.boundingSphere = sphere;
  return g;
}

/**
 * Far buildings: the positions are small whole numbers, the matrix of the mesh turns them into metres. The parts share
 * the points; each part gets its own index list later.
 */
export function farGeometry(m: FarMesh, parts: number): BufferGeometry[] {
  const position = attribute(m.position, 4), tint = attribute(m.colour, 4, true);
  return Array.from({ length: parts }, () => new BufferGeometry().setAttribute('position', position).setAttribute('tint', tint));
}
export const FAR_SCALE = new Vector3(FAR_XZ, FAR_Y, FAR_XZ);
export { FAR_EDGE, FAR_Y0 };

/** Bytes of one piece of a picture. More at once can stop a phone, or a busy laptop, for two or three frames. */
const PIECE = 1 << 20;

/** Uploads a picture in pieces, each for a frame of its own. The picture may be drawn after the last one. */
export function piecesOf(renderer: WebGLRenderer, t: DataTexture): { bytes: number; run: () => void }[] {
  const { width, height } = t.image, data = t.image.data as Uint8Array;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const depth = data.length / (width * height);
  const format = depth === 1 ? gl.RED : depth === 2 ? gl.RG : gl.RGBA;
  const rows = Math.max(1, Math.floor(PIECE / (width * depth)));
  if (rows >= height) return [{ bytes: data.byteLength * 1.25, run: () => renderer.initTexture(t) }];
  const steps = [{ bytes: 0, run: () => {
    // Only the room for the picture.
    t.source.dataReady = false;
    renderer.initTexture(t);
  } }];
  for (let y = 0; y < height; y += rows) {
    const n = Math.min(rows, height - y);
    steps.push({ bytes: n * width * depth, run: () => {
      const { __webglTexture: name } = renderer.properties.get(t) as { __webglTexture?: WebGLTexture };
      if (!name) return;
      const { state } = renderer;
      state.bindTexture(gl.TEXTURE_2D, name);
      for (const [key, value] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, depth === 4 ? 4 : 1], [gl.UNPACK_ROW_LENGTH, 0]] as const) state.pixelStorei(key, value);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, n, format, gl.UNSIGNED_BYTE, data, y * width * depth);
      if (y + n === height && t.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    } });
  }
  return steps;
}

/** Four bytes for each pixel, or one with RedFormat. */
export function picture(data: Uint8Array, w: number, h: number, sharp: number, format: typeof RGBAFormat | typeof RedFormat = RGBAFormat): DataTexture {
  const t = new DataTexture(data, w, h, format);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = sharp;
  t.unpackAlignment = format === RGBAFormat ? 4 : 1;
  t.onUpdate = () => void (t.image = { data: null, width: w, height: h } as never);
  t.needsUpdate = true;
  return t;
}
