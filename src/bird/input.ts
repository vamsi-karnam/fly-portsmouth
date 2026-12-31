/**
 * Keyboard, mouse, touch and gamepad. The result is one `Controls` object and a few one-time requests.
 *
 * Touch has no visible buttons: hold to fly, drag from the first touch point to steer and to change the height, a double tap
 * changes the view. A second finger brakes while it stays, squawks with a short tap, and leaves a present with a swipe down.
 * On the brake the first finger moves the landing ring: to the sides, further away and nearer.
 * On the feet a drag walks and turns. A finger that rests in one place takes off, as a tap does.
 */
import { makeControls, type Controls } from './flight';
import { clamp, clamp01 } from './gull/shape';

const DEAD_ZONE = 10;
const HOLD_MS = 130;
/** On the feet a finger must rest longer before it means "fly", because a drag means "walk". */
const REST_MS = 380;
/** A walking finger that goes further than this share of its reach makes the bird run. */
const HURRY = 1.12;
const TAP_MS = 230;
const DOUBLE_TAP_MS = 320;
/** The brake waits so long, seconds, because a short tap of the second finger is a squawk. */
const BRAKE_AFTER = 0.16;
/** A swipe down of the second finger is over in this time, and at least so long, pixels. */
const SWIPE_MS = 500;
const SWIPE = 42;

const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);

/** Choices of the player from the menu. The interface writes them. */
export const preferences = {
  /** True: up arrow = down, like the stick of an aircraft. Touch always follows the finger. */
  invert: true,
  /** Camera distance, 1 = normal. The mouse wheel changes it too. */
  distance: 1,
};

interface Finger {
  id: number;
  /** Point where the drag starts. It follows the finger when the finger goes far, so a turn back works at once. */
  ax: number;
  ay: number;
  x: number;
  y: number;
  since: number;
  moved: boolean;
  /** A second finger was there too, so this is no tap. */
  paired: boolean;
  /** It came down while the bird was on its feet, so it can walk. */
  walks: boolean;
}

interface SecondFinger {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  since: number;
  /** Seconds on the glass, counted in frames. */
  time: number;
  /** The first finger did already fly the bird when this one came. */
  inFlight: boolean;
  /** The first finger has gone. This one can still end its gesture, but it does nothing else. */
  alone: boolean;
}

export class BirdInput {
  readonly controls: Controls = makeControls();
  /** Camera turn from the mouse or the right stick, radians. Returns to 0 by itself. */
  lookYaw = 0;
  lookPitch = 0;
  /** Camera distance from the mouse wheel or the menu, 1 = normal. */
  get zoom(): number {
    return preferences.distance;
  }
  set zoom(v: number) {
    preferences.distance = v;
  }

  private readonly keys = new Set<string>();
  private first: Finger | null = null;
  private second: SecondFinger | null = null;
  private lastTap = -1e9;
  private lastTapX = 0;
  private lastTapY = 0;
  private pendingTap = 0;
  private mouse = -1;
  private lastLook = -1e9;
  private wantView = false;
  private wantSnatch = false;
  private wantSquawk = false;
  private wantDrop = false;
  private wantGo = false;
  private afoot = false;
  /** The second finger brakes since the last frame. */
  private braked = false;
  private hasPad = false;
  private padButtons = 0;

