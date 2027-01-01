/**
 * What the map can show: the postcards, and everything else that a player can do. Each layer is a group of the list and a
 * set of pins. No screen code here.
 *
 * A surprise must stay one: what the list of the challenges does not tell from the start is in no layer, not even after the
 * player has found it.
 */
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { CHALLENGES, longWins, resultText, type Challenge } from './challenge-rules';
import { nearWords } from './clues';
import type { IconName } from './icons';
import { doneParts, medalFor, outing, OUTINGS, type Outing, type OutingId } from './outing-rules';
import { IDEAS } from './photo-ideas';
import { before, HUNT, POSTERS, type Poster } from './poster-rule';
import type { Progress } from './store';

export type LayerId = 'postcards' | 'challenges' | 'posters' | 'hayling-billy' | 'ww2-trail' | 'island' | 'photos';
export interface Layer {
  id: LayerId;
  name: string;
  icon: IconName;
  /** Headings inside the group. */
  done: string;
  rest: string;
}

export const LAYERS: readonly Layer[] = [
  { id: 'postcards', name: 'Postcards', icon: 'card', done: 'Found', rest: 'Still to find' },
  { id: 'challenges', name: 'Challenges', icon: 'flag', done: 'With a medal', rest: 'Still to do' },
  { id: 'posters', name: HUNT.name, icon: 'gull', done: 'Found', rest: 'Still to find' },
  { id: 'hayling-billy', name: outing('hayling-billy').name, icon: 'rails', done: 'Visited', rest: 'Still to visit' },
  { id: 'ww2-trail', name: outing('ww2-trail').name, icon: 'sources', done: 'Read', rest: 'Still to read' },
  { id: 'island', name: 'More on Hayling Island', icon: 'waves', done: 'Done', rest: 'Still to do' },
  { id: 'photos', name: 'Photo ideas', icon: 'camera', done: 'Taken', rest: 'Still to take' },
];

/** One thing to do, at the place where it begins. */
export interface Thing {
  layer: Exclude<LayerId, 'postcards'>;
  id: string;
  name: string;
  /** The second line: how far the player is, or where it is. */
  near: string;
  /** What to do. The stops of a trail have none: their story comes at the place. */
  text: string;
  x: number;
  z: number;
  done: boolean;
  /** The name gives nothing away, so the map may write it beside the pin. */
  open: boolean;
  challenge?: Challenge;
  poster?: Poster;
  outing?: Outing;
  /** The place of a photo idea. Its pin stands beside the one of the landmark. */
  landmark?: LandmarkInfo;
}

const TRAILS = ['hayling-billy', 'ww2-trail'] as const;
const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

/** How far the player is with one of the small deeds on the island. */
function deed(o: Outing, { outings, challenges }: Progress): { near: string; done: boolean } {
  const had = doneParts(o, outings).length, all = o.parts.length;
  if (all) return { near: all > 1 ? `${had} of ${all}` : had ? 'Done' : 'Not done yet', done: had === all };
  const best = challenges[o.id]?.best ?? 0;
  return { near: best ? `Longest ride ${best} seconds` : 'No ride yet', done: medalFor(o, best) !== null };
}

/** Everything to do except the postcards. "spot" says where a deed on the island begins now: the animals and the open pubs change. */
export function thingsToDo(progress: Progress, spot: (o: Outing) => { x: number; z: number }): Thing[] {
  const { challenges, posters, outings, photos } = progress;
  return [
    ...CHALLENGES.map((c): Thing => {
      const old = challenges[c.id], best = old && `${longWins(c) ? 'longest' : 'best'} ${resultText(c, old.best)}`;
      const near = !old ? 'No medal yet' : old.medal ? `${capital(old.medal)} medal, ${best}` : `No medal yet, ${best}`;
      return { layer: 'challenges', id: c.id, name: c.name, near, text: c.text, x: c.start[0], z: c.start[1], done: !!old?.medal, open: true, challenge: c };
    }),
    ...POSTERS.map((p): Thing => {
      const done = posters.includes(p.id), at = before(p, 2.5);
      return { layer: 'posters', id: p.id, name: done ? p.place : 'A poster of you', near: done ? '' : nearWords(p), text: done ? '' : HUNT.text, ...at, done, open: false, poster: p };
    }),
    ...TRAILS.flatMap((id) => {
      const o = outing(id);
      return o.parts.map((p, i): Thing => ({ layer: id, id: p.id, name: p.name, near: `${o.word} ${i + 1} of ${o.parts.length}`, text: '', x: p.x!, z: p.z!, done: !!outings[id]?.includes(p.id), open: true }));
    }),
    ...OUTINGS.filter((o) => !(TRAILS as readonly OutingId[]).includes(o.id)).map((o): Thing => ({ layer: 'island', id: o.id, name: o.name, text: o.text, ...spot(o), ...deed(o, progress), open: true, outing: o })),
    ...IDEAS.flatMap((i): Thing[] => {
      const l = CATALOGUE.find((c) => c.id === i.place);
      return l ? [{ layer: 'photos', id: i.id, name: i.name, near: nearWords(l), text: i.text, x: l.x, z: l.z, done: photos.includes(i.id), open: false, landmark: l }] : [];
    }),
  ];
}
