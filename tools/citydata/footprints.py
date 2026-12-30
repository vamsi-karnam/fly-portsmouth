"""Building outlines: OpenStreetMap footprints, plus estimated house rows where the map has none.

OpenStreetMap has no outlines for thousands of terraced houses in Fratton, Milton, Stamshaw and Copnor. The LiDAR
surface shows them clearly. This module walks along every street, finds the wall behind the pavement on both sides,
and cuts each row into houses. These outlines are estimates (true to about 1 m), not surveyed plans.
"""

from __future__ import annotations


import warnings
from dataclasses import dataclass, field

import numpy as np
from scipy import ndimage
from shapely import affinity
from shapely.geometry import LineString, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.strtree import STRtree

from common import GRID_X0, GRID_Z0, Lidar, area_of, boundary, osm, polygons, raster, way_xy

STREET = {"residential", "tertiary", "secondary", "primary", "unclassified", "living_street", "pedestrian", "trunk"}
LANE = {"service", "footway", "path"}
# Width of a rear wing as a part of the house width. The decoder in src/core/city.ts uses the same number.
WING_SHARE = 0.56
HOUSE_TAGS = {"terrace", "house", "residential", "yes", "semidetached_house"}


@dataclass
class Building:
    shape: Polygon
    tags: dict
    ident: str
    source: str  # "osm" or "lidar"
    fit: dict = field(default_factory=dict)


@dataclass
class Row:
    """Joined houses with one straight front. The files keep a row as one record, the game expands it to houses."""

    origin: np.ndarray  # start of the front, interior on the left when seen from above
    along: np.ndarray  # from the start to the end of the front
    depth: float
    count: int
    wings: list[int]  # per house: 0 none, 1 at the start side, 2 at the end side, 3 full width
    reach: float  # depth of the rear wings
    height: np.ndarray  # survey heights, rows = along the front (1 m), columns = depth (0.5 m)
    tags: dict
    fit: dict = field(default_factory=dict)

    @property
    def inward(self) -> np.ndarray:
        return np.array([self.along[1], -self.along[0]]) / np.hypot(*self.along)

    def quad(self, first: float, last: float, v0: float = 0.0, v1: float | None = None) -> Polygon:
        """Outline between two positions along the front, given in houses."""
        a, b = self.origin + self.along * (first / self.count), self.origin + self.along * (last / self.count)
        n, v1 = self.inward, self.depth if v1 is None else v1
        return Polygon([a + n * v0, b + n * v0, b + n * v1, a + n * v1])

    def part(self, first: int, last: int) -> "Row":
        pitch = len(self.height) / self.count
        return Row(self.origin + self.along * (first / self.count), self.along * ((last - first) / self.count), self.depth,
                   last - first, self.wings[first:last], self.reach, self.height[int(first * pitch) : max(int(last * pitch), int(first * pitch) + 2)],
                   dict(self.tags), dict(self.fit))


class Surface:
    """Height above ground and tree cover on the 1 m grid."""

    def __init__(self, dtm: Lidar, dsm: Lidar, vom: Lidar) -> None:
        ground = dtm.grid
        self.ground = ground
        self.height = np.nan_to_num(dsm.grid - ground, nan=0.0).astype(np.float32)
        self.tree = np.nan_to_num(vom.grid, nan=0.0) > 1.2
        self.known = np.isfinite(dsm.grid) & np.isfinite(ground)

    def window(self, bounds, margin: float = 0.0) -> tuple[slice, slice, float, float]:
        x0, z0, x1, z1 = bounds
        c0, c1 = int(np.floor(x0 - margin - GRID_X0)), int(np.ceil(x1 + margin - GRID_X0)) + 1
        r0, r1 = int(np.floor(z0 - margin - GRID_Z0)), int(np.ceil(z1 + margin - GRID_Z0)) + 1
        c0, r0 = max(c0, 0), max(r0, 0)
        c1, r1 = min(c1, self.height.shape[1]), min(r1, self.height.shape[0])
        # A sea fort south of the survey gives an empty window.
        c1, r1 = max(c0, c1), max(r0, r1)
        return slice(r0, r1), slice(c0, c1), c0 + GRID_X0, r0 + GRID_Z0


