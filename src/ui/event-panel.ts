/** The list of the events that the player can watch at any time of the year. */
import { button, h } from './dom';
import { EVENTS } from './events';
import type { Panel } from './panels';
import type { Ui } from './ui';

export function eventPanel(ui: Ui): Panel {
  const list = h('ul', { class: 'challenge-list event-list' });
  return {
    title: 'Events', className: 'panel-events',
    body: h('div', null, h('p', { class: 'event-note' }, 'Watch one now. Then the clock and the gull go back.'), list),
    open: () => list.replaceChildren(...EVENTS.map((e) => h('li', null,
      h('div', null, h('h3', null, e.name), h('p', null, e.text)),
      button('Watch', () => {
        ui.panels.close(true);
        ui.events.play(e);
      }, { class: 'button', 'aria-label': `Watch ${e.name}`, disabled: !ui.started })))),
  };
}
