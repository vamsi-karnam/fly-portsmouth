"""Points of interest and street furniture, each with a useful heading.

A bus stop, a post box or a shop faces the nearest street. A bench on the sea front faces the sea. Objects that the
map puts on the carriageway move to its edge. Businesses have no names here: the game shows no real brands.
"""

from __future__ import annotations

from collections import Counter

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

import fpb
from codes import PLACE
from common import area_of, boundary, osm, project, sea_area, way_xy
from roads import CLASS, MOTOR, base_width

FOOD = dict(fast_food="fastFood", cafe="cafe", restaurant="restaurant", pub="pub", bar="pub", biergarten="pub", ice_cream="iceCream")
AMENITY = FOOD | dict(toilets="toilets", bench="bench", post_box="postBox", telephone="phoneBox", waste_basket="bin", taxi="taxi",
                      fountain="fountain", bicycle_parking="bikeBay", ferry_terminal="ferryTerminal")
BUSINESS = {"fastFood", "cafe", "restaurant", "pub", "iceCream", "shop", "taxi"}
# Things that stand beside the carriageway, never on it.
KERB = {"busStop", "busShelter", "bench", "bin", "postBox", "phoneBox", "bikeBay", "scooterBay", "bollard", "statue", "memorial"}
# Two of one kind closer than this are one thing that was mapped twice, metres.
SAME = dict(busStop=9, busShelter=9, taxi=15, playground=25, station=80, ferryTerminal=40, museum=30, attraction=30, scooterBay=8, bikeBay=5,
            shop=2.0, fastFood=2.0, cafe=2.0, restaurant=2.0, pub=6, beachHut=0.5, bollard=0.8)


def kind_of(t: dict) -> str | None:
    amenity, tourism, historic, memorial = t.get("amenity"), t.get("tourism"), t.get("historic"), t.get("memorial", "")
    text = f"{t.get('name', '')} {memorial} {t.get('artwork_type', '')}".lower()
    if historic in ("memorial", "monument") or tourism == "artwork":
        if "plaque" in text or "mural" in text or amenity == "chapel":
            return None  # flat on a wall
        if any(w in text for w in ("statue", "bust", "figurehead", "yomper", "viscount", "queen victoria", "anvil man")):
            return "statue"
        return "artwork" if tourism == "artwork" and historic is None else "memorial"
    if amenity == "bicycle_rental":
        return None if "Brompton" in t.get("name", "") else "scooterBay"
    if amenity in AMENITY:
        return AMENITY[amenity]
    if "shop" in t and t["shop"] not in ("vacant", "no"):
        return "shop"
    if tourism in ("viewpoint", "attraction", "museum"):
        return tourism
    if t.get("leisure") in ("playground", "bandstand", "fishing"):
        return t["leisure"]
    if t.get("man_made") == "flagpole":
        return "flagpole"
    if t.get("emergency") == "life_ring":
        return "lifebuoy"
    if t.get("seamark:type", "").startswith(("buoy_", "mooring")):
        return "buoy"
    return None


class Streets:
    """Nearest carriageway and nearest path of a point."""

    def __init__(self) -> None:
        self.half, lines, self.motor = [], [], []
        for e in osm("highways"):
            t = e["tags"]
            cls = CLASS.get(t.get("highway", "").removesuffix("_link"))
            xy = way_xy(e)
            if not cls or len(xy) < 2 or t.get("tunnel", "no") != "no":
                continue
            lanes = int(t["lanes"]) if t.get("lanes", "").isdigit() else 1 if t.get("oneway") == "yes" else 2
            lines.append(LineString(xy))
            self.half.append(base_width(cls, t, lanes, t.get("oneway") == "yes") / 2)
            self.motor.append(cls in MOTOR and cls != "service")
        self.lines, self.tree = lines, STRtree(lines)

    def nearest(self, p: np.ndarray, reach: float, motor: bool) -> tuple[np.ndarray, float, float] | None:
        """Point on the nearest line, distance to it, and half the width of that road."""
        spot, best = Point(p), None
        for k in self.tree.query(spot, predicate="dwithin", distance=reach):
            if motor and not self.motor[k]:
                continue
            d = self.lines[k].distance(spot)
            if best is None or d - self.half[k] < best[1] - best[2]:
                q = self.lines[k].interpolate(self.lines[k].project(spot))
                best = (np.array([q.x, q.y]), d, self.half[k])
        return best


def heading(frm: np.ndarray, to: np.ndarray) -> float:
    """Clockwise angle from north."""
    return float(np.arctan2(to[0] - frm[0], -(to[1] - frm[1])))


