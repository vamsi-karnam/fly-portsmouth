/**
 * Hand-made landmarks. The models load in groups, nearest first, after the first frame.
 *
 * Each group has one merged "far" mesh with all its landmarks (one draw call). Near the camera the detailed model
 * of a landmark takes over, and the shader hides that landmark in the far mesh.
 */
import { BufferGeometry, Float32BufferAttribute, Group, LineSegments, Mesh, Points } from 'three';
import { again, LATER } from '../core/again';
import type { GameContext, GameSystem, WorldQuery } from '../core/contracts';
import type { Solid } from '../world/query';
import { SquareGlow, TowerGlow } from './glow';
import { Kit, type Model, type Mover } from './kit';
import { StepKit } from './step-kit';
import { farLampMaterial, farMaterial, lampMaterial, lampView, MAX_FAR, nearMaterial, ropeMaterial, shared } from './material';

interface GroupSource {
  /** Rough centre of the group, to load the nearest first. */
  x: number; z: number;
  load(): Promise<{ models: Model[] }>;
}

export const GROUPS: GroupSource[] = [
  { x: 0, z: 60, load: () => import('./models/gunwharf') },
  { x: -120, z: -480, load: () => import('./models/dockyard') },
  { x: 60, z: 720, load: () => import('./models/oldtown') },
  { x: 1050, z: 1550, load: () => import('./models/seafront') },
  { x: 1300, z: -150, load: () => import('./models/city') },
  { x: 1600, z: -2500, load: () => import('./models/outer') },
  { x: 2400, z: -1500, load: () => import('./models/stations').then(async (m) => (await m.ready(), m)) },
  { x: 2600, z: -480, load: () => import('./models/fratton') },
  { x: 1900, z: -5300, load: () => import('./models/north') },
  { x: 2600, z: -3400, load: () => import('./models/shore') },
  { x: 100, z: -4850, load: () => import('./models/solent') },
  { x: 3435, z: 1015, load: () => import('./models/police') },
];

/** The models of Hayling Island. They wait until the world shows the island, so a player in Portsmouth never downloads them. */
export const HAYLING: GroupSource[] = [
  { x: 6300, z: 100, load: () => import('./models/hayling-harbour') },
  { x: 9000, z: -4000, load: () => import('./models/hayling-north') },
  { x: 9300, z: 600, load: () => import('./models/hayling-south') },
];

interface Entry {
  model: Model;
  id: number;
  /** Detailed shapes in work. When they are done, the next frame makes the meshes from them. */
  kit: StepKit | null;
  near: Group | null;
  shown: boolean;
  /** Water level of its lake, known when the world is ready. */
  level: number | null;
  /** Solids of a floating model. The world keeps the same objects, so a change here moves them with the tide. */
  solids: { solid: { bottom: number; top: number }; bottom: number; top: number }[];
  movers: { pivot: Group; mover: Mover }[];
}

const canAddSolid = (world: WorldQuery): world is WorldQuery & { addSolid(solid: Solid): void } =>
  typeof (world as { addSolid?: unknown }).addSolid === 'function';

