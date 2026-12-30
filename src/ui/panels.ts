/**
 * The large panels: menu, map, help, sources, postcards, challenges. Each is a <dialog>, so the browser keeps the focus inside,
 * hides the rest from screen readers and gives the back gesture on phones. Their code loads when it is first needed.
 */
import { again } from '../core/again';
import type { GameEvents } from '../core/events';
import { h, iconButton } from './dom';
import type { Ui } from './ui';

export type PanelName = Exclude<GameEvents['ui:open']['panel'], 'photo'>;

export interface Panel {
  title: string;
  body: HTMLElement;
  /** Extra class of the dialog: panel-map, panel-menu and so on. */
  className?: string;
  /** Goes into the title bar, between the title and the close button. */
  tools?: HTMLElement;
  /** Called each time the panel opens, before it is visible. */
  open?(): void;
  /** Called when it is visible and has its size. */
  shown?(): void;
  close?(): void;
  /** Called every frame while it is open. */
  tick?(real: number): void;
}

const LOAD: Record<PanelName, () => Promise<(ui: Ui) => Panel>> = {
  help: () => import('./help').then((m) => m.helpPanel),
  sources: () => import('./sources').then((m) => m.sourcesPanel),
  menu: () => import('./menu').then((m) => m.menuPanel),
  map: () => import('./map').then((m) => m.mapPanel),
  postcards: () => import('./album').then((m) => m.albumPanel),
  challenges: () => import('./challenge-panel').then((m) => m.challengePanel),
};

interface Ready {
  panel: Panel;
  dialog: HTMLDialogElement;
  scroller: HTMLElement;
}

export class Panels {
  private readonly ready = new Map<PanelName, Ready>();
  /** Open panels: the last one is visible, the ones before it come back when it closes. */
  private stack: PanelName[] = [];
  private opener: Element | null = null;
  /** Where the focus was in a panel when the next one opened from it. */
  private readonly places = new Map<PanelName, Element | null>();
  private busy = false;

  constructor(private readonly ui: Ui) {}

  get current(): PanelName | null {
    return this.stack[this.stack.length - 1] ?? null;
  }

  /** Loads the code of the panels in a quiet moment, so the first opening is instant. */
  preload(): void {
    for (const load of Object.values(LOAD)) void load().catch(() => undefined);
  }

  async open(name: PanelName): Promise<void> {
    if (this.busy || this.current === name) return;
    this.busy = true;
    const first = this.stack.length === 0;
    if (first) {
      this.opener = document.activeElement;
      this.ui.hold('panel');
    }
    try {
      let entry = this.ready.get(name);
      if (!entry) this.ready.set(name, (entry = this.build(name, (await again(LOAD[name]))(this.ui))));
      if (this.current) this.places.set(this.current, document.activeElement);
      this.hideTop();
      this.stack = [...this.stack.filter((n) => n !== name), name];
      entry.dialog.classList.toggle('panel-second', this.stack.length > 1);
      entry.panel.open?.();
      entry.dialog.showModal();
      entry.scroller.scrollTop = 0;
      // Start on the text and not on a button: a screen reader reads the title, and the arrow keys and Page Down scroll.
      entry.scroller.focus({ preventScroll: true });
      entry.panel.shown?.();
    } catch (error) {
      console.error(error);
      this.ui.hud.toast('This page could not load. Please check your connection.');
      if (first) this.ui.release();
    } finally {
      this.busy = false;
    }
  }

  /** Closes the visible panel. The one before it comes back; after the last one the game goes on. */
  close(all = false): void {
    if (!this.stack.length) return;
    this.hideTop();
    this.stack.pop();
    if (all) this.stack = [];
    const back = this.current;
    if (back) {
      const { dialog, panel } = this.ready.get(back)!;
      panel.open?.();
      dialog.showModal();
      panel.shown?.();
      const place = this.places.get(back);
      if (place instanceof HTMLElement && dialog.contains(place)) place.focus();
      return;
    }
    if (this.opener instanceof HTMLElement && this.opener !== document.body && this.opener.isConnected) this.opener.focus({ preventScroll: true });
    this.opener = null;
    this.ui.release();
  }

  tick(real: number): void {
    const name = this.current;
    if (name) this.ready.get(name)?.panel.tick?.(real);
  }

  private hideTop(): void {
    const name = this.current;
    const entry = name && this.ready.get(name);
    if (!entry) return;
    entry.panel.close?.();
    entry.dialog.close();
  }

  private build(name: PanelName, panel: Panel): Ready {
    const id = `panel-${name}`;
    const scroller = h('div', { class: 'panel-body', tabindex: '-1' }, panel.body);
    const dialog = h('dialog', { class: `panel ${panel.className ?? ''}`, 'aria-labelledby': id, tabindex: '-1' },
      h('header', null,
        iconButton('back', 'Back', () => this.close(), { class: 'key-button plain panel-back' }),
        h('h2', { id }, panel.title),
        panel.tools ?? null,
        iconButton('close', 'Close', () => this.close(true), { class: 'key-button plain' })),
      scroller);
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    // A press and release outside the panel closes it. A drag that ends outside does not.
    let outside = false;
    dialog.addEventListener('pointerdown', (e) => (outside = e.target === dialog));
    dialog.addEventListener('click', (e) => {
      if (outside && e.target === dialog) this.close(true);
    });
    this.ui.root.append(dialog);
    return { panel, dialog, scroller };
  }
}
