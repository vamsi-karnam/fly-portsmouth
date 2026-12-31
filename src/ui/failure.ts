/** Friendly messages for the things that can go wrong: no WebGL 2, a lost graphics context, a failed download, no network. */
import type { WebGLRenderer } from 'three';
import { button, h } from './dom';

const reload = () => button('Reload the page', () => location.reload(), { class: 'button button-start' });

function message(title: string, text: string, ...more: Node[]): HTMLElement {
  const box = h('div', { class: 'failure', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'glass' }, h('h2', null, title), h('p', null, text), ...more));
  document.body.append(box);
  box.querySelector('button')?.focus();
  return box;
}

/** software: the browser has no graphics chip to use and draws with the processor. */
export const graphics = { software: false };
const BY_PROCESSOR = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Runs when the code loads, before the game starts. */
export function checkBrowser(): boolean {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) {
      gl = document.createElement('canvas').getContext('webgl2');
      graphics.software = gl !== null;
    }
  } catch {
    // Some browsers throw when the graphics card is blocked.
  }
  if (!gl) {
    message('This browser cannot draw the city', 'Fly Portsmouth needs WebGL 2. Please update your browser, or turn on hardware acceleration in its settings, and try again.', reload());
    return false;
  }
  // Some browsers do not call their software slow, but they give its name.
  let name = String(gl.getParameter(gl.RENDERER));
  const more = name.startsWith('WebKit') && gl.getExtension('WEBGL_debug_renderer_info');
  if (more) name = String(gl.getParameter(more.UNMASKED_RENDERER_WEBGL));
  if (BY_PROCESSOR.test(name)) graphics.software = true;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

/** main.ts writes a sentence into the loading screen when the start fails. This adds a button to try again. */
export function watchBoot(): void {
  const line = document.querySelector('#boot p');
  if (!line) return;
  const watcher = new MutationObserver(() => {
    watcher.disconnect();
    if (document.querySelector('.failure')) return;
    line.parentElement!.classList.add('failed');
    line.after(reload());
  });
  watcher.observe(line, { childList: true, characterData: true, subtree: true });
}

/**
 * `hold` stops the game when the graphics are gone. The city frees its shapes after they are on the graphics card, so a device
 * that gives the graphics back shows an empty sea. A reload is the only way to the whole city.
 */
export function watchGraphics(renderer: WebGLRenderer, hold: () => void, toast: (text: string) => void): void {
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (document.querySelector('.failure')) return;
    hold();
    message('The picture stopped', 'Your device took the graphics away. Reload the page to fly on. Your postcards and medals are safe.', reload());
  });
  addEventListener('offline', () => toast('You are offline. Streets that are not loaded yet can stay empty.'));
  addEventListener('online', () => toast('You are online again.'));
}
