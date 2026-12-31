"""Running lines, platforms and the timetable's routes from OpenStreetMap, for src/rail.

Reads the railway ways of data/raw/osm/rail.json, finds the way of each route over the switches and cuts the result into
pieces that several routes share. heights.mjs then adds the heights of the ground that the game draws.

    python tools/rail/track.py <folder with the raw data> <plan.json>
"""

from __future__ import annotations

import heapq
import json
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "citydata"))
import common  # noqa: E402

common.RAW = Path(sys.argv[1])
# Stations outside the map: the last rails go on to them in a straight line, so that the running times are right.
FAREHAM, HAVANT = common.project(-1.1920, 50.8530), common.project(-0.9816, 50.8544)

nodes: dict[tuple[float, float], int] = {}
points: list[np.ndarray] = []
links: dict[int, list[tuple[int, float]]] = {}
middle: dict[int, int] = {}


def node(p) -> int:
    key = (round(float(p[0]), 1), round(float(p[1]), 1))
    if key not in nodes:
        nodes[key] = len(points)
        points.append(np.asarray(p, float))
        links[nodes[key]] = []
    return nodes[key]


for e in common.osm("rail"):
    t = e.get("tags", {})
    if e["type"] != "way" or t.get("railway") != "rail" or t.get("service") in ("siding", "spur", "yard"):
        continue
    # The terminal platforms are used in both directions. Everywhere else a way is drawn in the direction of the trains.
    both = "railway:track_ref" in t or t.get("ref") == "PAS" or t.get("service") == "crossover" or t.get("maxspeed") in ("15 mph", "10 mph", "20 mph", "25 mph")
    ids = [node(p) for p in common.way_xy(e)]
    middle[e["id"]] = ids[len(ids) // 2]
    for a, b in zip(ids[:-1], ids[1:]):
        length = float(np.hypot(*(points[a] - points[b])))
        links[a].append((b, length))
        links[b].append((a, length * (1.15 if both else 6)))


def nearest(p) -> int:
    return int(np.argmin([np.hypot(*(q - np.asarray(p))) for q in points]))


def find(a: int, b: int) -> list[int]:
    """The cheapest way without a sharp bend: a train cannot turn round at a switch."""
    heap, best = [(0.0, a, -1, -2)], {}
    while heap:
        cost, n, before, older = heapq.heappop(heap)
        if (n, before) in best:
            continue
        best[n, before] = older
        if n == b:
            out = [n]
            while before >= 0:
                n, before = before, best[n, before]
                out.append(n)
            return out[::-1]
        for m, length in links[n]:
            if before >= 0:
                u, v = points[n] - points[before], points[m] - points[n]
                if np.dot(u, v) < 0.86 * np.hypot(*u) * np.hypot(*v):
                    continue
            if (m, n) not in best:
                heapq.heappush(heap, (cost + length, m, n, before))
    raise SystemExit(f"no way from {points[a]} to {points[b]}")


def via(*places) -> list[int]:
    """A place is a point, or the number of a way for the middle of that way."""
    ids = [middle[p] if isinstance(p, int) else nearest(p) for p in places]
    out = [ids[0]]
    for a, b in zip(ids[:-1], ids[1:]):
        out += find(a, b)[1:]
    return out


# Buffer stops of the platforms, and the places where the lines leave the map.
HARBOUR = {1: (-100, -76), 3: (-96, -64), 4: (-96, -59), 5: (-94, -48)}
LOW = {3: (1203, -265), 4: (1205, -273)}
EAST_UP, EAST_DOWN = (7469, -6358), (7470, -6355)
WEST_DOWN, WEST_UP = (-5658, -6075), (-5658, -6071)
# Fratton: up trains use platform 1, trains to the harbour platform 2 and those to the low level platform 3.
UP1, DOWN2, DOWN3 = 235373542, 235373543, 235373539

routes: dict[str, list[int]] = {}
for k, p in HARBOUR.items():
    routes[f"H{k}E"] = via(p, 13790948, UP1, EAST_UP)
    routes[f"H{k}W"] = via(p, 13790948, UP1, WEST_UP)
    routes[f"EH{k}"] = via(EAST_DOWN, DOWN2, 231437759, p)
    routes[f"WH{k}"] = via(WEST_DOWN, DOWN2, 231437759, p)
for k, p in LOW.items():
    routes[f"L{k}E"] = via(p, UP1, EAST_UP)
    routes[f"L{k}W"] = via(p, UP1, WEST_UP)
    routes[f"EL{k}"] = via(EAST_DOWN, DOWN3 if k == 3 else DOWN2, p)
    routes[f"WL{k}"] = via(WEST_DOWN, DOWN3 if k == 3 else DOWN2, p)
routes["EW"] = via(EAST_DOWN, 551259183, WEST_UP)
routes["WE"] = via(WEST_DOWN, 37333419, EAST_UP)

# Pieces between the nodes where routes meet or part. A route that runs backwards over a piece has its number as ~number.
near: dict[int, set[int]] = {}
ends = set()
for ids in routes.values():
    ends |= {ids[0], ids[-1]}
    for a, b in zip(ids[:-1], ids[1:]):
        near.setdefault(a, set()).add(b)
        near.setdefault(b, set()).add(a)
cut = ends | {n for n, m in near.items() if len(m) > 2}
pieces: dict[tuple[int, ...], int] = {}
plan: dict[str, list[int]] = {}
for name, ids in routes.items():
    run, part = [], [ids[0]]
    for n in ids[1:]:
        part.append(n)
        if n in cut:
            back = tuple(part[::-1])
            run.append(~pieces[back] if back in pieces else pieces.setdefault(tuple(part), len(pieces)))
            part = [n]
    plan[name] = run

platforms = []
for e in common.osm("rail"):
    t = e.get("tags", {})
    if e["type"] == "way" and t.get("railway") == "platform":
        xy = common.way_xy(e)[:-1]
        if -200 < xy[0][0] < 3600 and len(xy) > 8:
            platforms.append({"ref": t.get("ref", "1"), "xy": xy.round(2).tolist()})

json.dump({
    "pieces": [np.array([points[n] for n in p]).round(2).tolist() for p in pieces],
    "routes": plan, "platforms": platforms, "fareham": FAREHAM.tolist(), "havant": HAVANT.tolist(),
}, open(sys.argv[2], "w"))
for name, ids in routes.items():
    print(name, round(LineString([points[n] for n in ids]).length), plan[name])
print(len(pieces), "pieces", sum(len(p) for p in pieces), "points")
