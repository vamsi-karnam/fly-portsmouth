/**
 * The poster "Have you seen Pompey Billy?", drawn by code like everything else in the city. The left half of the picture is
 * the clean poster, the right half is the one that Billy has found, with a stamp. A strip of timber lies below them.
 *
 * The telephone number is from the range that Ofcom keeps for drama, 01632 960000 to 960999. It rings nowhere.
 */
import { DISPLAY, fontsHere, fontsReady, PLAIN } from './fonts';

export const PHONE = '01632 960 142';

/** One poster, pixels. The sides are those of a sheet of paper, 1 to 1.414. */
export const SHEET = { w: 512, h: 724 };
const TIMBER = 44;
export const ART = { w: SHEET.w * 2, h: SHEET.h + TIMBER };

const INK = '#13212c';
const PAPER = '#f7f0dd';
const RED = '#c8372f';
const BILL = '#f2b632';

type Face = readonly [weight: number, family: string];
const TITLE: Face = [820, DISPLAY];
const WORDS: Face = [600, DISPLAY];
const NUMBER: Face = [800, PLAIN];

type G = CanvasRenderingContext2D;

/** Letters are drawn at this size and then made larger. Fraunces gets fine lines at large sizes, and those are lost across a street. */
const SMALL = 15;

/** One line in the middle, as large as the width allows. */
function line(g: G, text: string, y: number, width: number, most: number, colour: string, face = TITLE): void {
  g.font = `${face[0]} ${SMALL}px ${face[1]}`;
  const k = Math.min(most / SMALL, width / g.measureText(text).width);
  g.save();
  g.translate(SHEET.w / 2, y);
  g.scale(k, k);
  g.fillStyle = colour;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(text, 0, 0);
  g.restore();
}

const shape = (g: G, d: string, fill: string, stroke = '', width = 0): void => {
  const path = new Path2D(d);
  g.fillStyle = fill;
  g.fill(path);
  if (!stroke) return;
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.stroke(path);
};

/** Pompey Billy from the side, about 230 wide and 190 high, with somebody's chip in his bill. */
function billy(g: G): void {
  // Pink legs and webbed feet, the far one first.
  for (const [x, colour] of [[128, '#c98f8c'], [108, '#e3aaa5']] as const) {
    shape(g, `M${x - 3} 146h7l1 34h-8z`, colour);
    shape(g, `M${x - 6} 187l5-9h7l19 6c2 1 1 3-1 3z`, colour);
  }
  // White body: head, neck, breast, belly and tail.
  shape(g, 'M176 40C174 22 160 12 146 14c-15 2-22 14-23 27-1 12-9 20-22 27C76 81 40 92 14 104l-6 12 30 8c16 14 44 30 72 30 36 0 60-20 64-50 2-14-2-24-4-34 4-6 8-12 6-30z', '#fdfdfb', INK, 3);
  // Black wing tips with their white mirrors, then the grey wing over them.
  shape(g, 'M58 106C34 108 8 114-12 124c18 6 48 8 76 4z', '#1b242b');
  shape(g, 'M8 118l9-2-3 7-10 1z', '#fdfdfb');
  shape(g, 'M30 113l8-1-2 7-9 1z', '#fdfdfb');
  shape(g, 'M124 74c-20 2-52 14-82 30 8 18 34 30 62 28 24-2 40-16 40-34 0-14-8-25-20-24z', '#9eabb5', INK, 2.5);
  shape(g, 'M42 104c8 18 34 30 62 28-22-4-40-12-50-32z', '#fdfdfb');
  g.strokeStyle = '#7d8b96';
  g.lineWidth = 2.5;
  for (const d of ['M70 104c10 8 24 12 38 12', 'M88 94c10 8 22 12 36 12']) g.stroke(new Path2D(d));
  // The chip, crosswise in the bill, and the bill over it. The red spot of a real herring gull looked like ketchup here.
  g.save();
  g.translate(203, 53);
  g.rotate(-0.5);
  g.fillStyle = '#e8a92c';
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.fillRect(-10, -31, 13, 62);
  g.strokeRect(-10, -31, 13, 62);
  g.fillStyle = '#ffd46b';
  g.fillRect(-7, -28, 4, 56);
  g.restore();
  shape(g, 'M172 35c16-2 34 1 42 9 4 5 4 12 1 18-4-5-9-7-15-7-10 1-20 2-28 0-4-6-4-14 0-20z', BILL, INK, 2.5);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.stroke(new Path2D('M173 47c12 1 24 0 34 2'));
  // A hard look: pale eye, small pupil, and a brow that has seen many chips.
  shape(g, 'M156 28a7 7 0 1 0 .1 0z', '#f7d56a', '#c96a2b', 2.5);
  shape(g, 'M158 32a3 3 0 1 0 .1 0z', INK);
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke(new Path2D('M145 24l21 7'));
}

