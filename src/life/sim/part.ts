/** What the traffic and the people of one area must know about the area. Portsmouth and Hayling Island each have their own streets. */
import { ROUTES, type Route } from './routes';

export interface Part {
  /** The numbers of its vehicles, people and food start after this one, so nobody has the number of somebody in another area. */
  readonly first: number;
  /** Does this area look after a place now? Nothing new appears outside of it. */
  owns(x: number, z: number): boolean;
  /** Places of the next area: a main road that ends there goes on in its streets. */
  beyond?(x: number, z: number): boolean;
  readonly routes: readonly Route[];
  /**
   * The paths and the coast road at a wide beach. In Southsea the map has a mark for them. Here people come by car and lie down, so the
   * towels do not depend on the walkers near them.
   */
  seaside?(x: number, z: number): boolean;
}

/** A city without a neighbour. */
export const ALONE: Part = { first: 0, owns: () => true, routes: ROUTES };

/** The harbour mouth is the line between the areas: on the island the sea front lies further north. */
const ISLAND = 5735;
/** On the beach or its promenade: sun hats, ice cream, chips. */
export const onShore = (x: number, z: number): boolean => z > (x > ISLAND ? 1080 : 1450);
/**
 * From 1 May to 30 September no dog may be on the main beach of the island, from the fair to the pub at its west end: order of Havant Borough
 * Council, with a map. It ends on 30 April 2027 and the next one is not out yet, so the game goes on with the same dates.
 */
export const dogsAllowed = (x: number, z: number, month: number): boolean => month < 4 || month > 8 || x < 7530 || x > 8210 || z < 1112;
/** On the grass behind the beach, where people sit on a towel. In other parks they do not. */
export const onCommon = (x: number, z: number): boolean => z > (x > ISLAND ? 1080 : 1150);
