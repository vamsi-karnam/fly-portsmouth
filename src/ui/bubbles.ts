/** Speech bubbles: the spoken lines as text above the speaker, so that players without sound get the joke too. */
import { Vector3, type PerspectiveCamera } from 'three';
import { h } from './dom';
import { above, type Box } from './bubble-rule';

const MOST = 4;
/** Beyond this distance nobody could hear the line, metres. */
const REACH = 45;

interface Bubble {
  node: HTMLElement;
  /** The speaker can walk: the place is read again in every frame. */
  source: Vector3;
  at: Vector3;
  left: number;
  used: boolean;
  /** Who speaks, and the text. */
  by: object | null;
  text: string;
  /** Size on the screen, measured once for each text. */
  w: number;
  h: number;
}

export const readingTime = (text: string): number => Math.min(7, 1.5 + text.length * 0.06);

export class Bubbles {
  readonly root = h('div', { class: 'bubbles', 'aria-hidden': 'true' });
  private readonly list: Bubble[] = [];
  private readonly screen = new Vector3();
  private readonly taken: Box[] = [];

  constructor() {
    for (let i = 0; i < MOST; i++) {
      const node = h('p', { class: 'bubble' });
      this.root.append(node);
      this.list.push({ node, source: new Vector3(), at: new Vector3(), left: 0, used: false, by: null, text: '', w: 0, h: 0 });
    }
  }

  say(text: string, at: Vector3, who: 'person' | 'driver', by: object): void {
    const own = this.list.find((b) => b.used && b.by === by);
    // Two people with the same words at the same moment look like a mistake.
    if (this.list.some((b) => b !== own && b.used && b.text === text)) return;
    // A new line of the same speaker takes the place of the last one. Otherwise the oldest bubble makes room.
    const b = own ?? this.list.reduce((a, c) => (c.left < a.left ? c : a));
    b.by = by;
    b.text = text;
    b.source = at;
    b.at.copy(at);
    b.left = readingTime(text);
    b.used = true;
    b.node.textContent = text;
    b.w = 0;
    b.node.classList.toggle('driver', who === 'driver');
  }

  /** "top" is the height of the bar of buttons, pixels. No bubble lies on it. */
  update(dt: number, camera: PerspectiveCamera, on: boolean, top = 60): void {
    this.taken.length = 0;
    // The newest line keeps its place, and older ones move up.
    this.list.sort((a, b) => b.left - a.left);
    for (const b of this.list) {
      if (!b.used) continue;
      b.left -= dt;
      // A jump means that the sender uses the same vector for somebody else now. Then the bubble stays where it was.
      if (b.source.distanceToSquared(b.at) < 9) b.at.copy(b.source);
      const distance = b.at.distanceTo(camera.position);
      this.screen.copy(b.at).project(camera);
      const visible = on && b.left > 0 && distance < REACH && this.screen.z < 1 && Math.abs(this.screen.x) < 1.1 && Math.abs(this.screen.y) < 1.2;
      b.node.classList.toggle('on', visible);
      if (b.left <= 0) b.used = false;
      if (!visible) continue;
      if (!b.w) {
        b.w = b.node.offsetWidth;
        b.h = b.node.offsetHeight;
      }
      const half = Math.min(b.w / 2 + 8, innerWidth / 2);
      const x = Math.min(innerWidth - half, Math.max(half, (this.screen.x * 0.5 + 0.5) * innerWidth));
      const scale = Math.min(1, Math.max(0.72, 1.12 - distance / 90));
      const box = { x, y: Math.min(innerHeight - 20, Math.max(b.h + top, (0.5 - this.screen.y * 0.5) * innerHeight)), w: b.w * scale, h: b.h * scale };
      box.y = above(box, this.taken);
      if (box.y < box.h + 8) {
        b.node.classList.remove('on');
        continue;
      }
      this.taken.push(box);
      b.node.style.transform = `translate3d(${x.toFixed(1)}px,${box.y.toFixed(1)}px,0) translate(-50%,-100%) scale(${scale.toFixed(3)})`;
    }
  }
}
