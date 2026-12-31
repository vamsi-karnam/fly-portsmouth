/**
 * The one list of controls. The help panel, the start screen, the first hints and the check of the README all read it,
 * so the texts cannot disagree.
 */
import { h } from './dom';
import { GESTURES, ICONS, type GestureName } from './icons';

export interface KeyControl {
  id: string;
  /** Names as in the README: "W", "Up", "Shift". Two entries in one group belong together, groups are alternatives. */
  keys: readonly (readonly string[])[];
  action: string;
  /** The other direction, when the player turns off the inverted altitude keys. */
  plain?: string;
}

export const KEYBOARD: readonly KeyControl[] = [
  { id: 'forward', keys: [['W']], action: 'Fly forward, take off' },
  { id: 'brake', keys: [['S']], action: 'Hold to slow down and land in the ring, from any height' },
  { id: 'ring', keys: [['Up', 'Down', 'Left', 'Right']], action: 'Move the landing ring, while you hold S' },
  { id: 'turn', keys: [['A', 'D'], ['Left', 'Right']], action: 'Turn' },
  { id: 'down', keys: [['Up']], action: 'Go down (like pushing the stick of an aircraft)', plain: 'Go up' },
  { id: 'up', keys: [['Down']], action: 'Go up', plain: 'Go down' },
  { id: 'walk', keys: [['Up', 'Down', 'Left', 'Right']], action: 'Walk and turn, when the gull stands on something' },
  { id: 'burst', keys: [['Shift']], action: 'Burst of speed, in the air and on foot' },
  { id: 'takeoff', keys: [['Space']], action: 'Take off' },
  { id: 'snatch', keys: [['X']], action: 'Swoop and snatch the target in the crosshair' },
  { id: 'view', keys: [['V']], action: 'Change between first person and third person' },
  { id: 'squawk', keys: [['Q']], action: 'Squawk' },
  { id: 'dropping', keys: [['C']], action: 'Leave a little present' },
  { id: 'map', keys: [['M']], action: 'Map' },
  { id: 'clock', keys: [['T']], action: 'Clock: move the world to another time of day' },
  { id: 'photo', keys: [['P']], action: 'Photo mode' },
  { id: 'help', keys: [['H'], ['?']], action: 'Help' },
  { id: 'menu', keys: [['Esc']], action: 'Menu' },
];
/** The mouse row of the README has no key caps. */
export const MOUSE = { name: 'Mouse drag, wheel', action: 'Look around, zoom' } as const;

export interface TouchControl {
  id: string;
  gesture: GestureName;
  name: string;
  action: string;
}

export const TOUCH: readonly TouchControl[] = [
  { id: 'takeoff', gesture: 'tap', name: 'Tap', action: 'Take off' },
  { id: 'forward', gesture: 'hold', name: 'Hold', action: 'Fly forward' },
  { id: 'steer', gesture: 'drag', name: 'Hold and drag', action: 'Turn, climb and dive' },
  { id: 'brake', gesture: 'second', name: 'Hold a second finger', action: 'Slow down and land in the ring, from any height' },
  { id: 'ring', gesture: 'drag', name: 'Drag while a second finger holds', action: 'Move the landing ring' },
  { id: 'walk', gesture: 'drag', name: 'Drag while the gull stands', action: 'Walk and turn' },
  { id: 'snatch', gesture: 'aim', name: 'Tap the crosshair', action: 'Swoop and snatch' },
  { id: 'view', gesture: 'twice', name: 'Double tap', action: 'Change the view' },
  { id: 'squawk', gesture: 'secondTap', name: 'Tap with a second finger', action: 'Squawk' },
  { id: 'dropping', gesture: 'secondDown', name: 'Swipe down with a second finger', action: 'Leave a little present' },
];

export const GAMEPAD: readonly { name: string; action: string }[] = [
  { name: 'Left stick', action: 'Steer. Push forward to go down, pull back to go up. On foot: walk' },
  { name: 'Right stick', action: 'Look around' },
  { name: 'Right trigger', action: 'Fly forward' },
  { name: 'Left trigger', action: 'Slow down and land in the ring. The left stick moves the ring' },
  { name: 'Right bumper', action: 'Burst of speed' },
  { name: 'Bottom button', action: 'Take off, swoop and snatch' },
  { name: 'Top button', action: 'Change the view' },
  { name: 'Left button', action: 'Squawk' },
  { name: 'Right button', action: 'Leave a little present' },
  { name: 'Start', action: 'Menu' },
  { name: 'Select', action: 'Map' },
];

export const actionOf = (control: KeyControl, inverted: boolean): string => (inverted ? control.action : (control.plain ?? control.action));

export function keyControl(id: string): KeyControl {
  const found = KEYBOARD.find((c) => c.id === id);
  if (!found) throw new Error(`No control "${id}"`);
  return found;
}

const ARROWS: Record<string, keyof typeof ICONS> = { Up: 'up', Down: 'down', Left: 'left', Right: 'right' };

export function keyCap(name: string): HTMLElement {
  const arrow = ARROWS[name];
  if (!arrow) return h('kbd', { class: 'cap' }, name);
  return h('kbd', { class: 'cap', role: 'img', 'aria-label': `${name} arrow`, html: ICONS[arrow] });
}

/** Key caps of one control: "W", or "A D or Left Right". With `short` only the first group: "A D". */
export function keyCaps(control: KeyControl, short = false): HTMLElement {
  const groups = short ? control.keys.slice(0, 1) : control.keys;
  return h('span', { class: 'caps' }, groups.flatMap((group, i) => [i ? h('i', null, 'or') : null, ...group.map(keyCap)]));
}

export const gesture = (name: GestureName): HTMLElement => h('span', { class: 'gesture', 'aria-hidden': 'true', html: GESTURES[name] });
