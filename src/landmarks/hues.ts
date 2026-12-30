/**
 * The colours of the Guildhall after dark. The lamps on its front can take every colour
 * (https://lightsnled.com/new-lighting-system-to-dazzle-iconic-portsmouth-guildhall/) and the city shows purple most
 * often, so purple comes back after each of the others.
 *
 * Colours are lightness, chroma and hue of OKLCH. A change turns the hue, so it never passes through grey or brown.
 */
interface Hue {
  l: number; c: number;
  /** Degrees. A value above 360 makes the change go the long way round, through rose and not through green. */
  h: number;
  /** Seconds that the colour stands still. */
  stay: number;
}

const PURPLE: Hue = { l: 0.55, c: 0.25, h: 303, stay: 40 };
const MAGENTA: Hue = { l: 0.6, c: 0.24, h: 334, stay: 32 };
const BLUE: Hue = { l: 0.53, c: 0.22, h: 264, stay: 32 };
const TEAL: Hue = { l: 0.68, c: 0.13, h: 196, stay: 32 };
const AMBER: Hue = { l: 0.74, c: 0.155, h: 428, stay: 32 };
const CYCLE: readonly Hue[] = [PURPLE, MAGENTA, PURPLE, BLUE, PURPLE, TEAL, PURPLE, AMBER];

/** Seconds of one soft change. */
export const CHANGE = 14;
/** Seconds that the ends of the front are behind its middle. */
export const LAG = 2.6;
export const ROUND = CYCLE.reduce((sum, hue) => sum + hue.stay + CHANGE, 0);
/** Weighted sum of red, green and blue that every colour has, so that the front never seems to blink. */
export const LEVEL = 0.3;
export const levelOf = (r: number, g: number, b: number): number => 0.3 * r + 0.45 * g + 0.25 * b;

/** Linear light of the lamps, t seconds after they came on. Before that they are purple. */
export function frontColour(t: number, out: { set(r: number, g: number, b: number): unknown }): void {
  let rest = t > 0 ? t % ROUND : 0;
  let k = 0;
  while (rest > CYCLE[k]!.stay + CHANGE) rest -= CYCLE[k++]!.stay + CHANGE;
  const from = CYCLE[k]!, to = CYCLE[(k + 1) % CYCLE.length]!;
  const u = Math.max(0, (rest - from.stay) / CHANGE);
  const s = u * u * (3 - 2 * u);
  const light = from.l + (to.l - from.l) * s;
  const angle = from.h + (to.h - from.h) * s;
  // Between purple and amber the hue passes plain red, which looks like an alarm on a whole front. Soften it to rose.
  const alarm = Math.max(0, 1 - Math.abs(angle - 378) / 42);
  const chroma = (from.c + (to.c - from.c) * s) * (1 - 0.36 * alarm * alarm * (3 - 2 * alarm));
  const hue = (angle * Math.PI) / 180;
  const a = chroma * Math.cos(hue), b = chroma * Math.sin(hue);
  const x = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const red = Math.max(0, 4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z);
  const green = Math.max(0, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z);
  const blue = Math.max(0, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z);
  const even = LEVEL / levelOf(red, green, blue);
  out.set(red * even, green * even, blue * even);
}
