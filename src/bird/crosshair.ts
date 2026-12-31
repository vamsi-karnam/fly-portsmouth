/** The mark that locks on to food and fish. On touch screens the whole mark is a button. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { SnatchTarget } from '../core/contracts';
import { clamp } from './gull/shape';
import './crosshair.css';

const TICKS = [0, 90, 180, 270].map((a) => `<path d="M0 -31 L0 -39" transform="rotate(${a})"/>`).join('');
const ARCS = [45, 135, 225, 315].map((a) => `<path d="M-15.3 -26.5 A30.6 30.6 0 0 1 15.3 -26.5" transform="rotate(${a})"/>`).join('');

export class Crosshair {
  private readonly root = document.createElement('div');
  private readonly button = document.createElement('button');
  private readonly label = document.createElement('span');
  private shown: number | null = null;
  private readonly at = new Vector3();
  private readonly screen = new Vector3();
  private x = 0;
  private y = 0;

  /** Half of the button and of the button with its label, pixels. */
  private readonly half: number;
  private readonly tall: number;

  constructor(touch: boolean, onPress: () => void) {
    this.half = touch ? 58 : 46;
    this.tall = this.half + 34;
    this.root.className = `aim${touch ? ' aim-touch' : ''}`;
    this.root.setAttribute('aria-hidden', 'true');
    this.button.type = 'button';
    this.button.tabIndex = -1;
    this.button.innerHTML = `<svg viewBox="-44 -44 88 88"><g class="aim-back">${ARCS}${TICKS}</g><g class="aim-front">${ARCS}${TICKS}</g><circle r="2.6"/></svg>`;
    this.label.className = 'aim-label';
    const key = document.createElement('kbd');
    key.textContent = touch ? 'Tap' : 'X';
    const name = document.createElement('b');
    this.label.append(key, name);
    this.root.append(this.button, this.label);
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onPress();
    });
  }

  /** `diving` keeps the mark on the food during the swoop, in a closed form. */
  update(target: SnatchTarget | null, diving: boolean, camera: PerspectiveCamera, dt: number): void {
    // The interface can rebuild its content. Come back when that happens.
    if (!this.root.isConnected) (document.getElementById('ui') ?? document.body).append(this.root);
    let visible = target !== null && target.position(this.at);
    if (visible) {
      this.screen.copy(this.at).project(camera);
      visible = this.screen.z < 1 && Math.abs(this.screen.x) < 1.05 && Math.abs(this.screen.y) < (diving ? 1.05 : 1.9);
    }
    if (!visible) {
      if (this.shown !== null) {
        this.shown = null;
        this.root.classList.remove('aim-on', 'aim-dive');
      }
      return;
    }
    let x = (this.screen.x * 0.5 + 0.5) * innerWidth;
    let y = (0.5 - this.screen.y * 0.5) * innerHeight;
    if (!diving) {
      // Food near the bird is below the picture, most of all on a phone. The mark waits at the edge, whole and in reach.
      x = clamp(x, this.half, innerWidth - this.half);
      y = clamp(y, this.half, innerHeight - this.half);
    }
    // The hints at the lower edge make room: a little when the mark lies on the edge, more when its label hangs down to them.
    const under = innerHeight - y;
    this.root.classList.toggle('aim-low', under < this.tall);
    this.root.classList.toggle('aim-near', under >= this.tall && under < this.tall + 72);
    if (this.shown !== target!.id) {
      // A new target: glide over from the old one, or appear in place with the lock-on.
      if (this.shown === null) {
        this.x = x;
        this.y = y;
      }
      this.shown = target!.id;
      this.label.lastElementChild!.textContent = target!.label;
      this.root.classList.remove('aim-on');
      void this.root.offsetWidth;
      this.root.classList.add('aim-on');
    }
    this.root.classList.toggle('aim-dive', diving);
    const k = 1 - Math.exp(-dt * 26);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
    this.root.style.transform = `translate3d(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px, 0)`;
  }
}
