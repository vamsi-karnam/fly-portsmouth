/**
 * Places with a short true story on Hayling Island: the six boards of the Second World War trail and four stops of the
 * Hayling Billy Trail. Plain data, so that a panel can use it without the models. The words are our own, not those of the boards.
 *
 * Yaw is the direction that the front looks to, degrees clockwise from north. The map of the trail shows all six places, but only
 * board 2 has published coordinates. The others stand on free paving at the right place: the exact spot is modelled.
 */
export interface Board {
  id: string;
  name: string;
  x: number; z: number; yaw: number;
  text: string;
}

export interface Stop {
  id: string;
  name: string;
  x: number; z: number;
  text: string;
}

export const BOARDS: readonly Board[] = [
  {
    // Four caissons, 600 men, 6,000 tons each: trail panel 1, https://www.discoverhayling.co.uk/heritage-trail
    id: 'ferry', name: 'The floating harbour', x: 5822, z: 56, yaw: 90,
    text: 'In 1944 about 600 men built four giant concrete boxes on the beach here. They were parts of a harbour that could be towed to France. One broke, and you can see it in the water to the north.',
  },
  {
    // Six gunners, more than thirty injured: trail panel 2 and https://www.warmemorialsonline.org.uk/memorial/150699
    id: 'sinah', name: 'The guns on Sinah Common', x: 6893, z: 601, yaw: 20,
    text: 'Soldiers here fired at bombers to protect Portsmouth and Hayling. In the night of 17 April 1941 bombs fell on the guns. Six gunners died and about thirty were hurt. A plaque remembers them.',
  },
  {
    // Trail panel 3 and https://www.discoverhayling.co.uk/single-post/2012/09/27/dedication-of-copp-memorial
    id: 'inn', name: 'The secret beach scouts', x: 7532, z: 1146.5, yaw: 0,
    text: 'In 1943 small teams of sailors and soldiers trained on Hayling for secret work. They went to enemy beaches at night and measured the sand and the depth of the water, so that landing craft could arrive safely.',
  },
  {
    // Terriers and the weak viaduct: https://sremg.org.uk/location/hayling.shtml . Goods shed about 1901: trail panel 4
    id: 'station', name: 'The island railway in the war', x: 7937, z: 228, yaw: 270,
    text: 'Trains linked the island with the mainland all through the war. Only small, light engines could cross the old timber bridge. This goods shed from about 1901 is the last station building, and now it is a theatre.',
  },
  {
    // Inscription and numbers: https://www.openstreetmap.org/node/2767116840 and trail panel 5
    id: 'copp', name: 'The COPP Memorial', x: 9151.5, z: 1288.6, yaw: 10,
    text: 'This stone remembers the Combined Operations Pilotage Parties. Fewer than 200 people served in these teams, and 15 of them were killed. Countess Mountbatten unveiled it on 27 September 2012.',
  },
  {
    // 4 May 1944, Gold Beach: https://havantheritage.org.uk/publications/hay4-d-day-rehearsal-on-hayling-beach-2/
    id: 'eastoke', name: 'The practice landing', x: 9860, z: 1525, yaw: 15,
    text: 'On 4 May 1944 soldiers and landing craft practised here for D-Day. The exercise was called Fabius 2. A month later many of them landed on Gold Beach in France.',
  },
];

export const STOPS: readonly Stop[] = [
  {
    // OpenStreetMap node 4346979007, https://www.ianclarkrestoration.com/166/Puffing-Billy-Line/ , last trains: https://en.wikipedia.org/wiki/Hayling_Island_branch_line
    id: 'signal', name: 'The old signal', x: 8782.8, z: -4038.2,
    text: 'Trains came over the water here from 1867 to 1963. This signal told the driver when the line was clear. At low tide you can still see the feet of the old bridge.',
  },
  {
    // Grid reference SU 717 029: https://www.havant.gov.uk/hayling-billy-trail
    id: 'halt', name: 'North Hayling halt', x: 8724.4, z: -2900,
    text: 'A tiny station stood here among the fields. Now walkers, bicycles and horses use the line, and nobody asks for a ticket.',
  },
  {
    // Small engines and the name: https://sremg.org.uk/location/hayling.shtml
    id: 'shore', name: 'Along the harbour shore', x: 8337, z: -1300,
    text: 'The line ran beside Langstone Harbour. People called the little steam train the Hayling Billy. It was small because the timber bridge could not carry a heavy engine.',
  },
  {
    // Public opening 27 July 1996: https://www.hiads.org.uk/about-us/our-history
    id: 'last-station', name: 'The last station', x: 7934.6, z: 211,
    text: 'The line ended here. The passenger station is gone, but the goods shed is still standing. Since 1996 it has been a theatre, so there is a show at the end of the line.',
  },
];

/**
 * The war memorial in St Mary's Road. In the map it is a point, https://www.openstreetmap.org/ , "Hayling Island War Memorial".
 * The stone stands 3.6 m in front of it, because the game has the garden wall of the house there. The Remembrance parade comes here.
 */
export const WAR_MEMORIAL = { x: 9202.3, z: 161.3 } as const;

/** One entry by its name. A wrong name is an error in the code. */
export function place<T extends { id: string }>(list: readonly T[], id: string): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new Error(`No place with the id ${id}`);
  return found;
}
