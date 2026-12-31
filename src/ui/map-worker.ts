/** Paints the sheet of the map away from the main thread. Large paths take up to a third of a second on a large screen. */
import italic from './fonts/fraunces-italic.woff2?url';
import upright from './fonts/fraunces.woff2?url';
import { SheetPainter, type SheetData, type SheetRegion } from './map-sheet';
import type { View } from './map-data';

export type SheetOrder = { data: SheetData } | { region: SheetRegion } | { view: View; ratio: number };
export interface SheetPicture {
  view: View;
  picture: ImageBitmap;
}
/** `again`: the fonts of the title came after the first picture. */
export type SheetAnswer = SheetPicture | { again: true };

const scope = self as unknown as { onmessage: (e: MessageEvent<SheetOrder>) => void; postMessage(answer: SheetAnswer, move?: Transferable[]): void; readonly fonts?: FontFaceSet };
let painter: SheetPainter | null = null;
let canvas: OffscreenCanvas | null = null;

// A worker does not see the fonts of the page. The files are in the cache of the browser already.
if (scope.fonts) {
  const faces = [new FontFace('Fraunces', `url(${upright})`, { weight: '100 900' }), new FontFace('Fraunces', `url(${italic})`, { weight: '100 900', style: 'italic' })];
  for (const face of faces) scope.fonts.add(face);
  Promise.all(faces.map((face) => face.load())).then(() => scope.postMessage({ again: true }), () => undefined);
}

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
