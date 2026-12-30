/** Paints the sheet of the map away from the main thread. Large paths take up to a third of a second on a large screen. */
import { SheetPainter, type SheetData, type SheetRegion } from './map-sheet';
import type { View } from './map-data';

export type SheetOrder = { data: SheetData } | { region: SheetRegion } | { view: View; ratio: number };
export interface SheetAnswer {
  view: View;
  picture: ImageBitmap;
}

const scope = self as unknown as { onmessage: (e: MessageEvent<SheetOrder>) => void; postMessage(answer: SheetAnswer, move: Transferable[]): void };
let painter: SheetPainter | null = null;
let canvas: OffscreenCanvas | null = null;

scope.onmessage = ({ data: order }) => {
  if ('data' in order) painter = new SheetPainter(order.data);
  else if ('region' in order) painter?.add(order.region);
  else if (painter) {
    const { view, ratio } = order;
    const width = Math.round(view.w * ratio);
    const height = Math.round(view.h * ratio);
    if (canvas?.width !== width || canvas.height !== height) canvas = new OffscreenCanvas(width, height);
    // The graphics card is slower than the processor for paths with this many points.
    painter.paint(canvas.getContext('2d', { willReadFrequently: true })!, view, ratio);
    const picture = canvas.transferToImageBitmap();
    scope.postMessage({ view, picture }, [picture]);
  }
};
