/**
 * The first hints: one thing at a time, at the moment when it is useful. A hint goes when the player has done it, or after a
 * while, and never comes back.
 */
import { livesInHayling } from '../core/areas';
import { gesture, keyCaps, keyControl } from './controls';
import type { Ui } from './ui';

interface Hint {
  id: string;
  /** Time of play before it can come, seconds. */
  after: number;
  /** Longest time on the screen, seconds. */
  stay: number;
  ready(ui: Ui): boolean;
  done(ui: Ui): boolean;
  show(touch: boolean, ui: Ui): (Node | string)[];
  /** The thing that the hint is about. The words follow it, and without it the hint goes and may come back later. */
  about?(ui: Ui): string | null;
}

const keys = (id: string) => keyCaps(keyControl(id), true);
const sitting = (ui: Ui) => ['perched', 'riding', 'floating'].includes(ui.ctx.player.mode);
/** Words about flying are for the air: on its feet the gull walks with the same keys. */
const air = (ui: Ui): string | null => (sitting(ui) ? null : 'air');
/** What the crosshair marks, when it is something to eat. */
const food = ({ ctx: { player: { target } } }: Ui): string | null => (target && target.kind !== 'thing' ? target.label : null);
/** The crosshair may lose its food for this long before the hint goes, seconds. */
const LOST = 0.5;
const seen = new Set<string>();
/** Other parts report what the player did: opened the map, landed, snatched. */
export const did = (what: string): void => void seen.add(what);

const HINTS: readonly Hint[] = [
  {
    id: 'takeoff', after: 2.5, stay: 30, ready: sitting, done: (ui) => !sitting(ui),
    show: (touch) => (touch ? [gesture('tap'), 'Tap to take off'] : [keys('forward'), 'Take off']),
  },
  {
    id: 'fly', after: 1, stay: 11, ready: (ui) => ui.ctx.player.mode === 'flying', about: air, done: (ui) => ui.ctx.player.wingbeat > 0.5 && Math.abs(ui.ctx.player.roll) > 0.3,
    show: (touch) => (touch ? [gesture('drag'), 'Hold to fly, drag to steer'] : [keys('forward'), 'Fly', keys('turn'), 'Turn']),
  },
  {
    id: 'height', after: 8, stay: 11, ready: (ui) => ui.ctx.player.mode === 'flying', about: air, done: () => false,
    show: (touch, ui) => (touch ? [gesture('drag'), 'Drag up to climb, drag down to dive'] : [keys(ui.store.settings.invert ? 'down' : 'up'), 'Down', keys(ui.store.settings.invert ? 'up' : 'down'), 'Up']),
  },
  {
    id: 'snatch', after: 0, stay: 9, ready: (ui) => food(ui) !== null, about: (ui) => food(ui), done: () => seen.has('snatch'),
    show: (touch, ui) => [touch ? gesture('aim') : keys('snatch'), `Swoop and grab the ${food(ui) ?? 'food'}`],
  },
  {
    id: 'land', after: 25, stay: 9, ready: (ui) => ui.ctx.player.mode === 'flying' && ui.ctx.player.clearance < 45, done: (ui) => seen.has('perch') || !!ui.ctx.player.aims,
    show: (touch) => (touch ? [gesture('second'), 'Hold a second finger to land'] : [keys('brake'), 'Hold to land, on nearly anything']),
  },
  {
    id: 'ring', after: 0, stay: 7, ready: (ui) => !!ui.ctx.player.aims, about: (ui) => (ui.ctx.player.aims ? 'ring' : null), done: () => false,
    show: (touch) => (touch ? [gesture('drag'), 'Drag to move the ring'] : [keys('ring'), 'Move the ring']),
  },
  {
    id: 'mischief', after: 40, stay: 11, ready: (ui) => ui.ctx.player.mode === 'flying' && ui.ctx.player.clearance < 30 && ui.ctx.life.stats.people > 3, done: () => seen.has('squawk') && seen.has('dropping'),
    show: (touch) => (touch
      ? [gesture('secondTap'), 'Tap with a second finger to squawk', gesture('secondDown'), 'Swipe it down to leave a present']
      : [keys('squawk'), 'Squawk', keys('dropping'), 'Leave a little present']),
  },
  {
    id: 'ride', after: 0, stay: 7, ready: (ui) => ui.ctx.player.mode === 'riding', done: (ui) => ui.ctx.player.mode !== 'riding',
    show: () => ['You have a lift. See how long you can stay on'],
  },
  {
    // After the first landing, and only while the gull stands: who flies on at once sees it the next time.
    id: 'walk', after: 5, stay: 9, ready: (ui) => sitting(ui) && seen.has('perch'), about: (ui) => (sitting(ui) ? 'feet' : null),
    done: ({ ctx: { player } }) => player.mode !== 'riding' && player.speed > 0.5,
    show: (touch) => (touch ? [gesture('drag'), 'Drag to walk, tap to take off'] : [keys('walk'), 'Walk']),
  },
  {
    id: 'map', after: 50, stay: 8, ready: (ui) => ui.ctx.player.mode === 'flying', done: () => seen.has('map'),
    show: (touch) => (touch ? ['Lost? The map is at the top right'] : [keys('map'), 'Map, with every postcard place']),
  },
  {
    id: 'posters', after: 80, stay: 9, ready: (ui) => ui.ctx.player.mode === 'flying', done: (ui) => ui.store.progress.posters.length > 0,
    show: () => ['Somebody has put up posters of you. Can you find yourself?'],
  },
  {
    id: 'outings', after: 0, stay: 9, ready: (ui) => ui.ctx.player.mode === 'flying' && livesInHayling(ui.ctx.player.position.x, ui.ctx.player.position.z), done: (ui) => Object.keys(ui.store.progress.outings).length > 0,
    show: () => ['Two trails, seals and a small ferry wait on this island. They are in the list of challenges'],
  },
  {
    id: 'clock', after: 130, stay: 8, ready: (ui) => ui.ctx.player.mode === 'flying', done: () => seen.has('clock'),
    show: (touch) => (touch ? ['Try the clock: the city is lovely at sunset'] : [keys('clock'), 'Move the clock. The city is lovely at sunset']),
  },
];

