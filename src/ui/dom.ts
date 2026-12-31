/** Small helpers to build the interface with plain DOM. */
import { ICONS, type IconName } from './icons';
export { clamp, clockText, distanceText } from './numbers';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Makes an element. `class`, `html` and `onclick`-style handlers are supported; everything else becomes an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'html') node.innerHTML = value as string;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return node;
}

/** Each sentence stays on one line while the box is wide enough: a line can break only between two of them. */
export const sentences = (text: string): HTMLElement =>
  h('span', { class: 'sentences' }, ...text.replace(/([.?!]) /g, '$1\n').split('\n').flatMap((s, i) => [i ? ' ' : null, h('span', null, s)]));

/** Puts the first of the texts that fits into the room on one line. The last one gets smaller letters if even that is too long. */
export function oneLine(node: HTMLElement, room: number, ...texts: string[]): void {
  node.style.fontSize = '';
  for (const text of texts) {
    node.textContent = text;
    if (node.scrollWidth <= room) return;
  }
  node.style.fontSize = `${((parseFloat(getComputedStyle(node).fontSize) * room) / node.scrollWidth).toFixed(2)}px`;
}

export function icon(name: IconName, className = 'icon'): HTMLElement {
  return h('span', { class: className, 'aria-hidden': 'true', html: ICONS[name] });
}

export function button(label: string, onclick: (e: MouseEvent) => void, props: Props = {}, ...before: Child[]): HTMLButtonElement {
  return h('button', { type: 'button', onclick, ...props }, ...before, label);
}

/** A round or square button with only a picture. The label is for the tooltip and for screen readers. */
export function iconButton(name: IconName, label: string, onclick: (e: MouseEvent) => void, props: Props = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: 'key-button', 'aria-label': label, title: label, onclick, ...props }, icon(name));
}

export function link(text: string, href: string, props: Props = {}): HTMLAnchorElement {
  return h('a', { href, target: '_blank', rel: 'noopener', ...props }, text);
}

/** Writes `hidden` only when it changes. Even the same value makes the browser work out the styles again, and some callers run in every frame. */
export function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden;
}

/** Restarts a CSS animation that hangs on a class. */
export function replay(node: Element, className: string): void {
  node.classList.remove(className);
  void (node as HTMLElement).offsetWidth;
  node.classList.add(className);
}

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
