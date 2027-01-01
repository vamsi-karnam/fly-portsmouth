/**
 * Published departures of the ferries, and the plan which boat makes which trip.
 *
 * Times are local times as HHMM. 2415 is a quarter past midnight and belongs to the evening before. A run of departures
 * is [first, last, every ... minutes], a single number is one departure.
 */
export type Times = readonly (number | readonly [first: number, last: number, every: number])[];
type Week = readonly [mon: number, tue: number, wed: number, thu: number, fri: number, sat: number, sun: number];
/** Departures of one service. */
export interface Table {
  /**
   * Different days: departures from our side ("out") and from the other side ("back"). The "empty" trips are ours: they
   * bring a boat to the side where the timetable needs it.
   */
  days: readonly { out: Times; back: Times; empty?: { out: Times; back: Times } }[];
  /** The kind of day from Monday to Sunday. */
  week: Week;
  /** Other weeks between two dates (month * 100 + day, both included). A later one wins. */
  seasons?: readonly { from: number; to: number; week: Week }[];
  /** The kind of day on a public holiday. */
  holiday?: number;
  /** Dates without any boat. */
  closed?: readonly number[];
}

export const DAY = 86400, WEEK = DAY * 7;
/** The day of the boats starts at three o'clock in the night, when almost nothing moves. */
export const DAWN = 3 * 3600;

const seconds = (hhmm: number): number => Math.floor(hhmm / 100) * 3600 + (hhmm % 100) * 60;
export function list(times: Times): number[] {
  const out: number[] = [];
  for (const t of times) {
    if (typeof t === 'number') out.push(seconds(t));
    else for (let s = seconds(t[0]); s <= seconds(t[1]) + 1; s += t[2] * 60) out.push(s);
  }
  return out;
}

export interface Departure {
  /** Seconds after Monday 0:00. */
  at: number;
  /** Side that the boat leaves: 0 = ours, 1 = the other one. */
  side: 0 | 1;
  empty?: boolean;
}
/** Which week of the table is used on a date: 0 = the normal one, 1 = the first season, the number after the last season on a holiday, or -1 without any boats. */
export function season(table: Table, date: number, evenClosed = false, holiday = false): number {
  if (!evenClosed && table.closed?.includes(date)) return -1;
  if (holiday && table.holiday !== undefined) return (table.seasons?.length ?? 0) + 1;
  let found = 0;
  table.seasons?.forEach(({ from, to }, i) => {
    if (from <= to ? date >= from && date <= to : date >= from || date <= to) found = i + 1;
  });
  return found;
}

export function week(table: Table, which = 0): Departure[] {
  const out: Departure[] = [];
  const kinds = which ? table.seasons?.[which - 1]?.week : table.week;
  for (let d = 0; d < 7; d++) {
    const day = table.days[kinds ? kinds[d]! : table.holiday!]!;
    for (const s of list(day.out)) out.push({ at: (d * DAY + s) % WEEK, side: 0 });
    for (const s of list(day.back)) out.push({ at: (d * DAY + s) % WEEK, side: 1 });
    for (const s of list(day.empty?.out ?? [])) out.push({ at: (d * DAY + s) % WEEK, side: 0, empty: true });
    for (const s of list(day.empty?.back ?? [])) out.push({ at: (d * DAY + s) % WEEK, side: 1, empty: true });
  }
  return out.sort((a, b) => a.at - b.at || a.side - b.side);
}

/** One trip in the weekly plan. */
export interface Run {
  boat: number;
  side: 0 | 1;
  /** Berths at the start and at the end. */
  from: number;
  to: number;
  at: number;
  /** Goes without passengers to the side where a boat is missing. */
  empty: boolean;
}
export interface Rota {
  runs: Run[];
  missed: number;
  late: number;
  /** After a week the boats can have changed their places: boat i of the new week is boat swap[i] of the week before. */
  swap: number[];
  /** Side and berth of each boat at the start of the week: a boat that is not needed stays there. */
  idle: (readonly [side: 0 | 1, berth: number])[];
}
/** Number of the boat in a week, counted from any fixed Monday. */
export function boatIn(rota: Rota, boat: number, weeks: number): number {
  // Two or three boats have the same places again after six weeks at the latest.
  for (let i = ((weeks % 6) + 6) % 6; i > 0; i--) boat = rota.swap[boat]!;
  return boat;
}