/** Sky, sea and a tower that everybody here knows, with the gull before them. */
function portrait(g: G, x: number, y: number, w: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const sky = g.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#7fbfe0');
  sky.addColorStop(0.72, '#dff0f3');
  g.fillStyle = sky;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#2f7f97';
  g.fillRect(x, y + h * 0.72, w, h * 0.28);
  // Spinnaker Tower: the mast and the two bows of the sail.
  g.save();
  g.translate(x + w * 0.13, y + h * 0.74);
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  g.lineWidth = 6;
  g.stroke(new Path2D('M0 0V-168'));
  g.lineWidth = 4;
  g.stroke(new Path2D('M0-150C34-134 46-84 14-6M0-116c24 10 32 46 12 96'));
  g.restore();
  // The quay wall that he stands on.
  g.fillStyle = '#8b8174';
  g.fillRect(x, y + h * 0.885, w, h * 0.12);
  g.fillStyle = '#b7ad9d';
  g.fillRect(x, y + h * 0.885, w, 7);
  g.save();
  const k = (h * 0.8) / 180;
  g.translate(x + w * 0.56 - 104 * k, y + h * 0.9 - 187 * k);
  g.scale(k, k);
  billy(g);
  g.restore();
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.strokeRect(x, y, w, h);
}

function sheet(g: G): void {
  const { w, h } = SHEET;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = RED;
  g.lineWidth = 12;
  g.strokeRect(12, 12, w - 24, h - 24);
  line(g, 'HAVE YOU SEEN', 88, w - 88, 60, INK);
  line(g, 'POMPEY BILLY?', 158, w - 80, 72, RED);
  portrait(g, 40, 180, w - 80, 304);
  line(g, 'Last seen with somebody else\u2019s chips', 526, w - 92, 30, INK, WORDS);
  g.fillStyle = BILL;
  g.fillRect(40, 546, w - 80, 106);
  line(g, 'CALL US', 580, w - 120, 28, INK, NUMBER);
  line(g, PHONE, 636, w - 116, 56, INK, NUMBER);
  line(g, 'Reward: one chip, slightly cold', 690, w - 120, 26, INK, WORDS);
}

/** The red stamp on a poster that Billy has found. */
function stamp(g: G): void {
  g.save();
  g.translate(SHEET.w * 0.5, 402);
  g.rotate(-0.21);
  g.fillStyle = 'rgba(247, 240, 221, .9)';
  g.fillRect(-196, -66, 392, 118);
  g.strokeStyle = RED;
  g.lineWidth = 11;
  g.strokeRect(-196, -66, 392, 118);
  g.translate(-SHEET.w / 2, 0);
  line(g, 'FOUND', 24, 336, 92, RED);
  g.restore();
}

/** Both posters and the timber in one picture. `again` runs when it was painted a second time, because the fonts came late. */
export function posterArt(again: () => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ART.w;
  canvas.height = ART.h;
  const g = canvas.getContext('2d')!;
  paint(g);
  if (!fontsHere('display', 'plain')) void fontsReady('display', 'plain').then(() => (paint(g), again()));
  return canvas;
}

function paint(g: G): void {
  const { canvas } = g;
  sheet(g);
  g.drawImage(canvas, 0, 0, SHEET.w, SHEET.h, SHEET.w, 0, SHEET.w, SHEET.h);
  g.save();
  g.translate(SHEET.w, 0);
  stamp(g);
  g.restore();
  g.fillStyle = '#6d573f';
  g.fillRect(0, SHEET.h, ART.w, TIMBER);
}

/** A small picture of one poster for the card on the screen. */
export function posterPicture(art: HTMLCanvasElement, width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((width * SHEET.h) / SHEET.w);
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(art, 0, 0, SHEET.w, SHEET.h, 0, 0, canvas.width, canvas.height);
  return canvas;
}
