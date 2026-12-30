/**
 * Compiles the shaders of the streamed city at the very start, while the workers still build the first meshes. A new
 * computer needs some seconds for this (later visits take them from the cache of the browser). Without it, the first
 * picture of each kind of mesh would stop the game.
 */
import {
  BufferAttribute, BufferGeometry, DataTexture, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Points, Scene, WebGLRenderTarget,
  type Material, type Object3D, type WebGLRenderer,
} from 'three';
import type { GameContext } from '../../core/contracts';
import { groundMaterial, overviewMaterial, type SeaMask } from '../materials';
import { bulbMaterial, glowMaterial, mirrorMaterial } from './glow';

/** New shaders wait this long at most for the driver, milliseconds. */
const LONGEST_COMPILE = 20000;

type Program = { isReady(): boolean; getUniforms(): unknown };

/**
 * Runs "request", which asks the renderer for programs, and waits until all new ones can draw without a stop.
 * compileAsync() is not enough. It looks at the present program of a material, which can be an older one again. And the
 * driver does its last step, 10 to 170 ms, only when a program is used for the first time: here one after the other,
 * with frames of the game in between, and not all in one frame.
 */
export async function compileApart(renderer: WebGLRenderer, request: () => void | Promise<void>): Promise<void> {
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
    if (fresh.length) await new Promise((resolve) => setTimeout(resolve, 16));
  }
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
  const like = new Mesh(tree.geometry, tree.material);
  like.customDepthMaterial = tree.customDepthMaterial;
  const casters = new Group().add(...[...materials.map((m) => new Mesh(shape, m)), like].map((m) => ((m.castShadow = true), m)));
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
}
