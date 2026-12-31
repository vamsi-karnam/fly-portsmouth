/**
 * The full screen of the browser. It is no saved setting: a browser starts it only after a click, and Esc, the back button
 * and the system can end it at any time, so the switch in the menu always shows what the browser does now.
 */
interface OldPage {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?(): void;
}
interface OldRoot {
  webkitRequestFullscreen?(): void;
}

/** Esc ends the full screen. Some browsers send the key to the page as well, up to this time later, ms. */
const ECHO = 400;

export class FullScreen {
  /** Called after each change. */
  changed: () => void = () => {};
  private readonly page = document as Document & OldPage;
  private readonly root = document.documentElement as HTMLElement & OldRoot;
  private readonly alone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
  /** The entry in the history that the back button of a phone takes away. */
  private entry = false;
  private left = -Infinity;

  /** `touch`: the device has a back button or a back gesture instead of Esc. `turned`: after each change, for a panel that must stay on top. */
  constructor(private readonly touch: boolean, private readonly turned: () => void) {
    for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, () => this.follow());
    addEventListener('popstate', () => {
      this.entry = false;
      if (this.on) void this.leave();
    });
    this.alone.addEventListener('change', () => this.changed());
  }

  get on(): boolean {
    return Boolean(document.fullscreenElement ?? this.page.webkitFullscreenElement);
  }

  /** The game has the whole screen without this switch: F11, or it was opened from the home screen. */
  get given(): boolean {
    return !this.on && (this.alone.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  }

  get possible(): boolean {
    return Boolean(this.root.requestFullscreen ?? this.root.webkitRequestFullscreen);
  }

  /** The small line below the switch. */
  get words(): string {
    if (this.given) return 'Already on';
    if (this.possible) return this.touch ? 'Go back to leave it' : 'Esc leaves it';
    return /iPhone|iPod/.test(navigator.userAgent) ? 'Not on an iPhone. Share, then Add to Home Screen, does the same' : 'This browser does not have it';
  }

  /** False when the browser says no. */
  async set(on: boolean): Promise<boolean> {
    try {
      if (!on) await this.leave();
      else if (this.root.requestFullscreen) await this.root.requestFullscreen({ navigationUI: 'hide' });
      else this.root.webkitRequestFullscreen?.();
      return true;
    } catch {
      return false;
    } finally {
      this.changed();
    }
  }

  /** Esc belongs to the full screen first. True: the key has done its work and must not close or open the menu as well. */
  takeEscape(): boolean {
    if (this.on) void this.leave();
    else if (performance.now() - this.left > ECHO) return false;
    this.left = -Infinity;
    return true;
  }

  private leave(): Promise<void> | void {
    if (document.exitFullscreen) return document.exitFullscreen().catch(() => undefined);
    this.page.webkitExitFullscreen?.();
  }

  private follow(): void {
    const { on } = this;
    if (!on) this.left = performance.now();
    if (this.touch && on !== this.entry) {
      // Going back takes this entry away and with it the full screen. Left in another way, the entry goes too.
      this.entry = on;
      if (on) history.pushState({ full: true }, '');
      else history.back();
    }
    this.turned();
    this.changed();
  }
}
