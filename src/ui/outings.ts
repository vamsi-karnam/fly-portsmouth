/** Plays the outings on Hayling Island: sees what the gull has visited, and shows the small card with the story. */
import { dayOf, nextLowWater } from '../life/shore/almanac';
import { localTime } from '../env/sky-maths';
import { medalIcon } from './challenges';
import { button, h, icon } from './dom';
import type { Guide } from './hud';
import type { IconName } from './icons';
import { clockText } from './numbers';
import {
  boardsToday, boatsAgain, doneParts, greyMonth, mealOfSnatch, medalFor, missingMeals, nextBoats, nextFins, nextFor, nextPlace, outing, LANDINGS, pubNow, SEAL_BANKS, WATERS, Watcher,
  type Find, type Outing, type OutingId, type Part,
} from './outing-rules';
import { MEDALS, type Medal } from './store';
import { flyTo, wayText } from './travel';
import type { Ui } from './ui';

/** Seconds between two looks around, and between two moves of an arrow that follows something. */
const STEP = 0.1, FOLLOW = 1;
/** West of this line there is nothing of an outing, metres. */
const WEST = 5300;
/** Nearer than this the arrow is enough. Farther away the gull is put there. */
const WALK = 1500;
/** Where the windsurfers start. */
const WEST_BEACH = { x: 7950, z: 1480 } as const;
/** A shorter time on a board is a stumble and no ride, seconds. */
const SHORTEST = 5;

const ICON: Record<OutingId, IconName> = { 'hayling-billy': 'pin', 'ww2-trail': 'sources', 'mammal-watch': 'view', 'pub-chips': 'flag', windsurf: 'flag', 'ferry-crossing': 'flag' };
/** The line beside the points. The war trail has none: nobody gets points there. */
const PRAISE: Partial<Record<OutingId, string>> = { 'hayling-billy': 'No ticket, no train, no problem', 'mammal-watch': 'Seen, and left in peace', 'ferry-crossing': 'One gull, single' };
const AT_THE_END: Partial<Record<OutingId, string>> = {
  'hayling-billy': 'This is the end of the line. All change, please.', 'ww2-trail': 'You have read all six boards.',
  'mammal-watch': 'All four of them. Some people wait a lifetime.', 'pub-chips': 'Three meals a day. Your mother would be proud.',
};
const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);

export class Outings {
  readonly root = h('section', { class: 'glass result-card outing-card', role: 'status' });
  private readonly watcher = new Watcher();
  /** Cards that wait until the screen is free. */
  private readonly queue: (() => void)[] = [];
  private stay = 0;
  private reading = false;
  private wait = 0;
  private longest = 0;
  private aboard = false;
  /** The arrow that follows an animal or a board, and what it looks for. */
  private follow: { arrow: Guide; label: string; kinds: readonly string[]; wait: number } | null = null;

  constructor(private readonly ui: Ui) {
    this.root.addEventListener('keydown', (e) => void (e.key === 'Tab' && (this.reading = true)));
    ui.ctx.events.on('snatch:contact', ({ target, success }) => {
      if (!success || target.kind !== 'food' || ui.challenges.active) return;
      const { player, env } = ui.ctx;
      const meal = mealOfSnatch(target.label, player.position.x, player.position.z, env.hours, env.weekday);
      if (meal && !ui.store.progress.outings[meal.outing]?.includes(meal.part)) this.find(meal);
    });
  }

  get showing(): boolean {
    return this.stay > 0;
  }

  // ------------------------------------------------------------------ every frame

