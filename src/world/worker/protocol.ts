/** Messages between the game and the city workers. */
import type { RegionData } from '../../core/city';
import type { FacadeMesh } from '../build/facade-buffer';
import type { FarMesh } from '../build/far-buildings';
import type { FarGround, GroundChunk } from '../build/ground';
import type { JoinArgs, Joined } from '../build/join';
import type { LakeMesh } from '../build/lakes';
import type { MarkingMesh } from '../build/markings';
import type { BaseData, Overview, Prepared, TypeRaster } from '../build/prepare';
import type { SignalHeads } from '../build/props';
import type { SolidMesh } from '../build/solid-buffer';
import type { TreeList } from '../build/trees';

/** What the other workers need from the first one. */
export type Shared = Pick<Prepared, 'land' | 'coast' | 'deck' | 'lamps'>;

export interface Tasks {
  base: { args: BaseData; result: null };
  prepare: { args: null; result: Prepared & { lakes: LakeMesh; mask: Uint8Array } };
  shared: { args: Shared; result: null };
  /** One strip of the picture of the whole city. "size" is the width of the picture in pixels. */
  overview: { args: { size: number; part: number; parts: number }; result: Overview };
  types: { args: null; result: TypeRaster };
  /** The pictures that the water and the lamp light need of both areas together. */
  join: { args: JoinArgs; result: Joined };
  region: { args: RegionData; result: null };
  /** Low-detail land of a 2 km square. */
  terrain: { args: { i: number; j: number }; result: FarGround };
  trees: { args: { i: number; j: number }; result: TreeList };
  far: { args: { i: number; j: number }; result: FarMesh };
  buildings: { args: { cx: number; cz: number; lod: 0 | 1 }; result: FacadeMesh };
  /** step 0 lets the worker choose: fine beside quay walls, coarse on open ground. */
  ground: { args: { cx: number; cz: number; size: number; step: number }; result: GroundChunk & { structures: SolidMesh } };
  detail: { args: { cx: number; cz: number }; result: { markings: MarkingMesh; props: SolidMesh; heads: SignalHeads; flags: Float32Array; bulbs: Float32Array; drives: Float32Array } };
}

export type TaskName = keyof Tasks;

export interface Request {
  id: number;
  /** 0 = Portsmouth, 1 = Hayling Island. */
  area: number;
  task: TaskName;
  args: unknown;
}

export interface Reply {
  id: number;
  result?: unknown;
  error?: string;
  /** Time in the worker, ms. */
  ms: number;
}
