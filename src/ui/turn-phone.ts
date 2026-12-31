/** A short message for a phone that is held upright when the page opens. It asks once and stays out of the way of the controls. */
import { h, icon } from './dom';
import { isPhone } from './numbers';

const STAY = 8000;
const FADE = 250;

export function askToTurn(parent: HTMLElement): void {
  const upright = matchMedia('(orientation: portrait)');
  if (!upright.matches || !isPhone(matchMedia('(pointer: coarse)').matches, navigator.maxTouchPoints, screen.width, screen.height)) return;
  const note = h('div', { class: 'turn-phone', role: 'status' });
  parent.append(note);
  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    upright.removeEventListener('change', close);
    note.classList.remove('on');
    setTimeout(() => note.remove(), FADE);
  };
  note.addEventListener('click', close);
  upright.addEventListener('change', close);
  // First the empty box, then the words: a screen reader speaks only what changes in a box that it knows.
  timer = window.setTimeout(() => {
    note.append(icon('turn'), 'Best played in Landscape mode');
    note.classList.add('on');
    timer = window.setTimeout(close, STAY);
  }, 100);
}
