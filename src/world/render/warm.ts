/**
 * Compiles the shaders of the streamed city at the very start, while the workers still build the first meshes. A new
 * computer needs some seconds for this (later visits take them from the cache of the browser). Without it, the first
 * picture of each kind of mesh would stop the game.
 */
import {
  BackSide, BufferAttribute, BufferGeometry, DataTexture, DirectionalLight, DoubleSide, FrontSide, Group, HemisphereLight, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, MeshDepthMaterial, PerspectiveCamera, Points, Scene, WebGLRenderTarget,
  type BatchedMesh, type Camera, type InstancedInterleavedBuffer, type InstancedMesh, type InterleavedBufferAttribute, type Light, type Material, type Object3D, type ShaderMaterial, type Side, type WebGLRenderer,
} from 'three';
import type { GameContext } from '../../core/contracts';
import { groundMaterial, overviewMaterial, type SeaMask } from '../materials';
import { bulbMaterial, glowMaterial, mirrorMaterial } from './glow';

/** New shaders wait this long at most for the driver, milliseconds. */
const LONGEST_COMPILE = 20000;
/** Time between two programs while the player flies: at least one frame of the game without extra work. */
export const IN_PLAY = 40;

type Program = { isReady(): boolean; getUniforms(): unknown };

/**
 * Runs "request", which asks the renderer for programs, and waits until all new ones can draw without a stop.
 * compileAsync() is not enough. It looks at the present program of a material, which can be an older one again. And the
 * driver does its last step, 10 to 170 ms, only when a program is used for the first time: here one after the other,
 * with frames of the game in between, and not all in one frame.
 */
export async function compileApart(renderer: WebGLRenderer, request: () => void | Promise<void>, gap = 16): Promise<void> {
  const programs = () => renderer.info.programs as unknown as Program[];
  const before = new Set(programs());
  // No pause without a reason: the next request would add its programs to this list.
  const asking = request();
  if (asking) await asking;
  const fresh = programs().filter((p) => !before.has(p));
  const end = performance.now() + LONGEST_COMPILE;
  while (fresh.length && performance.now() < end) {
    const next = fresh.findIndex((p) => p.isReady());
    if (next >= 0) fresh.splice(next, 1)[0]!.getUniforms();
    if (fresh.length) await new Promise((resolve) => setTimeout(resolve, gap));
  }
}