/** A departure waits this long for a late boat, seconds. */
const PATIENCE = 540;

/**
 * Gives each departure a boat. "cross" = seconds under way in each direction, "turn" = shortest stop, "berths" = places
 * on each side. "missed" = departures without a boat, "late" = minutes that boats wait for a berth.
 */
export function rotate(departures: readonly Departure[], boats: number, cross: readonly [number, number], turn: number, berths: readonly [number, number]): Rota {
  const steps = rotating(departures, boats, cross, turn, berths);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** The same with a stop after each week of the plan, for the game. */
export function* rotating(departures: readonly Departure[], boats: number, cross: readonly [number, number], turn: number, berths: readonly [number, number]): Generator<void, Rota> {
  interface Ship { side: 0 | 1; berth: number; ready: number; run: Run | null }
  const quay = [new Array<number>(berths[0]).fill(-1), new Array<number>(berths[1]).fill(-1)];
  const fleet: Ship[] = Array.from({ length: boats }, (_, i) => {
    const side = quay[1]!.includes(-1) ? 1 : 0, berth = quay[side]!.indexOf(-1);
    quay[side]![berth] = i;
    return { side, berth, ready: -DAY, run: null };
  });
  // Where there is little room, the boat that came first goes first. On the other side a boat that is not needed can stay.
  const last = [berths[0] > berths[1], berths[1] >= berths[0]];
  const runs: Run[] = [];
  let missed = 0, late = 0;
  /** Everybody who arrives before "t" gets a berth. */
  const land = (t: number): void => {
    for (;;) {
      let next = -1;
      for (let i = 0; i < boats; i++) if (fleet[i]!.run && fleet[i]!.ready <= t && (next < 0 || fleet[i]!.ready < fleet[next]!.ready)) next = i;
      if (next < 0) return;
      const s = fleet[next]!, run = s.run!, berth = quay[s.side]!.indexOf(-1);
      if (berth < 0) {
        // The berth is taken: leave a little later.
        late++;
        run.at += 60;
        s.ready += 60;
        continue;
      }
      quay[s.side]![berth] = next;
      s.berth = run.to = berth;
      s.run = null;
    }
  };
  const go = (i: number, at: number, empty: boolean): void => {
    const s = fleet[i]!, side = s.side;
    quay[side]![s.berth] = -1;
    s.run = { boat: i, side, from: s.berth, to: 0, at, empty };
    runs.push(s.run);
    s.side = side ? 0 : 1;
    s.ready = at + cross[side];
  };
  // Week after week, until one starts and ends in the same way: with every place taken, but perhaps by another boat. Some
  // plans change between two berths for ever: then the right side is enough.
  let places: string[] = [], idle: Rota['idle'] = [], swap: number[] = [], w = 0;
  for (; ; w++) {
    if (w) yield;
    land(w * WEEK);
    const now = fleet.map((s) => (s.run ? `${s.side} ${s.run.at - w * WEEK}` : `${s.side} at ${s.berth}`));
    const key = (place: string) => (w > 6 ? place.replace(/ at .*/, '') : place), left = now.map(key);
    swap = places.map((place) => {
      const i = left.indexOf(key(place));
      if (i >= 0) left[i] = '';
      return i;
    });
    if (w > 1 && (!swap.includes(-1) || w > 9)) break;
    places = now;
    idle = fleet.map((s) => [s.side, s.berth] as const);
    if (w) missed = late = 0;
    for (const d of departures) {
      const t = d.at + w * WEEK;
      land(t);
      let best = -1, soon = -1;
      for (let i = 0; i < boats; i++) {
        const s = fleet[i]!;
        if (s.side !== d.side) continue;
        if (!s.run && s.ready + turn <= t) {
          if (best < 0 || (s.ready > fleet[best]!.ready) === last[d.side]) best = i;
        } else if (s.ready + turn <= t + PATIENCE && (soon < 0 || s.ready < fleet[soon]!.ready)) soon = i;
      }
      if (best >= 0) go(best, t, !!d.empty);
      else if (soon >= 0) {
        const at = fleet[soon]!.ready + turn;
        land(at);
        if (fleet[soon]!.run) { missed++; continue; }
        late++;
        go(soon, at, false);
      } else {
        // Fetch a boat from the other side in time.
        const other = d.side ? 0 : 1;
        for (let i = 0; i < boats; i++) {
          const s = fleet[i]!;
          if (s.side === other && !s.run && (best < 0 || s.ready > fleet[best]!.ready)) best = i;
        }
        const s = fleet[best];
        const at = s ? Math.max(s.ready + turn, t - cross[other] - turn - 120) : Infinity;
        if (!s || at + cross[other] + turn > t + PATIENCE) { missed++; continue; }
        go(best, at, true);
        land(s.ready);
        if (s.run) { missed++; continue; }
        go(best, Math.max(t, s.ready + turn), false);
      }
    }
  }
  const from = (w - 1) * WEEK;
  return { idle, swap: swap.includes(-1) ? swap.map((_, i) => i) : swap, runs: runs.filter((r) => r.at >= from && r.at < from + WEEK).map((r) => ({ ...r, at: r.at - from })), missed, late };
}

// ---------------------------------------------------------------- the published times

/**
 * Published timetables, winter 2026/27, with the busier weeks of the summer. They are facts from the pages of the
 * operators, read on 30 December 2026; the names of the companies do not appear in the game.
 *
 * Harbour ferry: gosportferry.co.uk/ferry-service/timetables. Hovercraft: timetables.nationalexpress.com, route H1.
 * Catamaran and car ferry: wightlink.co.uk/plan-your-journey/timetables. Hayling: haylingferry.net (winter sheet, and the
 * notice for Christmas 2026, which stays in use for later years until there is a new one).
 * Large ferries: a typical week in January from directferries.com and the board of portsmouth-port.co.uk.
 */
export const HARBOUR_FERRY: Table = {
  days: [{ out: [[537, 2222, 15], 2240, [2252, 2322, 15], 2340, 2400], back: [[530, 2330, 15], 2350] }],
  week: [0, 0, 0, 0, 0, 0, 0],
  closed: [1225],
};
export const HOVERCRAFT: Table = {
  days: [
    { out: [650, [730, 830, 30], [930, 1430, 60], [1520, 1630, 35], [1700, 1845, 35]], back: [630, [715, 815, 30], [915, 1415, 60], [1505, 1615, 35], [1645, 1830, 35]] },
    { out: [800, [830, 1730, 60], 1845], back: [745, [815, 1715, 60], 1830] },
    { out: [[830, 1730, 60], 1845], back: [[815, 1715, 60], 1830] },
    { out: [650, [730, 1730, 60], 1845], back: [630, [715, 1715, 60], 1830] },
  ],
  week: [0, 0, 0, 0, 0, 1, 2],
  seasons: [{ from: 1226, to: 1231, week: [3, 3, 3, 3, 3, 1, 2] }],
  closed: [1225, 101],
};
export const CATAMARAN: Table = {
  days: [
    { out: [[510, 710, 60], [815, 1015, 60], 1135, [1315, 1815, 60], [1920, 2120, 60], 2245], back: [535, [645, 1045, 60], 1205, [1345, 1845, 60], 1947, 2052, 2155, 2310] },
    { out: [[715, 1015, 60], 1135, [1315, 1815, 60], [1920, 2120, 60], 2245], back: [[745, 1045, 60], 1205, [1345, 1845, 60], 1947, 2052, 2155, 2310] },
    { out: [[715, 915, 60], [945, 1045, 30], 1145, [1215, 1515, 60], [1545, 1815, 30], [1920, 2120, 60], 2245], back: [[745, 945, 60], [1015, 1115, 30], 1215, [1245, 1545, 60], [1615, 1845, 30], 1947, 2052, 2155, 2310] },
    { out: [[515, 1815, 60], 1920, 2020, 2145, 2245], back: [540, [645, 1845, 60], 1947, 2052, 2215, 2310] },
    { out: [[715, 1815, 60], 1920, 2020, 2145, 2245], back: [[745, 1845, 60], 1947, 2052, 2215, 2310] },
  ],
  week: [0, 0, 0, 0, 0, 1, 1],
  seasons: [{ from: 724, to: 829, week: [0, 0, 0, 0, 0, 2, 2] }, { from: 1221, to: 103, week: [3, 3, 3, 3, 3, 4, 4] }],
  closed: [1225],
};
export const CAR_FERRY: Table = {
  days: [
    { out: [300, 500, 600, 720, 820, 940, 1040, 1200, 1300, 1420, 1520, 1640, 1740, 1900, 2000, 2200, 2359], back: [100, 400, 610, 710, 830, 930, 1050, 1150, 1310, 1410, 1530, 1630, 1750, 1850, 2005, 2110, 2300] },
    { out: [300, 500, 720, 820, 940, 1040, 1200, 1300, 1420, 1520, 1640, 1740, 1900, 2000, 2200, 2359], back: [100, 400, 610, 830, 930, 1050, 1150, 1310, 1410, 1530, 1630, 1750, 1850, 2005, 2110, 2300] },
    { out: [300, 500, [600, 720, 40], [820, 940, 40], [1040, 1200, 40], [1300, 1420, 40], [1520, 1640, 40], [1740, 1900, 40], 2000, 2040, 2200, 2359], back: [100, 400, 610, [710, 830, 40], [930, 1050, 40], [1150, 1310, 40], [1410, 1530, 40], [1630, 1750, 40], 1850, 1930, 2005, 2110, 2150, 2300], empty: { out: [2300], back: [500] } },
    { out: [300, 500, 600, [720, 2020, 60], 2215, 2359], back: [100, 400, 600, 700, [820, 2120, 60], 2305] },
  ],
  week: [0, 0, 0, 0, 0, 0, 1],
  seasons: [{ from: 322, to: 926, week: [2, 0, 0, 0, 2, 0, 1] }, { from: 1229, to: 103, week: [3, 3, 3, 3, 3, 3, 3] }],
  closed: [1225],
};
export const HAYLING: Table = {
  days: [
    { out: [755, 825, 900, [955, 1425, 45], 1515, [1600, 1800, 60]], back: [740, 805, 845, [935, 1450, 45], [1540, 1740, 60]] },
    { out: [900, [955, 1510, 45], 1600, 1640, 1740, 1800], back: [845, [935, 1450, 45], 1540, 1620, 1710, 1750] },
    // Christmas Eve: the last boats leave the island at 16:40 and Eastney at 17:00.
    { out: [755, 825, 900, [955, 1425, 45], 1515, [1600, 1700, 60]], back: [740, 805, 845, [935, 1450, 45], [1540, 1640, 60]] },
  ],
  week: [0, 0, 0, 0, 0, 0, 1],
  seasons: [{ from: 1224, to: 1224, week: [2, 2, 2, 2, 2, 2, 2] }],
  holiday: 1,
  closed: [1225, 1226, 1227, 1228, 1229, 1230, 1231, 101, 102, 103],
};
/** Large ferries: "back" is the arrival at our berth. We have one berth, so some ships of a busy day are left out. */
export const SHIPS: Table = {
  days: [
    { out: [745, 1500, 2015, 2300], back: [615, 1330, 1820, 2130] },
    { out: [745, 1500, 1915, 2300], back: [615, 1330, 1630, 2130] },
    { out: [800, 1500, 2030, 2300], back: [615, 1330, 1745, 2130] },
    { out: [1500, 2030, 2300], back: [645, 1745, 2130] },
  ],
  week: [0, 1, 2, 2, 3, 2, 2],
  closed: [1225],
};
