/** Shaders of the living things, made in the background before the first of them is drawn. */
import { BackSide, Scene, WebGLRenderTarget, type Camera, type Light, type Object3D, type WebGLRenderer } from 'three';
import { compileApart } from '../../world/render/warm';
import type { Batch } from './batch';
import { beakMesh } from './crowd';

/** Waits until everything in "group" can draw without a stop. One batch stands for the shadows of all. */
export function warmLife(renderer: WebGLRenderer, camera: Camera, scene: Scene, group: Object3D, batch: Batch | null): Promise<void> {
  return compileApart(renderer, () => {
    renderer.compile(group, camera, scene);
    // What the gull carries away in its beak.
    if (batch) renderer.compile(beakMesh('chips'), camera, scene);
    if (batch && renderer.shadowMap.enabled) askShadow(renderer, camera, scene, batch);
  }).catch((error: unknown) => console.error(error));
}

/**
 * The renderer does not compile the shaders of the shadow map ahead. A program depends on the lights, the fog and the
 * target of the picture, so this asks for it in the same way as the shadow map does later: back faces, no fog, and a
 * picture in memory.
 */
function askShadow(renderer: WebGLRenderer, camera: Camera, scene: Scene, { mesh }: Batch): void {
  const stage = new Scene(), target = new WebGLRenderTarget(1, 1), old = renderer.getRenderTarget(), { material } = mesh;
  scene.traverseVisible((o) => {
    if ((o as Light).isLight) stage.add(o.clone());
  });
  mesh.material = mesh.customDepthMaterial!;
  mesh.material.side = BackSide;
  renderer.setRenderTarget(target);
  renderer.compile(mesh, camera, stage);
  renderer.setRenderTarget(old);
  mesh.material = material;
  target.dispose();
}