/** With an id for each kit, the lamps follow the far mesh: hidden near the camera, lifted by the tide. */
function lampPoints(kits: readonly { kit: Kit; x: number; z: number; id?: number }[], far = false): Points | null {
  const pos: number[] = [];
  const lamp: number[] = [];
  const owner: number[] = [];
  for (const { kit, x, z, id = 0 } of kits) {
    for (let i = 0; i < kit.lamps.length; i += 7) {
      const l = kit.lamps;
      pos.push(l[i]! + x, l[i + 1]!, l[i + 2]! + z);
      lamp.push(l[i + 4]!, l[i + 5]!, l[i + 6]!, l[i + 3]!);
      owner.push(id);
    }
  }
  if (!pos.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('lamp', new Float32BufferAttribute(lamp, 4));
  if (far) g.setAttribute('owner', new Float32BufferAttribute(owner, 1));
  const points = new Points(g, far ? farLampMaterial : lampMaterial);
  points.renderOrder = 3;
  return points;
}

/** Shapes of the detailed version of one landmark. */
function nearKit(model: Model): Kit {
  const kit = new Kit(true, model.x, model.z);
  model.build(kit);
  return kit;
}

/** Detailed version of one landmark. Also used by dev/landmarks.html. */
export function buildNear(model: Model, kit = nearKit(model)): { group: Group; kit: Kit; movers: { pivot: Group; mover: Mover }[] } {
  const group = new Group();
  group.position.set(model.x, 0, model.z);
  const add = (k: Kit, parent: Group) => {
    const mesh = new Mesh(Kit.merge([{ kit: k, id: 0, x: 0, z: 0 }]), nearMaterial);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    if (k.rope.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(k.rope, 3));
      g.setAttribute('color', new Float32BufferAttribute(k.ropeCol, 3));
      parent.add(new LineSegments(g, ropeMaterial));
    }
    const lamps = lampPoints([{ kit: k, x: 0, z: 0 }]);
    if (lamps) parent.add(lamps);
  };
  add(kit, group);
  const movers = kit.movers.map((mover) => {
    // Ropes and lamps of the part must turn with it, so all hang on one pivot.
    const pivot = new Group();
    pivot.position.set(mover.x, mover.y, mover.z);
    pivot.rotation.set(0, mover.yaw, 0, 'YXZ');
    group.add(pivot);
    add(mover.kit, pivot);
    return { pivot, mover };
  });
  return { group, kit, movers };
}

/** Time in one frame to build shapes while the player flies, milliseconds. */
const SLICE = 3;

/** Frames at the start in which every material is drawn once, out of sight. */
export const WARM_FRAMES = 12;

/**
 * One small part with each material of the detailed models. The start of the game compiles it, and the first frames draw
 * it below the ground. Without it the game stops for a moment when the first landmark comes near.
 */
function warmUp(): Group {
  const { group } = buildNear({ id: 'warm', x: 0, z: 0, size: 0, build: (b) => void b.box(0, 0, 0, 0.1, 0.1, 0.1).line([0, 0, 0], [0, 0.1, 0]).lamp(0, 0, 0, 0.01, 0) });
  group.position.y = -300;
  // Below the ground is also out of the picture, and a part that is culled is not drawn.
  group.traverse((part) => (part.frustumCulled = false));
  return group;
}

/** Gives the next picture its turn. */
const pause = () => new Promise((done) => setTimeout(done, 12));

export class Landmarks implements GameSystem {
  readonly name = 'landmarks';
  private readonly root = new Group();
  private readonly entries: Entry[] = [];
  private readonly waiting: GroupSource[] = [...GROUPS];
  private loading = false;
  /** Milliseconds to wait after a round of tries that failed. */
  private rest = 0;
  private readonly warm = warmUp();
  private frames = 0;
  private readonly glow = [new TowerGlow(this.root), new SquareGlow(this.root)];

  async init(ctx: GameContext): Promise<void> {
    ctx.scene.add(this.root);
    this.root.add(this.warm);
    const at = ctx.options.at;
    this.sort(at ? at[0] : ctx.player.position.x, at ? at[2] : ctx.player.position.z);
    // The bird starts on a landmark, so the nearest group must be there before the first frame.
    await this.loadNext(ctx);
    // Only then the ground and the solids of the island have their place. update() loads the rest, nearest first.
    void ctx.areas.shown.then(() => this.waiting.push(...HAYLING));
  }