export class Hints {
  private active: Hint | null = null;
  private time = 0;
  private rest = 0;
  private played = 0;
  private quiet = false;
  private subject: string | null = null;
  private lost = 0;
  /** Time on the screen of the hints that went because their subject was gone, seconds. */
  private readonly spent = new Map<string, number>();

  constructor(private readonly ui: Ui) {}

  update(dt: number): void {
    if (dt <= 0) return;
    // A race has its own words on the screen, and a new postcard or a message lies where the hint would be. A hint that was there comes back after it.
    const showing = this.ui.challenges.showing || this.ui.postcards.showing || this.ui.posters.showing || this.ui.outings.showing || this.ui.passport.showing || this.ui.hud.telling;
    if (showing !== this.quiet) {
      this.quiet = showing;
      this.ui.hud.hint(showing || !this.active ? null : this.active.show(this.ui.ctx.quality.touch, this.ui));
    }
    if (showing) return;
    this.played += dt;
    this.time += dt;
    const { hints } = this.ui.store.progress;
    if (this.active) {
      if (!this.active.done(this.ui) && this.time < this.active.stay) {
        if (this.active.about) this.follow(this.active, this.active.about(this.ui), dt);
        return;
      }
      hints.push(this.active.id);
      this.ui.store.save();
      this.active = null;
      this.rest = 1.2;
      this.ui.hud.hint(null);
      return;
    }
    this.rest -= dt;
    if (this.rest > 0) return;
    for (const hint of HINTS) {
      if (this.played < hint.after || hints.includes(hint.id) || !hint.ready(this.ui)) continue;
      this.active = hint;
      this.time = this.spent.get(hint.id) ?? 0;
      this.subject = hint.about?.(this.ui) ?? null;
      this.lost = 0;
      this.ui.hud.hint(hint.show(this.ui.ctx.quality.touch, this.ui));
      return;
    }
  }

  /** Keeps the words equal to the label at the crosshair. */
  private follow(hint: Hint, subject: string | null, dt: number): void {
    if (subject !== null) {
      this.lost = 0;
      if (subject === this.subject) return;
      this.subject = subject;
      this.ui.hud.hint(hint.show(this.ui.ctx.quality.touch, this.ui));
    } else if ((this.lost += dt) > LOST) {
      this.spent.set(hint.id, this.time);
      this.active = null;
      this.rest = 0.3;
      this.ui.hud.hint(null);
    }
  }
}
