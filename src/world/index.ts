/**
 * PLACEHOLDER world: grey terrain and plain extruded buildings, enough to fly around.
 * The world agent replaces this file. Keep the export names.
 */
import {
  BufferGeometry, DirectionalLight, Float32BufferAttribute, Fog, Group, HemisphereLight, Mesh, MeshLambertMaterial, PlaneGeometry,
  ShapeUtils, Vector2, Color,
} from 'three';
import type { RegionData } from '../core/city';
import { ROOF_COLOURS, WALL_COLOURS } from '../core/palette';
import type { GameContext, GameSystem } from '../core/contracts';
import { CityQuery, regionOf } from './query';

export class World extends CityQuery implements GameSystem {
  readonly name = 'world';
  private readonly root = new Group();
  private readonly loaded = new Set<string>();
  private water!: Mesh;
  private sun!: DirectionalLight;
  private hemi!: HemisphereLight;

  async init(ctx: GameContext): Promise<void> {
    ctx.scene.add(this.root);
    ctx.scene.background = new Color(0x9fb8cc);
    ctx.scene.fog = new Fog(0x9fb8cc, 400, ctx.quality.viewDistance);
    this.hemi = new HemisphereLight(0xcfe3ff, 0x6b6455, 1.4);
    this.sun = new DirectionalLight(0xfff2dd, 2.2);
    this.water = new Mesh(new PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: 0x35586a }));
    this.root.add(this.hemi, this.sun, this.water, this.terrain(ctx));
    await this.stream(ctx);
    this.ready = true;
  }

  update(_dt: number, ctx: GameContext): void {
    this.seaLevel = ctx.env.tide;
    this.water.position.y = this.seaLevel;
    this.sun.position.copy(ctx.env.sunDir).multiplyScalar(100);
    this.sun.intensity = 2.4 * Math.max(0, ctx.env.sunDir.y > 0 ? ctx.env.daylight : 0);
    this.hemi.intensity = 0.25 + 1.2 * ctx.env.daylight;
    void this.stream(ctx);
  }

  private async stream(ctx: GameContext): Promise<void> {
    const ci = regionOf(ctx.player.position.x);
    const cj = regionOf(ctx.player.position.z);
    const jobs: Promise<void>[] = [];
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        const key = `${i}_${j}`;
        if (this.loaded.has(key) || !ctx.city.hasRegion(i, j)) continue;
        this.loaded.add(key);
        jobs.push(ctx.city.region(i, j).then((region) => {
          this.addRegion(region);
          this.root.add(buildings(region));
        }));
      }
    }
    await Promise.all(jobs);
  }

  private terrain(ctx: GameContext): Mesh {
    const t = ctx.city.terrain;
    const skip = 3;
    const nx = Math.floor((t.nx - 1) / skip) + 1;
    const nz = Math.floor((t.nz - 1) / skip) + 1;
    const pos = new Float32Array(nx * nz * 3);
    const index: number[] = [];
    for (let r = 0; r < nz; r++) {
      for (let c = 0; c < nx; c++) {
        const k = r * nx + c;
        pos.set([t.x0 + c * skip * t.step, t.h[r * skip * t.nx + c * skip]!, t.z0 + r * skip * t.step], k * 3);
        if (r < nz - 1 && c < nx - 1) index.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return new Mesh(g, new MeshLambertMaterial({ color: 0x7f8a72 }));
  }
}

function buildings(region: RegionData): Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const colour = new Color();
  const { start, xs, zs } = region.rings;
  for (let b = 0; b < region.count; b++) {
    const from = start[b]!;
    const to = start[b + 1]!;
    const y0 = region.base[b]! - 1;
    const y1 = region.base[b]! + region.eaves[b]! + region.rise[b]! * 0.5;
    const ring: Vector2[] = [];
    colour.setHex(WALL_COLOURS[region.wall[b]!]!);
    for (let i = from, j = to - 1; i < to; j = i++) {
      ring.push(new Vector2(xs[i]!, zs[i]!));
      const [ax, az, bx, bz] = [xs[j]!, zs[j]!, xs[i]!, zs[i]!];
      pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
      for (let k = 0; k < 6; k++) col.push(colour.r, colour.g, colour.b);
    }
    colour.setHex(ROOF_COLOURS[region.roofColour[b]!]!);
    for (const [p, q, r] of ShapeUtils.triangulateShape(ring, []) as [number, number, number][]) {
      for (const v of [p, r, q]) {
        pos.push(ring[v]!.x, y1, ring[v]!.y);
        col.push(colour.r, colour.g, colour.b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new Mesh(g, new MeshLambertMaterial({ vertexColors: true, side: 2 }));
}
