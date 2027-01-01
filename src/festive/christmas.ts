/**
 * Christmas decorations of Portsmouth, 18 November to 5 January, and the same kit for the few lights of Hayling Island.
 *
 * Each place has all its bulbs from the start, because the lights are seen from far away, and a simple shape. The full
 * shape is built in small steps when the gull comes near. Nothing here is a real light source: bulbs are points, and the
 * light on walls and on the ground is drawn on them.
 */
import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, LineSegments, Mesh, Points, Vector2, type Object3D } from 'three';
import type { GameContext } from '../core/contracts';
import { Kit } from '../landmarks/kit';
import { ropeMaterial } from '../landmarks/material';
import { Rng } from '../core/rng';
import { again } from '../core/again';
import type { World } from '../world';
import type { FestivePart } from '.';
import { Decor } from './christmas/decor';
import { bulbMaterial, decorMaterial, mood, skinMaterial, streetMirror, washMaterial, waterMirror } from './christmas/light';
import type { Built, Held, Place } from './christmas/place';
import type { Homes } from './christmas/homes';
import { showAmount, showColours } from './christmas/show';

/** Milliseconds of one step of building while the player flies. */
const SLICE = 3;
/** The market is open between these hours, the huts at Gunwharf Quays from noon to the evening. */
const MARKET_HOURS = [10, 18] as const, QUAY_HOURS = [12, 20] as const;
const within = (h: number, [opens, closes]: readonly [number, number]): boolean => h >= opens && h < closes;
/** Corners of one mesh. A large tree gets two or three, because one would stop the picture. */
const LARGE = 7500;
/** Metres below the ground, where the solids wait while there is no Christmas. */
const AWAY = -1000;

interface Entry {
  place: Place;
  root: Group;
  far: Built;
  near: Built | null;
  /** The part of the near version that is under construction. */
  part: number;
  kit: Decor | null;
  meshes: Generator<void> | null;
  ready: boolean;
  lights: Points[];
  solids: Held[];
}

const pause = () => new Promise((done) => setTimeout(done, 12));

/** All kits of a place: itself, its parts with a tag and its turning parts. */
const family = (kit: Decor): Decor[] => [kit, ...[...kit.tags.values()].flatMap(family), ...kit.turning.flatMap((t) => family(t.kit))];

/** Works on the kits for some milliseconds. Returns true when all are done. */
function work(kit: Decor, ms: number): boolean {
  const end = performance.now() + ms;
  for (const k of family(kit)) if (!k.done && !k.work(Math.max(0.5, end - performance.now()))) return false;
  return true;
}

/** The bulbs in a random order: the first part of the list is then a thinner version of the whole. */
function bulbs(kit: Decor): BufferGeometry | null {
  const n = kit.bulbs.length / 10;
  if (!n) return null;
  const order = Array.from({ length: n }, (_, i) => i);
  const rng = new Rng(n);
  for (let i = n - 1; i > 0; i--) {
    const k = Math.floor(rng.next() * (i + 1));
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  const at = new Float32Array(n * 3), hue = new Uint8Array(n * 4), bulb = new Float32Array(n * 4);
  const b = kit.bulbs;
  for (let i = 0; i < n; i++) {
    const q = order[i]! * 10;
    for (let c = 0; c < 3; c++) at[i * 3 + c] = b[q + c]!;
    for (let c = 0; c < 4; c++) hue[i * 4 + c] = b[q + 4 + c]!;
    bulb[i * 4] = b[q + 3]!;
    // Large soft lights stay at every distance.
    bulb[i * 4 + 1] = b[q + 3]! > 1 ? 0 : i / n;
    bulb[i * 4 + 2] = b[q + 8]!;
    bulb[i * 4 + 3] = b[q + 9]!;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(at, 3));
  g.setAttribute('aHue', new BufferAttribute(hue, 4, true));
  g.setAttribute('aBulb', new BufferAttribute(bulb, 4));
  g.computeBoundingSphere();
  return g;
}

/** A mesh of the shapes that a kit has now. The kit is empty after that and can go on. */
function solid(kit: Decor): Mesh {
  const mesh = new Mesh(Kit.merge([{ kit, id: 0, x: 0, z: 0 }]), decorMaterial);
  mesh.castShadow = kit.hi;
  mesh.receiveShadow = true;
  for (const list of [kit.pos, kit.nor, kit.col, kit.glo, kit.srf, kit.idx]) list.length = 0;
  return mesh;
}

function* drawn(kit: Decor, parent: Group, water: boolean, lights: Points[]): Generator<void> {
  const add = <T extends Object3D>(o: T, order = 0): T => {
    o.renderOrder = order;
    parent.add(o);
    return o;
  };
  if (kit.idx.length) add(solid(kit));
  yield;
  if (kit.rope.length) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(kit.rope, 3));
    g.setAttribute('color', new Float32BufferAttribute(kit.ropeCol, 3));
    add(new LineSegments(g, ropeMaterial));
  }
  if (kit.skin.length) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(kit.skin, 3));
    g.computeVertexNormals();
    add(new Mesh(g, skinMaterial), 2);
  }
  if (kit.glow.length) {
    const g = new BufferGeometry();
    const n = kit.glow.length / 6;
    const at = new Float32Array(n * 3), hue = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
      at[i * 3 + c] = kit.glow[i * 6 + c]!;
      hue[i * 3 + c] = kit.glow[i * 6 + 3 + c]!;
    }
    g.setAttribute('position', new BufferAttribute(at, 3));
    g.setAttribute('color', new BufferAttribute(hue, 3));
    add(new Mesh(g, washMaterial), 1);
  }
  yield;
  const g = bulbs(kit);
  if (g) {
    lights.push(add(new Points(g, bulbMaterial), 32));
    // The image in the water or on the wet street lies outside the sphere of the bulbs.
    const image = add(new Points(g, water ? waterMirror : streetMirror), 31);
    image.frustumCulled = false;
    lights.push(image);
  }
}

