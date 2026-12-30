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
  const dot = new DataTexture(new Uint8Array(4), 1, 1);
  dot.needsUpdate = true;
  const large = new Group().add(mesh(facade));
  const small = new Group().add(
    ...others.map(mesh), mesh(groundMaterial(dot, dot, 0, 0, 1, tide)), mesh(overviewMaterial(dot, mask, 0, 0, 1, 1, tide)),
    new Points(shape, glowMaterial), new Points(shape, bulbMaterial), new Points(shape, mirrorMaterial),
  );
  // The large program goes last: most drivers work in the order of the requests.
  const run = (group: Object3D) => renderer.compileAsync(group, camera, scene).then(() => undefined, (error: unknown) => console.error(error));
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
  stage.add(sun, sun.target, new HemisphereLight(), ...[...materials.map((m) => new Mesh(shape, m)), like].map((m) => ((m.castShadow = true), m)));
  const camera = new PerspectiveCamera(10, 1, 0.1, 1);
  camera.position.z = -50;
  const target = new WebGLRenderTarget(1, 1);
  const { autoUpdate } = renderer.shadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setRenderTarget(target);
  renderer.render(stage, camera);
  renderer.setRenderTarget(null);
  renderer.shadowMap.autoUpdate = autoUpdate;
  sun.shadow.map?.dispose();
  sun.dispose();
  target.dispose();
  shape.dispose();
}
