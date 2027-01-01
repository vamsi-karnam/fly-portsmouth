/** The city map: the sheet, the icons of the landmarks, the search and the card of the chosen place. */
import { inHayling } from '../core/areas';
import { CATALOGUE, type LandmarkInfo } from '../landmarks/catalogue';
import { CityQuery } from '../world/query';
import { AREAS, areaAt } from './areas';
import { button, calm, clamp, distanceText, h, icon, iconButton, link } from './dom';
import { fontsHere, fontsReady } from './fonts';
import { kindIcon } from './icons';
import { MapCanvas } from './map-canvas';
import { settle, toScreen, toWorld, zoomAt, type View } from './map-data';
import { Boxes, MapNames, type Label } from './map-names';
import { bestFirst, matchRank } from './map-search';
import type { Panel } from './panels';
import { clue, kindWords, nearWords } from './clues';
import { TRAIL_PLACES } from './outing-rules';
import { flyTo, wayText, wish } from './travel';
import type { Ui } from './ui';

/** A landmark, a district, a street, or a free spot that the player marked. */
interface Place {
  name: string;
  x: number;
  z: number;
  landmark?: LandmarkInfo;
  /** The district of a free spot, or a text for a spot out of reach. */
  note?: string;
  /** The gull cannot get there. */
  outside?: boolean;
}

/** The painted sheet is larger than the screen by this share on each side, so a small drag needs no new painting. */
const MARGIN = 0.12;

/** Over the sea the gull can leave the boundary of the city by about this distance, metres. */
const SEA_REACH = 170;
/** The stops of the trails on Hayling Island show from this scale on, and their names from the second one, pixels per metre. */
const STOPS_FROM = 0.06, STOP_NAMES_FROM = 0.16;
/** The longest list of results. */
const MOST = 30;

