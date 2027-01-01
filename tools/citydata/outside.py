"""Simple buildings outside the council boundary: Gosport, Portchester, Purbrook and the edge of Hayling Island.

OpenStreetMap has only some of these streets, so all shapes come from the LiDAR surface: each block of roofs becomes
one or more boxes with the measured height. They are only a background. The player never gets close.
"""

from __future__ import annotations

import hashlib
import pickle

import cv2
import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon, box

from areas import AREA
from common import CACHE, boundary, raster
from footprints import Surface
from terrain import FINE

NEAR, FAR = 900, 3600
SMALLEST_NEAR, SMALLEST_FAR = 60, 230
# Step between a pixel and the mean around it, metres. Roofs are smooth, tree crowns are not.
ROUGH = 0.6
TILE, PAD = 500, 60


def outside_buildings(surface: Surface, terrain) -> list[tuple[Polygon, float]]:
    """Boxes and their heights above the ground. The result is cached, because it takes a minute."""
    key = hashlib.sha1(open(__file__, "rb").read()).hexdigest() + str(float(surface.height[::97, ::89].sum()))
    cache = CACHE / "outside.pkl"
    if cache.exists():
        old, value = pickle.loads(cache.read_bytes())
        if old == key:
            return value
    value = _find(surface, terrain)
    cache.write_bytes(pickle.dumps((key, value)))
    return value


def _find(surface: Surface, terrain) -> list[tuple[Polygon, float]]:
    city = boundary()
    x0, z0, step, nx, nz = FINE
    # Not beyond the fine terrain: the buildings need exact ground.
    near, far = city.buffer(NEAR), city.buffer(FAR).intersection(box(x0 + 70, z0 + 70, x0 + step * nx - 80, z0 + step * nz - 80))
    if AREA.reach:
        # The area beside this one has its own.
        near, far = near & box(6000, -9000, 99999, 9000), far & box(6000, -9000, 99999, 9000)
    west, north, east, south = far.bounds
    out = []
    for tx in range(int(west // TILE), int(east // TILE) + 1):
        for tz in range(int(north // TILE), int(south // TILE) + 1):
            x0, z0 = tx * TILE, tz * TILE
            cell = Polygon([(x0, z0), (x0 + TILE, z0), (x0 + TILE, z0 + TILE), (x0, z0 + TILE)])
            if not cell.intersects(far) or city.contains(cell):
                continue
            try:
                rs, cs, ox, oz = surface.window((x0, z0, x0 + TILE, z0 + TILE), PAD)
            except ValueError:
                continue
            n, m = rs.stop - rs.start, cs.stop - cs.start
            if n < 20 or m < 20:
                continue
            height = np.nan_to_num(np.array(surface.height[rs, cs]), nan=0)
            solid = (height > 2.6) & (height < 60) & ~surface.tree[rs, cs] & surface.known[rs, cs]
            solid &= raster([city.buffer(3), terrain.tidal_shape], ox, oz, m, n) == 0
            solid = ndimage.binary_opening(ndimage.binary_closing(solid), np.ones((3, 3)))
            rough = np.abs(height - ndimage.uniform_filter(height, 3))
            label, count = ndimage.label(solid)
            for k, window in enumerate(ndimage.find_objects(label), 1):
                part = label[window] == k
                if part.sum() < SMALLEST_NEAR:
                    continue
                inner = ndimage.binary_erosion(part)
                if inner.sum() < 12 or np.percentile(rough[window][inner], 70) > ROUGH:
                    continue
                r, c = np.nonzero(part)
                points = np.stack([ox + window[1].start + c + 0.5, oz + window[0].start + r + 0.5], 1)
                middle = points.mean(0)
                if not (x0 <= middle[0] < x0 + TILE and z0 <= middle[1] < z0 + TILE):
                    continue
                spot = Polygon([(middle[0] + a, middle[1] + b) for a, b in ((-1, -1), (1, -1), (0, 1))])
                if not far.contains(spot):
                    continue
                least = SMALLEST_NEAR if near.contains(spot) else SMALLEST_FAR
                if len(points) >= least:
                    out += boxes(points, height[window][part], least)
    return out


def boxes(points: np.ndarray, height: np.ndarray, least: float, depth: int = 0) -> list[tuple[Polygon, float]]:
    """One rotated box, or several when the block has an L or a U shape."""
    if len(points) < least:
        return []
    (cx, cz), (w, h), angle = cv2.minAreaRect(points.astype(np.float32))
    w, h = w + 1, h + 1
    fill = len(points) / (w * h)
    a = np.radians(angle)
    u, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
    if fill < 0.72 and depth < 4 and len(points) > 2 * least:
        long, half = (u, w) if w >= h else (v, h)
        along = (points - [cx, cz]) @ long
        # Cut where the two halves fit their boxes best.
        best, cut = -1.0, 0.0
        for q in (0.3, 0.4, 0.5, 0.6, 0.7):
            at = (q - 0.5) * half
            left = along < at
            if min(left.sum(), (~left).sum()) < least:
                continue
            area = sum(np.prod(np.array(cv2.minAreaRect(points[s].astype(np.float32))[1]) + 1) for s in (left, ~left))
            if len(points) / area > best:
                best, cut = len(points) / area, at
        if best > fill + 0.04:
            left = along < cut
            return boxes(points[left], height[left], least, depth + 1) + boxes(points[~left], height[~left], least, depth + 1)
    # Keep the area of the block: its box is always a little too large.
    shrink = max(fill, 0.55) ** 0.5
    if min(w, h) * shrink < 4 or fill < 0.35:
        return []
    corner = [np.array([cx, cz]) + i * w * shrink / 2 * u + j * h * shrink / 2 * v for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return [(Polygon(corner), float(np.percentile(height, 65)))]
