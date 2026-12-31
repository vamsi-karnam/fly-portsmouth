/** All sounds that the game makes by code. A worker runs these recipes when a sound is needed for the first time. */
import { level, seamless, type Samples } from './dsp';
import * as E from './effects';
import * as F from './fireworks';
import * as M from './engines';
import * as H from './horns';
import * as T from './music';
import * as N from './nature';

interface Recipe {
  /** Samples per second. Dull sounds need fewer. */
  readonly rate: number;
  readonly make: (rate: number) => Samples | [Samples, Samples];
}

const pair = (make: (channel: number) => Samples): [Samples, Samples] => [make(0), make(1)];
const mono = (rate: number, make: (rate: number) => Samples): Recipe => ({ rate, make });
/** Several takes of one sound: name-0, name-1 ... */
const takes = (name: string, count: number, rate: number, make: (rate: number, take: number) => Samples): Record<string, Recipe> =>
  Object.fromEntries(Array.from({ length: count }, (_, k) => [`${name}-${k}`, mono(rate, (r) => make(r, k))]));

export const RECIPES: Readonly<Record<string, Recipe>> = {
  ...takes('horn-car', 3, 24000, H.carHorn),
  'horn-van': mono(24000, H.vanHorn),
  'horn-bus': mono(24000, H.busHorn),
  'horn-lorry': mono(24000, H.lorryHorn),
  'horn-ferry': mono(16000, H.ferryHorn),
  'horn-ship': mono(12000, H.shipHorn),
  'bike-bell': mono(32000, H.bikeBell),
  'crossing-beep': mono(24000, H.crossingBeep),
  'bus-doors': mono(24000, H.busDoors),
  'air-brake': mono(32000, H.airBrake),
  'engine-petrol': mono(16000, M.ENGINES.petrol),
  'engine-diesel': mono(16000, M.ENGINES.diesel),
  'engine-bus': mono(16000, M.ENGINES.bus),
  'engine-lorry': mono(16000, M.ENGINES.lorry),
  'engine-motorbike': mono(16000, M.ENGINES.motorbike),
  'engine-boat': mono(16000, M.ENGINES.boat),
  'engine-scooter': mono(24000, M.scooter),
  'engine-bicycle': mono(24000, M.bicycle),
  'engine-hovercraft': mono(16000, M.hovercraft),
  tyres: mono(24000, (r) => M.tyres(r, false)),
  'tyres-wet': mono(24000, (r) => M.tyres(r, true)),
  wake: mono(16000, M.wake),
  rails: mono(16000, M.rails),
  ...takes('shingle', 4, 32000, (r, k) => N.beachWave(r, k + 1, 1)),
  ...takes('sand', 2, 24000, (r, k) => N.beachWave(r, k + 8, 0)),
  ...takes('slap', 5, 24000, (r, k) => N.wallSlap(r, k + 1)),
  'sea-bed': { rate: 16000, make: (r) => pair((c) => N.seaBed(r, c)) },
  'rain-light': { rate: 32000, make: (r) => pair((c) => N.rain(r, c, false)) },
  'rain-heavy': { rate: 32000, make: (r) => pair((c) => N.rain(r, c, true)) },
  ...takes('thunder', 3, 16000, N.thunder),
  ...takes('halyard', 5, 32000, (r, k) => N.halyard(r, k + 1)),
  ...takes('blackbird', 4, 24000, (r, k) => N.blackbird(r, k + 1)),
  ...takes('robin', 3, 32000, (r, k) => N.robin(r, k + 1)),
  'great-tit': mono(24000, N.greatTit),
  ...takes('sparrows', 2, 32000, (r, k) => N.sparrows(r, k + 1)),
  'wood-pigeon': mono(12000, N.woodPigeon),
  'dog-bark': mono(24000, N.dogBark),
  /** The hour bell of the Guildhall is an A of 440 Hz. The other bells are the same sound at another speed. */
  'bell-tower': mono(24000, (r) => T.bell(r, 1, 440, 6.5, 0.7)),
  'bell-church': mono(24000, (r) => T.bell(r, 2, 587, 3.6, 0.9)),
  fairground: mono(22050, T.fairground),
  postcard: mono(32000, T.postcard),
  'challenge-start': mono(24000, T.challengeStart),
  'challenge-win': mono(24000, T.challengeWin),
  'challenge-end': mono(24000, T.challengeEnd),
  ...takes('splat', 3, 24000, (r, k) => E.splat(r, k + 1)),
  gulp: mono(24000, E.gulp),
  ...takes('crunch', 2, 32000, (r, k) => E.crunch(r, k + 1)),
  ...takes('splash', 2, 24000, (r, k) => E.splash(r, k + 1)),
  ...takes('firework-lift', 3, 16000, (r, k) => F.lift(r, k + 1)),
  ...takes('firework-burst', 4, 24000, (r, k) => F.burst(r, k + 1, false)),
  ...takes('firework-boom', 2, 24000, (r, k) => F.burst(r, k + 1, true)),
  ...takes('firework-crackle', 2, 32000, (r, k) => F.crackle(r, k + 1)),
  shutter: mono(32000, E.shutter),
  'clock-swish': mono(24000, E.clockSwish),
  'city-hum': { rate: 8000, make: (r) => pair((c) => level(seamless(E.cityHum(r, c), r, 3), -22)) },
};

/** Renders one sound: one array for each channel. */
export function render(name: string): { rate: number; channels: Samples[] } {
  const recipe = RECIPES[name];
  if (!recipe) throw new Error(`no recipe for "${name}"`);
  const made = recipe.make(recipe.rate);
  return { rate: recipe.rate, channels: Array.isArray(made) ? made : [made] };
}
