/** The numbers behind the photo mode: colour looks, lens, and the sheet that the picture is printed on. No browser code. */

type Step = readonly ['sepia' | 'saturate' | 'grayscale' | 'contrast' | 'brightness', number];

export interface LookOf {
  id: string;
  name: string;
  steps: readonly Step[];
}

export const LOOKS: readonly LookOf[] = [
  { id: 'natural', name: 'Natural', steps: [] },
  { id: 'sunny', name: 'Sunny', steps: [['sepia', 0.16], ['saturate', 1.35], ['contrast', 1.05], ['brightness', 1.04]] },
  { id: 'retro', name: 'Retro', steps: [['sepia', 0.5], ['contrast', 0.88], ['brightness', 1.08], ['saturate', 1.15]] },
  { id: 'moody', name: 'Moody', steps: [['saturate', 0.62], ['contrast', 1.22], ['brightness', 0.94]] },
  { id: 'mono', name: 'Mono', steps: [['grayscale', 1], ['contrast', 1.18]] },
];

/** For the picture on the screen: the browser does the work. */
export const cssOf = (look: LookOf): string => look.steps.map(([name, amount]) => `${name}(${amount})`).join(' ');

/** Three rows of red, green, blue and offset, for values from 0 to 1. */
type Matrix = number[];

/** The same definitions as the CSS filters, so the saved picture looks like the one on the screen. */
function matrixOf([name, a]: Step): Matrix {
  if (name === 'brightness') return [a, 0, 0, 0, 0, a, 0, 0, 0, 0, a, 0];
  if (name === 'contrast') {
    const o = (1 - a) / 2;
    return [a, 0, 0, o, 0, a, 0, o, 0, 0, a, o];
  }
  if (name === 'sepia') {
    const k = 1 - a;
    return [0.393 + 0.607 * k, 0.769 * a, 0.189 * a, 0, 0.349 * a, 0.686 + 0.314 * k, 0.168 * a, 0, 0.272 * a, 0.534 * a, 0.131 + 0.869 * k, 0];
  }
  const s = name === 'grayscale' ? 1 - a : a;
  const r = 0.2126 * (1 - s), g = 0.7152 * (1 - s), b = 0.0722 * (1 - s);
  return [r + s, g, b, 0, r, g + s, b, 0, r, g, b + s, 0];
}

/** Not every browser can filter a canvas, so the saved picture gets its colours here. `data` is RGBA. */
export function applyLook(data: Uint8ClampedArray, look: LookOf): void {
  for (const step of look.steps) {
    const m = matrixOf(step) as [number, number, number, number, number, number, number, number, number, number, number, number];
    const [a, b, c, d, e, f, g, h, i, j, k, l] = m;
    const o1 = d * 255, o2 = h * 255, o3 = l * 255;
    for (let n = 0; n < data.length; n += 4) {
      const x = data[n]!, y = data[n + 1]!, z = data[n + 2]!;
      data[n] = a * x + b * y + c * z + o1;
      data[n + 1] = e * x + f * y + g * z + o2;
      data[n + 2] = i * x + j * y + k * z + o3;
    }
  }
}

/** The lens as photographers know it, in millimetres for a 36 x 24 mm film. */
export const LENS = { low: 14, high: 200, normal: 28 };
/** Half of the short side of the picture, for a distance of 1. */
export const lensHalf = (mm: number): number => 12 / mm;
/** The slider goes from 0 to 1 and feels even: each step makes the picture larger by the same share. */
export const lensAt = (share: number): number => LENS.low * (LENS.high / LENS.low) ** share;
export const lensShare = (mm: number): number => Math.log(mm / LENS.low) / Math.log(LENS.high / LENS.low);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest sheet that fits the free part of the screen: 3 to 2, or 4 to 5 when the space is higher than wide. */
export function sheetIn(free: Box): Box {
  const aspect = free.w >= free.h ? 3 / 2 : 4 / 5;
  const w = Math.min(free.w, free.h * aspect);
  const h = w / aspect;
  return { x: free.x + (free.w - w) / 2, y: free.y + (free.h - h) / 2, w, h };
}

/** The picture on the sheet: all of it, or the part inside the white border with the strip for the words. */
export function pictureOn(w: number, h: number, frame: boolean): Box {
  if (!frame) return { x: 0, y: 0, w, h };
  const side = Math.min(w, h);
  const edge = side * 0.032;
  return { x: edge, y: edge, w: w - 2 * edge, h: h - edge - side * 0.135 };
}
