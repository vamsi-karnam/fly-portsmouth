/** Paints the sheet of the map away from the main thread. Large paths take up to a third of a second on a large screen. */
import italic from './fonts/fraunces-italic.woff2?url';
import upright from './fonts/fraunces.woff2?url';
import { MovingSheet, SheetPainter, smallView, type SheetData, type SheetRegion } from './map-sheet';
import type { View } from './map-data';

export type SheetOrder = { data: SheetData } | { hayling: SheetData } | { region: SheetRegion; area: number } | { view: View; ratio: number };
export interface SheetPicture {
  view: View;
  picture: ImageBitmap;
  /** The small picture of the whole city. */
  small?: boolean;
}
/** `again`: the fonts of the title came after the first picture. */
export type SheetAnswer = SheetPicture | { again: true };

const scope = self as unknown as { onmessage: (e: MessageEvent<SheetOrder>) => void; postMessage(answer: SheetAnswer, move?: Transferable[]): void; readonly fonts?: FontFaceSet };
const make = (w: number, h: number) => new OffscreenCanvas(w, h);
let sheet: MovingSheet<OffscreenCanvas> | null = null;

// A worker does not see the fonts of the page. The files are in the cache of the browser already.
if (scope.fonts) {
  const faces = [new FontFace('Fraunces', `url(${upright})`, { weight: '100 900' }), new FontFace('Fraunces', `url(${italic})`, { weight: '100 900', style: 'italic' })];
  for (const face of faces) scope.fonts.add(face);
  Promise.all(faces.map((face) => face.load())).then(() => {
    if (sheet) sheet.painter.edition++;
    scope.postMessage({ again: true });
    small();
  }, () => undefined);
}

function send(from: OffscreenCanvas, view: View, small?: boolean): void {
  // The painting stays here for the next move, so a copy goes to the screen.
  const copy = make(from.width, from.height);
  copy.getContext('2d', { willReadFrequently: true })!.drawImage(from, 0, 0);
  const picture = copy.transferToImageBitmap();
  scope.postMessage({ view, picture, small }, [picture]);
}

function small(): void {
  if (!sheet) return;
  const { view, ratio } = smallView();
  const canvas = make(Math.round(view.w), Math.round(view.h));
  sheet.painter.paint(canvas.getContext('2d', { willReadFrequently: true })!, view, ratio);
  send(canvas, view, true);
}

scope.onmessage = ({ data: order }) => {
  if ('data' in order) {
    sheet = new MovingSheet(new SheetPainter(order.data), make);
    // After the first picture of the view, which is in the queue already.
    setTimeout(small, 60);
  } else if ('hayling' in order) {
    sheet?.painter.addHayling(order.hayling);
    setTimeout(small, 60);
  } else if ('region' in order) sheet?.painter.add(order.region, order.area);
  else if (sheet) {
    const { view, canvas } = sheet.paint(order.view, order.ratio);
    send(canvas, view);
  }
};
