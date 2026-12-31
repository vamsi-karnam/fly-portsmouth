/** The list of the challenges with their medals, and ideas for the photo mode. */
import { CATALOGUE } from '../landmarks/catalogue';
import { CHALLENGES, longWins, resultText, type Challenge } from './challenge-rules';
import { medalIcon } from './challenges';
import { button, h, icon } from './dom';
import type { Panel } from './panels';
import { known } from './passport-rule';
import { HUNT, nextMedal, POSTERS } from './poster-rule';
import { IDEAS } from './photo-ideas';
import { MEDALS } from './store';
import type { Ui } from './ui';

export function challengePanel(ui: Ui): Panel {
  const list = h('ul', { class: 'challenge-list' });
  const ideas = h('ul', { class: 'challenge-list' });

  const row = (c: Challenge) => {
    const old = ui.store.progress.challenges[c.id];
    const times = c.seconds;
    const go = button(ui.challenges.run?.c === c ? 'Start again' : 'Start', () => {
      ui.panels.close(true);
      ui.challenges.play(c);
    }, { class: 'button', 'aria-label': `Start ${c.name}`, disabled: !ui.started });
    return h('li', null, medalIcon(old?.medal ?? null),
      h('div', null, h('h3', null, c.name), h('p', null, c.text),
        h('p', { class: 'goals' }, ...MEDALS.map((m, i) => h('span', { class: m }, `${m[0]!.toUpperCase()}${m.slice(1)} ${resultText(c, times[i]!, false)}`)),
          old ? h('b', null, `${longWins(c) ? 'Longest' : 'Best'} ${resultText(c, old.best)}`) : null)),
      go);
  };

  /** This one is always open and has no clock. */
  const hunt = () => {
    const { count } = ui.posters;
    return h('li', null, medalIcon(ui.store.progress.challenges[HUNT.id]?.medal ?? null),
      h('div', null, h('h3', null, HUNT.name), h('p', null, HUNT.text),
        h('p', { class: 'goals' }, ...MEDALS.map((m, i) => h('span', { class: m }, `${m[0]!.toUpperCase()}${m.slice(1)} ${HUNT.need[i]}`)), h('b', null, `Found ${count} of ${POSTERS.length}`))),
      button(nextMedal(count) ? 'Show the way' : 'All found', () => {
        ui.posters.showTheWay();
        ui.panels.close(true);
      }, { class: 'button', 'aria-label': `Show the way to the next poster of ${HUNT.name}`, disabled: !ui.started || !nextMedal(count) }));
  };

  const idea = (i: (typeof IDEAS)[number]) => {
    const l = CATALOGUE.find((x) => x.id === i.place);
    if (!l) return null;
    const done = ui.store.progress.photos.includes(i.id);
    return h('li', { class: done ? 'done' : '' }, h('span', { class: 'idea-icon', role: 'img', 'aria-label': done ? 'Done' : 'Not taken yet' }, icon(done ? 'tick' : 'camera')),
      h('div', null, h('h3', null, i.name), h('p', null, i.text)),
      button('Show the way', () => {
        ui.hud.setMarker({ label: l.name, x: l.x, y: 0, z: l.z });
        ui.panels.close(true);
      }, { class: 'button', 'aria-label': `Show the way to ${l.name}`, disabled: !ui.started }));
  };

  return {
    title: 'Challenges', className: 'panel-challenges',
    body: h('div', null, list, h('h3', { class: 'ideas-title' }, 'Photo ideas'), ideas),
    open: () => {
      list.replaceChildren(hunt(), ...[...CHALLENGES, ...known(ui.store.progress)].map(row));
      ideas.replaceChildren(...IDEAS.map(idea).filter((n) => n !== null));
    },
  };
}