const isLit = (m: Material): boolean =>
  (m as { isMeshLambertMaterial?: boolean }).isMeshLambertMaterial || (m as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial || (m as { isMeshPhongMaterial?: boolean }).isMeshPhongMaterial || (m as ShaderMaterial).lights === true;

/** What the program of an object depends on, besides the state of the lights. */
const kindOf = (o: Object3D, materials: readonly Material[]): string => {
  const { geometry, type, isInstancedMesh, instanceColor, receiveShadow } = o as InstancedMesh;
  return [type, isInstancedMesh, !!instanceColor, receiveShadow, ...materials.map((m) => m.id), ...Object.keys(geometry.attributes)].join();
};

/** Three corners with the same attributes as "from": a program sees no difference. */
function tiny(from: BufferGeometry): BufferGeometry {
  const { isInstancedBufferGeometry } = from as InstancedBufferGeometry;
  const g = isInstancedBufferGeometry ? new InstancedBufferGeometry() : new BufferGeometry();
  if (isInstancedBufferGeometry) (g as InstancedBufferGeometry).instanceCount = 1;
  // Points of light have no "position", so the renderer cannot count them.
  g.setDrawRange(0, 3);
  for (const [name, a] of Object.entries(from.attributes)) {
    const array = new (a.array.constructor as Float32ArrayConstructor)(3 * a.itemSize);
    const perCopy = (a as InstancedBufferAttribute).isInstancedBufferAttribute || (a as InterleavedBufferAttribute & { data?: Partial<InstancedInterleavedBuffer> }).data?.isInstancedInterleavedBuffer;
    g.setAttribute(name, perCopy ? new InstancedBufferAttribute(array, a.itemSize, a.normalized) : new BufferAttribute(array, a.itemSize, a.normalized));
  }
  return g;
}

/** The same object with small changes. A second mesh would need its skeleton and its instances too. */
const like = (o: Object3D, material: Material): Mesh => Object.create(o, {
  material: { value: material }, children: { value: [] }, visible: { value: true }, frustumCulled: { value: false }, geometry: { value: (o as Mesh).geometry, writable: true },
  // A set of copies can be empty at this moment, and then nothing would be drawn.
  ...((o as InstancedMesh).isInstancedMesh && { count: { value: Math.min(1, (o as InstancedMesh).instanceMatrix.count) } }),
}) as Mesh;

/** Draws one pixel with an object that is in no scene now. The next picture of the game covers it. */
function dot(renderer: WebGLRenderer, stage: Scene, camera: Camera, o: Mesh): void {
  const whole = o.geometry;
  const batch = (o as unknown as BatchedMesh).isBatchedMesh;
  if (!batch) o.geometry = tiny(whole);
  renderer.setScissor(0, 0, 1, 1);
  renderer.setScissorTest(true);
  renderer.render(stage, camera);
  renderer.setScissorTest(false);
  if (batch) return;
  o.geometry.dispose();
  o.geometry = whole;
}

/** The attributes as the driver sees them: another type needs another variant of the program. */
const layoutOf = ({ attributes }: BufferGeometry): string =>
  Object.entries(attributes).map(([name, a]) => [name, a.itemSize, a.normalized, a.array.constructor.name].join()).sort().join(';');

const rootOf = (o: Object3D): Object3D => {
  while (o.parent) o = o.parent;
  return o;
};

/** What drawAhead() has drawn already. */
const drawn = new Set<string>();

/**
 * Draws everything once that no picture has shown yet: near trees, the parts of the landmarks, lights, rain. A driver does
 * its last step for a program at the first draw. On Windows this takes up to a quarter of a second for the large ones, and
 * it would come at the moment when the player reaches a tree. Here it comes behind the start screen, one in each frame.
 */
export async function drawAhead({ renderer, scene, camera }: GameContext, roots: readonly Object3D[], inFrame: (work: () => void) => Promise<void>): Promise<void> {
  const lights: Light[] = [];
  const kinds: { key: string; root: Object3D; o: Mesh }[] = [];
  scene.traverseVisible((o) => void ((o as Light).isLight && lights.push(o as Light)));
  for (const root of roots) root.traverse((o) => {
    const { material, geometry } = o as Mesh;
    if (!material || !geometry || (o as unknown as BatchedMesh).isBatchedMesh) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      const { currentProgram } = renderer.properties.get(m) as { currentProgram?: Program & { id: number } };
      if (!currentProgram?.isReady()) continue;
      const key = `${currentProgram.id} ${layoutOf(geometry)}`;
      if (drawn.has(key)) continue;
      drawn.add(key);
      kinds.push({ key, root: rootOf(o), o: like(o, m) });
    }
  });
  const stage = new Scene();
  stage.fog = scene.fog;
  stage.matrixWorldAutoUpdate = false;
  const { shadowMap } = renderer;
  for (const { key, root, o } of kinds) await inFrame(() => {
    // The city can take a square away before its turn comes, and then its pictures are deleted.
    if (rootOf(o) !== root) return void drawn.delete(key);
    const { autoUpdate, needsUpdate } = shadowMap;
    shadowMap.autoUpdate = shadowMap.needsUpdate = false;
    stage.children = [...lights, o];
    dot(renderer, stage, camera, o);
    Object.assign(shadowMap, { autoUpdate, needsUpdate });
  });
}

/** The shadow pass of Three.js draws the back of solid things. */
const SHADOW_SIDE: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };

/**
 * Programs with shadows for a game that started without them. The present ones draw the picture until these are ready.
 * All steps share the frames with the game: some fifty programs at once would stop it for two seconds. "inFrame" runs
 * work in the next frame, before the picture is drawn.
 */
export async function compileShadows({ renderer, scene, camera }: GameContext, sun: DirectionalLight, more: readonly Object3D[], inFrame: (work: () => void) => Promise<void>): Promise<void> {
  const lit = new Map<string, Mesh>(), casters = new Map<string, Mesh>();
  const lights: Light[] = [];
  const plain = new Map<Side, MeshDepthMaterial>();
  for (const root of [scene, ...more]) root.traverse((o) => {
    if ((o as Light).isLight) lights.push(o as Light);
    const { material, geometry, customDepthMaterial } = o as Mesh;
    if (!material || !geometry) return;
    const list = Array.isArray(material) ? material : [material];
    // The other materials know nothing about shadows. Three.js would switch them to the new program at once, ready or not.
    if (list.some(isLit)) lit.set(kindOf(o, list), like(o, list[0]!));
    if (!o.castShadow) return;
    const side = list[0]!.shadowSide ?? SHADOW_SIDE[list[0]!.side];
    let depth = customDepthMaterial;
    if (depth) depth.side = side;
    else if (!(depth = plain.get(side))) plain.set(side, (depth = new MeshDepthMaterial({ side })));
    casters.set(kindOf(o, [depth]), like(o, depth));
  });
  // The shadow pass has no fog and draws into a texture, and both are a part of the program. The lights are the real ones.
  const picture = new Scene(), pass = new Scene(), map = new WebGLRenderTarget(1, 1);
  picture.fog = scene.fog;
  picture.matrixWorldAutoUpdate = pass.matrixWorldAutoUpdate = false;
  const all = [...[...lit.values()].map((o) => ({ o, stage: picture })), ...[...casters.values()].map((o) => ({ o, stage: pass }))];
  const { shadowMap } = renderer;
  /** The renderer reads these settings during the call only, so the frames in between keep their old programs. */
  const withShadows = (stage: Scene, o: Object3D, work: () => void): void => {
    sun.castShadow = shadowMap.enabled = true;
    shadowMap.autoUpdate = shadowMap.needsUpdate = false;
    stage.children = [...lights, o];
    if (stage === pass) renderer.setRenderTarget(map);
    work();
    renderer.setRenderTarget(null);
    sun.castShadow = shadowMap.enabled = false;
  };
  let since = performance.now();
  /** The objects for each program. */
  const users = new Map<unknown, typeof all>();
  await compileApart(renderer, async () => {
    for (const user of all) {
      const { o, stage } = user;
      withShadows(stage, o, () => void renderer.compile(o, camera, stage));
      const program = (renderer.properties.get(o.material) as { currentProgram: unknown }).currentProgram;
      users.set(program, [...(users.get(program) ?? []), user]);
      if (performance.now() - since < 5) continue;
      await new Promise((resolve) => setTimeout(resolve, IN_PLAY));
      since = performance.now();
    }
  }, IN_PLAY);
  // The driver does a last step when a program draws for the first time. One pixel is enough, and the picture covers it.
  for (const list of users.values()) await inFrame(() => {
    // Tiles come and go while the player flies, and a dead one would return to the memory of the graphics chip.
    const user = list.find(({ o }) => {
      let top: Object3D = o;
      while (top.parent) top = top.parent;
      return top === scene || more.includes(top);
    });
    if (!user) return;
    const { o, stage } = user;
    withShadows(stage, o, () => dot(renderer, stage, camera, o));
  });
  map.dispose();
}

