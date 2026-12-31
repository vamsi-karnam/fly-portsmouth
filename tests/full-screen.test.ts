import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FullScreen } from '../src/ui/full-screen';

/** A page with a full screen like the one of a browser: it starts and ends a moment after the call, with an event. */
function browser(options: { touch?: boolean; old?: boolean; none?: boolean; refuses?: boolean; agent?: string } = {}) {
  const page = Object.assign(new EventTarget(), { fullscreenElement: null, webkitFullscreenElement: null } as Record<string, unknown>);
  const view = new EventTarget();
  const root: Record<string, unknown> = {};
  const turn = async (on: boolean) => {
    await Promise.resolve();
    page[options.old ? 'webkitFullscreenElement' : 'fullscreenElement'] = on ? root : null;
    page.dispatchEvent(new Event(options.old ? 'webkitfullscreenchange' : 'fullscreenchange'));
  };
  if (!options.none) {
    root[options.old ? 'webkitRequestFullscreen' : 'requestFullscreen'] = vi.fn(() => (options.refuses ? Promise.reject(new TypeError('no')) : options.old ? void turn(true) : turn(true)));
    page[options.old ? 'webkitExitFullscreen' : 'exitFullscreen'] = vi.fn(() => (options.old ? void turn(false) : turn(false)));
  }
  page.documentElement = root;
  const entries = [{}];
  const back = vi.fn(() => {
    if (entries.length > 1) entries.pop();
    view.dispatchEvent(new Event('popstate'));
  });
  const alone = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('history', { pushState: (state: object) => entries.push(state), back });
  vi.stubGlobal('addEventListener', view.addEventListener.bind(view));
  vi.stubGlobal('matchMedia', () => alone);
  vi.stubGlobal('navigator', { userAgent: options.agent ?? 'Mozilla/5.0 (Windows NT 10.0)' });
  const turned = vi.fn();
  const screen = new FullScreen(options.touch ?? false, turned);
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { screen, entries, back, alone, turned, turn, settle };
}

describe('full screen', () => {
  let now = 0;
  beforeEach(() => {
    now = 1000;
    vi.stubGlobal('performance', { now: () => now });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('starts and ends with the switch, also with the old names of Safari', async () => {
    for (const old of [false, true]) {
      const { screen, settle, turned } = browser({ old });
      expect(screen).toMatchObject({ on: false, given: false, possible: true, words: 'Esc leaves it' });
      expect(await screen.set(true)).toBe(true);
      await settle();
      expect(screen.on).toBe(true);
      expect(await screen.set(false)).toBe(true);
      await settle();
      expect(screen.on).toBe(false);
      expect(turned).toHaveBeenCalledTimes(2);
    }
  });

  it('leaves with Esc, and the same key does not open or close the menu', async () => {
    const { screen, settle } = browser();
    // Without the full screen the key belongs to the menu.
    expect(screen.takeEscape()).toBe(false);
    await screen.set(true);
    // A browser that gives the key to the page.
    expect(screen.takeEscape()).toBe(true);
    await settle();
    expect(screen.on).toBe(false);
    now += 1000;
    expect(screen.takeEscape()).toBe(false);
  });

  it('knows the key that has just ended the full screen in the browser', async () => {
    const { screen, turn } = browser();
    await screen.set(true);
    await turn(false);
    now += 60;
    expect(screen.takeEscape()).toBe(true);
    // The next press is a new one.
    expect(screen.takeEscape()).toBe(false);
  });

  it('leaves with the back button of a phone, and takes the extra step out of the history when it ends in another way', async () => {
    const { screen, entries, back, settle, turn } = browser({ touch: true });
    expect(screen.words).toBe('Go back to leave it');
    await screen.set(true);
    expect(entries).toHaveLength(2);
    back();
    await settle();
    expect(screen.on).toBe(false);
    expect(entries).toHaveLength(1);
    expect(back).toHaveBeenCalledTimes(1);

    await screen.set(true);
    expect(entries).toHaveLength(2);
    await turn(false);
    await settle();
    expect(entries).toHaveLength(1);
    expect(back).toHaveBeenCalledTimes(2);
  });

  it('leaves the history of a computer alone', async () => {
    const { screen, entries, back, settle } = browser();
    await screen.set(true);
    await screen.set(false);
    await settle();
    expect(entries).toHaveLength(1);
    expect(back).not.toHaveBeenCalled();
  });

  it('says so when the browser refuses, and shows the way on an iPhone', async () => {
    const no = browser({ refuses: true });
    expect(await no.screen.set(true)).toBe(false);
    expect(no.screen.on).toBe(false);
    const phone = browser({ none: true, touch: true, agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' });
    expect(phone.screen.possible).toBe(false);
    expect(phone.screen.words).toContain('Add to Home Screen');
    phone.alone.matches = true;
    expect(phone.screen).toMatchObject({ given: true, words: 'Already on' });
  });

  it('tells the menu about each change, also about F11', async () => {
    const { screen, alone, turn } = browser();
    const changed = vi.fn();
    screen.changed = changed;
    await turn(true);
    expect(changed).toHaveBeenCalledTimes(1);
    await turn(false);
    alone.matches = true;
    alone.dispatchEvent(new Event('change'));
    expect(changed).toHaveBeenCalledTimes(3);
    expect(screen.given).toBe(true);
  });
});
