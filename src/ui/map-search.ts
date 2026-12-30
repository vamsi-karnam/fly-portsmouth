/** The search of the map: what fits, and what comes first. No browser needed. */

/** Search without regard to case, accents and the form of the apostrophe. */
export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').toLowerCase();

/** 0 = the whole name, 1 = its beginning, 2 = the beginning of words in it, 3 = anywhere in it. Null = does not fit. */
export function matchRank(query: string, name: string): number | null {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const p = plain(name);
  if (!words.every((w) => p.includes(w))) return null;
  const whole = words.join(' ');
  if (p === whole || p === `the ${whole}`) return 0;
  if (p.startsWith(whole) || p.startsWith(`the ${whole}`)) return 1;
  const parts = p.split(/[^a-z0-9]+/);
  return words.every((w) => parts.some((part) => part.startsWith(w))) ? 2 : 3;
}

interface Found {
  name: string;
  x: number;
  z: number;
}

/** The best match first. Of equally good ones the nearest first. */
export function bestFirst<T extends Found>(query: string, list: readonly T[], x: number, z: number): T[] {
  return list
    .map((item) => ({ item, rank: matchRank(query, item.name), away: Math.hypot(item.x - x, item.z - z) }))
    .filter((r) => r.rank !== null)
    .sort((a, b) => a.rank! - b.rank! || a.away - b.away)
    .map((r) => r.item);
}
