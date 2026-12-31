/** Points for mischief. Actions in quick succession multiply each other. No screen code here. */
export const COMBO_SECONDS = 9;
export const COMBO_MAX = 8;

export class Score {
  total = 0;
  /** Number of actions in the current run; the multiplier is this number, up to COMBO_MAX. */
  combo = 0;
  /** Seconds until the run ends. */
  left = 0;

  /** Returns the points that were really added. */
  add(points: number): number {
    this.combo++;
    this.left = COMBO_SECONDS;
    const gain = Math.round(points) * this.multiplier;
    this.total += gain;
    return gain;
  }

  get multiplier(): number {
    return Math.min(COMBO_MAX, Math.max(1, this.combo));
  }

  tick(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0) {
      this.left = 0;
      this.combo = 0;
    }
  }
}

export type Deed = 'food' | 'fish' | 'miss' | 'person' | 'vehicle' | 'statue' | 'ground' | 'startled' | 'ride' | 'postcard' | 'poster' | 'bronze' | 'silver' | 'gold';

export const POINTS: Record<Deed, number> = {
  food: 50, fish: 40, miss: 0, person: 60, vehicle: 25, statue: 35, ground: 2, startled: 10, ride: 4, postcard: 100, poster: 100,
  bronze: 100, silver: 200, gold: 300,
};

const WORDS: Record<Deed, readonly string[]> = {
  food: ['Daylight robbery', 'Takeaway, taken away', 'Yours? Not any more', 'Service was quick', 'A gull has to eat'],
  fish: ['Catch of the day', 'Fresh from the Solent', 'Sushi, no waiting', 'Fish supper, no chips'],
  miss: ['Beak full of air', 'So close', 'They saw you coming'],
  person: ['Direct hit', 'It is meant to be lucky', 'New hat ruined', 'Bullseye'],
  vehicle: ['Just been washed, too', 'Free paint job', 'Windscreen wipers on'],
  statue: ['Everyone is a critic', 'History, freshly decorated', 'He has seen worse'],
  ground: ['Splat'],
  startled: ['Good morning, everyone', 'Personal space? Never heard of it', 'That woke them up'],
  ride: ['Fare dodger', 'No ticket, no problem', 'Window seat'],
  postcard: ['One for the album'],
  poster: ['Have you seen this gull? You have', 'Wanted, and proud of it', 'Pompey Billy was here'],
  bronze: ['Bronze medal'],
  silver: ['Silver medal'],
  gold: ['Gold medal'],
};

/** A line for a deed. `turn` picks it, so the same line does not come twice in a row. */
export function wordsFor(deed: Deed, turn: number): string {
  const list = WORDS[deed];
  return list[turn % list.length]!;
}
