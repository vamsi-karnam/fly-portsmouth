/**
 * Events to watch again: New Year, Bonfire Night, Christmas and Race Week at Hayling Island. The clock of the game goes to the real moment, so the same
 * show plays with the same decorations, and afterwards everything is as it was: the time, the place of the gull and the
 * setting "Decor and events". A curtain with the name of the event hides the two jumps.
 *
 * The small button at the lower right belongs here too. It ends an event, and the New Year fireworks at the real midnight.
 */
import { inHayling } from '../core/areas';
import type { PlayerMode } from '../core/contracts';
import { festive } from '../festive';
import { DISPLAY_SECONDS, nearest, NEW_YEAR_SECONDS, type EventName } from '../festive/calendar';
import { h, setHidden } from './dom';
import type { Ui } from './ui';

export interface EventInfo {
  id: EventName;
  name: string;
  /** For the curtain: where and when. */
  where: string;
  /** For the list: the real dates, and what there is to see. */
  text: string;
  /** Length in seconds. The clock goes back by itself after it. */
  seconds: number;
  /** Where the gull watches, on top of what stands there: the tower of the Guildhall, a house at the Common, a roof at the quay, the boat of the race committee. */
  seat: { x: number; z: number; yaw: number };
}

export const EVENTS: readonly EventInfo[] = [
  {
    id: 'newYear', name: 'New Year', where: 'Midnight over the whole city', seconds: 7 + NEW_YEAR_SECONDS + 4,
    text: 'Every 1 January at 00:00 GMT: two minutes of fireworks over the whole city.', seat: { x: 1042, z: -172, yaw: -2.15 },
  },
  {
    id: 'bonfire', name: 'Bonfire Night', where: 'Southsea Common, 19:00', seconds: 4 + DISPLAY_SECONDS + 15,
    text: 'One evening in early November: the big display on Southsea Common. It takes 20 minutes.', seat: { x: 1123, z: 1356, yaw: -2.79 },
  },
  {
    id: 'christmas', name: 'Christmas', where: 'Gunwharf Quays, 17:00', seconds: Infinity,
    text: 'From 18 November to 5 January: trees, lights and markets. Start at the light show of Gunwharf Quays, then fly where you like.', seat: { x: 160, z: 88, yaw: 1.25 },
  },
  {
    id: 'raceWeek', name: 'Race Week', where: 'Chichester Harbour, 10:00', seconds: 25 + 15 * 60,
    text: 'Five days in the middle of August: hundreds of small sailing boats race off Hayling Island. Watch the first starts from the committee boat.', seat: { x: 12_250, z: 390, yaw: 2.3 },
  },
];

/** The curtain needs this time to close, seconds. */
const CLOSES = 0.5;
/** A gull this far from its seat has gone to look around, metres. */
const ROAMS = 200;
/** The shortest and the longest time behind it: the city around the new place and the show have to arrive. */
const LEAST = 2.2, MOST = 14;
/** The longest wait for Hayling Island, seconds. */
const PATIENCE = 30;

export class EventShows {
  /** The event that the player watches. */
  now: EventInfo | null = null;
  private readonly name = h('strong');
  private readonly where = h('span');
  private readonly curtain = h('div', { class: 'event-curtain', role: 'status' }, this.name, this.where);
  private readonly end = h('button', { type: 'button', class: 'button glass event-end', hidden: true, onclick: () => this.stop() });
  private label = '';
  /** What happens behind the curtain. */
  private way: 'there' | 'back' | null = null;
  private since = 0;
  private jumped = false;
  /** Hayling Island has to come before the gull can go there. */
  private isle: 'here' | 'coming' | 'lost' = 'here';
  /** The event before this one. It goes on when the island does not come. */
  private before: EventInfo | null = null;
  private left = 0;
  private roams = false;
  private home: { x: number; y: number; z: number; yaw: number; mode: PlayerMode } | null = null;

  constructor(private readonly ui: Ui) {
    ui.root.append(this.end, this.curtain);
  }

  /** The curtain is closed or moves. */
  get busy(): boolean {
    return this.way !== null;
  }

  /** The gull still sits where the event has put it. No postcard for that, and none on top of the show. */
  get seated(): boolean {
    return this.now !== null && !this.roams;
  }

  /** The words of the button that ends what is on now, or null. */
  get ends(): string | null {
    return festive.newYear !== null || this.now?.id === 'newYear' ? 'Skip' : this.now ? 'Back to now' : null;
  }

