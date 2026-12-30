/** A walking cone of chips for tests. Only used with ?debug=1 while city life has no targets. */
import { BoxGeometry, ConeGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type Object3D, type Scene } from 'three';
import type { SnatchTarget, WorldQuery } from '../core/contracts';

export class DebugTarget implements SnatchTarget {
  readonly id = -1;
  readonly kind = 'food';
  readonly label = 'chips';
  readonly mesh = new Group();
  private readonly centre = new Vector3();
  private readonly spot = new Vector3();
  private ready = false;
  private time = 0;
  private hidden = 0;

  constructor(scene: Scene) {
    const cone = new Mesh(new ConeGeometry(0.09, 0.2, 12).rotateX(Math.PI), new MeshLambertMaterial({ color: 0xf2efe6 }));
    this.mesh.add(cone);
    for (let i = 0; i < 7; i++) this.mesh.add(this.chip(((i * 0.37) % 0.4) - 0.2).translateX((i - 3) * 0.018).translateY(0.11 + (i % 3) * 0.015));
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  private chip(lean = 0): Mesh {
    const chip = new Mesh(new BoxGeometry(0.014, 0.085, 0.014), new MeshLambertMaterial({ color: 0xe9b949 }));
    chip.rotation.z = lean;
    return chip;
  }

  update(dt: number, world: WorldQuery, from: Vector3, yaw: number): void {
    this.time += dt;
    this.hidden -= dt;
    if (!this.ready || this.centre.distanceTo(from) > 85) {
      // Put the chips in front of the bird, on open ground.
      for (let i = 0; i < 12; i++) {
        const a = yaw + ((i % 2 ? 1 : -1) * i) / 14;
        const x = from.x + Math.sin(a) * 34;
        const z = from.z - Math.cos(a) * 34;
        const hit = world.surface(x, z);
        if (hit.kind !== 'ground') continue;
        this.centre.set(x, hit.y + 1.25, z);
        this.ready = true;
        break;
      }
    }
    this.spot.set(this.centre.x + Math.sin(this.time * 0.35) * 2.6, this.centre.y, this.centre.z + Math.cos(this.time * 0.35) * 2.6);
    this.mesh.position.copy(this.spot);
    this.mesh.visible = this.ready && this.hidden <= 0;
  }

  position(out: Vector3): boolean {
    out.copy(this.spot);
    return this.ready && this.hidden <= 0;
  }

  grab(): boolean {
    this.hidden = 6;
    return true;
  }

  carryMesh(): Object3D {
    const chip = this.chip();
    chip.geometry.rotateZ(Math.PI / 2);
    return chip;
  }
}
