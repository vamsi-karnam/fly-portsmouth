/**
 * The two fonts of the game: Fraunces for names and titles, Plus Jakarta Sans for everything else and for all numbers that change.
 * index.html declares them for the page. Text on a canvas does not wait for a font by itself, so it asks here.
 */
export const DISPLAY = "Fraunces, 'Fraunces stand-in', serif";
export const PLAIN = "'Plus Jakarta Sans', 'Jakarta stand-in', sans-serif";

/** One face of each file, to ask for it. The files are variable, so one weight stands for all. */
export const FACE = { display: '600 20px Fraunces', italic: 'italic 600 20px Fraunces', plain: "600 20px 'Plus Jakarta Sans'" } as const;
type Face = keyof typeof FACE;

/** The longest wait for a font, milliseconds. After that the words are better in another font than not there. */
const LIMIT = 3000;

/** True when a canvas can use these fonts now. */
export const fontsHere = (...faces: Face[]): boolean => faces.every((f) => document.fonts.check(FACE[f]));

/** Loads the fonts. Never fails: a lost download only means the stand-in. */
export async function fontsReady(...faces: Face[]): Promise<void> {
  const all = Promise.all(faces.map((f) => document.fonts.load(FACE[f]))).then(() => undefined, () => undefined);
  await Promise.race([all, new Promise<void>((done) => setTimeout(done, LIMIT))]);
}