  play(event: EventInfo): void {
    const { ui } = this;
    if (this.way || !ui.started) return;
    ui.passport.cancel();
    ui.challenges.stop();
    ui.challenges.hideCard();
    ui.posters.hide();
    ui.outings.clear();
    ui.postcards.hide();
    ui.clock.toggle(false);
    const { position: p, yaw, mode } = ui.ctx.player;
    // From one event to the next: the place before the first one counts.
    if (!this.now) this.home = { x: p.x, y: p.y, z: p.z, yaw, mode };
    this.before = this.now;
    this.now = event;
    this.roams = false;
    this.isle = 'here';
    const { areas } = ui.ctx;
    if (inHayling(event.seat.x, event.seat.z) && !areas.open) {
      this.isle = 'coming';
      areas.wake().then(() => (this.isle = 'here'), () => (this.isle = 'lost'));
    }
    this.name.textContent = event.name;
    this.where.textContent = event.where;
    this.close('there');
  }

  /** Ends the event, or the fireworks at the real midnight. */
  stop(): void {
    this.end.blur();
    if (this.way) return;
    if (!this.now) {
      festive.skipped = true;
      return;
    }
    this.name.textContent = 'Back to now';
    this.where.textContent = '';
    this.close('back');
  }

  private close(way: 'there' | 'back'): void {
    this.way = way;
    this.since = 0;
    this.jumped = false;
    this.curtain.classList.add('on');
  }

  private go(event: EventInfo): void {
    const { env, player, world } = this.ui.ctx;
    const { x, z, yaw } = (event.id === 'raceWeek' && festive.look) || event.seat;
    env.clock.visit(nearest(event.id, Date.now()));
    player.teleport(x, world.surface(x, z, 400).y, z, yaw);
    player.gaze = event.id === 'christmas' || event.id === 'raceWeek' ? 0 : 1;
  }

  /** Everything as before the event. */
  private restore(): void {
    const { env, player } = this.ui.ctx;
    env.clock.leave();
    const { home } = this;
    // The bus or the ferry under the gull has gone on, so it comes back in the air.
    if (home) player.teleport(home.x, home.y + (home.mode === 'riding' ? 8 : 0), home.z, home.yaw);
    this.over();
  }

  private over(): void {
    this.now = this.home = null;
    this.ui.ctx.player.gaze = 0;
    festive.replay = false;
  }

  update(real: number): void {
    const { ui, now } = this;
    const { position: p } = ui.ctx.player;
    if (now && !this.way && Math.hypot(p.x - now.seat.x, p.z - now.seat.z) > ROAMS) this.roams = true;
    if (this.way) this.behind(real);
    // The player has moved the clock: this is the end of the visit, and the gull stays where it is.
    else if (now && !ui.photo.active && !ui.ctx.env.clock.visiting) this.over();
    else if (now && !ui.ctx.paused && (this.left -= real) <= 0) this.stop();
    const { ends } = this;
    if (ends && ends !== this.label) this.end.textContent = this.label = ends;
    setHidden(this.end, !ends || this.busy || !ui.started || ui.photo.active || ui.panels.current !== null || ui.passport.busy);
  }

  /** The island did not come. Nothing has changed yet, so the curtain only opens again. */
  private giveUp(): void {
    this.now = this.before;
    if (!this.now) this.home = null;
    this.way = null;
    this.curtain.classList.remove('on');
    this.ui.hud.toast('Hayling Island did not load. Check your connection and try again.', 6);
  }

  private behind(real: number): void {
    const { ui, now } = this;
    // A panel on top stops the city, and the curtain waits with it.
    if (ui.ctx.paused) return;
    this.since += real;
    if (this.since < CLOSES) return;
    if (!this.jumped) {
      if (this.way === 'there' && this.isle !== 'here') {
        this.where.textContent = 'Hayling Island is loading. This takes a few seconds.';
        if (this.isle === 'lost' || this.since > PATIENCE) this.giveUp();
        return;
      }
      if (this.way === 'there') this.where.textContent = now!.where;
      // The wait for the island does not count.
      this.since = CLOSES;
      this.jumped = true;
      if (this.way === 'back') this.restore();
      else {
        festive.replay = true;
        this.go(now!);
      }
      return;
    }
    if (this.since < CLOSES + LEAST || (festive.waits && this.since < MOST)) return;
    if (this.way === 'there') {
      // Once more, now that the city stands: from the first second, and on top of the roof.
      this.go(now!);
      this.left = now!.seconds;
    }
    this.way = null;
    this.curtain.classList.remove('on');
  }
}