  /** `active` is false while the game is paused: then nothing reacts. */
  constructor(canvas: HTMLElement, private readonly active: () => boolean) {
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => document.hidden && this.release());
    // Interface elements lie above the canvas and take their own touches, so only the canvas is watched here.
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('lostpointercapture', this.onCancel);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (!this.active()) return;
      e.preventDefault();
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0009), 0.65, 2.4);
    }, { passive: false });
    addEventListener('gamepadconnected', () => (this.hasPad = true));
  }

  /** Lets go of everything. Called when the page loses the focus and when the game pauses. */
  release(): void {
    this.keys.clear();
    this.first = this.second = null;
    this.mouse = -1;
    this.pendingTap = 0;
    this.wantView = this.wantSnatch = this.wantSquawk = this.wantDrop = this.wantGo = false;
  }

  /** The crosshair calls this when the player taps it. */
  requestSnatch(): void {
    this.wantSnatch = true;
  }

  takeView(): boolean {
    const v = this.wantView;
    this.wantView = false;
    return v;
  }
  takeSquawk(): boolean {
    const v = this.wantSquawk;
    this.wantSquawk = false;
    return v;
  }
  takeDropping(): boolean {
    const v = this.wantDrop;
    this.wantDrop = false;
    return v;
  }

  /**
   * Call once per frame with real seconds. `perched` keeps the mouse view longer. `afoot`: the bird is on its feet or on the
   * water and the arrow keys walk.
   */
  update(dt: number, perched: boolean, afoot = false): Controls {
    const c = this.controls;
    this.afoot = afoot;
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    let forward = k('KeyW');
    let brake = k('KeyS');
    let turn = Math.min(1, k('KeyD') + k('ArrowRight')) - Math.min(1, k('KeyA') + k('ArrowLeft'));
    // Like the stick of an aircraft: up arrow pushes the nose down, down arrow pulls it up.
    let climb = (k('ArrowDown') - k('ArrowUp')) * (preferences.invert ? 1 : -1);
    let walk = afoot ? k('ArrowUp') - k('ArrowDown') : 0;
    // On the brake the same keys move the landing ring. Up is always "further away", because the ring goes up in the picture.
    let further = afoot ? 0 : k('ArrowUp') - k('ArrowDown');
    let burst = k('ShiftLeft') + k('ShiftRight') > 0;
    if (burst && !brake && climb <= 0 && !afoot) forward = 1;

    const now = performance.now();
    const f = this.first;
    const s = this.second;
    if (s) s.time += dt;
    if (f) {
      const reach = clamp(Math.min(innerWidth, innerHeight) * 0.2, 55, 120);
      const paired = s !== null && !s.alone;
      const swipes = paired && s.y - s.y0 > SWIPE / 2 && s.time < SWIPE_MS / 1000;
      const brakes = paired && s.time > BRAKE_AFTER && !swipes;
      // A finger that held the bird in a dive must not pull the ring as well: its height counts from here.
      if (brakes !== this.braked) f.ay = f.y;
      this.braked = brakes;
      if (!afoot || paired || (!f.moved && now - f.since > REST_MS)) f.walks = false;
      if (f.walks) {
        if (f.moved) {
          turn = axis(f.x - f.ax, reach);
          walk = -axis(f.y - f.ay, reach);
          burst = f.ay - f.y > reach * HURRY;
        }
      // Two fingers that come together are a tap or a brake, so they never start a perched bird.
      } else if (paired ? s.inFlight || brakes : f.moved || now - f.since > HOLD_MS) {
        forward = 0.78;
        turn = axis(f.x - f.ax, reach);
        climb = -axis(f.y - f.ay, reach);
      }
      if (brakes) {
        forward = climb = 0;
        further = -axis(f.y - f.ay, reach);
        brake = 1;
      }
      const pull = 1.2 * reach;
      f.ax = clamp(f.ax, f.x - pull, f.x + pull);
      f.ay = clamp(f.ay, f.y - pull, f.y + pull);
    } else this.braked = false;
    // One tap starts a perched bird. The wait leaves time for the second tap of a double tap.
    if (this.pendingTap && now - this.pendingTap > DOUBLE_TAP_MS) {
      this.pendingTap = 0;
      if (perched) this.wantGo = true;
    }

    if (this.hasPad) {
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (pad) {
        const stick = (i: number) => axis((pad.axes[i] ?? 0) * 100, 100, 14);
        const trigger = (i: number) => pad.buttons[i]?.value ?? 0;
        turn = clamp(turn + stick(0), -1, 1);
        // Stick forward is down, as in most flying games.
        climb = clamp(climb + stick(1), -1, 1);
        if (afoot) walk = clamp(walk - stick(1), -1, 1);
        else further = clamp(further - stick(1), -1, 1);
        forward = Math.max(forward, trigger(7));
        brake = Math.max(brake, trigger(6));
        burst ||= trigger(5) > 0.5 || trigger(10) > 0.5;
        if (stick(2) || stick(3)) {
          this.lookYaw = clamp(this.lookYaw + stick(2) * dt * 2.6, -Math.PI, Math.PI);
          this.lookPitch = clamp(this.lookPitch - stick(3) * dt * 1.8, -1, 1);
          this.lastLook = now;
        }
        const pressed = pad.buttons.reduce((bits, b, i) => (b.pressed && i < 8 ? bits | (1 << i) : bits), 0);
        const fresh = pressed & ~this.padButtons;
        this.padButtons = pressed;
        if (this.active()) {
          if (fresh & 1) this.wantSnatch = this.wantGo = true;
          if (fresh & 8) this.wantView = true;
          if (fresh & 4) this.wantSquawk = true;
          if (fresh & 2) this.wantDrop = true;
        }
      }
    }

    if (!this.active()) {
      this.release();
      forward = brake = turn = climb = walk = further = 0;
      burst = false;
    }

    // Keys are on or off. A short ramp makes them feel like a stick.
    const ramp = 1 - Math.exp(-dt * 14);
    c.forward += (forward - c.forward) * ramp;
    c.brake += (brake - c.brake) * ramp;
    c.turn += (turn - c.turn) * ramp;
    c.climb += (climb - c.climb) * ramp;
    c.walk += (walk - c.walk) * ramp;
    c.reach += (further - c.reach) * ramp;
    if (Math.abs(c.turn) < 0.01 && turn === 0) c.turn = 0;
    if (Math.abs(c.climb) < 0.01 && climb === 0) c.climb = 0;
    if (Math.abs(c.walk) < 0.01 && walk === 0) c.walk = 0;
    if (Math.abs(c.reach) < 0.01 && further === 0) c.reach = 0;
    if (c.forward < 0.01 && forward === 0) c.forward = 0;
    if (c.brake < 0.01 && brake === 0) c.brake = 0;
    c.burst = burst;
    c.go = this.wantGo || k('Space') > 0;
    c.snatch = this.wantSnatch;
    this.wantGo = this.wantSnatch = false;

    // The free look returns behind the bird when the mouse rests, and sooner when it goes somewhere.
    if (this.mouse < 0 && now - this.lastLook > (perched && !walk ? 6000 : 900)) {
      const back = Math.exp(-dt * 2.4);
      this.lookYaw *= back;
      this.lookPitch *= back;
    }
    return c;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.active() || typing(e.target)) return;
    if (KEYS.has(e.code)) {
      this.keys.add(e.code);
      // The page must not scroll and a focused button must not be pressed again.
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyX') this.wantSnatch = true;
    else if (e.code === 'KeyV') this.wantView = true;
    else if (e.code === 'KeyQ') this.wantSquawk = true;
    else if (e.code === 'KeyC') this.wantDrop = true;
  };

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.active()) return;
    if (e.pointerType === 'mouse') {
      this.mouse = e.pointerId;
      capture(e);
      return;
    }
    e.preventDefault();
    if (!this.first) {
      this.first = { id: e.pointerId, ax: e.clientX, ay: e.clientY, x: e.clientX, y: e.clientY, since: timeOf(e), moved: false, paired: false, walks: this.afoot };
      capture(e);
    } else if ((!this.second || this.second.alone) && e.pointerId !== this.first.id) {
      const now = timeOf(e);
      const { first } = this;
      this.second = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, since: now, time: 0,
        inFlight: first.moved || now - first.since > HOLD_MS, alone: false,
      };
      first.paired = true;
      this.pendingTap = 0;
      capture(e);
    }
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerId === this.mouse) {
      this.lookYaw = clamp(this.lookYaw + e.movementX * 0.0052, -Math.PI, Math.PI);
      this.lookPitch = clamp(this.lookPitch - e.movementY * 0.004, -1.05, 1.0);
      this.lastLook = performance.now();
      return;
    }
    const s = this.second;
    if (s?.id === e.pointerId) {
      s.x = e.clientX;
      s.y = e.clientY;
      return;
    }
    const f = this.first;
    if (f?.id !== e.pointerId) return;
    f.x = e.clientX;
    f.y = e.clientY;
    if (Math.hypot(f.x - f.ax, f.y - f.ay) > DEAD_ZONE) f.moved = true;
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (e.pointerId === this.mouse) {
      this.mouse = -1;
      this.lastLook = performance.now();
      return;
    }
    const now = timeOf(e);
    const s = this.second;
    if (s?.id === e.pointerId) {
      this.second = null;
      // The brake must not let the bird fly on as if the first finger had only just come.
      if (this.first && !s.inFlight) this.first.since = now;
      const down = e.clientY - s.y0;
      const across = Math.abs(e.clientX - s.x0);
      if (down > SWIPE && down > across * 1.2 && now - s.since < SWIPE_MS) this.wantDrop = true;
      else if (Math.hypot(down, across) < 24 && now - s.since < TAP_MS) this.wantSquawk = true;
      return;
    }
    const f = this.first;
    if (f?.id !== e.pointerId) return;
    if (!f.moved && !f.paired && now - f.since < TAP_MS) {
      if (now - this.lastTap < DOUBLE_TAP_MS && Math.hypot(f.x - this.lastTapX, f.y - this.lastTapY) < 70) {
        this.wantView = true;
        this.pendingTap = 0;
        this.lastTap = -1e9;
      } else {
        this.lastTap = this.pendingTap = now;
        this.lastTapX = f.x;
        this.lastTapY = f.y;
      }
    }
    this.first = null;
    // The other finger stays on the glass: it must not become the steering finger with a jump.
    if (s) s.alone = true;
  };

  /** The system took the touch away (a call, a gesture of the phone): glide on. */
  private readonly onCancel = (e: PointerEvent): void => {
    if (e.pointerId === this.mouse) this.mouse = -1;
    if (e.pointerId === this.second?.id) this.second = null;
    if (this.first?.id === e.pointerId) this.first = this.second = null;
  };
}

/** The moment of the touch itself. A slow phone calls the handler up to 0.2 s later, and a tap would look like a hold. */
const timeOf = (e: PointerEvent): number => e.timeStamp || performance.now();

/** -1 to 1 from a drag, with a dead zone and a soft start. */
export function axis(value: number, reach: number, dead = DEAD_ZONE): number {
  const k = clamp01((Math.abs(value) - dead) / (reach - dead));
  return Math.sign(value) * k ** 1.25;
}

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

function capture(e: PointerEvent): void {
  try {
    (e.target as Element).setPointerCapture(e.pointerId);
  } catch {
    // A very short touch can be over before the capture. The normal events are enough then.
  }
}