  update(dt: number): void {
    const { ctx, photo, clock, challenges, postcards, posters, events, passport } = this.ui;
    if (dt <= 0) return;
    if (this.stay > 0 && !clock.open && !this.reading && !this.root.matches(':hover')) {
      this.stay -= dt;
      if (this.stay <= 0) this.hide();
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = STEP;
    const busy = photo.active || challenges.showing || events.seated || passport.busy;
    if (this.queue.length && !busy && !this.showing && !postcards.showing && !posters.showing) this.queue.shift()!();
    const { position: p, mode, carrier } = ctx.player;
    if (p.x < WEST) return;
    this.lead();
    this.ride();
    if (busy) return;
    const scene = { x: p.x, z: p.z, above: p.y - ctx.world.groundHeight(p.x, p.z), sits: mode === 'perched', carrier: carrier?.id ?? null, sights: ctx.life.sights ?? [] };
    for (const f of this.watcher.step(STEP, scene, this.ui.store.progress.outings)) this.find(f);
  }

  private find({ outing: id, part }: Find): void {
    const { store, hud, ctx } = this.ui;
    const { progress } = store;
    const o = outing(id), p = o.parts.find((x) => x.id === part)!;
    const list = (progress.outings[id] ??= []);
    const fresh = !list.includes(part);
    let won: Medal | null = null;
    if (fresh) list.push(part);
    const count = doneParts(o, progress.outings).length;
    if (fresh) {
      const medal = medalFor(o, count);
      if (medal !== medalFor(o, count - 1)) won = medal;
      if (o.need) progress.challenges[id] = { best: count, medal };
      store.save();
      if (PRAISE[id]) hud.deed('poster', 1, PRAISE[id]);
      if (won) this.praise(id, won);
      else if (id !== 'ww2-trail') ctx.audio.play('postcard');
    }
    const arrow = hud.marker;
    if (arrow && (arrow === this.follow?.arrow || (p.x !== undefined && Math.hypot(arrow.x - p.x, arrow.z - p.z!) < 5))) {
      hud.setMarker(null);
      this.follow = null;
    }
    this.queue.push(() => this.show(o, p, won, count));
  }

  private praise(id: OutingId, medal: Medal): void {
    this.ui.hud.deed(medal);
    this.ui.ctx.events.emit('challenge:end', { id, success: true, score: 0 });
  }

  // ------------------------------------------------------------------ the ride on a board

  private ride(): void {
    const { ctx, store, hud } = this.ui;
    const o = outing('windsurf'), { challenges } = store.progress;
    const now = ctx.life.boardRide;
    if (now) {
      this.longest = now.seconds;
      if (!this.aboard && now.seconds > 2) {
        this.aboard = true;
        if (this.follow) hud.setMarker(null);
        this.follow = null;
        if (!challenges[o.id]) hud.toast('Stay on it as long as you can.', 4, 'You are on the board');
      }
      // The medal comes at its moment, so nobody has to jump off to get it.
      const medal = medalFor(o, now.seconds), old = challenges[o.id]?.medal ?? null;
      if (!medal || (old && MEDALS.indexOf(old) >= MEDALS.indexOf(medal))) return;
      challenges[o.id] = { best: Math.floor(now.seconds), medal };
      store.save();
      this.praise(o.id, medal);
      hud.toast(`${Math.floor(now.seconds)} seconds on the board.`, 4, `${capital(medal)} medal`);
      return;
    }
    if (!this.longest) return;
    const seconds = Math.floor(this.longest), old = challenges[o.id];
    this.longest = 0;
    this.aboard = false;
    if (seconds < SHORTEST) return;
    const best = Math.max(seconds, old?.best ?? 0);
    challenges[o.id] = { best, medal: medalFor(o, best) };
    store.save();
    const next = nextFor(o, best);
    this.queue.push(() => this.card(medalIcon(medalFor(o, seconds)), [
      h('h3', null, 'Off the board'), h('p', null, `You sailed for ${seconds} seconds.`),
      h('p', { class: 'result-time' }, seconds >= best ? 'Your longest ride' : `Longest ${best} seconds`),
      h('p', { class: 'soft' }, next ? `${capital(next.medal)} from ${o.need![MEDALS.indexOf(next.medal)]} seconds` : 'The board belongs to you now.'),
    ], [], 9));
  }

  // ------------------------------------------------------------------ the card

  /** "count" belongs to the moment of the find: two animals can come into view together. */
  private show(o: Outing, p: Part, won: Medal | null, count: number): void {
    const { store, ctx } = this.ui;
    const { outings } = store.progress;
    const all = o.parts.length;
    const place = nextPlace(o, outings, p.id), more = nextFor(o, count);
    const { position } = ctx.player;
    const rest = count === all ? AT_THE_END[o.id] : place ? `Next: ${place.name}, ${wayText(place.x - position.x, place.z - position.z)}.` : more ? `${more.more} more for ${more.medal}` : '';
    this.card(won ? medalIcon(won) : icon(ICON[o.id], 'outing-icon'), [
      h('h3', null, p.name), h('p', null, p.text),
      all > 1 || won ? h('p', { class: 'result-time' }, all > 1 ? `${o.word} ${count} of ${all}` : '', won ? h('small', null, `${capital(won)} medal`) : null) : null,
      rest ? h('p', { class: 'soft' }, rest) : null,
    ], place ? [button(`Next ${o.word.toLowerCase()}`, () => {
      this.point(place);
      this.hide();
    }, { class: 'button main' })] : [], 7 + p.text.split(' ').length * 0.34);
  }

  private card(picture: HTMLElement, words: (HTMLElement | null)[], buttons: HTMLElement[], seconds: number): void {
    this.ui.postcards.hide();
    this.ui.posters.hide();
    this.root.replaceChildren(picture, h('div', { class: 'result-text' }, ...words), h('div', { class: 'button-row' }, ...buttons, button('Close', () => this.hide(), { class: 'button' })));
    this.root.classList.add('on');
    this.stay = seconds;
    this.reading = false;
  }

  hide(): void {
    this.stay = 0;
    this.root.classList.remove('on');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  /** Something larger takes the screen: the cards that wait are old by then. */
  clear(): void {
    this.queue.length = 0;
    this.hide();
  }

  // ------------------------------------------------------------------ the way

  private point({ name, x, z }: { name: string; x: number; z: number }): void {
    this.follow = null;
    this.ui.hud.setMarker({ label: name, x, y: 0, z, until: 0 });
  }

  /** The arrow goes with the nearest animal or board that the outing needs, as long as the player has no other arrow. */
  private lead(): void {
    const f = this.follow;
    if (!f || (f.wait -= STEP) > 0) return;
    f.wait = FOLLOW;
    const { hud, ctx } = this.ui;
    if (hud.marker !== f.arrow) {
      this.follow = null;
      return;
    }
    const s = ctx.life.sights?.filter((x) => f.kinds.includes(x.kind)).sort((a, b) => a.distance - b.distance)[0];
    if (!s) return;
    f.arrow = { label: f.label, x: s.x, y: ctx.env.tide + 7, z: s.z, until: 0, fixed: true };
    hud.setMarker(f.arrow);
  }

  /** What is missing of the sea mammals, and where to look for it now. */
  private animals() {
    const { ctx, store } = this.ui, { env, player, options } = ctx;
    const had = store.progress.outings['mammal-watch'] ?? [];
    const missing = outing('mammal-watch').parts.map((p) => p.id).filter((id) => !had.includes(id));
    const seals = missing.filter((id) => id.endsWith('seal')), fins = missing.filter((id) => !id.endsWith('seal'));
    const ms = env.now.getTime(), month = env.now.getMonth();
    const visit = fins.length ? nextFins(ms, 24 - env.hours, options.seed, fins) : null;
    const { langstone, chichester } = SEAL_BANKS;
    const near = (b: { x: number; z: number }) => Math.hypot(b.x - player.position.x, b.z - player.position.z);
    const grey = seals.includes('grey seal') && greyMonth(month);
    const bank = grey || (seals.length && near(chichester) < near(langstone)) ? chichester : langstone;
    const here = visit !== null && visit.from <= ms;
    return { missing, seals, fins, visit, here, month, spot: here || !seals.length ? WATERS[visit?.waters ?? 'langstone'] : bank };
  }

  /** Where the button of an outing leads, and what the arrow follows there. Null = nothing is left to do. */
  private goal(o: Outing): { label: string; x: number; z: number; radius: number; kinds?: readonly string[] } | null {
    const { ctx, store } = this.ui, { player, env } = ctx, { x, z } = player.position;
    const { outings } = store.progress;
    switch (o.id) {
      case 'hayling-billy': case 'ww2-trail': {
        const p = nextPlace(o, outings);
        return p && { label: p.name, x: p.x, z: p.z, radius: 90 };
      }
      case 'mammal-watch': {
        const { missing, seals, spot, here } = this.animals();
        // Two hundred metres of radius keep the gull more than 100 m away from the seals.
        return missing.length ? { label: seals.length && !here ? 'Seals at low tide' : 'Look for a fin', ...{ x: spot.x, z: spot.z }, radius: 200, kinds: missing } : null;
      }
      case 'pub-chips': {
        const pub = pubNow(x, z, env.hours, env.weekday, outings);
        return { label: 'Pub chips', x: pub.x, z: pub.z, radius: 100 };
      }
      case 'windsurf': return { label: 'Windsurfers', ...WEST_BEACH, radius: 120, kinds: ['windsurfer'] };
      case 'ferry-crossing': {
        const [a, b] = LANDINGS.reduce((m, l) => (Math.hypot(l[0] - x, l[1] - z) < Math.hypot(m[0] - x, m[1] - z) ? l : m));
        return { label: 'The small ferry', x: a, z: b, radius: 90 };
      }
    }
  }

  /** Where the map shows an outing now. When all the animals are seen, the seals are still there to visit. */
  spot(o: Outing): { x: number; z: number } {
    const { x, z } = this.goal(o) ?? SEAL_BANKS.langstone;
    return { x, z };
  }

  /** From the menu: shows the way, and flies there first when it is far. */
  start(o: Outing): void {
    const { ui } = this, g = this.goal(o);
    if (!g) return;
    ui.passport.cancel();
    ui.challenges.stop();
    ui.challenges.hideCard();
    ui.posters.hide();
    ui.postcards.hide();
    this.clear();
    if (this.far(g)) flyTo(ui, g);
    this.point({ name: g.label, x: g.x, z: g.z });
    if (g.kinds) this.follow = { arrow: ui.hud.marker!, label: g.label, kinds: g.kinds, wait: FOLLOW };
  }

  private far({ x, z }: { x: number; z: number }): boolean {
    const { position } = this.ui.ctx.player;
    return Math.hypot(x - position.x, z - position.z) > WALK;
  }

  // ------------------------------------------------------------------ for the list

  /** What the list says about an outing now: the word on its button (null = all done), and when or where to go. */
  state(o: Outing): { action: string | null; note: string } {
    const g = this.goal(o), { outings, challenges } = this.ui.store.progress;
    const begun = doneParts(o, outings).length > 0 || o.id in challenges;
    return { action: !g ? null : !this.far(g) ? 'Show the way' : begun ? 'Go on' : 'Start', note: this.note(o) };
  }

  private note(o: Outing): string {
    const { ctx, store } = this.ui, { env, player, options } = ctx, { outings } = store.progress;
    const day = dayOf(env.now, env.hours);
    switch (o.id) {
      case 'hayling-billy': case 'ww2-trail': {
        const p = nextPlace(o, outings);
        return p ? `Next: ${p.name}, ${wayText(p.x - player.position.x, p.z - player.position.z)}.` : '';
      }
      case 'mammal-watch': {
        const { missing, seals, visit, here, month } = this.animals();
        if (!missing.length) return '';
        const low = clockText(localTime(nextLowWater(env.now.getTime())).hours);
        const grey = seals.length === 1 && seals[0] === 'grey seal' && !greyMonth(month) ? ' Grey seals come from May to September.' : '';
        const fins = !visit ? '' : here ? ` There are fins in ${WATERS[visit.waters].name} now, if the sea is calm.` : ` Look for fins in ${WATERS[visit.waters].name} at about ${clockText(localTime(visit.from).hours)}, if the sea is calm.`;
        return `Next low water ${low}.${grey}${fins}`;
      }
      case 'pub-chips': {
        const open = missingMeals(env.weekday, outings);
        return open.length ? `Today: ${open.map(({ meal, hours }) => (hours ? `${meal} ${clockText(hours.from)} to ${clockText(hours.to)}` : `no ${meal}`)).join(', ')}.` : '';
      }
      case 'windsurf': {
        const s = boardsToday(day, env.now.getMonth(), env.weekday, env.hours, options.seed, env);
        return s === 'now' ? 'Somebody is on the water now.' : s === 'weather' ? 'Nobody goes out in this weather.' : s === 'none' ? 'Nobody goes out any more today.' : `The next one goes out at about ${clockText(s.later)}, if the wind is right.`;
      }
      case 'ferry-crossing': {
        const { out, back } = nextBoats(day, env.hours), again = boatsAgain(day);
        if (again !== null) return `No boats today. They sail again on ${new Date(again * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}.`;
        return out === null && back === null ? 'No more boats today.' : `Next boat: ${[out === null ? '' : `from Eastney ${clockText(out)}`, back === null ? '' : `from Hayling ${clockText(back)}`].filter(Boolean).join(', ')}.`;
      }
    }
  }
}
