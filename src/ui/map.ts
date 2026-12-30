/** The city map: the sheet, the icons of the landmarks, the search and the card of the chosen place. */
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { AREAS } from './areas';
import { button, calm, clamp, distanceText, h, icon, iconButton, link } from './dom';
import { kindIcon } from './icons';
import { MapCanvas } from './map-canvas';
import { settle, toScreen, zoomAt, type View } from './map-data';
import { Boxes, MapNames, type Label } from './map-names';
import type { Panel } from './panels';
import { flyTo, wayText, wish } from './travel';
import type { Ui } from './ui';

/** A landmark, a district or a street. */
interface Place {
  name: string;
  x: number;
  z: number;
  landmark?: LandmarkInfo;
}

/** The painted sheet is larger than the screen by this share on each side, so a small drag needs no new painting. */
const MARGIN = 0.12;

/** Search without regard to case, accents and the form of the apostrophe. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').toLowerCase();

export function mapPanel(ui: Ui): Panel {
  const { ctx } = ui;
  const { player } = ctx;
  const sheet = new MapCanvas(ctx.city, () => (dirty = true));
  const over = h('canvas', { class: 'map-over' });
  const pins = h('div', { class: 'map-pins' });
  const gull = h('div', { class: 'map-gull', html: '<svg viewBox="-26 -26 52 52"><circle r="25"/><path d="M0-15 11 11 0 5-11 11z"/></svg>' });
  const stage = h('div', { class: 'map-stage', tabindex: '0', role: 'group', 'aria-label': 'Map of Portsmouth. Arrow keys move the map, plus and minus change the size.' }, sheet.canvas, over, pins, gull);
  const o = over.getContext('2d')!;

  const names = new MapNames(ctx.city);
  let view: View = { x: 0, z: 0, k: 0, w: 1, h: 1 };
  /** The view of the last order to paint. */
  let ordered: View | null = null;
  let dirty = true;
  let restTimer = 0;
  let chosen: Place | null = null;
  /** Scale that the wheel and the buttons run to, and the point that stays in place. */
  let zoom: { k: number; px: number; py: number } | null = null;
  let glide: { x: number; z: number; k: number } | null = null;
  const drift = { x: 0, y: 0 };

  const found = (l: LandmarkInfo) => l.id in ui.store.progress.postcards;

  // ------------------------------------------------------------------ painting

  const dpr = () => Math.min(devicePixelRatio || 1, 2);

  function paint(): void {
    clearTimeout(restTimer);
    restTimer = 0;
    const ratio = dpr();
    ordered = { ...view, w: Math.ceil(view.w * (1 + 2 * MARGIN)), h: Math.ceil(view.h * (1 + 2 * MARGIN)) };
    sheet.paint(ordered, ratio);
    layout();
    dirty = true;
  }

  /** Paints again when the map has come to rest. Until then the old painting moves and grows with the view. */
  const later = () => {
    restTimer ||= window.setTimeout(paint, 140);
  };

  const pinOf = new Map<string, HTMLButtonElement>();
  for (const l of CATALOGUE) {
    const pin = h('button', { type: 'button', class: 'pin', tabindex: '-1', html: kindIcon(l.kind), onclick: () => choose({ name: l.name, x: l.x, z: l.z, landmark: l }) });
    pinOf.set(l.id, pin);
    pins.append(pin);
  }

  /** Decides which icons have room and which names appear, and writes the names. They move with the sheet until the next time. */
  function layout(): void {
    const all = ordered!;
    const ratio = dpr();
    const width = Math.round(all.w * ratio);
    const height = Math.round(all.h * ratio);
    if (over.width !== width || over.height !== height) {
      over.width = width;
      over.height = height;
      over.style.width = `${all.w}px`;
      over.style.height = `${all.h}px`;
    }
    // Names and icons grow with the text of the interface, so they are easy to read on a large screen too.
    const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    const view: View = { x: all.x, z: all.z, k: all.k / unit, w: all.w / unit, h: all.h / unit };
    const boxes = new Boxes();
    const icons: LandmarkInfo[] = [];
    const first = CATALOGUE.filter((l) => l.id === chosen?.landmark?.id);
    for (const l of [...first, ...CATALOGUE.filter((c) => !first.includes(c))]) {
      const pin = pinOf.get(l.id)!;
      const [x, y] = toScreen(view, l.x, l.z);
      const room = boxes.claim({ x, y, w: 27, h: 27 });
      const has = found(l);
      pin.className = `pin${has ? ' found' : ''}${room ? '' : ' small'}${l === first[0] ? ' chosen' : ''}`;
      pin.setAttribute('aria-label', `${l.name}, ${has ? 'postcard found' : 'no postcard yet'}`);
      pin.title = l.name;
      if (room) icons.push(l);
      else boxes.add({ x, y, w: 12, h: 12 });
    }
    const labels: Label[] = [];
    if (view.k > 0.11) {
      for (const l of icons) {
        const label = names.landmark(o, view, boxes, l.name, l.x, l.z, l === first[0] ? 27 : 22);
        if (label) labels.push(label);
      }
    }
    labels.push(...names.choose(o, view, boxes));

    o.setTransform(ratio * unit, 0, 0, ratio * unit, 0, 0);
    o.clearRect(0, 0, view.w, view.h);
    const target = ui.hud.marker;
    if (target) {
      const [px, py] = toScreen(view, player.position.x, player.position.z);
      const [tx, ty] = toScreen(view, target.x, target.z);
      o.strokeStyle = '#c0392b';
      o.lineWidth = 3;
      o.lineCap = 'round';
      o.setLineDash([1, 8]);
      o.beginPath();
      o.moveTo(px, py);
      o.lineTo(tx, ty);
      o.stroke();
      o.setLineDash([]);
    }
    names.draw(o, view, labels);
  }

  /** Puts an older picture of the map where it belongs in the view of now. */
  function follow(canvas: HTMLCanvasElement, old: View | null): void {
    if (!old) return;
    const [x, y] = toScreen(view, old.x, old.z);
    const s = view.k / old.k;
    canvas.style.transform = `translate(${(x - (old.w * s) / 2).toFixed(2)}px,${(y - (old.h * s) / 2).toFixed(2)}px) scale(${s})`;
  }

  function draw(): void {
    dirty = false;
    follow(sheet.canvas, sheet.view);
    follow(over, ordered);
    for (const l of CATALOGUE) {
      const [x, y] = toScreen(view, l.x, l.z);
      const pin = pinOf.get(l.id)!;
      pin.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      pin.hidden = x < -30 || y < -30 || x > view.w + 30 || y > view.h + 30;
    }
    const [px, py] = toScreen(view, player.position.x, player.position.z);
    gull.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${player.yaw.toFixed(3)}rad)`;
  }

  // ------------------------------------------------------------------ moving the map

  function changed(): void {
    settle(view);
    dirty = true;
    later();
  }

  function pan(dx: number, dy: number): void {
    view.x -= dx / view.k;
    view.z -= dy / view.k;
    changed();
    // The painting ends soon: do not wait for the rest.
    if (ordered && (Math.abs(view.x - ordered.x) * view.k > view.w * MARGIN * 0.6 || Math.abs(view.z - ordered.z) * view.k > view.h * MARGIN * 0.6)) paint();
  }

  const zoomBy = (factor: number, px = view.w / 2, py = view.h / 2) => {
    zoom = { k: (zoom?.k ?? view.k) * factor, px, py };
    glide = null;
  };

  /** On wide screens the list covers the left side, so the middle of the free part is further right. */
  const covered = () => (matchMedia('(max-width: 860px), (max-height: 480px)').matches ? 0 : list.getBoundingClientRect().right);

  const goTo = (east: number, z: number, k = view.k) => {
    const x = east - covered() / 2 / k;
    glide = { x, z, k };
    drift.x = drift.y = 0;
    zoom = null;
    if (calm.matches) {
      Object.assign(view, { x, z, k });
      glide = null;
      changed();
      return;
    }
  };

  const fingers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let speedTime = 0;
  let lastTap = { time: 0, x: 0, y: 0 };
  const at = (e: PointerEvent | WheelEvent) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fingers.set(e.pointerId, at(e));
    dragging = fingers.size > 1;
    glide = null;
    drift.x = drift.y = 0;
  });
  stage.addEventListener('pointermove', (e) => {
    const before = fingers.get(e.pointerId);
    if (!before) return;
    const now = at(e);
    if (!dragging && Math.hypot(now.x - before.x, now.y - before.y) < 6) return;
    // From here on it is a drag, and an icon below the finger gets no click.
    if (!stage.hasPointerCapture(e.pointerId)) stage.setPointerCapture(e.pointerId);
    dragging = true;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, now);
    if (other) {
      zoom = null;
      zoomAt(view, Math.hypot(now.x - other.x, now.y - other.y) / (Math.hypot(before.x - other.x, before.y - other.y) || 1), other.x, other.y);
      changed();
      return;
    }
    const seconds = Math.max(0.008, (e.timeStamp - speedTime) / 1000);
    speedTime = e.timeStamp;
    drift.x += ((now.x - before.x) / seconds - drift.x) * 0.35;
    drift.y += ((now.y - before.y) / seconds - drift.y) * 0.35;
    pan(now.x - before.x, now.y - before.y);
  });
  const lift = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    const p = at(e);
    if (dragging) {
      if (e.timeStamp - speedTime > 80 || calm.matches) drift.x = drift.y = 0;
      dragging = fingers.size > 0;
      return;
    }
    // Two quick taps at one place come closer. The browser's own double click does not know fingers.
    if (e.type === 'pointerup' && e.timeStamp - lastTap.time < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 24) {
      zoomBy(2, p.x, p.y);
      lastTap = { time: 0, x: 0, y: 0 };
      return;
    }
    lastTap = { time: e.timeStamp, x: p.x, y: p.y };
    if (!(e.target as HTMLElement).closest('.pin')) {
      // Fingers often miss the small icons.
      const near = CATALOGUE.map((l) => ({ l, d: Math.hypot(toScreen(view, l.x, l.z)[0] - p.x, toScreen(view, l.x, l.z)[1] - p.y) })).sort((a, b) => a.d - b.d)[0]!;
      if (near.d < 24) pinOf.get(near.l.id)!.click();
      else choose(null);
      body.classList.remove('listing');
    }
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = at(e);
    zoomBy(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y);
  }, { passive: false });

  function move(real: number): void {
    if (zoom) {
      const step = calm.matches ? 1 : Math.min(1, real * 12);
      const ratio = zoom.k / view.k;
      const before = view.k;
      zoomAt(view, Math.exp(Math.log(ratio) * step), zoom.px, zoom.py);
      if (Math.abs(ratio - 1) < 0.004 || view.k === before) zoom = null;
      changed();
    }
    if (glide) {
      const step = Math.min(1, real * 6);
      view.x += (glide.x - view.x) * step;
      view.z += (glide.z - view.z) * step;
      view.k *= Math.exp(Math.log(glide.k / view.k) * step);
      if (Math.hypot(glide.x - view.x, glide.z - view.z) * view.k < 0.5 && Math.abs(glide.k / view.k - 1) < 0.01) glide = null;
      changed();
    }
    if (!dragging && Math.hypot(drift.x, drift.y) > 12) {
      pan(drift.x * real, drift.y * real);
      const keep = Math.exp(-real * 5);
      drift.x *= keep;
      drift.y *= keep;
    }
    const x = (held.has('ArrowLeft') ? 1 : 0) - (held.has('ArrowRight') ? 1 : 0);
    const y = (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0);
    if (x || y) pan(x * real * 700, y * real * 700);
  }

  // ------------------------------------------------------------------ the chosen place

  const card = h('section', { class: 'glass map-card', 'aria-live': 'polite', hidden: true });

  function choose(place: Place | null): void {
    chosen = place;
    card.hidden = !place;
    if (ordered) layout();
    dirty = true;
    if (!place) return;
    const { landmark } = place;
    const has = landmark !== undefined && found(landmark);
    const { marker } = ui.hud;
    const marked = marker?.label === place.name;
    const dx = place.x - player.position.x;
    const dz = place.z - player.position.z;
    card.replaceChildren(
      h('h3', null, place.name),
      h('p', { class: 'soft' }, Math.hypot(dx, dz) < 60 ? 'You are here' : wayText(dx, dz), landmark ? (has ? ', postcard found' : ', no postcard yet') : ''),
      h('div', { class: 'button-row' },
        marked
          ? button('Hide the arrow', () => (ui.hud.setMarker(null), choose(place)), { class: 'button' })
          : button('Show the way', () => {
            ui.hud.setMarker({ label: place.name, x: place.x, y: 0, z: place.z });
            ui.panels.close(true);
          }, { class: 'button main' }, icon('pin')),
        landmark && has && ui.started ? button('Fly here', () => {
          ui.panels.close(true);
          ui.challenges.stop();
          flyTo(ctx, landmark);
        }, { class: 'button' }) : null,
        landmark && has ? link('Visit', landmark.link, { class: 'button' }) : null));
  }

  // ------------------------------------------------------------------ search and list

  const search = h('input', { type: 'search', class: 'map-search', placeholder: 'Place or street', 'aria-label': 'Find a place or street', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const list = h('div', { class: 'glass map-list', tabindex: '-1' });

  function row(place: Place, picture: string, note: string, className = ''): HTMLElement {
    return h('li', null, h('button', {
      type: 'button', class: 'map-row', onclick: () => {
        choose(place);
        goTo(place.x, place.z, Math.max(view.k, place.landmark ? 0.6 : 0.8));
        body.classList.remove('listing');
        search.blur();
      },
    }, h('span', { class: `dot-icon ${className}`, 'aria-hidden': 'true', html: picture }), h('span', { class: 'map-row-name' }, place.name), h('small', null, note)));
  }

  function fillList(): void {
    const words = plain(search.value).split(/\s+/).filter(Boolean);
    const fits = (name: string) => {
      const p = plain(name);
      return words.every((w) => p.includes(w));
    };
    const away = (p: { x: number; z: number }) => Math.hypot(p.x - player.position.x, p.z - player.position.z);
    const all = CATALOGUE.filter((l) => fits(l.name)).sort((a, b) => away(a) - away(b));
    const group = (title: string, rows: HTMLElement[]) => (rows.length ? [h('h3', null, title), h('ul', null, ...rows)] : []);
    const landmarks = (l: LandmarkInfo) => row({ name: l.name, x: l.x, z: l.z, landmark: l }, kindIcon(l.kind), away(l) < 60 ? 'here' : distanceText(away(l)), found(l) ? 'found' : '');
    const pin = icon('pin').innerHTML;
    const others = words.length
      ? [...AREAS.filter((a) => fits(a.name)).map((a) => ({ name: a.name, x: a.at[0]![0], z: a.at[0]![1] })), ...names.findStreets(fits, 12)].slice(0, 12)
      : [];
    const had = all.filter(found);
    const parts = [
      ...group(`Postcards found: ${had.length}`, had.map(landmarks)),
      ...group('Still to find', all.filter((l) => !found(l)).map(landmarks)),
      ...group('Districts and streets', others.map((p) => row(p, pin, distanceText(away(p))))),
    ];
    list.replaceChildren(...(parts.length ? parts : [h('p', { class: 'soft' }, 'Nothing with this name.')]));
    list.scrollTop = 0;
  }
  search.addEventListener('input', fillList);
  search.addEventListener('focus', () => body.classList.add('listing'));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') list.querySelector<HTMLButtonElement>('.map-row')?.click();
    // The first Escape closes the list and the second one the map.
    if (e.key === 'Escape' && (search.value || body.classList.contains('listing'))) {
      e.preventDefault();
      e.stopPropagation();
      search.value = '';
      fillList();
      body.classList.remove('listing');
      stage.focus({ preventScroll: true });
    }
  });

  // ------------------------------------------------------------------ keys and buttons

  const held = new Set<string>();
  const body = h('div', { class: 'map' }, stage,
    h('div', { class: 'map-side' }, list, card),
    h('div', { class: 'map-buttons' },
      iconButton('plus', 'Closer', () => zoomBy(1.8)),
      iconButton('minus', 'Further away', () => zoomBy(1 / 1.8)),
      iconButton('target', 'Where I am', () => goTo(player.position.x, player.position.z, Math.max(view.k, 0.4)))),
    h('p', { class: 'map-credit' }, link('© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright')));
  body.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
    if (e.key.startsWith('Arrow')) {
      // In the list the arrows go from row to row.
      const rows = [...list.querySelectorAll<HTMLElement>('.map-row')];
      const i = rows.indexOf(document.activeElement as HTMLElement);
      if (i >= 0) rows[clamp(i + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0), 0, rows.length - 1)]?.focus();
      else held.add(e.key);
    } else if (e.key === '+' || e.key === '=') zoomBy(1.5);
    else if (e.key === '-') zoomBy(1 / 1.5);
    else return;
    e.preventDefault();
  });
  addEventListener('keyup', (e) => held.delete(e.key));
  addEventListener('blur', () => held.clear());

  function fit(): void {
    const { clientWidth: w, clientHeight: height } = stage;
    if (!w || !height || (w === view.w && height === view.h)) return;
    view.w = w;
    view.h = height;
    settle(view);
    if (view.k) paint();
  }
  new ResizeObserver(fit).observe(stage);

  return {
    title: 'Map',
    className: 'panel-map',
    body,
    tools: h('div', { class: 'map-tools' }, h('span', { class: 'map-glass', 'aria-hidden': 'true' }, icon('search')), search),
    shown() {
      view.w = stage.clientWidth;
      view.h = stage.clientHeight;
      view.k = Math.min(view.w, view.h) / 2300;
      view.x = player.position.x - covered() / 2 / view.k;
      view.z = player.position.z;
      settle(view);
      search.value = '';
      held.clear();
      fillList();
      const { place } = wish;
      wish.place = null;
      choose(place && { name: place.name, x: place.x, z: place.z, landmark: place });
      if (place) {
        view.x = place.x - covered() / 2 / view.k;
        view.z = place.z;
        settle(view);
      }
      // The sheet hides the city, so the city needs no picture now.
      ctx.scene.visible = false;
      paint();
      draw();
      stage.focus({ preventScroll: true });
      body.classList.remove('listing');
    },
    close() {
      ctx.scene.visible = true;
      body.classList.remove('listing');
      held.clear();
      fingers.clear();
      dragging = false;
    },
    tick(real) {
      move(real);
      if (dirty) draw();
    },
  };
}
