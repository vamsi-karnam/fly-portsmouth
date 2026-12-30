"""Turns single mapped terraced houses into rows.

OpenStreetMap often has one outline for each house. Neighbours with the same front line become one row record: the
position, the number and the width of the houses stay as mapped, the depth and the rear wings come from the survey.
The files get smaller, and the roofs get one straight ridge over the main body instead of a ridge over the yards.
"""

from __future__ import annotations

import numpy as np
from shapely.strtree import STRtree

from common import GRID_X0, GRID_Z0
from footprints import Building, Row, main_depth, rear_wings
from roofs import Roofs, main_axis

PLAIN = {"terrace", "house", "residential", "yes", "semidetached_house", "bungalow"}
SPECIAL = {"name", "amenity", "shop", "office", "tourism", "leisure", "historic", "healthcare", "craft", "building:levels", "roof:shape", "height"}


class House:
    """A mapped house measured along and across its front."""

    def __init__(self, b: Building, near: np.ndarray, front: np.ndarray) -> None:
        self.b = b
        edge = front[1] - front[0]
        axis = main_axis(b.shape)
        u = np.array([np.sin(axis), -np.cos(axis)])
        v = np.array([np.cos(axis), np.sin(axis)])
        a = u if abs(u @ edge) >= abs(v @ edge) else v
        self.a = a if a @ edge > 0 else -a
        self.n = np.array([self.a[1], -self.a[0]])  # into the house: the left side of the front, seen from above
        ring = np.array(b.shape.exterior.coords)
        pu, pv = ring @ self.a, ring @ self.n
        self.u0, self.u1, self.v0, self.v1 = pu.min(), pu.max(), pv.min(), pv.max()
        self.width, self.depth = self.u1 - self.u0, self.v1 - self.v0
        self.fill = b.shape.area / max(self.width * self.depth, 0.1)
        self.start = self.a * self.u0 + self.n * self.v0
        self.end = self.a * self.u1 + self.n * self.v0
        self.next: House | None = None
        self.before: House | None = None


def join(buildings: list[Building], roofs: Roofs, fronts: dict[int, tuple[np.ndarray, np.ndarray]], keep: set[str]) -> tuple[list[Building], list[Row]]:
    houses = []
    for k, b in enumerate(buildings):
        if b.source == "osm" and b.tags["building"] in PLAIN and 22 < b.shape.area < 170 and not set(b.tags) & SPECIAL and b.ident not in keep:
            h = House(b, *fronts[k])
            if 3.2 < h.width < 9 and h.depth > 4.5:
                houses.append(h)
    tree = STRtree([h.b.shape for h in houses])
    for i, h in enumerate(houses):
        best, chosen = 0.75, None
        for j in tree.query(h.b.shape, predicate="dwithin", distance=0.6):
            o = houses[int(j)]
            if o is h or o.before is not None or h.a @ o.a < 0.995 or not 0.78 < o.width / h.width < 1.28:
                continue
            gap, step = (o.start - h.end) @ h.a, (o.start - h.end) @ h.n
            if abs(gap) + abs(step) < best:
                best, chosen = abs(gap) + abs(step), o
        if chosen is not None and chosen is not h.before:
            h.next, chosen.before = chosen, h

    used, rows = set(), []
    for h in houses:
        if h.before is not None:
            continue
        chain = [h]
        while chain[-1].next is not None and chain[-1].next is not h:
            chain.append(chain[-1].next)
        for part in straight(chain):
            for row, members in fit_rows(part, roofs):
                rows.append(row)
                used.update(id(m.b) for m in members)
    kept = [b for b in buildings if id(b) not in used]
    print(f"rows from the map: {len(rows)} with {len(used)} houses")
    return kept, rows


def straight(chain: list[House]) -> list[list[House]]:
    """Split a chain where the front bends or steps."""
    if len(chain) < 2:
        return [chain]
    p0, p1 = chain[0].start, chain[-1].end
    axis = (p1 - p0) / np.hypot(*(p1 - p0))
    normal = np.array([axis[1], -axis[0]])
    points = np.array([h.start for h in chain] + [p1])
    off = np.abs((points - p0) @ normal)
    pitch = np.hypot(*(p1 - p0)) / len(chain)
    slip = np.abs((points - p0) @ axis - pitch * np.arange(len(points)))
    bad = np.maximum(off / 0.55, slip / 0.9)
    if bad.max() <= 1:
        return [chain]
    k = int(np.clip(bad.argmax(), 1, len(chain) - 1))
    return straight(chain[:k]) + straight(chain[k:])


def fit_rows(chain: list[House], roofs: Roofs):
    """Depth and wings of a straight chain. A step in the height starts a new row."""
    shape = heights(chain, roofs)
    pitch = len(shape) / len(chain)
    ridge = [np.percentile(shape[int(k * pitch) : max(int((k + 1) * pitch), int(k * pitch) + 1), :16], 88) for k in range(len(chain))]
    start = 0
    for k in range(1, len(chain) + 1):
        if k < len(chain) and abs(ridge[k] - np.median(ridge[start:k])) < 1.0:
            continue
        members = chain[start:k]
        start = k
        if len(members) == 1 and (members[0].fill > 0.86 or members[0].b.shape.area > 120):
            continue  # a plain rectangle is exact as it is
        h = heights(members, roofs)
        depth, top = main_depth(h)
        limit = max(m.depth for m in members) + 0.7
        depth = min(depth, limit)
        if top < 3.2 or not 4.5 <= depth <= 14.5:
            continue
        o, along = members[0].start, members[-1].end - members[0].start
        wings, reach, high = rear_wings(h, depth, len(members))
        reach = min(reach, max(limit - depth, 0.0))
        if reach < 1.5:
            wings, reach = [0] * len(members), 0.0
        yield Row(o, along, depth, len(members), wings, reach, h, {"map": "yes"}, dict(block=False, wing=high)), members


def heights(chain: list[House], roofs: Roofs) -> np.ndarray:
    i, j = roofs.offset(chain[0].b)
    o, along = chain[0].start, chain[-1].end - chain[0].start
    length = np.hypot(*along)
    a = along / length
    n = np.array([a[1], -a[0]])
    su, sv = np.arange(0.5, max(length, 2.0), 1.0), np.arange(0.25, 24, 0.5)
    x = o[0] + a[0] * su[:, None] + n[0] * sv + j
    z = o[1] + a[1] * su[:, None] + n[1] * sv + i
    r = np.clip(np.floor(z - GRID_Z0).astype(int), 0, roofs.s.height.shape[0] - 1)
    c = np.clip(np.floor(x - GRID_X0).astype(int), 0, roofs.s.height.shape[1] - 1)
    return np.where(roofs.s.tree[r, c], 0, roofs.s.height[r, c])
