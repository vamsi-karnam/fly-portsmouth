/** "How to play": the controls for the device in use first, the others one tap away, and what there is to do. */
import { actionOf, GAMEPAD, gesture, KEYBOARD, keyCap, keyCaps, MOUSE, TOUCH } from './controls';
import { h } from './dom';
import type { Panel } from './panels';
import type { Ui } from './ui';

type Device = 'keyboard' | 'touch' | 'gamepad';
const NAMES: Record<Device, string> = { keyboard: 'Keyboard', touch: 'Touch', gamepad: 'Gamepad' };

const row = (head: Node | string, action: string) => h('tr', null, h('th', { scope: 'row' }, head), h('td', null, action));

function table(device: Device, inverted: boolean): HTMLElement {
  const rows =
    device === 'keyboard' ? [...KEYBOARD.map((c) => row(keyCaps(c), actionOf(c, inverted))), row(MOUSE.name, MOUSE.action)]
    : device === 'touch' ? TOUCH.map((c) => row(h('span', { class: 'with-gesture' }, gesture(c.gesture), c.name), c.action))
    : GAMEPAD.map((c) => row(c.name, c.action));
  return h('table', { class: `controls controls-${device}` }, h('caption', { class: 'only-read' }, `Controls: ${NAMES[device].toLowerCase()}`), h('tbody', null, ...rows));
}

const tip = (title: string, ...text: (Node | string)[]) => h('li', null, h('b', null, title), h('span', null, ...text));

export function helpPanel(ui: Ui): Panel {
  const { touch } = ui.ctx.quality;
  const key = (name: string) => (touch ? null : keyCap(name));
  const place = h('div', { role: 'tabpanel', id: 'controls-table' });
  const order: Device[] = touch ? ['touch', 'keyboard', 'gamepad'] : ['keyboard', 'touch', 'gamepad'];
  const tabs = order.map((device) => h('button', { type: 'button', role: 'tab', 'aria-controls': 'controls-table', onclick: () => choose(device) }, NAMES[device]));
  const choose = (device: Device) => {
    tabs.forEach((tab, i) => {
      const on = order[i] === device;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    place.setAttribute('aria-label', NAMES[device]);
    place.replaceChildren(table(device, ui.store.settings.invert));
  };
  const list = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Controls for' }, ...tabs);
  list.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (tabs.findIndex((t) => t === document.activeElement) + step + order.length) % order.length;
    choose(order[next]!);
    tabs[next]!.focus();
  });
  const with_ = (text: string, name: string) => [text, ...(touch ? [] : [' ', key(name)!])];
  const tips = h('ul', { class: 'tips' },
    tip('Snatch', 'A ring locks on to food or fish near you. ', ...(touch ? ['Tap it'] : ['Press ', keyCap('X')]), ' and the gull dives, grabs it, eats it and climbs back to its height.'),
    tip('Perch', touch
      ? 'Hold a second finger and a ring shows where the gull will land: on a roof, a lamp post, a wall or a car. Drag the first finger to move the ring. People may shoo you away.'
      : 'Hold S and a ring shows where the gull will land: on a roof, a lamp post, a wall or a car. The arrow keys move the ring. People may shoo you away.'),
    tip('Walk', touch ? 'Drag a finger while the gull stands, and it walks: on the ground, on roofs and on cars. Drag further and it runs. Tap to take off.' : 'The arrow keys are its feet as soon as it stands: on the ground, on roofs and on cars. With Shift it runs. W or Space takes off.'),
    tip('Ride', 'Land on the roof of a car, a van or a bus. Drivers have opinions about that.'),
    tip('Mischief', 'A squawk makes people jump. A little present from above makes them run. Quick deeds in a row multiply the points.'),
    tip('Most wanted', 'The bills below your score show how angry the city is with you, from 1 to 5. Behave for a while and they go away.'),
    tip('Postcards', 'Fly near a landmark and keep it in view. Every postcard has a true story and a link for a real visit.'),
    tip('Challenges', 'Rings, races and dares. Start them from the menu or the map.'),
    tip('Find yourself', 'You are Pompey Billy, and twelve posters in the city ask who has seen you. Fly up to one and look at it. The list of challenges shows the way to the next.'),
    tip('Views', ...with_('Look over the shoulder of the gull, or through its eyes.', 'V')),
    tip('Map', ...with_(`${touch ? 'Tap' : 'Click'} any free spot to set a marker, then follow the arrow or jump there. Landmarks open for a jump when you have their postcard. The list says what is done and what is left, and the eye beside a group shows it on the map.`, 'M')),
    tip('Clock', ...with_('Fly at sunrise, at night, or whenever you like. The tide and the lights follow.', 'T')),
    tip('Photo mode', ...with_('Stop the city, move the camera and save the picture.', 'P')));
  return {
    title: 'How to play', className: 'panel-help',
    body: h('div', null, list, place, h('h3', null, 'Things to do'), tips),
    // The altitude keys can have changed in the settings since the last time.
    open: () => choose(navigator.getGamepads?.().some((g) => g?.connected) ? 'gamepad' : order[0]!),
  };
}
