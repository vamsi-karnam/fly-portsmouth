/** The ring on the ground, on a roof or on a lamp post that shows where the braking gull will land. */
import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { WorldQuery } from '../core/contracts';
import { clamp } from './gull/shape';

const YELLOW = '#f2b632';
const DARK = '#1b1608';
/** Bands from the middle to the outside: inner radius, outer radius, colour. The dark lines keep it clear on pale stone and on snow. */
const BANDS = [
  [0, 0.1, YELLOW], [0.1, 0.16, DARK], [0.72, 0.78, DARK], [0.78, 1, YELLOW], [1, 1.07, DARK],
] as const;
const PARTS = 48;
/** Radius in metres, and the smallest radius on the screen as a share of the distance. */
const RADIUS = 0.6;
const SMALLEST = 0.036;
/** The ground beside the ring gives its slope, up to this difference in height, metres. A larger one is an edge. */
const ARM = 0.4;
const EDGE = 0.55;
const UP = new Vector3(0, 1, 0);

export class LandingRing {
  readonly root = new Group();
  private readonly front: MeshBasicMaterial;
  private readonly behind: MeshBasicMaterial;
  /** 0 to 1. */
  private shown = 0;
  private time = 0;
  private readonly normal = new Vector3();
  private readonly tilt = new Quaternion();

  constructor() {
    const shape = bands();
    // No haze and no tone mapping: the ring must be easy to find in fog and at night, as the rings of the challenges are.
    const common = { vertexColors: true, transparent: true, fog: false, toneMapped: false, depthWrite: false } as const;
    this.front = new MeshBasicMaterial({ ...common, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.behind = new MeshBasicMaterial({ ...common, depthTest: false });
    // A pale copy shows through walls, trees and lamp heads.
    const pale = new Mesh(shape, this.behind);
    const clear = new Mesh(shape, this.front);
    pale.renderOrder = 78;
    clear.renderOrder = 79;
    this.root.add(pale, clear);
    this.root.name = 'landing-ring';
    this.root.visible = false;
  }

  /** `real` = real seconds, `calm` = the player asked for less motion. */
  update(real: number, mark: { on: boolean; at: Vector3 }, world: WorldQuery, camera: PerspectiveCamera, calm: boolean): void {
    const { root } = this;
    const fresh = this.shown <= 0;
    this.shown = clamp(this.shown + (mark.on ? real / 0.16 : -real / 0.3), 0, 1);
    root.visible = this.shown > 0;
    if (!root.visible) return;
    this.time = fresh ? 0 : this.time + real;
    if (mark.on) {
      // Small steps look smooth, large ones happen at once.
      if (fresh || root.position.distanceToSquared(mark.at) > 80) root.position.copy(mark.at);
      else root.position.lerp(mark.at, 1 - Math.exp(-real * 20));
      this.lean(mark.at, world);
      if (fresh) root.quaternion.copy(this.tilt);
      else root.quaternion.slerp(this.tilt, 1 - Math.exp(-real * 14));
    }
    const far = camera.position.distanceTo(root.position);
    let size = Math.max(RADIUS, far * SMALLEST);
    if (!calm) size *= 1 + 0.9 * (1 - this.shown) ** 2 + 0.03 * Math.sin(this.time * 4);
    root.scale.setScalar(size);
    this.front.opacity = this.shown * 0.95;
    this.behind.opacity = this.shown * 0.3;
  }

  /** Lays the ring flat on a roof or a slope. */
  private lean({ x, y, z }: Vector3, world: WorldQuery): void {
    const slope = (dx: number, dz: number) => {
      const rise = world.surface(x + dx, z + dz, y + EDGE).y - world.surface(x - dx, z - dz, y + EDGE).y;
      return Math.abs(rise) < EDGE * 2 ? rise / (ARM * 2) : 0;
    };
    this.normal.set(-slope(ARM, 0), 1, -slope(0, ARM)).normalize();
    this.tilt.setFromUnitVectors(UP, this.normal);
  }
}

function bands(): BufferGeometry {
  const position: number[] = [], color: number[] = [], index: number[] = [];
  for (const [inner, outer, name] of BANDS) {
    const { r, g, b } = new Color(name);
    const start = position.length / 3;
    for (let i = 0; i <= PARTS; i++) {
      const a = (i / PARTS) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      position.push(x * inner, 0.04, z * inner, x * outer, 0.04, z * outer);
      color.push(r, g, b, r, g, b);
      const k = start + i * 2;
      if (i < PARTS) index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(position, 3));
  shape.setAttribute('color', new Float32BufferAttribute(color, 3));
  shape.setIndex(index);
  return shape;
}