  private sort(x: number, z: number): void {
    this.waiting.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  private async loadNext(ctx: GameContext): Promise<void> {
    const source = this.waiting.shift();
    if (!source) return;
    const { models } = await again(() => source.load()).catch((error: unknown) => {
      // The connection was away for longer. The group stays on the list.
      this.waiting.push(source);
      this.rest = LATER * 1000;
      throw error;
    });
    const kits: { kit: Kit; id: number; x: number; z: number }[] = [];
    for (const model of models) {
      const id = this.entries.length;
      if (id >= MAX_FAR) throw new Error('Too many landmarks for the far mesh');
      const kit = new StepKit(false, model.x, model.z);
      model.build(kit);
      // Small steps keep the main thread free while the player flies.
      const flying = (): boolean => ctx.world.ready && !ctx.paused;
      while (!kit.work(flying() ? SLICE : 50)) if (flying()) await pause();
      kits.push({ kit, id, x: model.x, z: model.z });
      if (canAddSolid(ctx.world)) for (const solid of kit.solids) ctx.world.addSolid(solid);
      this.entries.push({
        model, id, kit: null, near: null, shown: false, level: null, movers: [],
        solids: model.floats ? kit.solids.map((solid) => ({ solid, bottom: solid.bottom, top: solid.top })) : [],
      });
      if (flying()) await pause();
    }
    const far = new Mesh(Kit.merge(kits), farMaterial);
    far.receiveShadow = true;
    this.root.add(far);
    const lamps = lampPoints(kits, true);
    if (lamps) this.root.add(lamps);
  }

  update(dt: number, ctx: GameContext): void {
    const { env, camera, quality } = ctx;
    shared.uTime.value = (shared.uTime.value + dt) % 3600;
    shared.uLamps.value = env.lamps;
    // Lines take no light, so they must darken with the day.
    ropeMaterial.color.setScalar(0.012 + 0.988 * env.daylight);
    shared.uHours.value = env.hours;
    // Most windows go dark after midnight.
    const late = env.hours < 5.5 ? 1 : env.hours > 22 ? (env.hours - 22) / 2 : 0;
    shared.uLit.value = 0.62 - 0.45 * Math.min(1, late);
    shared.uWind.value = Math.min(1, Math.hypot(env.wind.x, env.wind.z) / 12);
    lampView.uScale.value = ctx.renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    lampView.uHaze.value = 2.2 / Math.max(300, env.visibilityM);

    const warm = this.frames < WARM_FRAMES;
    if (warm) this.frames++;
    this.warm.visible = warm;
    for (const glow of this.glow) glow.update(ctx, dt, warm);
    const p = camera.position;

    if (!this.loading && this.waiting.length && !ctx.paused) {
      this.loading = true;
      this.sort(p.x, p.z);
      void this.loadNext(ctx).catch((error: unknown) => console.warn('Landmark group did not load', error)).finally(() => void setTimeout(() => ((this.loading = false), (this.rest = 0)), 250 + this.rest));
    }

    let built = false;
    const reach = quality.level === 'high' ? 1 : quality.level === 'medium' ? 0.75 : 0.45;
    for (const e of this.entries) {
      const { model } = e;
      const distance = Math.hypot(model.x - p.x, model.z - p.z) - model.size;
      const range = (420 + model.size * 2.5) * reach;
      const close = distance < (e.shown ? range * 1.12 : range);
      if (model.floats === 'lake' && e.level === null && ctx.world.ready) e.level = ctx.world.surface(model.x, model.z).y;
      const lift = model.floats === 'lake' ? (e.level ?? 1.2) : model.floats ? env.tide : 0;
      if (close && !e.near && !built) {
        built = true;
        // Many small steps: the largest models would stop the picture for more than a tenth of a second.
        if (!e.kit) model.build((e.kit = new StepKit(true, model.x, model.z)));
        else if (!e.kit.done) e.kit.work(SLICE);
        else {
          const near = buildNear(model, e.kit);
          e.kit = null;
          e.near = near.group;
          e.movers = near.movers;
          this.root.add(near.group);
        }
      }
      const shown = close && e.near !== null;
      e.shown = shown;
      if (e.near) {
        e.near.visible = shown;
        e.near.position.y = lift;
        if (shown) for (const { pivot, mover } of e.movers) mover.move(pivot, shared.uTime.value, env);
      }
      shared.uFar.value[e.id]!.set(shown ? 0 : 1, lift);
      for (const s of e.solids) {
        s.solid.top = s.top + lift;
        s.solid.bottom = s.bottom + lift;
      }
    }
  }
}