def from_map() -> list[Building]:
    """All tagged buildings with a valid outline."""
    out = []
    for e in osm("buildings"):
        tags = e.get("tags", {})
        if tags.get("building", "no") in ("no", "ship", "construction") or tags.get("location") == "underground":
            continue
        for p in polygons(area_of(e)):
            p = p.simplify(0.25)
            if p.is_valid and p.area > 6:
                out.append(Building(orient(Polygon(p.exterior)), tags, f"{e['type'][0]}{e['id']}", "osm"))
    return out


# ---------------------------------------------------------------- rows

def _covers_many_houses(b: Building, surface: Surface) -> bool:
    """A long outline over a whole row, or a loose outline around a block with its yards."""
    if b.shape.area < 130 or b.tags["building"] not in HOUSE_TAGS or set(b.tags) & {"name", "amenity", "shop", "office", "tourism"}:
        return False
    short, long = sides(b.shape)
    if long > 16 and 5 < short < 26 and long > 1.3 * short:
        return True
    return b.shape.area > 200 and built_share(b.shape, surface) < 0.86


def sides(shape: Polygon) -> tuple[float, float]:
    edge = np.diff(np.array(shape.minimum_rotated_rectangle.exterior.coords), axis=0)[:2]
    short, long = sorted(np.hypot(*edge.T))
    return float(short), float(long)


def built_share(shape: Polygon, surface: Surface) -> float:
    rs, cs, x0, z0 = surface.window(shape.bounds)
    inside = raster([shape], x0, z0, cs.stop - cs.start, rs.stop - rs.start) > 0
    if not inside.any() or not surface.known[rs, cs][inside].all():
        return 1.0
    return float((surface.height[rs, cs][inside] > 2.3).mean())


def _bridges():
    shapes = []
    for e in osm("highways"):
        if e["tags"].get("bridge", "no") != "no":
            shapes.append(LineString(way_xy(e)).buffer(9))
    for e in osm("rail"):
        if e.get("tags", {}).get("bridge", "no") != "no" and e["type"] == "way":
            shapes.append(LineString(way_xy(e)).buffer(8))
    return shapes