COMPASS = {name: k * np.pi / 8 for k, name in enumerate("N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split())}


def given_heading(t: dict) -> float | None:
    text = t.get("direction", "")
    if text in COMPASS:
        return COMPASS[text]
    return float(np.radians(float(text))) if text.replace(".", "").isdigit() else None


def collect() -> list[tuple[str, np.ndarray, str, float | None]]:
    rows = []
    for e in osm("points"):
        t = e.get("tags", {})
        if kind := kind_of(t):
            rows.append((kind, project([e["lon"]], [e["lat"]])[0], t.get("name", ""), given_heading(t)))
    for e in [*osm("areas"), *osm("named")]:
        t = e.get("tags", {})
        kind = kind_of(t)
        if e["type"] != "node" and kind and kind not in ("bench", "bikeBay", "memorial", "statue", "attraction", "ferryTerminal", "fishing"):
            shape = area_of(e)
            if shape is not None:
                c = shape.representative_point()
                rows.append((kind, np.array([c.x, c.y]), t.get("name", ""), None))
    for e in osm("highway_nodes"):
        t = e.get("tags", {})
        p = project([e["lon"]], [e["lat"]])[0]
        if t.get("highway") == "bus_stop":
            rows.append(("busShelter" if t.get("shelter") == "yes" else "busStop", p, t.get("name", ""), None))
        elif t.get("barrier") == "bollard":
            rows.append(("bollard", p, "", None))
    for e in osm("rail"):
        if e["type"] == "node" and e.get("tags", {}).get("railway") == "station":
            rows.append(("station", project([e["lon"]], [e["lat"]])[0], e["tags"].get("name", ""), None))
    return rows + beach_huts()


def is_hut_row(tags: dict) -> bool:
    return tags.get("building") == "beach_hut" or tags.get("note") == "Beach Huts"


def beach_huts() -> list[tuple[str, np.ndarray, str, float]]:
    """The map has one outline for each row of huts. The game wants single huts that look at the sea."""
    rows, shore = [], sea_area()
    for e in osm("buildings"):
        if not is_hut_row(e.get("tags", {})):
            continue
        box = area_of(e).minimum_rotated_rectangle
        c = np.array(box.exterior.coords)[:4]
        a, b = c[1] - c[0], c[2] - c[1]
        long, short = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
        length = np.hypot(*long)
        middle = c.mean(0)
        n = max(int(length // 2.4), 1)
        out = short / np.hypot(*short)
        if shore.distance(Point(middle + out * 8)) > shore.distance(Point(middle - out * 8)):
            out = -out
        for k in range(n):
            rows.append(("beachHut", middle + long * ((k + 0.5) / n - 0.5), "", heading(np.zeros(2), out)))
    return rows


def build(names) -> dict[str, np.ndarray]:
    zone = boundary().buffer(50)
    harbour = Polygon([(-5200, -7200), (6300, -7200), (6300, 4200), (-5200, 4200)])
    streets, shore = Streets(), sea_area()
    rows = []
    for kind, p, name, given in collect():
        spot = Point(p)
        if not (harbour.contains(spot) and shore.contains(spot) if kind == "buoy" else zone.contains(spot)):
            continue
        near = streets.nearest(p, 40, motor=True) if kind != "buoy" else None
        path = streets.nearest(p, 12, motor=False) if kind in ("bench", "bin", "statue", "memorial") else None
        if kind in KERB and near is not None and near[1] < near[2] + 0.7:
            away = (p - near[0]) / near[1] if near[1] > 0.05 else np.array([1.0, 0.0])
            p = near[0] + away * (near[2] + 0.9)
        if given is not None:
            yaw = given
        elif kind == "bench" and p[1] > 900 and shore.distance(spot) < 70:
            q = shore.exterior.interpolate(shore.exterior.project(spot)) if shore.geom_type == "Polygon" else shore.boundary.interpolate(shore.boundary.project(spot))
            yaw = heading(p, np.array([q.x, q.y]))
        else:
            look = path or near
            yaw = heading(p, look[0]) if look is not None and look[1] > 0.05 else 0.0
        rows.append((kind, p, "" if kind in BUSINESS or kind == "bikeBay" else name, yaw))

    # A stop with a shelter hides a plain stop beside it.
    rows.sort(key=lambda r: (PLACE["busShelter"] if r[0] == "busStop" else PLACE[r[0]], r[0] == "busStop", not r[2]))
    kept, by_kind = [], {}
    for r in rows:
        group = "busShelter" if r[0] == "busStop" else r[0]
        others = by_kind.setdefault(group, [])
        if any(np.hypot(*(r[1] - o)) < SAME.get(r[0], 1.5) for o in others):
            continue
        others.append(r[1])
        kept.append(r)
    kept.sort(key=lambda r: (PLACE[r[0]], fpb.morton(*r[1])))
    print("places:", dict(Counter(r[0] for r in kept)), "dropped twice:", len(rows) - len(kept))
    q = np.round(np.array([r[1] for r in kept]) * 10).astype(np.int64)
    out = dict(type=np.array([PLACE[r[0]] for r in kept], np.uint8), yaw=np.array([round(r[3] / (2 * np.pi) * 256) % 256 for r in kept], np.uint8))
    out |= fpb.split("x", np.diff(q[:, 0], prepend=0), 3) | fpb.split("z", np.diff(q[:, 1], prepend=0), 3)
    return out | fpb.split("name", [names.index(r[2]) for r in kept])
