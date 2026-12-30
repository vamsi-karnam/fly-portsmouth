/**
 * The Westminster quarters, in semitones above the hour bell. The Guildhall clock plays them. (The crowd at
 * Fratton Park sings the same tune as the Pompey Chimes, but not in this game.) The tune is from 1793 and in the public domain.
 */
const [C, B, A, E] = [16, 14, 12, 7] as const;
const CHANGES = [[C, B, A, E], [A, C, B, E], [A, B, C, A], [C, A, B, E], [E, B, C, A]] as const;
const QUARTERS = [[1, 2, 3, 4], [0], [1, 2], [3, 4, 0]] as const;

/** Bells of one quarter: 0 = the full hour. Times in seconds, pitch in semitones above the hour bell. */
export function chime(quarter: number, hour: number): { at: number; semitones: number }[] {
  const out: { at: number; semitones: number }[] = [];
  let t = 0;
  for (const change of QUARTERS[quarter]!) {
    for (const semitones of CHANGES[change]!) {
      out.push({ at: t, semitones });
      t += 1.05;
    }
    t += 1.05;
  }
  if (quarter === 0) {
    t += 2;
    for (let i = 0; i < (hour % 12 || 12); i++, t += 3) out.push({ at: t, semitones: 0 });
  }
  return out;
}