const nothing = (): Built => ({ group: new Group(), tags: [], turners: new Map() });

/** Makes the meshes of a finished kit and puts them into a version of its place. */
function* meshes(kit: Decor, { group, tags, turners }: Built, { water = false }: { water?: boolean }, lights: Points[]): Generator<void> {
  yield* drawn(kit, group, water, lights);
  for (const [tag, k] of kit.tags) {
    const part = new Group();
    yield* drawn(k, part, water, lights);
    group.add(part);
    tags.push({ tag, group: part });
  }
  for (const t of kit.turning) {
    const pivot = new Group();
    pivot.position.set(t.x, t.y, t.z);
    pivot.rotation.order = 'YXZ';
    pivot.rotation.y = -t.yaw;
    yield* drawn(t.kit, pivot, water, lights);
    group.add(pivot);
    turners.set(t.name, pivot);
  }
}

/** Sends the meshes to the graphics card without a picture of them, a part at a time, or shows them. */
function sleep(objects: readonly Object3D[], asleep: boolean): void {
  for (const top of objects) top.traverse((o) => {
    if (!(o instanceof Mesh || o instanceof LineSegments)) return;
    (o.geometry as BufferGeometry).setDrawRange(0, asleep ? 0 : Infinity);
    o.frustumCulled = !asleep;
  });
}

/** One corner of nothing with each material, to compile the shaders before the first picture needs them. */
function samples(): Group {
  const group = new Group();
  const kit = new Decor(true, 0, 0, () => 0);
  kit.box(0, 0, 0, 0.1, 0.1, 0.1).pane([0, 0, 0], [0, 0, 0.1], [0, 0.1, 0.1], [0, 0.1, 0]);
  kit.work(1000);
  kit.glow.push(...new Array<number>(18).fill(0));
  kit.bulbs.push(0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0);
  for (const water of [false, true]) for (const _ of drawn(kit, group, water, []));
  return group;
}

export class Christmas implements FestivePart {
  private readonly root = new Group();
  private readonly entries: Entry[] = [];
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly wanted = new Vector2();
  private homes: Homes | null = null;
  private time = 0;

  /** Each area has its own decorations and its own dates. The markets, the shows and the windows of the homes belong to the city. */
  constructor(private readonly area: 'city' | 'island' = 'city') {}

  async init(ctx: GameContext): Promise<void> {
    this.root.name = 'christmas';
    const warm = samples();
    const world = ctx.world as World;
    await world.prepareToDraw(ctx, warm);
    for (const place of await this.places()) {
      const kit = this.kit(place, false, ctx);
      for (const part of place.parts) {
        part(kit);
        await pause();
      }
      while (!work(kit, SLICE)) await pause();
      const lights: Points[] = [];
      const root = new Group();
      root.position.set(place.x, 0, place.z);
      const far = nothing();
      for (const _ of meshes(kit, far, place, lights)) await pause();
      root.add(far.group);
      this.root.add(root);
      const solids = kit.solids.map((solid) => ({ solid: solid as unknown as Held['solid'], bottom: solid.bottom, top: solid.top }));
      const entry: Entry = { place, root, far, near: null, part: 0, kit: null, meshes: null, ready: false, lights, solids };
      lift(entry, AWAY);
      for (const { solid } of solids) world.addSolid(solid);
      this.entries.push(entry);
      await pause();
    }
    if (this.homes) this.root.add(this.homes.points);
  }

  private async places(): Promise<readonly Place[]> {
    if (this.area === 'island') return (await again(() => import('./christmas/hayling'))).hayling;
    // Two more files, so that no single one is large.
    const [{ centre }, { streets }, { Homes }] = await again(() => Promise.all([import('./christmas/centre'), import('./christmas/streets'), import('./christmas/homes')]));
    this.homes = new Homes();
    return [...centre, ...streets];
  }

