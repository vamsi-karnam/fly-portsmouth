/** Where a landmark stands for the eye: how high it is, how much of it a picture shows, and from where it is free. No screen code here. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { WorldQuery } from '../core/contracts';
import type { LandmarkInfo } from '../landmarks/catalogue';
import { betterEye, goodEye, lineFree, shows, type Picture, type Sight } from './postcard-rule';

/** Heights above the gull from which the picture can be taken, metres. A wall at the quay is often no longer in the way. */
const LIFTS = [0, 3, 6];
/** The gull can leave the city boundary by about 200 m over the sea. A part of that, so the edge is wide enough to see from. */
const SEA_ROOM = 50;

/**
 * Distance from which a landmark counts as seen. A few stand outside the area of the game, for example Portchester Castle, so
 * there the distance reaches back to the place where the gull has to turn round.
 */
export const sightRadius = (l: LandmarkInfo, boundaryDistance: number): number => l.radius + Math.max(0, -boundaryDistance - SEA_ROOM);

/** "Storehouse" for "Storehouse 10 clock tower": the houses of a row and the parts of a house belong together. */
const family = (label: string): string => label.replace(/ \d.*$/, '');

export class Target {
  readonly radius: number;
  /** Lowest and highest point. */
  y0 = 0;
  y1 = 0;
  /** How much higher than the gull the camera must be for a good picture, metres. */
  lift = 0;
  private readonly at = new Vector3();
  /** Name of the solid in the middle. The rest of a long ship, a wide roof or a row of houses with this name is never in its own way. */
  private own: string | undefined;
  private readonly surface = (x: number, z: number): number => {
    const { y, label } = this.world.surface(x, z);
    return label !== undefined && this.own !== undefined && family(label) === this.own ? -Infinity : y;
  };

  constructor(readonly l: LandmarkInfo, private readonly world: WorldQuery) {
    this.radius = sightRadius(l, world.boundaryDistance(l.x, l.z));
  }

  /** What the player sees of it now, or null when it is too far away. It counts from "least" metres in any case. */
  look(position: { x: number; z: number }, camera: PerspectiveCamera, tide: number, least = 0): Sight | null {
    const { l, world } = this;
    const radius = Math.max(this.radius, least);
    const distance = Math.hypot(position.x - l.x, position.z - l.z);
    if (distance > radius) return null;
    this.y0 = Math.max(world.groundHeight(l.x, l.z), tide);
    const top = world.surface(l.x, l.z);
    this.y1 = Math.max(this.y0 + 6, top.y);
    this.own = top.label === undefined ? undefined : family(top.label);
    const s = this.screen(camera);
    return { id: l.id, distance, radius, sx: s.x, sy: s.y, ahead: s.z < 1, clear: () => this.clear(camera), picture: () => this.possible(camera) };
  }

  /** The middle of the landmark on the screen, -1 to 1. z is 2 when it is behind the camera. */
  screen(camera: PerspectiveCamera): Vector3 {
    const at = this.at.set(...this.middle);
    const behind = at.clone().applyMatrix4(camera.matrixWorldInverse).z > -0.5;
    at.project(camera);
    if (behind) at.z = 2;
    return at;
  }

  get middle(): [number, number, number] {
    return [this.l.x, this.y0 + (this.y1 - this.y0) * 0.55, this.l.z];
  }

  /** Height of the part that the picture shows, metres. Ships are longer than high, so the distance of sight in the catalogue counts too. */
  get metres(): number {
    return Math.max((this.y1 - this.y0) * 1.25 + 15, this.l.radius * 0.32);
  }

  /** Can the player see the landmark at all? */
  private clear({ position: { x, y, z } }: PerspectiveCamera): boolean {
    return lineFree([x, y, z], [this.l.x, this.y0 + (this.y1 - this.y0) * 0.7, this.l.z], this.surface);
  }

  /** Another place for the camera, when the picture from the eye of the player would be too near, too steep or full of leaves. */
  spot({ position: { x, y, z } }: PerspectiveCamera): readonly [number, number, number] | null {
    const p: Picture = { middle: this.middle, metres: this.metres, low: this.y0 };
    const tree = this.world.treeBetween?.bind(this.world) ?? (() => false);
    if (goodEye(p, [x, y + this.lift, z], tree)) return null;
    return betterEye(p, [x, y, z], this.surface, tree, (px, pz) => this.world.surface(px, pz).y);
  }

  /** Looks for the lowest camera from which most of the picture is free. */
  private possible({ position: { x, y, z } }: PerspectiveCamera): boolean {
    const p: Picture = { middle: this.middle, metres: this.metres, low: this.y0 };
    const roof = this.world.surface(x, z).y;
    // Below a bridge or a roof the camera cannot go up.
    const lift = LIFTS.find((up) => (up === 0 || roof < y + 0.5) && shows(p, [x, y + up, z], this.surface));
    this.lift = lift ?? 0;
    return lift !== undefined;
  }
}
