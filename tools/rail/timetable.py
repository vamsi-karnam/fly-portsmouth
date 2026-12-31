"""Third step of the railway data: the trains of a weekday, a Saturday and a Sunday, for src/rail.

    python tools/rail/timetable.py trains.json notices plan.json profile.json

trains.json: from read_timetable.py, the calls of every train in the published table "Fareham and Havant to Portsmouth,
13 December 2026 until 15 May 2027". notices: folder with the text (pdftotext -table) of the carriage working notices, for length, unit and platform of
the trains of one operator. plan.json and profile.json: from track.py and heights.mjs. Writes src/rail/tables/trains.ts.

Exact: which trains run, where they call and at what minute. From the notices of autumn 2026, matched by the minute: length and
unit class of most trains. Worked out here: platforms where the notices do not fit, the seconds, the empty trains that
bring stock to the terminal platforms or take it away.
"""

import functools
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

print = functools.partial(print, flush=True)
TRAINS, NOTICES, PLAN, PROFILE = (Path(p) for p in sys.argv[1:5])
ACCELERATE, BRAKE = 0.6, 0.65
K = 1 / (2 * ACCELERATE) + 1 / (2 * BRAKE)
CAR = {"444": 23, "450": 20, "377": 20, "165": 23}
KIND = {"444": 0, "450": 1, "377": 2, "165": 3}

plan = json.loads(PLAN.read_text())
profile = json.loads(PROFILE.read_text())
STATIONS = {"PMH": (-94, -62), "PMS": (1180, -244), "FTN": (2412, -72), "HLS": (3368, -3560), "CSA": (2822, -5107), "PTC": (-1307, -5847)}
END = {"HAV": plan["havant"], "FRM": plan["fareham"]}
# Usual speed between two stations, m/s. From the line speeds in the map, with some reserve.
USUAL = {"PMH-PMS": 8.5, "PMS-FTN": 14, "FTN-HLS": 27, "HLS-CSA": 15, "FTN-CSA": 21, "CSA-PTC": 27, "PTC-FRM": 27, "CSA-FRM": 29, "FTN-FRM": 29, "FTN-HAV": 29, "HLS-HAV": 26, "CSA-HAV": 24}


