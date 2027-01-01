"""Trees of the city: the mapped trees, and the tree tops that the LiDAR vegetation model shows.

OpenStreetMap has about 6,000 trees of Portsmouth, mostly in parks. The vegetation model shows every crown, so the
local maxima give the street trees and garden trees too. Woods are left out: the game fills them by itself.
"""

from __future__ import annotations

from collections import defaultdict

import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from areas import AREA
from common import GRID_X0, GRID_Z0, Lidar, area_of, boundary, osm, project, raster, way_xy
from regions import REGION

BROADLEAF, CONIFER, PALM, SMALL = 0, 1, 2, 3
GREEN = {"park", "garden", "common", "recreation_ground", "nature_reserve", "golf_course", "pitch", "playground"}


def tree_points(terrain, footprints: list) -> dict[tuple[int, int], np.ndarray]:
    """Columns x, z, height, kind for each 2 km square."""
    city = boundary()
    x0, z0, x1, z1 = (int(v) for v in city.bounds)
    c0, r0, nx, nz = x0 - int(GRID_X0), z0 - int(GRID_Z0), x1 - x0, z1 - z0
    canopy = np.clip(np.nan_to_num(np.array(Lidar("vom").grid[r0 : r0 + nz, c0 : c0 + nx]), nan=0), 0, 32)
    inside = raster([city], x0, z0, nx, nz) > 0
    tidal = ndimage.zoom(terrain.tidal, 5, order=0)[z0 - terrain.z0 :, x0 - terrain.x0 :][:nz, :nx]
    built = raster(footprints, x0, z0, nx, nz) > 0
    canopy[~inside | tidal | built] = 0

    shapes = defaultdict(list)
    for e in osm("areas"):
        t = e.get("tags", {})
        wood = t.get("natural") in ("wood", "scrub") or t.get("landuse") == "forest"
        green = t.get("leisure") in GREEN or t.get("landuse") in ("grass", "recreation_ground", "village_green", "cemetery") or t.get("amenity") == "grave_yard"
        if (wood or green) and (shape := area_of(e)) is not None:
            shapes["wood" if wood else "green"].append(shape)
    wood = raster(shapes["wood"], x0, z0, nx, nz) > 0
    green = raster(shapes["green"], x0, z0, nx, nz) > 0
    streets = [e for e in osm("highways") if e["tags"].get("highway") in (
        "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian")]
    spots = np.concatenate([_dense(way_xy(e)) for e in streets])
    street_tree = cKDTree(spots)

    def at(grid: np.ndarray, xz: np.ndarray) -> np.ndarray:
        return grid[np.clip((xz[:, 1] - z0).astype(int), 0, nz - 1), np.clip((xz[:, 0] - x0).astype(int), 0, nx - 1)]

    # Mapped trees take the height of the crown at their place.
    nodes = [e for e in osm("points") if e.get("tags", {}).get("natural") == "tree"]
    mapped = project([e["lon"] for e in nodes], [e["lat"] for e in nodes])
    keep = at(inside, mapped) & (np.abs(mapped - [(x0 + x1) / 2, (z0 + z1) / 2]) < [nx / 2, nz / 2]).all(1)
    keep &= ~at(built, mapped) & ~at(tidal, mapped)
    mapped, tags = mapped[keep], [e["tags"] for e, k in zip(nodes, keep) if k]
    crown = at(ndimage.maximum_filter(canopy, 5), mapped)
    # No crown in the survey: a tree planted later, or a very young one.
    mapped_h = np.where(crown > 2.4, crown, 4.0)
    mapped_kind = np.array([PALM if "palm" in str(t).lower() or "Trachycarpus" in str(t) or "Cordyline" in str(t)
                            else CONIFER if t.get("leaf_type") == "needleleaved" else -1 for t in tags])

    # Tree tops: local maxima. A tall tree has a wide crown, so it also hides the lower tops close to it.
    soft = ndimage.gaussian_filter(canopy, 1.0)
    top = (soft == ndimage.maximum_filter(soft, 5)) & (soft > 2.3) & (canopy > 3.0) & ~wood
    r, c = np.nonzero(top)
    xz = np.stack([x0 + c + 0.5, z0 + r + 0.5], 1)
    height = ndimage.maximum_filter(canopy, 3)[r, c]
    to_street = street_tree.query(xz, distance_upper_bound=40)[0]
    # Street trees and park trees matter more to the view than trees in back gardens.
    score = height + 9 * (to_street < 9) + 4 * (to_street < 16) + 6 * green[r, c]
    known = cKDTree(mapped)
    free = known.query(xz, distance_upper_bound=12)[0] > np.clip(1.5 + 0.22 * height, 3, 6)
    xz, height, score = xz[free], height[free], score[free]
    order = np.argsort(-score, kind="stable")
    xz, height = xz[order], height[order]
    gap = np.clip(1.8 + 0.30 * height, 3.2, 8.0)
    near = cKDTree(xz)
    alive = np.ones(len(xz), bool)
    for k in range(len(xz)):
        if alive[k]:
            for j in near.query_ball_point(xz[k], gap[k]):
                if j > k:
                    alive[j] = False
    room = AREA.trees - len(mapped)
    xz, height = xz[alive][:room], height[alive][:room]
    print(f"trees: {len(mapped)} from the map, {alive.sum()} tops in the survey, {len(xz)} of them used")

    everything = np.concatenate([mapped, xz])
    tall = np.concatenate([mapped_h, height])
    # A conifer is narrow for its height. The mean canopy in a ring of 3 m tells how wide the crown is.
    ring = np.mean([at(canopy, everything + [3 * np.cos(a), 3 * np.sin(a)]) for a in np.arange(8) * np.pi / 4], axis=0)
    kind = np.where(tall < 4.6, SMALL, np.where((tall > 9) & (ring < 0.15 * tall), CONIFER, BROADLEAF))
    kind[: len(mapped)] = np.where(mapped_kind >= 0, mapped_kind, np.where(mapped_h < 4.6, SMALL, BROADLEAF))
    rows = np.column_stack([everything, tall, kind])
    out = defaultdict(list)
    for row in rows:
        out[(int(row[0] // REGION), int(row[1] // REGION))].append(row)
    return {k: np.array(v) for k, v in out.items()}


def _dense(line: np.ndarray, step: float = 5.0) -> np.ndarray:
    """Points along a line, close enough for a distance query."""
    parts = []
    for a, b in zip(line[:-1], line[1:]):
        n = max(int(np.hypot(*(b - a)) // step), 1)
        parts.append(a + (b - a) * (np.arange(n)[:, None] / n))
    return np.concatenate([*parts, line[-1:]])