  private kit(place: Place, hi: boolean, { world }: GameContext): Decor {
    return new Decor(hi, place.x, place.z, (x, z) => world.groundHeight(x + place.x, z + place.z));
  }

  /** One small step of the near version. */
  private build(e: Entry, ctx: GameContext): void {
    const { place } = e;
    if (!e.near) e.root.add((e.near = nothing()).group);
    if (!e.kit) {
      const part = place.parts[e.part];
      if (part) part((e.kit = this.kit(place, true, ctx)));
      else {
        e.ready = true;
        sleep(e.near.group.children, false);
      }
    } else if (e.kit.pos.length > LARGE * 3) {
      e.near.group.add(solid(e.kit));
      sleep(e.near.group.children, true);
    } else if (work(e.kit, SLICE)) {
      e.meshes ??= meshes(e.kit, e.near, place, []);
      const { done } = e.meshes.next();
      sleep(e.near.group.children, true);
      if (!done) return;
      e.meshes = e.kit = null;
      e.part++;
    }
  }

  show(on: boolean, ctx: GameContext): void {
    const { player, scene, env } = ctx;
    // The people of the city walk round the marquee.
    if (this.area === 'city') (ctx.life as GameContext['life'] & { closeWays?(outlines: readonly (readonly number[])[]): void }).closeWays?.(on ? this.entries.flatMap(({ place }) => (place.shut ? [place.shut] : [])) : []);
    if (on) {
      scene.add(this.root);
      for (const e of this.entries) lift(e, e.place.water ? env.tide : 0);
      return;
    }
    // The gull must not sit on air when its hut is gone.
    if (player.mode === 'perched' && this.entries.some((e) => e.solids.some(({ solid }) => below(solid, player.position)))) player.launch('shaken');
    scene.remove(this.root);
    for (const e of this.entries) lift(e, AWAY);
  }

  update(dt: number, ctx: GameContext): void {
    const { env, camera: { position: p }, quality: { level } } = ctx;
    this.time += dt;
    const low = level === 'low';
    const reach = level === 'high' ? 1 : level === 'medium' ? 0.8 : 0.5;
    mood.uTwinkle.value = this.calm.matches ? 0 : 1;
    if (this.area === 'city') {
      // The lamps of the huts go on and off softly.
      this.wanted.set(within(env.hours, MARKET_HOURS) ? 1 : 0, within(env.hours, QUAY_HOURS) ? 1 : 0);
      mood.uOpen.value.lerp(this.wanted, Math.min(1, dt * 1.5));
      mood.uShow.value = showAmount(env.hours);
      if (mood.uShow.value > 0) showColours(this.time, mood.uShowA.value, mood.uShowB.value);
    }

    this.homes?.update(ctx);
    let busy = false;
    for (const e of this.entries) {
      const { place } = e;
      if (place.water) {
        e.root.position.y = env.tide;
        lift(e, env.tide);
      }
      const far = Math.hypot(place.x - p.x, place.z - p.z, p.y * 0.7) - place.size;
      const range = 620 * reach;
      const close = far < (e.ready && e.near!.group.visible ? range * 1.12 : range);
      if (close && !e.ready && !busy) {
        busy = true;
        this.build(e, ctx);
      }
      const near = close && e.ready;
      // The bulbs hang in the group of the far version, so its shapes are hidden one by one.
      for (const group of [e.far.group, ...e.far.turners.values()]) for (const o of group.children) {
        if (o instanceof Mesh) o.visible = o.material === washMaterial ? env.lamps > 0 && far < 1500 : !near && far < 2600;
      }
      if (e.near) {
        // While it is under construction it draws nothing, but the card gets its data.
        e.near.group.visible = close;
        const open = within(env.hours, place.hours ?? MARKET_HOURS);
        for (const { tag, group } of e.near.tags) group.visible = !e.ready || (tag === 'shut' ? !open : open && (tag === 'open' || !low));
      }
      for (const o of e.lights) {
        const image = o.material !== bulbMaterial;
        o.visible = image
          ? !low && env.lamps > 0 && (place.water ? far < 1300 : far < 260 && env.wetness > 0.05)
          : far < 4500 && (env.lamps > 0 || far < 400);
        o.geometry.setDrawRange(0, low ? Math.ceil(o.geometry.attributes.position!.count * 0.6) : Infinity);
      }
      if (far < 2600) place.move?.(e.far, near ? e.near : null, dt, ctx, e.solids);
    }
  }
}

/** Puts the solids at their heights, moved up by some metres. */
function lift(e: Entry, up: number): void {
  for (const { solid, bottom, top } of e.solids) {
    solid.bottom = bottom + up;
    solid.top = top + up;
  }
}

/** Something stands on this solid. A frame round its outline is exact enough. */
function below({ xs, zs, top }: Held['solid'], p: { x: number; y: number; z: number }): boolean {
  return Math.abs(p.y - top) < 1 && p.x > Math.min(...xs) && p.x < Math.max(...xs) && p.z > Math.min(...zs) && p.z < Math.max(...zs);
}
