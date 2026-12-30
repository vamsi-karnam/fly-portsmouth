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

/** Runs when the code loads, before the game starts. */
export function checkBrowser(): boolean {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = document.createElement('canvas').getContext('webgl2');
  } catch {
    // Some browsers throw when the graphics card is blocked.
  }
  if (!gl) {
    message('This browser cannot draw the city', 'Fly Portsmouth needs WebGL 2. Please update your browser, or turn on hardware acceleration in its settings, and try again.', reload());
    return false;
  }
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

/** `hold` stops the game while there is no picture, `release` lets it go on. */
export function watchGraphics(renderer: WebGLRenderer, hold: () => void, release: () => void, toast: (text: string) => void): void {
  const canvas = renderer.domElement;
  let box: HTMLElement | null = null;
  canvas.addEventListener('webglcontextlost', () => {
    if (box) return;
    hold();
    const again = reload();
    again.hidden = true;
    box = message('The picture stopped', 'Your device took the graphics away for a moment. Trying to get it back.', again);
    // Most devices give it back within a second or two. After that a reload is the better way.
    setTimeout(() => {
      again.hidden = false;
      again.focus();
    }, 5000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    box?.remove();
    box = null;
    release();
  });
  addEventListener('offline', () => toast('You are offline. Streets that are not loaded yet can stay empty.'));
  addEventListener('online', () => toast('You are online again.'));
}
