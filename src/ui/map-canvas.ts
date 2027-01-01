/** The painted sheet on the screen. A worker paints it. Browsers without a canvas in workers paint it here. */
import type { CityStore } from '../core/city';
import { h } from './dom';
import { widen, type View } from './map-data';
import { HOUSES_FROM, MovingSheet, SheetPainter, smallView, squaresIn, type SheetData } from './map-sheet';
import type { SheetAnswer, SheetOrder, SheetPicture } from './map-worker';

function partOf({ ground, roads }: CityStore): SheetData {
  return {
    ground: { rings: ground.rings, type: ground.type, ring: ground.ring, coast: ground.coast, boundary: ground.boundary },
    roads: { count: roads.count, lines: roads.lines, cls: roads.cls, flags: roads.flags },
  };
}

export class MapCanvas {
  readonly canvas = h('canvas', { class: 'map-sheet' });
  /** The whole city in small, below the large picture. */
  readonly small = h('canvas', { class: 'map-small' });
  smallView: View | null = null;
  /** The view of the painting that is on the screen now. */
  view: View | null = null;
  private worker: Worker | null = null;
  private painter: MovingSheet<HTMLCanvasElement> | null = null;
  private readonly sent = new Set<string>();
  private busy = false;
  private next: { view: View; ratio: number } | null = null;

  /** Portsmouth, and Hayling Island when its data is there. */
  private readonly cities: CityStore[];

  constructor(city: CityStore, private readonly onPainted: () => void) {
    this.cities = [city];
    const data = partOf(city);
    if (typeof OffscreenCanvas === 'function' && 'transferToImageBitmap' in OffscreenCanvas.prototype) {
      this.worker = new Worker(new URL('./map-worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data: answer }: MessageEvent<SheetAnswer>) => {
        if ('picture' in answer) this.show(answer);
        else if (this.last) this.paint(this.last.view, this.last.ratio);
      };
      // Old phones have the canvas but not its 2D pen. Then this side paints.
      this.worker.onerror = () => {
        this.worker = null;
        this.paintHere(data);
        this.sent.clear();
        this.busy = false;
        const again = this.next ?? this.last;
        if (again) this.paint(again.view, again.ratio);
      };
      this.send({ data });
    } else this.paintHere(data);
  }

  private paintHere(data: SheetData): void {
    this.painter = new MovingSheet(new SheetPainter(data), (width, height) => h('canvas', { width: String(width), height: String(height) }));
    if (this.cities[1]) this.painter.painter.addHayling(partOf(this.cities[1]));
    this.paintSmall(this.painter.painter);
  }

  private paintSmall(painter: SheetPainter): void {
    const { view, ratio } = smallView();
    this.small.width = Math.round(view.w);
    this.small.height = Math.round(view.h);
    painter.paint(this.small.getContext('2d')!, view, ratio);
    this.smallView = view;
  }

  /** The sheet grows to the east and shows Hayling Island too. */
  addHayling(city: CityStore): void {
    widen();
    this.cities.push(city);
    if (this.painter) {
      this.painter.painter.addHayling(partOf(city));
      this.paintSmall(this.painter.painter);
    } else this.send({ hayling: partOf(city) });
    const now = this.next ?? this.last;
    if (now) this.paint(now.view, now.ratio);
  }

  private last: { view: View; ratio: number } | null = null;

  private send(order: SheetOrder): void {
    this.worker?.postMessage(order);
  }

  paint(view: View, ratio: number): void {
    this.last = { view, ratio };
    this.askForHouses(view, ratio);
    if (this.painter) {
      const { view: seen, canvas } = this.painter.paint(view, ratio);
      this.canvas.width = canvas.width;
      this.canvas.height = canvas.height;
      this.canvas.getContext('2d')!.drawImage(canvas, 0, 0);
      this.done(seen);
    } else if (this.busy) this.next = this.last;
    else {
      this.busy = true;
      this.send(this.last);
    }
  }

  private askForHouses(view: View, ratio: number): void {
    if (view.k <= HOUSES_FROM) return;
    this.cities.forEach((city, area) => {
      for (const { i, j } of squaresIn(view, city.manifest.regions)) {
        const key = `${area}_${i}_${j}`;
        if (this.sent.has(key)) continue;
        this.sent.add(key);
        city.region(i, j).then((r) => {
          const region = { i, j, count: r.count, rings: r.rings, type: r.type, flags: r.flags };
          if (this.painter) this.painter.painter.add(region, area);
          else this.send({ region, area });
          const now = this.next ?? this.last ?? { view, ratio };
          this.paint(now.view, now.ratio);
        }, () => this.sent.delete(key));
      }
    });
  }

  private show({ view, picture, small }: SheetPicture): void {
    if (small) {
      this.small.width = picture.width;
      this.small.height = picture.height;
      this.small.getContext('bitmaprenderer')!.transferFromImageBitmap(picture);
      this.smallView = view;
      this.onPainted();
      return;
    }
    this.canvas.width = picture.width;
    this.canvas.height = picture.height;
    this.canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(picture);
    this.busy = false;
    this.done(view);
    if (this.next) {
      const { view: v, ratio } = this.next;
      this.next = null;
      this.paint(v, ratio);
    }
  }

  private done(view: View): void {
    this.view = view;
    this.canvas.style.width = `${view.w}px`;
    this.canvas.style.height = `${view.h}px`;
    this.canvas.classList.add('ready');
    this.onPainted();
  }
}
