/** What a player may know about a place before they find it. No browser needed. */
import { inHayling } from '../core/areas';
import type { LandmarkInfo, LandmarkKind } from '../landmarks/catalogue';
import { areaAt } from './areas';

const KIND_WORDS: Record<LandmarkKind, string> = {
  tower: 'Something very tall', ship: 'A famous ship', museum: 'A museum', history: 'Old walls with a story', church: 'A church', stage: 'A stage', sport: 'A football ground',
  travel: 'A place where journeys start', seaside: 'A day by the sea', fort: 'A fort', shopping: 'Shops and cafes', civic: 'A grand city building', statue: 'Somebody made of bronze',
};

/** The short clue: "A famous ship". The map uses it for the arrow to a place that the player has not found. */
export const kindWords = (l: LandmarkInfo): string => KIND_WORDS[l.kind];

type Spot = Pick<LandmarkInfo, 'x' | 'z'>;

const WITH_THE = /Dockyard|Base|Centre|International Port/;

/**
 * The district of a landmark, or the sea for the forts. The album puts the places that are still to find together by it.
 * Hayling Island is one district: a heading for each of its four places would only make the list longer.
 */
export const districtOf = (l: Spot): string => (l.z > 2300 ? 'The Solent' : inHayling(l.x, l.z) ? 'Hayling Island' : areaAt(l.x, l.z, false));

/** The second half of the clue: "near the Historic Dockyard". The island is large, so its clues name the village as well. */
export const nearWords = (l: Spot): string => {
  if (inHayling(l.x, l.z)) return `near ${areaAt(l.x, l.z, false)}, Hayling Island`;
  const area = districtOf(l);
  return l.z > 2300 ? 'far out in the Solent' : `near ${WITH_THE.test(area) ? 'the ' : ''}${area}`;
};

/** What the album tells about a place that the player has not found: the kind and the district, from the catalogue alone. */
export const clue = (l: LandmarkInfo): string => `${KIND_WORDS[l.kind]} ${nearWords(l)}`;