export interface WarmUp {
  /** All programs without the facade. */
  basic: Promise<void>;
  /** The facade program, the largest one. */
  facade: Promise<void>;
}

/** The programs stay in memory as long as one of these stand-ins exists, so keep the result of this function. */
export function warmUp(ctx: GameContext, facade: Material, others: Material[], mask: SeaMask, tide: { value: number }): WarmUp & { keep: Object3D[] } {
  const { renderer, scene, camera } = ctx;
  // The program depends on the attributes: without normals the renderer makes a flat-shaded variant.
  const none = new BufferAttribute(new Float32Array(9), 3);
  const shape = new BufferGeometry().setAttribute('position', none).setAttribute('normal', none);
  const mesh = (m: Material) => {
    const o = new Mesh(shape, m);
    o.receiveShadow = true;
    return o;
  };
  // The points have no normals. With them the renderer would make another variant, and the first lamp would wait for the real one.
  const spots = new BufferGeometry().setAttribute('position', none);
  const dot = new DataTexture(new Uint8Array(4), 1, 1);
  dot.needsUpdate = true;
  const large = new Group().add(mesh(facade));
  const small = new Group().add(
    ...others.map(mesh), mesh(groundMaterial(dot, dot, 0, 0, 1, tide)), mesh(overviewMaterial(dot, mask, 0, 0, 1, 1, tide)),
    new Points(spots, glowMaterial), new Points(spots, bulbMaterial), new Points(spots, mirrorMaterial),
  );
  // The large program goes last: most drivers work in the order of the requests.
  const run = (group: Object3D) => compileApart(renderer, () => void renderer.compile(group, camera, scene)).catch((error: unknown) => console.error(error));
  const basic = Promise.all([run(scene), run(small)]).then(() => undefined);
  return { basic, facade: run(large), keep: [small, large] };
}

/**
 * The shaders of the shadow map cannot be compiled ahead by the renderer, so one very small shadow map is drawn. The
 * camera looks away: only the shadow pass draws the objects.
 */
export function warmShadows(renderer: WebGLRenderer, materials: Material[], tree: Mesh): void {
  if (!renderer.shadowMap.enabled) return;
  const stage = new Scene();
  const sun = new DirectionalLight();
  sun.position.set(0, 5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(16, 16);
  const none = new BufferAttribute(new Float32Array(9), 3);
  const shape = new BufferGeometry().setAttribute('position', none).setAttribute('normal', none);
  // No tree is near yet, so the real shape has no copies.
  const leaf = tiny(tree.geometry);
  const near = new Mesh(leaf, tree.material);
  near.customDepthMaterial = tree.customDepthMaterial;
  const casters = new Group().add(...[...materials.map((m) => new Mesh(shape, m)), near].map((m) => ((m.castShadow = true), m)));
  stage.add(sun, sun.target, new HemisphereLight(), casters);
  const camera = new PerspectiveCamera(10, 1, 0.1, 1);
  camera.position.z = -50;
  const target = new WebGLRenderTarget(1, 1);
  const { autoUpdate } = renderer.shadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setRenderTarget(target);
  // The number of lights is a part of each program, and the shadow pass takes it from the frame before. So the first frame
  // is empty and only counts the lights.
  casters.visible = false;
  renderer.render(stage, camera);
  casters.visible = true;
  renderer.render(stage, camera);
  renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate = autoUpdate;
  sun.shadow.map?.dispose();
  sun.dispose();
  target.dispose();
  shape.dispose();
  leaf.dispose();
}
