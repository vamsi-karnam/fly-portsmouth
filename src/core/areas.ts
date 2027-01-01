/**
 * The areas of the game. Portsmouth is there from the start. Hayling Island is an add-on with files of its own in
 * city/hayling, and it comes when the gull flies towards it, so the first visit stays small.
 *
 * Both lie in one frame of metres, and each square of 500 m belongs to one of them. Before Hayling Island is there, the
 * files of Portsmouth show its western edge. Then Portsmouth hands these squares over.
 */
import { again } from './again';
import { CHUNK_SIZE, CityStore } from './city';

/** West end of Hayling's squares: in the harbour mouth and further south, and north of the line where the council boundary goes further east. */
const WEST = 5500, NORTH_WEST = 6000, LINE = -3000;

/** Does this place lie in a square of Hayling Island? The Eastney tip lies in them too. */
export const inHayling = (x: number, z: number): boolean => x >= WEST && (x >= NORTH_WEST || z >= LINE);

export const chunkInHayling = (cx: number, cz: number): boolean => inHayling(cx * CHUNK_SIZE, cz * CHUNK_SIZE);

/**
 * Cars, people and boats follow the water and not the squares: the middle of the harbour mouth divides them. Everybody at
 * Eastney belongs to Portsmouth, and everybody at the ferry on the other side to Hayling Island.
 */
export const livesInHayling = (x: number, z: number): boolean => x > 5735 && (x >= NORTH_WEST || z >= LINE);

/** Metres from a place to the squares of Hayling Island, 0 inside. */
export function toHayling(x: number, z: number): number {
  if (inHayling(x, z)) return 0;
  return Math.min(Math.max(0, NORTH_WEST - x), Math.hypot(Math.max(0, WEST - x), Math.max(0, LINE - z)));
}

export class Areas {
  /** The data of Hayling Island, when it is there. */
  hayling: CityStore | null = null;
  /** The island has its place in the world. */
  open = false;
  private loading: Promise<CityStore> | null = null;
  private waking: Promise<void> | null = null;
  private readonly waiting: ((city: CityStore) => void)[] = [];
  private tell: () => void = () => {};
  /** Done when the world shows the island. */
  readonly shown = new Promise<void>((done) => (this.tell = done));
  /** The world gives the island its place. Set by the world. */
  build: (city: CityStore) => Promise<void> = async () => {};

  /** "ready" gets the data before everybody else. */
  constructor(private readonly ready: (city: CityStore) => void = () => {}) {}

  /** Only the data, which is enough for the map. A second call waits with the first. After a lost connection the next call tries again. */
  load(): Promise<CityStore> {
    return (this.loading ??= again(async () => {
      const city = new CityStore('hayling/');
      await city.loadBase();
      return city;
    }).then((city) => {
      this.ready(city);
      this.hayling = city;
      for (const tell of this.waiting.splice(0)) tell(city);
      return city;
    }).catch((error: unknown) => {
      this.loading = null;
      throw error;
    }));
  }

  /** Loads Hayling Island and waits until the world shows it. */
  wake(): Promise<void> {
    return (this.waking ??= this.load().then((city) => this.build(city)).catch((error: unknown) => {
      this.waking = null;
      throw error;
    }));
  }

  /** Calls back when the data is there, at once when it is there already. */
  whenHere(tell: (city: CityStore) => void): void {
    if (this.hayling) tell(this.hayling);
    else this.waiting.push(tell);
  }

  /** The world calls this when it shows the island. */
  opened(): void {
    this.open = true;
    this.tell();
  }
}
