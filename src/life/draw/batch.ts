/** A batch of living things: many different models in one draw call. See material.ts for the table of each instance. */
import { BatchedMesh, Matrix4, type BufferGeometry, type DataTexture } from 'three';
import { lifeDepthMaterial, lifeMaterial, lifeTexture, TEXELS } from './material';
import type { Shape } from './shape';

const matrix = new Matrix4();
const m = matrix.elements;

/** Does all steps at once: for the model viewer and the tests. */
export function atOnce<T>(steps: Generator<void, T>): T {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

export class Batch {
  readonly mesh: BatchedMesh;
  readonly table: DataTexture;
  /** TEXELS x 4 numbers for each instance. Set "touched" after a change. */
  readonly data: Float32Array;
  touched = true;
  private readonly free: number[] = [];

  /** Makes and copies one model after the other, so the game does not stop. */
  static *make(name: string, most: number, models: readonly (() => Shape)[], clear = false): Generator<void, Batch> {
    const geometries: BufferGeometry[] = [];
    for (const m of models) {
      geometries.push(m().build());
      yield;
    }
    const batch = new Batch(name, most, geometries, clear, false);
    for (const g of geometries) {
      yield;
      batch.take(g);
    }
    return batch;
  }

  constructor(name: string, readonly most: number, geometries: readonly BufferGeometry[], clear = false, full = true) {
    this.table = lifeTexture(most);
    this.data = this.table.image.data as Float32Array;
    let corners = 0, indices = 0;
    for (const g of geometries) {
      corners += g.attributes.position!.count;
      indices += g.index!.count;
    }
    this.mesh = new BatchedMesh(most, corners, indices, lifeMaterial(this.table, clear));
    this.mesh.name = name;
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !clear;
    this.mesh.receiveShadow = true;
    if (clear) this.mesh.renderOrder = 6;
    else this.mesh.customDepthMaterial = lifeDepthMaterial(this.table);
    if (full) for (const g of geometries) this.take(g);
  }

  private take(g: BufferGeometry): void {
    this.mesh.addGeometry(g);
    g.dispose();
  }

  /** Makes a place for an object. Returns -1 when the batch is full. */
  add(geometry: number): number {
    const id = this.free.pop();
    if (id !== undefined) {
      this.mesh.setGeometryIdAt(id, geometry);
      this.mesh.setVisibleAt(id, true);
      return id;
    }
    return this.mesh.instanceCount < this.most ? this.mesh.addInstance(geometry) : -1;
  }

  remove(id: number): void {
    this.mesh.setVisibleAt(id, false);
    this.free.push(id);
  }

  shape(id: number, geometry: number): void {
    if (this.mesh.getGeometryIdAt(id) !== geometry) this.mesh.setGeometryIdAt(id, geometry);
  }

  show(id: number, visible: boolean): void {
    if (this.mesh.getVisibleAt(id) !== visible) this.mesh.setVisibleAt(id, visible);
  }

  /** Yaw clockwise from north, nose up, lean to the right, in radians. */
  place(id: number, x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx): void {
    const cy = Math.cos(yaw), sYaw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // Ry(-yaw) * Rx(pitch) * Rz(-roll), written out.
    m[0] = (cy * cr + sYaw * sp * sr) * sx;
    m[1] = -cp * sr * sx;
    m[2] = (sYaw * cr - cy * sp * sr) * sx;
    m[4] = (cy * sr - sYaw * sp * cr) * sy;
    m[5] = cp * cr * sy;
    m[6] = (sYaw * sr + cy * sp * cr) * sy;
    m[8] = -sYaw * cp * sz;
    m[9] = -sp * sz;
    m[10] = cy * cp * sz;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    this.mesh.setMatrixAt(id, matrix);
  }

  put(id: number, texel: number, a: number, b: number, c: number, d: number): void {
    const o = (id * TEXELS + texel) * 4;
    const { data } = this;
    data[o] = a;
    data[o + 1] = b;
    data[o + 2] = c;
    data[o + 3] = d;
    this.touched = true;
  }

  /** Colour from 0xrrggbb, with the fourth number of the texel. */
  colour(id: number, texel: 1 | 2, rgb: number, w: number): void {
    this.put(id, texel, ((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, w);
  }

  /** Sends the table to the graphics card once for each frame. */
  flush(): void {
    if (!this.touched) return;
    this.touched = false;
    this.table.needsUpdate = true;
  }
}
