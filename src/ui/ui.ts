/** What the parts of the interface share. `Screens` in index.ts makes it. */
import type { GameContext } from '../core/contracts';
import type { Challenges } from './challenges';
import type { ClockPanel } from './clock';
import type { EventShows } from './events';
import type { FullScreen } from './full-screen';
import type { Hud } from './hud';
import type { Outings } from './outings';
import type { Panels } from './panels';
import type { Passport } from './passport';
import type { Photo } from './photo';
import type { Postcards } from './postcards';
import type { Posters } from './posters';
import type { Store } from './store';

export interface Ui {
  readonly ctx: GameContext;
  readonly root: HTMLElement;
  readonly store: Store;
  readonly hud: Hud;
  readonly panels: Panels;
  readonly clock: ClockPanel;
  readonly postcards: Postcards;
  readonly posters: Posters;
  readonly outings: Outings;
  readonly challenges: Challenges;
  readonly passport: Passport;
  readonly photo: Photo;
  readonly events: EventShows;
  readonly screen: FullScreen;
  /** False on the start screen. */
  started: boolean;
  /** Stops the city while a panel or the photo mode is open. */
  hold(reason: 'user' | 'panel' | 'photo'): void;
  /** Lets the city go on, when the game has started. */
  release(): void;
  /** Uses the settings of the player now, and saves them. */
  applySettings(): void;
}