export function mapPanel(ui: Ui): Panel {
  const { ctx } = ui;
  const { player } = ctx;
  const sheet = new MapCanvas(ctx.city, () => (dirty = true));
  const over = h('canvas', { class: 'map-over' });
  const pins = h('div', { class: 'map-pins' });
  const gull = h('div', { class: 'map-gull', html: '<svg viewBox="-26 -26 52 52"><circle r="25"/><path d="M0-15 11 11 0 5-11 11z"/></svg>' });
  const mark = h('div', { class: 'map-mark', hidden: true, html: '<svg viewBox="0 0 24 24"><path d="M12 22.500c-5-6-7.500-9.500-7.500-13a7.500 7.500 0 0 1 15 0c0 3.500-2.500 7-7.500 13z"/><circle cx="12" cy="9.500" r="2.800"/></svg>' });
  const stage = h('div', { class: 'map-stage', tabindex: '0', role: 'group', 'aria-label': 'Map of Portsmouth and Hayling Island. Arrow keys move the map, plus and minus change the size, Enter sets a marker in the middle.' }, sheet.small, sheet.canvas, over, pins, mark, gull);
  const o = over.getContext('2d')!;

  const names = new MapNames(ctx.city);
  // The names keep their measured widths, so they start again when the fonts are there.
  if (!fontsHere('display', 'italic', 'plain')) void fontsReady('display', 'italic', 'plain').then(() => (names.forget(), ordered && paint()));
  /** Answers for Hayling Island on the map before the island is in the world. */
  let island: CityQuery | null = null;
  const groundOf = (x: number, z: number) => (island && !ctx.areas.open && inHayling(x, z) ? island : ctx.world);
  let view: View = { x: 0, z: 0, k: 0, w: 1, h: 1 };
  /** The view of the last order to paint. */
  let ordered: View | null = null;
  /** The view of the names. They go away during a long zoom and come back at its end. */
  let written: View | null = null;
  let dirty = true;
  let restTimer = 0;
  let chosen: Place | null = null;
  /** Scale that the wheel and the buttons run to, and the point that stays in place. */
  let zoom: { k: number; px: number; py: number } | null = null;
  let glide: { x: number; z: number; k: number } | null = null;
  const drift = { x: 0, y: 0 };

  const found = (l: LandmarkInfo) => l.id in ui.store.progress.postcards;
  /** Landmarks that the player searched for by name: from then on the map may say the name. */
  const asked = new Set<string>();
  /** A place that is still to find has only its clue, as in the album. */
  const known = (l: LandmarkInfo) => found(l) || asked.has(l.id);
  const nameOf = (l: LandmarkInfo) => (known(l) ? l.name : clue(l));

  // ------------------------------------------------------------------ painting

  const dpr = () => Math.min(devicePixelRatio || 1, 2);

  function paint(resting = true): void {
    clearTimeout(restTimer);
    restTimer = 0;
    const ratio = dpr();
    ordered = { ...view, w: Math.ceil(view.w * (1 + 2 * MARGIN)), h: Math.ceil(view.h * (1 + 2 * MARGIN)) };
    sheet.paint(ordered, ratio);
    if (resting) layout();
    dirty = true;
  }

  /**
   * Paints again when the map has come to rest. Until then the old painting moves and grows with the view. One that is much
   * too large or too small looks blurred, so a long change of the scale paints again on the way too.
   */
  const later = () => {
    if (ordered && Math.abs(Math.log(view.k / ordered.k)) > 0.3) restTimer ||= window.setTimeout(() => paint(false), 60);
    else {
      clearTimeout(restTimer);
      restTimer = window.setTimeout(() => paint(), 140);
    }
  };

  const placeOf = (l: LandmarkInfo): Place => ({ name: nameOf(l), x: l.x, z: l.z, landmark: l });
  const pinOf = new Map<string, HTMLButtonElement>();
  for (const l of CATALOGUE) {
    const pin = h('button', { type: 'button', class: 'pin', tabindex: '-1', html: kindIcon(l.kind), onclick: () => choose(placeOf(l)) });
    pinOf.set(l.id, pin);
    pins.append(pin);
  }

  /** Decides which icons have room and which names appear, and writes the names. They move with the sheet until the next time. */
  function layout(): void {
    const all = (written = ordered!);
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
      pin.setAttribute('aria-label', `${nameOf(l)}, ${has ? 'postcard found' : 'no postcard yet'}`);
      pin.title = nameOf(l);
      if (room) icons.push(l);
      else boxes.add({ x, y, w: 12, h: 12 });
    }
    const labels: Label[] = [];
    if (view.k > 0.11) {
      for (const l of icons) {
        if (!known(l)) continue;
        const label = names.landmark(o, view, boxes, l.name, l.x, l.z, l === first[0] ? 27 : 22);
        if (label) labels.push(label);
      }
    }
    const stops = view.k > STOPS_FROM ? TRAIL_PLACES : [];
    if (view.k > STOP_NAMES_FROM) {
      for (const s of stops) {
        const label = names.landmark(o, view, boxes, s.name, s.x, s.z, 14);
        if (label) labels.push(label);
      }
    }
    labels.push(...names.choose(o, view, boxes));

    o.setTransform(ratio * unit, 0, 0, ratio * unit, 0, 0);
    o.clearRect(0, 0, view.w, view.h);
    for (const s of stops) {
      const [x, y] = toScreen(view, s.x, s.z);
      const done = ui.store.progress.outings[s.outing]?.includes(s.id);
      o.beginPath();
      o.arc(x, y, 4.5, 0, Math.PI * 2);
      o.fillStyle = done ? '#f2b632' : '#ffffff';
      o.strokeStyle = '#22343f';
      o.lineWidth = 2;
      o.fill();
      o.stroke();
    }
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
    // Between two pixels of the screen the picture would lose its sharp lines.
    const grid = s === 1 ? devicePixelRatio || 1 : 64;
    const put = (at: number) => (Math.round(at * grid) / grid).toFixed(3);
    canvas.style.transform = `translate(${put(x - (old.w * s) / 2)}px,${put(y - (old.h * s) / 2)}px) scale(${s})`;
  }

  function draw(): void {
    dirty = false;
    follow(sheet.small, sheet.smallView);
    follow(sheet.canvas, sheet.view);
    follow(over, written);
    over.classList.toggle('away', !!written && Math.abs(Math.log(view.k / written.k)) > 0.3);
    for (const l of CATALOGUE) {
      const [x, y] = toScreen(view, l.x, l.z);
      const pin = pinOf.get(l.id)!;
      pin.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      pin.hidden = x < -30 || y < -30 || x > view.w + 30 || y > view.h + 30;
    }
    const spot = chosen && !chosen.landmark ? chosen : ui.hud.marker;
    mark.hidden = !spot;
    if (spot) {
      const [x, y] = toScreen(view, spot.x, spot.z);
      mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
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

  const narrow = matchMedia('(max-width: 53.75em), (max-height: 30em)');
  /** On wide screens the list covers the left side, so the middle of the free part is further right. */
  const covered = () => (narrow.matches ? 0 : list.getBoundingClientRect().right);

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
  /** The last tap, and what was chosen before it: the second tap of a double tap takes the marker of the first one back. */
  let lastTap: { time: number; x: number; y: number; before: Place | null } = { time: 0, x: 0, y: 0, before: null };
  // To ask for the place of the stage makes the browser arrange the whole page again, so a move does it only now and then.
  let corner = { left: 0, top: 0 }, cornerRead = -Infinity;
  const at = (e: PointerEvent | WheelEvent) => {
    if (e.type === 'pointerdown' || e.timeStamp - cornerRead > 400) {
      corner = stage.getBoundingClientRect();
      cornerRead = e.timeStamp;
    }
    return { x: e.clientX - corner.left, y: e.clientY - corner.top };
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
      choose(lastTap.before);
      lastTap = { time: 0, x: 0, y: 0, before: null };
      return;
    }
    if (e.type !== 'pointerup') return;
    lastTap = { time: e.timeStamp, x: p.x, y: p.y, before: chosen };
    if (body.classList.contains('listing') && narrow.matches) body.classList.remove('listing');
    else if (!(e.target as HTMLElement).closest('.pin')) {
      // Fingers often miss the small icons.
      const near = CATALOGUE.map((l) => ({ l, d: Math.hypot(toScreen(view, l.x, l.z)[0] - p.x, toScreen(view, l.x, l.z)[1] - p.y) })).sort((a, b) => a.d - b.d)[0]!;
      const stop = view.k > STOPS_FROM ? TRAIL_PLACES.find((s) => Math.hypot(toScreen(view, s.x, s.z)[0] - p.x, toScreen(view, s.x, s.z)[1] - p.y) < Math.min(18, near.d)) : undefined;
      if (stop) choose(stop);
      else if (near.d < 24) pinOf.get(near.l.id)!.click();
      else choose(freePlace(...toWorld(view, p.x, p.y)));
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

  /** A marker on any spot of the map. */
  function freePlace(x: number, z: number): Place {
    const ground = groundOf(x, z);
    const water = ground.isWater(x, z);
    if (ground.boundaryDistance(x, z) + (water ? SEA_REACH : 0) < 0) return { name: 'This area is coming soon', x, z, outside: true };
    return { name: 'Your marker', x, z, note: areaAt(x, z, water) };
  }

  /** The player goes there at once. A landmark must have its postcard first: finding it is the game. */
  const jump = (place: Place) => {
    ui.panels.close(true);
    ui.challenges.stop();
    flyTo(ui, place.landmark ?? { x: place.x, z: place.z, radius: 100 });
  };

  function choose(place: Place | null): void {
    chosen = place;
    card.hidden = !place;
    if (ordered) layout();
    dirty = true;
    if (!place) return;
    const { landmark } = place;
    const has = landmark !== undefined && found(landmark);
    // Who looks at a place on the island may want to go there: a good moment to begin.
    if (!place.outside && inHayling(place.x, place.z)) void ctx.areas.wake().catch((error: unknown) => console.warn(error));
    const { marker } = ui.hud;
    const marked = marker !== null && marker.x === place.x && marker.z === place.z;
    const dx = place.x - player.position.x;
    const dz = place.z - player.position.z;
    card.replaceChildren(
      iconButton('close', 'Close this place', () => (choose(null), stage.focus({ preventScroll: true })), { class: 'key-button plain map-card-close' }),
      h('h3', null, place.name),
      h('p', { class: 'soft' }, place.outside ? 'The wind turns the gull back before it gets there.' : `${place.note ? `${place.note}, ` : ''}${Math.hypot(dx, dz) < 60 ? 'you are here' : wayText(dx, dz)}`.replace(/^./, (l) => l.toUpperCase()), landmark ? (has ? ', postcard found' : ', no postcard yet') : ''),
      place.outside ? '' : h('div', { class: 'button-row' },
        marked
          ? button('Hide the arrow', () => (ui.hud.setMarker(null), choose(place)), { class: 'button' })
          : button('Show the way', () => {
            ui.hud.setMarker({ label: landmark && !known(landmark) ? kindWords(landmark) : place.name, x: place.x, y: 0, z: place.z });
            ui.panels.close(true);
          }, { class: 'button main' }, icon('pin')),
        ui.started && (!landmark || has) ? button('Fly here', () => jump(place), { class: 'button' }) : null,
        landmark && has ? link('Visit', landmark.link, { class: 'button' }) : null));
  }

  // ------------------------------------------------------------------ search and list

  const search = h('input', { type: 'search', class: 'map-search', placeholder: 'Place or street', 'aria-label': 'Find a place or street', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const list = h('div', { class: 'glass map-list', tabindex: '-1' });

  function row(place: Place, picture: string, note: string, className = ''): HTMLElement {
    return h('li', null, h('button', {
      type: 'button', class: 'map-row', onclick: () => {
        if (place.landmark && search.value.trim()) asked.add(place.landmark.id);
        choose(place);
        goTo(place.x, place.z, Math.max(view.k, place.landmark ? 0.6 : 0.8));
        body.classList.remove('listing');
        search.blur();
      },
    }, h('span', { class: `dot-icon ${className}`, 'aria-hidden': 'true', html: picture }), h('span', { class: 'map-row-name' }, ...(place.landmark && place.name === clue(place.landmark) ? [kindWords(place.landmark), h('span', { class: 'map-row-near' }, nearWords(place.landmark))] : [place.name])), h('small', null, note)));
  }

  function fillList(): void {
    const query = search.value.trim();
    const { x, z } = player.position;
    const away = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    const group = (title: string, rows: HTMLElement[]) => (rows.length ? [h('h3', null, title), h('ul', null, ...rows)] : []);
    const far = (p: { x: number; z: number }) => (away(p) < 60 ? 'here' : distanceText(away(p)));
    const landmarks = (place: Place) => row(place, kindIcon(place.landmark!.kind), far(place), found(place.landmark!) ? 'found' : '');
    const pin = icon('pin').innerHTML;
    let parts: HTMLElement[];
    if (query) {
      // Who types a name knows it, so the results show names and not clues.
      const all: Place[] = [
        ...CATALOGUE.map((l) => ({ name: l.name, x: l.x, z: l.z, landmark: l })),
        // A district with the name of a landmark in it would hide the landmark, for example "Naval Base".
        ...AREAS.filter((a) => !CATALOGUE.some((l) => l.name === a.name)).map((a) => ({ name: a.name, x: a.at[0]![0], z: a.at[0]![1] })),
        ...TRAIL_PLACES,
        ...names.findStreets((name) => matchRank(query, name) !== null),
      ];
      const best = bestFirst(query, all, x, z).slice(0, MOST);
      // "High Street" exists more than once.
      const twice = (p: Place) => !p.landmark && best.some((o) => o !== p && o.name === p.name);
      parts = group('Results', best.map((p) => (p.landmark ? landmarks(p) : row(p, pin, twice(p) ? `${areaAt(p.x, p.z, false)}, ${far(p)}` : far(p)))));
    } else {
      const all = [...CATALOGUE].sort((a, b) => away(a) - away(b)).map(placeOf);
      const had = all.filter((p) => found(p.landmark!));
      parts = [...group(`Postcards found: ${had.length}`, had.map(landmarks)), ...group('Still to find', all.filter((p) => !had.includes(p)).map(landmarks))];
    }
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
    } else if (e.key === 'Enter' && document.activeElement === stage) choose(freePlace(...toWorld(view, (view.w + covered()) / 2, view.h / 2)));
    else if (e.key === '+' || e.key === '=') zoomBy(1.5);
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

  ctx.areas.whenHere((hayling) => {
    island = new CityQuery(hayling);
    sheet.addHayling(hayling);
    names.addHayling(hayling);
    if (ordered) layout();
    dirty = true;
  });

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
      choose(place && placeOf(place));
      if (place) {
        view.x = place.x - covered() / 2 / view.k;
        view.z = place.z;
        settle(view);
      }
      // Hayling Island comes with the first look at the map. Without a connection the map shows Portsmouth alone.
      void ctx.areas.load().catch((error: unknown) => console.warn(error));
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
    stick(x, y, real) {
      pan(-x * real * 700, -y * real * 700);
    },
    tick(real) {
      move(real);
      if (dirty) draw();
    },
  };
}