class Route:
    def __init__(self, name):
        line = []
        for i in plan["routes"][name]:
            part = profile[i] if i >= 0 else profile[~i][::-1]
            line += part[1 if line else 0:]
        self.name, self.line = name, line
        self.s = [0.0]
        for a, b in zip(line, line[1:]):
            self.s.append(self.s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        self.length = self.s[-1]

        self.table = {}

    def at(self, s):
        """Point on the line, to the nearest metre."""
        k = round(s)
        if k not in self.table:
            self.table[k] = self.find(k)
        return self.table[k]

    def find(self, s):
        if s <= 0 or s >= self.length:
            return None
        lo, hi = 0, len(self.s) - 1
        while hi - lo > 1:
            m = (lo + hi) // 2
            lo, hi = (m, hi) if self.s[m] <= s else (lo, m)
        t = (s - self.s[lo]) / (self.s[hi] - self.s[lo])
        a, b = self.line[lo], self.line[hi]
        return tuple(a[k] + (b[k] - a[k]) * t for k in range(3))

    def place(self, station):
        """Distance to the middle of a station; stations beyond the map lie before the start or behind the end."""
        if station in END:
            x, z = END[station]
            first, last = self.line[0], self.line[-1]
            a, b = math.hypot(first[0] - x, first[1] - z), math.hypot(last[0] - x, last[1] - z)
            return -a if a < b else self.length + b
        return self.near(*STATIONS[station])

    @functools.cache
    def near(self, x, z):
        best = min(range(len(self.line)), key=lambda i: (self.line[i][0] - x) ** 2 + (self.line[i][1] - z) ** 2)
        return self.s[best]


ROUTES = {name: Route(name) for name in plan["routes"]}


def run_time(d, v):
    return d / v + K * v


def cruise(d, t):
    q = t * t - 4 * K * d
    return None if q < 0 else (t - math.sqrt(q)) / (2 * K)


def moved(d, t, now):
    """Distance after 'now' seconds of a run of d metres in t seconds."""
    v = cruise(d, t)
    if now <= 0:
        return 0
    if now >= t:
        return d
    ta, tb = v / ACCELERATE, v / BRAKE
    if now < ta:
        return ACCELERATE * now * now / 2
    if now > t - tb:
        return d - BRAKE * (t - now) ** 2 / 2
    return v * ta / 2 + v * (now - ta)


# ---------------------------------------------------------------- carriage working notices
def notice(day):
    """(station, 'd' or 'a', minute, cars, class, platform) of each line of the two pages of the city."""
    file = {"wk": "cwn-fsx", "sa": "cwn-so", "su": "cwn-su"}[day]
    pages = next(NOTICES.glob(f"{file}*.table.txt")).read_text(encoding="utf8", errors="replace").split("\f")
    out = []
    for page in pages:
        head = page[:700]
        if "PORTSMOUTH HBR" in head:
            station = "PMH"
        elif re.search(r"PORTSMOUTH S\.(?! D)", head):
            station = "PMS"
        else:
            continue
        depart = None
        for line in page.splitlines():
            formed = re.search(r"\(?\s*(\d+) (444|450)\b", line)
            m = re.match(r"\s*(\d[A-Z]\d\d)\s+(\d\d)[.+](\d\d)\s+(\w+)", line)
            if m:
                depart = (station, "d", int(m[2]) * 60 + int(m[3]), m[4][0])
            elif re.match(r"\s*Berth", line):
                depart = None
            if not formed:
                continue
            cars, unit = int(formed[1]), formed[2]
            if depart:
                out.append((*depart, cars, unit))
            m = re.search(r"(\d\d)[.+](\d\d)\s+(\d)\w?\s+(?:[A-Z]{3}\s+)?\d[A-Z]\d\d\s*$", line[formed.end():])
            if m:
                out.append((station, "a", int(m[1]) * 60 + int(m[2]), m[3], cars, unit))
    total = {}
    for station, kind, minute, platform, cars, unit in out:
        key = (station, kind, minute)
        old = total.get(key)
        total[key] = (old[0] + cars if old else cars, unit, platform)
    return total


def minutes(text):
    h, m = int(text[:2]), int(text[2:4])
    return (h + (24 if h < 3 else 0)) * 60 + m


# ---------------------------------------------------------------- trains
class Train:
    def __init__(self, day, op, calls, empty=False):
        self.day, self.op, self.empty = day, op, empty
        self.calls = calls  # [station, kind, minute]
        self.first, self.last = calls[0][0], calls[-1][0]
        self.cars, self.unit = {"SW": (8, "450"), "SN": (4, "377"), "GW": (3, "165")}[op]
        self.want = None
        self.before = self.after = 0
        self.platform = None
        self.hold = {}
        self.feeder = self.partner = None
        self.fed = False

    def family(self):
        ends = {"HAV": "E", "FRM": "W"}
        if self.first in ends and self.last in ends:
            return ("EW" if self.first == "HAV" else "WE"), None
        if self.last in ends:
            return ("H{}" if self.first == "PMH" else "L{}") + ends[self.last], self.first
        return ends[self.first] + ("H{}" if self.last == "PMH" else "L{}"), self.last

    def terminal(self):
        return self.family()[1]

    def route(self):
        return ROUTES[self.family()[0].format(self.platform)]

    def times(self):
        """Seconds of arrival and departure at each call."""
        n = len(self.calls)
        arrive, depart = [0] * n, [0] * n
        # A train from beyond the map may wait there: nobody sees it.
        depart[0] = self.calls[0][2] * 60 + self.hold.get('start', 0)
        arrive[0] = depart[0]
        legs = [f"{a[0]}-{b[0]}" for a, b in zip(self.calls, self.calls[1:])]
        route = self.route()
        d = [abs(route.place(b[0]) - route.place(a[0])) for a, b in zip(self.calls, self.calls[1:])]
        need = [run_time(x, USUAL.get(l) or USUAL["-".join(l.split("-")[::-1])]) for x, l in zip(d, legs)]
        for i in range(1, n):
            minute = self.calls[i][2] * 60
            if self.calls[i][1] == "a" or i == n - 1:
                arrive[i] = minute
                depart[i] = minute + 60
                if i + 1 < n and self.calls[i + 1][1] == "a":
                    depart[i] = min(max(self.calls[i + 1][2] * 60 - need[i], minute + 40), minute + 300)
                if i == n - 1:
                    depart[i] = minute
            else:
                depart[i] = minute
                arrive[i] = min(max(depart[i - 1] + need[i - 1], minute - 240), minute - 30)
            depart[i] += self.hold.get(i, 0) if i < n - 1 else 0
            arrive[i] += self.hold.get(-i, 0)
            if i == n - 1:
                depart[i] = arrive[i]
        self.speeds = []
        for i in range(n):
            arrive[i], depart[i] = round(arrive[i] / 10) * 10, round(depart[i] / 10) * 10
        for i in range(1, n):
            v = cruise(d[i - 1], arrive[i] - depart[i - 1])
            if v is None or v > 42:
                arrive[i] = depart[i - 1] + math.ceil(run_time(d[i - 1], 36) / 10) * 10
                depart[i] = max(depart[i], arrive[i] + 30) if i < n - 1 else arrive[i]
                v = cruise(d[i - 1], arrive[i] - depart[i - 1])
            self.speeds.append((v, legs[i - 1]))
        return arrive, depart

    def settle(self):
        self.arrive, self.depart = self.times()
        route = self.route()
        self.at = [route.place(c[0]) for c in self.calls]
        self.long = self.cars * CAR[self.unit]
        # Distance of the front of the train at each call.
        front = [a + self.long / 2 for a in self.at]
        if self.terminal() == self.first:
            front[0] = self.long + 4
        if self.terminal() == self.last:
            front[-1] = route.length - 4
        # At Cosham the train stops clear of the level crossing beside the platforms.
        for i, c in enumerate(self.calls):
            if c[0] == "CSA":
                x = route.near(2721, -5127)
                front[i] = min(front[i], x - 12) if x > self.at[i] else max(front[i], x + 10 + self.long)
        self.front = front

    def where(self, t):
        a, d = self.arrive, self.depart
        if t < d[0]:
            return self.front[0]
        for i in range(1, len(a)):
            if t < a[i]:
                return self.front[i - 1] + moved(self.front[i] - self.front[i - 1], a[i] - d[i - 1], t - d[i - 1])
            if t < d[i]:
                return self.front[i]
        return self.front[-1]


def name(t):
    return f"{t.op}{'*' if t.empty else ''} {t.route().name} {t.cars}x{t.unit} " + " ".join(f"{c[0]}{a // 3600:02}{a // 60 % 60:02}:{a % 60:02}/{(d - a)}" for c, a, d in zip(t.calls, t.arrive, t.depart))


class Track:
    """Which train stands or runs where, every 10 seconds, in cells of 4 m."""

    def __init__(self):
        self.cells, self.trains, self.last = {}, [], 0

    @staticmethod
    def points(t):
        route = t.route()
        end = t.arrive[-1]
        for now in range((t.depart[0] - t.before) // 10 * 10, end, 10):
            f = t.where(now)
            for k in range(0, t.long + 41, 4):
                p = route.at(f + 20 - k)
                if p:
                    yield now, p

    def clash(self, t):
        for now, p in self.points(t):
            for m, q in self.cells.get((now, int(p[0] // 4), int(p[1] // 4)), ()):
                if self.trains[m] is not None and math.hypot(p[0] - q[0], p[1] - q[1]) < 2.4:
                    self.last = m
                    return now, p
        return None

    def remove(self, t):
        n = self.trains.index(t)
        # The entries stay, but nobody looks at them any more.
        self.trains[n] = None

    def add(self, t):
        n = len(self.trains)
        self.trains.append(t)
        for now, p in self.points(t):
            for x in {int((p[0] - 2.4) // 4), int((p[0] + 2.4) // 4)}:
                for z in {int((p[1] - 2.4) // 4), int((p[1] + 2.4) // 4)}:
                    self.cells.setdefault((now, x, z), []).append((n, p))


# Two trains that the search below does not get past each other north of Hilsea: day, first station, minute, change.
BY_HAND = {("su", "FRM", 12 * 60 + 45): {2: 210}, ("su", "HAV", 12 * 60 + 54): {-1: -30}}


def holds(t):
    """Small changes in the seconds, the smallest first. Key i: leaves call i later; -i: arrives there later."""
    if not t.empty and (t.day, t.first, t.calls[0][2]) in BY_HAND:
        yield BY_HAND[t.day, t.first, t.calls[0][2]]
    yield {}
    n = len(t.calls)
    single = [{k: v} for v in (20, -20, 40, -40, 60, -60, 90, -90, 120, 180) for i in range(1, n) for k in ((i, -i) if i < n - 1 else (-i,)) if v > 0 or k > 0]
    if t.first in END:
        single += [{"start": v} for v in (20, 40, 60, 90, 120)]
    yield from single
    if t.first in END:
        yield from ({"start": v, -1: w} for v in (40, 60, 90, 120) for w in (30, 60, 90, 120))
        yield from ({"start": v, -1: w, -2: u} for v in (60, 90, 120) for w in (90, 120, 150) for u in (30, 60, 90))
    yield from ({**a, **b} for a in single[:20] for b in single[:20] if a.keys() != b.keys())


def fits(track, t, options):
    for hold in options:
        t.hold = hold
        t.settle()
        if t.feeder:
            t.before = t.depart[0] - t.feeder.arrive[-1]
        if any(b - a < 20 for a, b in zip(t.arrive[1:-1], t.depart[1:-1])) or any(v > 38 for v, _ in t.speeds):
            continue
        if track.clash(t) is None:
            track.add(t)
            report["held for some seconds"] += bool(hold)
            return True
    t.hold = {}
    t.settle()
    track.clash(t)
    return False


def place(track, t):
    if fits(track, t, holds(t)):
        return True
    # Then the train in the way waits, or this one uses the other low-level platform.
    for other in {track.last}:
        blocker = track.trains[other]
        for hold in list(holds(blocker))[1:100]:
            track.remove(blocker)
            old = blocker.hold
            if fits(track, blocker, [hold]):
                if fits(track, t, list(holds(t))[:25]):
                    return True
                track.remove(blocker)
            fits(track, blocker, [old])
    if t.terminal() == "PMS":
        both = [t] + ([t.partner] if t.partner else [])
        for u in both:
            u.platform = "3" if u.platform == "4" else "4"
        if fits(track, t, holds(t)):
            return True
    t.hold = {}
    t.settle()
    track.clash(t)
    track.add(t)
    return False


def turnrounds(trains, terminal, limit, any_length):
    """Stays at a terminal: [from, to, arriving train, leaving train]; an empty train fills the open side later."""
    ins = sorted((t for t in trains if t.last == terminal), key=lambda t: t.calls[-1][2])
    outs = sorted((t for t in trains if t.first == terminal), key=lambda t: t.calls[0][2])
    turns, used = [], set()
    for o in outs:
        best = None
        for i in ins:
            wait = o.calls[0][2] - i.calls[-1][2]
            if id(i) in used or i.op != o.op or not 4 <= wait <= (limit if o.op == "SW" else min(limit, 25)):
                continue
            if (i.cars, i.unit) != (o.cars, o.unit) and not any_length:
                continue
            # The notices show long turns for one operator. For the others the shortest turn keeps the platforms free.
            if best is None or (i.calls[-1][2] < best.calls[-1][2]) == (o.op == "SW"):
                best = i
        if best:
            used.add(id(best))
        turns.append((best, o))
    turns += [(i, None) for i in ins if id(i) not in used]
    stays = []
    for i, o in turns:
        a = i.calls[-1][2] if i else o.calls[0][2] - 9
        b = o.calls[0][2] if o else i.calls[-1][2] + 7
        stays.append([a, b, i, o])
    return sorted(stays, key=lambda s: s[0])


raw = json.loads(TRAINS.read_text())
days = {}
report = Counter()
for day in ("wk", "sa", "su"):
    lengths = notice(day)
    trains, seen = [], set()
    for r in raw:
        if r["day"] != day:
            continue
        calls = [[s, k, minutes(t)] for s, k, t in r["t"] if s != "BDH"]
        if len(calls) < 2:
            continue
        # Two trains start in the middle of the city: they come from the depot beside the line.
        if calls[0][0] == "FTN":
            calls.insert(0, ["PMS", "d", calls[0][2] - 4])
        if calls[0][0] == "CSA":
            calls.insert(0, ["HAV", "d", calls[0][2] - 7])
        for i in range(1, len(calls)):
            if calls[i][2] < calls[i - 1][2]:
                sys.exit(f"time goes back: {r}")
        key = (r["op"], str(calls))
        if key in seen:
            continue
        seen.add(key)
        t = Train(day, r["op"], calls)
        if r["op"] == "SW":
            end = calls[0] if calls[0][0] in ("PMH", "PMS") else calls[-1]
            kind = "d" if end is calls[0] else "a"
            for shift in (0, 1, -1, 2, -2, 3, -3, 4, -4):
                hit = lengths.get((end[0], kind, (end[2] + shift) % 1440))
                if hit:
                    t.cars, t.unit, t.want = min(hit[0], 12), hit[1], hit[2]
                    report[f"{day} length known"] += 1
                    break
            else:
                report[f"{day} length guessed"] += 1
        trains.append(t)

    # Terminal platforms: a train that arrives becomes one that leaves, if operator, unit and length are the same.
    extra = []
    for terminal, platforms in (("PMH", "3451"), ("PMS", "34")):
        # Long turns as the notices show them, but shorter ones when the platforms would not be enough.
        fewest = None
        for limit, any_length in [(l, a) for a in (False, True) for l in (75, 60, 50, 40, 30, 20)]:
            option = turnrounds(trains, terminal, limit, any_length)
            free, short = {p: -99 for p in platforms}, 0
            for a, b, *_ in option:
                p = min(platforms, key=lambda p: free[p])
                if free[p] + 2 > a:
                    short += 1
                else:
                    free[p] = b
            if fewest is None or short < fewest[0]:
                fewest = short, limit, option
        _, limit, stays = fewest
        # Without enough platforms for empty trains, a leaving train gets the cars of the one that arrived.
        for *_, i, o in stays:
            if i and o and (i.cars, i.unit) != (o.cars, o.unit):
                o.cars, o.unit = i.cars, i.unit
                report[f"{day} {terminal} other length than in the notice"] += 1
        report[f"{day} {terminal} longest turn, minutes"] = limit
        for *_, i, o in stays:
            report[f"{day} {terminal} {'turns' if i and o else 'empty in' if o else 'empty out'}"] += 1
        free = {p: -99 for p in platforms}
        for s in stays:
            wish = (s[3] and s[3].want) or (s[2] and s[2].want)
            options = [p for p in platforms if free[p] + 2 <= s[0]]
            if not options:
                # No track is free for these trains, so the game leaves them out.
                for t in s[2:]:
                    if t:
                        report[f"{day} {terminal} left out, no platform"] += 1
                        print("left out", day, t.op, t.calls)
                        trains.remove(t)
                continue
            p = wish if wish in options else options[-1] if s[2] and s[2].op != "SW" else options[0]
            report[f"{day} {terminal} platform {'as in the notice' if p == wish else 'chosen'}"] += 1
            free[p] = s[1]
            for t in s[2:]:
                if t:
                    t.platform = p
            way = ["PMH", "PMS", "FTN", "HAV"] if terminal == "PMH" else ["PMS", "FTN", "HAV"]
            gaps = [0, 5, 9, 18] if terminal == "PMH" else [0, 4, 13]
            like = s[2] or s[3]
            if not s[2]:
                e = Train(day, like.op, [[c, "a", s[0] - g] for c, g in zip(way, gaps)][::-1], True)
                e.calls[0][1] = "d"
            elif not s[3]:
                e = Train(day, like.op, [[c, "d", s[1] + g] for c, g in zip(way, gaps)], True)
            else:
                e = None
            if e:
                e.cars, e.unit, e.platform = like.cars, like.unit, p
                e.partner = like
                extra.append(e)
            if s[2] and s[3]:
                s[3].feeder, s[2].partner = s[2], s[3]
    # Set the trains on the tracks one after the other. The real ones may wait some seconds longer at a station, the empty
    # ones can run at another minute.
    track = Track()
    trains.sort(key=lambda t: t.calls[0][2])
    for t in trains:
        t.settle()
        if not place(track, t):
            report[f"{day} still in conflict"] += 1
            print("conflict", day, name(t), "|", name(track.trains[track.last]) if track.trains[track.last] is not None else "")
    for t in extra:
        partner, terminal = t.partner, t.terminal()
        done = False
        for shift in [0, 1, -1, 2, -2, 3, -3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24, 28]:
            way = 1 if t.first == terminal else -1
            u = Train(day, t.op, [[c, k, m + way * shift] for c, k, m in t.calls], True)
            u.cars, u.unit, u.platform, u.partner = t.cars, t.unit, t.platform, partner
            u.settle()
            if way > 0:
                u.before = u.depart[0] - partner.arrive[-1]
                if u.before < 180:
                    continue
            elif partner.depart[0] - u.arrive[-1] < 180:
                continue
            if track.clash(u) is None:
                if way < 0:
                    # The train now stands there from the arrival of the empty one. That time must be free too.
                    track.remove(partner)
                    old, partner.before = partner.before, partner.depart[0] - u.arrive[-1]
                    free = track.clash(partner) is None
                    if not free:
                        partner.before = old
                    track.add(partner)
                    if not free:
                        continue
                    partner.fed = True
                track.add(u)
                trains.append(u)
                done = True
                break
        if not done:
            report[f"{day} empty train left out"] += 1
            t.settle()
            print("no slot", day, name(t))
    trains.sort(key=lambda t: t.depart[0])
    days[day] = trains
for k, v in sorted(report.items()):
    print(k, v)


# ---------------------------------------------------------------- do two trains ever touch?
def clashes(trains):
    track, found = Track(), {}
    for n, t in enumerate(trains):
        hit = track.clash(t)
        if hit is not None:
            found[(track.last, n)] = hit
        track.add(t)
    return found


ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"


def code(n):
    v = -n * 2 - 1 if n < 0 else n * 2
    out = ""
    while True:
        out += ABC[(v & 31) | (32 if v > 31 else 0)]
        v >>= 5
        if not v:
            return out


def write(days):
    """Runs of the same kind share one entry. All times are in steps of 10 seconds."""
    kinds, order, tables = Counter(), [], {}
    letters = {"PMH": "h", "PMS": "s", "FTN": "f", "HLS": "l", "CSA": "c", "PTC": "p", "HAV": "E", "FRM": "W"}

    def kind(t):
        legs = []
        for i in range(1, len(t.calls)):
            legs.append((t.arrive[i] - t.depart[i - 1]) // 10)
            if i < len(t.calls) - 1:
                legs.append((t.depart[i] - t.arrive[i]) // 10)
        return f"{t.route().name}{''.join(letters[c[0]] for c in t.calls)} {KIND[t.unit]}{ABC[t.cars]}{'e' if t.empty else ''} " + "".join(code(v) for v in legs)

    for trains in days.values():
        kinds.update(kind(t) for t in trains)
    order = [k for k, _ in kinds.most_common()]
    number = {k: i for i, k in enumerate(order)}
    for day, trains in days.items():
        last, out = 0, ""
        for t in trains:
            out += code(number[kind(t)]) + code(t.depart[0] // 10 - last) + code(t.before // 10)
            last = t.depart[0] // 10
        tables[day] = out
    size = sum(map(len, order)) + sum(map(len, tables.values()))
    print(len(order), "kinds of run,", size, "characters")
    Path("src/rail/tables/trains.ts").write_text(f'''/**
 * Trains of a weekday, a Saturday and a Sunday. Made by tools/rail/timetable.py; do not edit by hand.
 * Source: the published table 18 of South Western Railway, "Fareham and Havant to Portsmouth, 13 December 2026 until 15 May
 * 2027", with the trains of all three operators:
 * https://www.southwesternrailway.com/-/media/files/plan-my-journey/timetables/december-2026/ptt18-december-2026.pdf
 * Lengths and most platforms: carriage working notices of the same company for September to December 2026.
 *
 * RUNS: line, calls, kind of unit and cars ("e" = an empty train), then running and standing times in turn, steps of 10 s.
 * DAYS: for each train the number of its run, the steps since the train before it, and how long it stands before it leaves.
 */
export const RUNS = {json.dumps("|".join(order))};
export const DAYS = {{
  wk: {json.dumps(tables["wk"])},
  sa: {json.dumps(tables["sa"])},
  su: {json.dumps(tables["su"])},
}};
''', encoding="utf8", newline="\n")


if __name__ == "__main__":
    fast = Counter()
    for day, trains in days.items():
        for t in trains:
            for v, leg in t.speeds:
                fast[leg] = max(fast[leg], round(v, 1))
        c = clashes(trains)
        print(day, len(trains), "trains,", len(c), "pairs too near")
        for (m, n), (t0, p) in c.items():
            print(f"  {t0 // 3600:02}:{t0 // 60 % 60:02}:{t0 % 60:02} at ({p[0]:.0f},{p[1]:.0f})\n     {name(trains[m])}\n     {name(trains[n])}")
    print("fastest", fast)
    write(days)