def rear_wings(part: np.ndarray, depth: float, count: int) -> tuple[list[int], float, float]:
    """Which side of each house has a rear wing, and the usual depth and height of the wings in the row."""
    d0, width = int(depth / 0.5) + 1, len(part) / count
    wings, reaches, heights = [], [], []
    for k in range(count):
        u0 = int(k * width)
        cells = part[u0 : max(int((k + 1) * width), u0 + 2), d0:]
        half = max(1, len(cells) // 2)
        sizes = []
        for strip in (cells[:half], cells[-half:]):
            level = np.median(strip, axis=0)
            low = np.nonzero(level < 2.3)[0]
            reach = (low[0] if len(low) else len(level)) * 0.5
            sizes.append((reach, float(np.median(level[: max(1, int(reach / 0.5))])) if reach else 0.0))
        (ra, ha), (rb, hb) = sizes
        if max(ra, rb) < 2:
            wings.append(0)
            continue
        both = min(ra, rb) >= 2 and abs(ha - hb) < 0.8 and abs(ra - rb) < 1.6
        first = ra * ha >= rb * hb
        wings.append(3 if both else 1 if first else 2)
        reaches.append(min(ra if first else rb, 8.0))
        heights.append(ha if first else hb)
    return wings, float(np.median(reaches)) if reaches else 0.0, float(np.median(heights)) if heights else 0.0


def main_depth(h: np.ndarray) -> tuple[float, float]:
    """Depth of the main body behind the front, and its usual height. h: along the front, then depth in 0.5 m steps."""
    level = np.percentile(h, 30, axis=0)
    top = float(np.percentile(level[:20], 90))
    gone = np.nonzero(level[4:] < max(2.6, 0.55 * top))[0]
    return (gone[0] + 4) * 0.5 if len(gone) else h.shape[1] * 0.5, top


class RowFinder:
    STEP_V = 0.5
    REACH = 34.0

    def __init__(self, surface: Surface, footprints: list[Building], tidal) -> None:
        self.surface = surface
        zone = boundary()
        shape = surface.height.shape
        full = lambda shapes: raster(shapes, GRID_X0, GRID_Z0, shape[1], shape[0]) > 0  # noqa: E731
        built = (surface.height > 2.3) & ~surface.tree
        built &= full([zone]) & ~full([tidal])
        built &= ~full(_bridges())
        fixed = [b.shape.buffer(0.7) for b in footprints if not _covers_many_houses(b, surface)]
        self.fixed = full(fixed)
        self.free = built & ~self.fixed
        self.pieces: list[dict] = []

    def _sample(self, grid: np.ndarray, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        r = np.clip(np.floor(z - GRID_Z0).astype(int), 0, grid.shape[0] - 1)
        c = np.clip(np.floor(x - GRID_X0).astype(int), 0, grid.shape[1] - 1)
        return grid[r, c]

    def scan(self, line: np.ndarray, first: float = 2.5) -> None:
        """Look for walls on both sides of one street."""
        steps = np.hypot(*np.diff(line, axis=0).T)
        along = np.concatenate([[0], np.cumsum(steps)])
        if along[-1] < 5:
            return
        s = np.arange(0.5, along[-1], 1.0)
        p = np.stack([np.interp(s, along, line[:, 0]), np.interp(s, along, line[:, 1])], 1)
        ahead = np.stack([np.interp(s + 3, along, line[:, 0]), np.interp(s + 3, along, line[:, 1])], 1)
        back = np.stack([np.interp(s - 3, along, line[:, 0]), np.interp(s - 3, along, line[:, 1])], 1)
        t = ahead - back
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        v = np.arange(first, self.REACH, self.STEP_V)
        for side in (1, -1):
            n = np.stack([-t[:, 1], t[:, 0]], 1) * side
            x, z = p[:, :1] + n[:, :1] * v, p[:, 1:] + n[:, 1:] * v
            free = self._sample(self.free, x, z)
            fixed = self._sample(self.fixed, x, z)
            run = ndimage.minimum_filter1d(free.astype(np.uint8), 5, axis=1, origin=-2) > 0
            hit = np.where(run.any(1), run.argmax(1), 10**6)
            block = np.where(fixed.any(1), fixed.argmax(1), 10**6)
            front = np.where(hit < block, v[np.minimum(hit, len(v) - 1)], np.nan)
            if np.isfinite(front).sum() < 4:
                continue
            padded = np.pad(front, 2, mode="edge")
            with np.errstate(all="ignore"), warnings.catch_warnings():
                warnings.simplefilter("ignore")
                smooth = np.nanmedian(np.stack([padded[k : k + len(front)] for k in range(5)]), axis=0)
            smooth = np.where(np.isfinite(front), smooth, np.nan)
            jump = np.concatenate([[True], ~(np.abs(np.diff(smooth)) < 1.1)])
            label = np.cumsum(jump)
            for k in np.unique(label):
                at = np.nonzero((label == k) & np.isfinite(smooth))[0]
                if len(at) >= 4:
                    self._piece(p[at] + n[at] * smooth[at, None], n[at].mean(0))

    def _piece(self, wall: np.ndarray, inward: np.ndarray) -> None:
        """Fit one straight front to wall points, or split them where the street bends."""
        centre = wall.mean(0)
        axis = np.linalg.svd(wall - centre, full_matrices=False)[2][0]
        if np.dot(axis, wall[-1] - wall[0]) < 0:
            axis = -axis
        normal = np.array([-axis[1], axis[0]])
        normal *= np.sign(np.dot(normal, inward)) or 1
        off = (wall - centre) @ normal
        if np.abs(off).max() > 0.9 and len(wall) >= 12:
            chord = wall[-1] - wall[0]
            chord = chord / np.hypot(*chord)
            bend = np.abs((wall - wall[0]) @ np.array([-chord[1], chord[0]]))
            k = int(np.clip(bend.argmax(), 5, len(wall) - 6))
            self._piece(wall[: k + 1], inward)
            self._piece(wall[k:], inward)
            return
        u = (wall - centre) @ axis
        u0, u1 = u.min() - 0.5, u.max() + 0.5
        origin = centre + axis * u0 + normal * np.median(off)
        length = u1 - u0
        # Heights behind the front: rows = along the wall, columns = depth.
        su, sv = np.arange(0.5, length, 1.0), np.arange(0.25, 24, 0.5)
        x = origin[0] + axis[0] * su[:, None] + normal[0] * sv
        z = origin[1] + axis[1] * su[:, None] + normal[1] * sv
        h = self._sample(self.surface.height, x, z) * self._sample(self.free, x, z)
        depth, top = main_depth(h)
        if top < 3.2:
            return
        if not 4.0 <= depth <= 14.5 or length < 3.6:
            return
        score = length * (1.0 if 6 <= depth <= 11 else 0.45)
        self.pieces.append(dict(origin=origin, axis=axis, normal=normal, length=length, depth=depth, top=top, h=h, score=score))

    def rows(self) -> list[Row]:
        """Take the best pieces first. A piece that another piece already covers is dropped or shortened."""
        taken = np.zeros_like(self.free)
        out: list[Row] = []
        for piece in sorted(self.pieces, key=lambda q: -q["score"]):
            o, a, n, depth = piece["origin"], piece["axis"], piece["normal"], piece["depth"]
            su, sv = np.arange(0.5, piece["length"], 1.0), np.arange(0.5, depth, 1.0)
            x, z = o[0] + a[0] * su[:, None] + n[0] * sv, o[1] + a[1] * su[:, None] + n[1] * sv
            ok = (self._sample(self.free, x, z) & ~self._sample(taken, x, z)).mean(1) > 0.6
            # A step in the ridge starts a new row, so a taller house keeps its height.
            ridge = np.percentile(piece["h"][:, : max(4, int(depth / 0.5))], 85, axis=1)
            ridge = ndimage.median_filter(ridge, 7, mode="nearest")
            level = np.zeros(len(ridge), int)
            start = 0
            for k in range(1, len(ridge)):
                if abs(ridge[k] - np.median(ridge[start:k])) > 1.1 and k - start >= 4:
                    start = k
                level[k] = start
            edges = np.nonzero(np.diff(ok.astype(int)) != 0)[0] + 1
            edges = np.unique(np.concatenate([[0, len(ok)], edges, np.nonzero(np.diff(level) != 0)[0] + 1]))
            for s0, s1 in zip(edges[:-1], edges[1:]):
                # Slivers beside mapped houses are survey offsets, not buildings.
                if s1 - s0 < 4 or not ok[s0] or (s1 - s0) * depth < 30:
                    continue
                row = self._cut(piece, float(s0), float(s1))
                out.append(row)
                claim = row.quad(0, row.count, -0.6, depth + 0.6)
                shapes = [claim] + [self.wing_shape(row, k).buffer(0.6) for k in range(row.count) if row.wings[k]]
                rs, cs, x0, z0 = self.surface.window(unary_union(shapes).bounds, 1)
                taken[rs, cs] |= raster(shapes, x0, z0, cs.stop - cs.start, rs.stop - rs.start) > 0
        self.taken = taken
        return out

    @staticmethod
    def wing_shape(row: Row, k: int) -> Polygon:
        side = row.wings[k]
        first = k if side in (1, 3) else k + 1 - WING_SHARE
        last = k + 1 if side in (2, 3) else k + WING_SHARE
        return row.quad(first, last, row.depth, row.depth + row.reach)

    def _cut(self, piece: dict, s0: float, s1: float) -> Row:
        a, n, depth = piece["axis"], piece["normal"], piece["depth"]
        length = s1 - s0
        part = piece["h"][int(s0) : int(s1)]
        # Blocks of flats have a level top across the whole depth and stay in one piece.
        cross = np.median(part[:, : max(4, int(depth / 0.5))], axis=0)
        inner = cross[2:-2] if len(cross) > 8 else cross
        block = float(np.ptp(inner)) < 0.9 and inner.mean() > 6.5
        width = self._house_width(part, depth, length)
        count = 1 if block or length <= 7.6 else max(1, round(length / width))
        wings, reach, height = rear_wings(part, depth, count) if not block else ([0] * count, 0.0, 0.0)
        # The interior must be on the left of the front, seen from above.
        o = piece["origin"] + a * s0
        row = Row(o, a * length, depth, count, wings, reach, part, {}, {})
        if np.dot(row.inward, n) < 0:
            swap = {0: 0, 1: 2, 2: 1, 3: 3}
            row = Row(o + a * length, -a * length, depth, count, [swap[w] for w in wings[::-1]], row.reach, part[::-1], {}, {})
        row.fit = dict(block=block, wing=height)
        return row

    @staticmethod
    def _house_width(part: np.ndarray, depth: float, length: float) -> float:
        """The rear wings of a terrace repeat every two houses. Their rhythm gives the width of a house."""
        d0 = int(depth / 0.5) + 2
        if length < 26:
            return 4.9
        rear = part[:, d0 : d0 + 6].mean(1)
        rear = rear - rear.mean()
        power = float((rear**2).mean())
        if power < 0.3:
            return 4.9
        lags = np.arange(7, min(13, len(rear) // 2))
        if not len(lags):
            return 4.9
        score = np.array([(rear[:-k] * rear[k:]).mean() / power for k in lags])
        k = int(score.argmax())
        if score[k] < 0.25:
            return 4.9
        # A parabola through the peak gives a finer value than the 1 m grid.
        shift = 0.0
        if 0 < k < len(lags) - 1:
            d = score[k - 1] - 2 * score[k] + score[k + 1]
            shift = 0.5 * (score[k - 1] - score[k + 1]) / d if d else 0.0
        return float(np.clip((lags[k] + shift) / 2, 3.9, 6.4))


def find_rows(footprints: list[Building], surface: Surface, tidal) -> tuple[list[Building], list[Row], RowFinder]:
    """Rows of houses from the survey, and the map footprints that stay beside them."""
    finder = RowFinder(surface, footprints, tidal)
    zone = boundary()
    for kinds, first in ((STREET, 3.0), (LANE, 2.0)):
        for e in osm("highways"):
            t = e["tags"]
            if t.get("highway", "").removesuffix("_link") in kinds and t.get("bridge", "no") == "no" and t.get("tunnel", "no") == "no":
                line = way_xy(e)
                if len(line) > 1 and zone.intersects(LineString(line)):
                    finder.scan(line, first)
    rows = finder.rows()

    # An outline over many houses goes when the new rows explain most of what stands inside it.
    replaced = set()
    for b in footprints:
        if not _covers_many_houses(b, surface):
            continue
        rs, cs, x0, z0 = surface.window(b.shape.bounds)
        inside = raster([b.shape], x0, z0, cs.stop - cs.start, rs.stop - rs.start) > 0
        solid = inside & (surface.height[rs, cs] > 2.3) & ~surface.tree[rs, cs]
        if solid.sum() > 30 and finder.taken[rs, cs][solid].mean() > 0.55:
            replaced.add(b.ident)
        elif built_share(b.shape, surface) < 0.72 and solid.sum() > 60:
            tight = square_outline(ndimage.binary_opening(solid, np.ones((3, 3))), x0, z0)
            if tight is not None and tight.is_valid:
                b.shape = tight
    kept = [b for b in footprints if b.ident not in replaced]
    tree = STRtree([b.shape for b in kept])
    clear: list[Row] = []
    for row in rows:
        free = []
        for k in range(row.count):
            q = row.quad(k, k + 1)
            free.append(sum(kept[i].shape.intersection(q).area for i in tree.query(q)) < 0.25 * q.area)
        start = None
        for k, ok in enumerate([*free, False]):
            if ok and start is None:
                start = k
            elif not ok and start is not None:
                clear.append(row if start == 0 and k == row.count else row.part(start, k))
                start = None
    houses = sum(r.count for r in clear)
    print(f"rows: {len(clear)} from LiDAR with {houses} houses, {len(replaced)} loose outlines replaced")
    return kept, clear, finder


# ---------------------------------------------------------------- other missing buildings

def square_outline(mask: np.ndarray, x0: float, z0: float) -> Polygon | None:
    """A clean right-angled outline of a pixel area."""
    import cv2

    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return None
    contour = max(contours, key=cv2.contourArea)
    if len(contour) < 8:
        return None
    (_, (w, h), angle) = cv2.minAreaRect(contour)
    if min(w, h) < 2:
        return None
    raw = Polygon(contour[:, 0, :] + 0.5).buffer(0.5, join_style=2)
    area = float(mask.sum())
    boxed = affinity.rotate(raw, -angle, origin=(0, 0))
    bx0, by0, bx1, by1 = boxed.bounds
    if area > 0.84 * (bx1 - bx0) * (by1 - by0):
        out = box(bx0, by0, bx1, by1)
    else:
        ring = np.array(boxed.simplify(1.3).exterior.coords)[:-1]
        edge = np.roll(ring, -1, axis=0) - ring
        flat = np.abs(edge[:, 0]) >= np.abs(edge[:, 1])
        # Join neighbours with the same direction, then place each side at its mean position.
        groups: list[list[int]] = []
        for k in range(len(ring)):
            if groups and flat[groups[-1][-1]] == flat[k]:
                groups[-1].append(k)
            else:
                groups.append([k])
        if len(groups) > 1 and flat[groups[0][0]] == flat[groups[-1][0]]:
            groups[0] = groups.pop() + groups[0]
        if len(groups) < 4 or len(groups) % 2:
            out = box(bx0, by0, bx1, by1)
        else:
            sides = []
            for g in groups:
                axis = 1 if flat[g[0]] else 0
                mid = [(ring[k][axis] + ring[(k + 1) % len(ring)][axis]) / 2 for k in g]
                size = [abs(edge[k][1 - axis]) + 1e-3 for k in g]
                sides.append(float(np.average(mid, weights=size)))
            points = []
            for k, g in enumerate(groups):
                nxt = (k + 1) % len(groups)
                points.append((sides[nxt], sides[k]) if flat[g[0]] else (sides[k], sides[nxt]))
            out = Polygon(points)
            if not out.is_valid or not 0.75 < out.area / area < 1.3:
                out = box(bx0, by0, bx1, by1)
    out = affinity.rotate(out, angle, origin=(0, 0))
    return orient(affinity.translate(out, x0, z0))


def add_blocks(buildings: list[Building], finder: RowFinder, minimum: float = 45.0) -> list[Building]:
    """Outlines for larger solid shapes that neither the map nor the street walk explains (halls, blocks, garages)."""
    surface = finder.surface
    free = finder.free & ~finder.taken
    free = ndimage.binary_opening(free, np.ones((3, 3)), iterations=1)
    label, count = ndimage.label(free)
    if not count:
        return buildings
    size = np.bincount(label.ravel(), minlength=count + 1)
    slices = ndimage.find_objects(label)
    harbour = unary_union([p for e in osm("areas") if e.get("tags", {}).get("landuse") in ("military", "port", "construction")
                           or e.get("tags", {}).get("amenity") == "recycling" for p in polygons(area_of(e))])
    out = []
    for k in range(1, count + 1):
        if size[k] < minimum:
            continue
        rs, cs = slices[k - 1]
        mask = label[rs, cs] == k
        h = surface.height[rs, cs]
        values = h[mask]
        level = float(np.median(values))
        # Solid roofs are smooth. Scrub, scaffolding and parked lorries are not.
        rough = np.abs(h - ndimage.median_filter(h, 3))[ndimage.binary_erosion(mask)]
        if level < 2.6 or not rough.size or np.mean(rough > 0.35) > 0.22:
            continue
        shape = square_outline(mask, cs.start + GRID_X0, rs.start + GRID_Z0)
        if shape is None or not shape.is_valid or shape.area < minimum * 0.8:
            continue
        if sides(shape)[0] < 4.0 or (size[k] < 400 and harbour.intersects(shape.centroid)):
            continue
        out.append(Building(shape, {"building": "yes"}, f"lidar{k}", "lidar"))
    print(f"other LiDAR outlines: {len(out)}")
    return buildings + out
