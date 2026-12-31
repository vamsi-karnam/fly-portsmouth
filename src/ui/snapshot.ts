/**
 * Takes a small picture of the city without a stop of the game. The usual way (draw the canvas into another one and read it)
 * waits until the graphics card has finished everything: 100 to 300 ms on a laptop. Here the card copies the pixels into a
 * buffer of its own, and the game asks for them some frames later.
 */
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { lampView } from '../landmarks/material';
import { pointFine, pointLeast, pointScale } from '../world/render/glow';
import { h } from './dom';

/** The picture is drawn this much larger and then made smaller, so that its lines are smooth. */
const FINER = 2;
/** The longest time to wait for the graphics card, milliseconds. */
const PATIENCE = 4000;

const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Call it before the picture of the frame is drawn, because it uses a corner of the canvas. Gives a JPEG as a data address,
 * or null when the browser refuses.
 */
export async function photograph(renderer: WebGLRenderer, scene: Scene, lens: PerspectiveCamera, width: number, height: number, quality: number): Promise<string | null> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const canvas = renderer.domElement;
  const fine = Math.min(FINER, canvas.width / width, canvas.height / height);
  const w = Math.round(width * fine), tall = Math.round(height * fine);
  let buffer: WebGLBuffer | null = null;
  let fence: WebGLSync | null = null;
  try {
    draw(renderer, scene, lens, w, tall, fine);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * tall * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, w, tall, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return null;
    gl.flush();
    const end = performance.now() + PATIENCE;
    for (;;) {
      await nap(12);
      const state = gl.clientWaitSync(fence, 0, 0);
      if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) break;
      if (state === gl.WAIT_FAILED || performance.now() > end) return null;
    }
    const data = new Uint8ClampedArray(w * tall * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    await nap(0);
    return develop(data, w, tall, width, height, quality);
  } catch {
    return null;
  } finally {
    gl.deleteBuffer(buffer);
    gl.deleteSync(fence);
  }
}

/** Draws the scene into the lower left corner of the canvas. The picture of the frame covers it a moment later. */
function draw(renderer: WebGLRenderer, scene: Scene, lens: PerspectiveCamera, w: number, tall: number, fine: number): void {
  const ratio = renderer.getPixelRatio();
  const { shadowMap } = renderer;
  const { autoUpdate, needsUpdate } = shadowMap;
  const before = [pointScale.value, pointLeast.value, lampView.uScale.value] as const;
  pointScale.value = lampView.uScale.value = lens.projectionMatrix.elements[5]! * tall * 0.5;
  // Points of light look the same as on a screen with the pixels of the finished picture.
  pointFine.value = lampView.uFine.value = fine;
  pointLeast.value = 1.7 * fine;
  // The shadows of the frame before are good enough, and they are half of the work.
  shadowMap.autoUpdate = shadowMap.needsUpdate = false;
  renderer.setViewport(0, 0, w / ratio, tall / ratio);
  renderer.setScissor(0, 0, w / ratio, tall / ratio);
  renderer.setScissorTest(true);
  try {
    renderer.render(scene, lens);
  } finally {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.width / ratio, renderer.domElement.height / ratio);
    shadowMap.autoUpdate = autoUpdate;
    shadowMap.needsUpdate = needsUpdate;
    [pointScale.value, pointLeast.value, lampView.uScale.value] = before;
    pointFine.value = lampView.uFine.value = 1;
  }
}

/** Turns the rows (the graphics card starts at the bottom), makes the picture smaller and packs it. */
function develop(data: Uint8ClampedArray<ArrayBuffer>, w: number, tall: number, width: number, height: number, quality: number): string | null {
  // Lamps and glass can leave a see-through pixel, and a JPEG would show it black.
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const sheet = h('canvas', { width: w, height: tall });
  sheet.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(data, w, tall), 0, 0);
  const out = h('canvas', { width, height });
  const g = out.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.scale(1, -1);
  g.drawImage(sheet, 0, 0, w, tall, 0, -height, width, height);
  const text = out.toDataURL('image/jpeg', quality);
  return text.startsWith('data:image/jpeg') ? text : null;
}
