/** Turns the arrays from the workers into geometry and textures for the graphics card. */
import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, Sphere, Vector3, type TypedArray,
} from 'three';
import type { FacadeMesh } from '../build/facade-buffer';
import { FAR_XZ, FAR_Y, FAR_Y0, type FarMesh } from '../build/far-buildings';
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

/** One geometry for each part of the mesh. They share the data on the graphics card, so dispose of them together. */
export function facadeParts(m: FacadeMesh): { geometry: BufferGeometry; first: number; fine: number; end: number }[] {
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
    return { geometry, first, fine, end };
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

export function markingGeometry(m: MarkingMesh, sphere: Sphere): BufferGeometry {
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
export { FAR_Y0 };

export function picture(data: Uint8Array, w: number, h: number, sharp: number): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = sharp;
  t.unpackAlignment = 4;
  t.onUpdate = () => void (t.image = { data: null, width: w, height: h } as never);
  t.needsUpdate = true;
  return t;
}
