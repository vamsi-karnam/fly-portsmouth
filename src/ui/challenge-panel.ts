/** The list of the challenges with their medals, and ideas for the photo mode. */
import { CATALOGUE } from '../landmarks/catalogue';
import { CHALLENGES, longWins, resultText, type Challenge } from './challenge-rules';
import { medalIcon } from './challenges';
import { button, h, icon } from './dom';
import type { Panel } from './panels';
import { doneParts, medalFor, OUTINGS, type Outing } from './outing-rules';
import { known } from './passport-rule';
import { HUNT, nextMedal, POSTERS } from './poster-rule';
import { IDEAS } from './photo-ideas';
import { MEDALS } from './store';
import type { Ui } from './ui';

export function challengePanel(ui: Ui): Panel {
  const list = h('ul', { class: 'challenge-list' });
  const island = h('ul', { class: 'challenge-list' });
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

  /** The outings on Hayling Island have no clock. What a board or a stop told can be read here again. */
  const outing = (o: Outing) => {
    const { outings, challenges } = ui.store.progress;
    const had = doneParts(o, outings), all = o.parts.length, best = challenges[o.id]?.best ?? 0;
    const { action, note } = ui.outings.state(o);
    const told = o.id === 'hayling-billy' || o.id === 'ww2-trail' ? had : [];
    const word = o.id === 'windsurf' ? ' s' : '';
    const medal = medalFor(o, o.id === 'windsurf' ? best : had.length);
    const done = all > 0 && had.length === all;
    return h('li', { class: done ? 'done' : '' },
      o.need ? medalIcon(medal) : h('span', { class: 'idea-icon', role: 'img', 'aria-label': done ? 'Done' : 'Not done yet' }, icon(done ? 'tick' : o.id === 'ww2-trail' ? 'sources' : 'flag')),
      h('div', null, h('h3', null, o.name), h('p', null, o.text),
        h('p', { class: 'goals' }, ...(o.need ?? []).map((n, i) => h('span', { class: MEDALS[i] }, `${MEDALS[i]![0]!.toUpperCase()}${MEDALS[i]!.slice(1)} ${n}${word}`)),
          all > 1 ? h('b', null, `${o.id === 'ww2-trail' ? 'Read' : 'Found'} ${had.length} of ${all}`) : best ? h('b', null, `Longest ${best} s`) : null),
        note ? h('p', { class: 'outing-note' }, note) : null,
        told.length ? h('details', { class: 'told' }, h('summary', null, 'Read again'), ...told.map((p) => h('p', null, h('b', null, `${p.name}. `), p.text))) : null),
      button(action ?? 'All done', () => {
        ui.panels.close(true);
        ui.outings.start(o);
      }, { class: 'button', 'aria-label': `${action ?? 'All done'}: ${o.name}`, disabled: !ui.started || action === null }));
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
    body: h('div', null, list, h('h3', { class: 'ideas-title' }, 'On Hayling Island'), island, h('h3', { class: 'ideas-title' }, 'Photo ideas'), ideas),
    open: () => {
      list.replaceChildren(hunt(), ...[...CHALLENGES, ...known(ui.store.progress)].map(row));
      island.replaceChildren(...OUTINGS.map(outing));
      ideas.replaceChildren(...IDEAS.map(idea).filter((n) => n !== null));
    },
  };
}
