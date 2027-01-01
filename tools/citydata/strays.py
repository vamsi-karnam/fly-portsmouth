"""Outlines that the survey misread: lorries and bridge lanes on a street, and crowns of trees without a mark in the plant layer.

Portsmouth keeps its files, so the game takes its strays out by number (src/core/misread.ts). A new area leaves them out here,
with the same two rules. Only outlines that come from the survey alone are in question, never one of the map.
"""

from __future__ import annotations

import numpy as np
from shapely.geometry import LineString
from shapely.strtree import STRtree

from common import osm, raster, way_xy
from footprints import Building, Row, Surface

WIDTH = dict(motorway=10.5, trunk=7.3, primary=7.0, secondary=6.6, tertiary=6.2, unclassified=5.5, residential=5.5, living_street=5)
# Metres between a cell and the plane through its neighbours, and the share of such cells that makes a crown.
ROUGH, CROWN = 0.7, 0.6


def drop(buildings: list[Building], rows: list[Row], surface: Surface) -> tuple[list[Building], list[Row]]:
    ways = []
    for e in osm("highways"):
        kind = e["tags"].get("highway", "").removesuffix("_link")
        if kind in WIDTH and e["tags"].get("tunnel", "no") == "no" and len(e.get("geometry", [])) > 1:
            ways.append(LineString(way_xy(e)).buffer(WIDTH[kind] / 2, cap_style="flat"))
    for e in osm("rail"):
        if e["type"] == "way" and e.get("tags", {}).get("railway") in ("rail", "narrow_gauge"):
            ways.append(LineString(way_xy(e)).buffer(1.5, cap_style="flat"))
    streets = STRtree(ways)
    mapped = STRtree([b.shape for b in buildings if b.source == "osm"])
    found = dict(street=0, tree=0)

    def stray(shape) -> bool:
        on = sum(shape.intersection(ways[i]).area for i in streets.query(shape, predicate="intersects"))
        if on > 0.2 * shape.area:
            found["street"] += 1
            return True
        if not len(mapped.query(shape, predicate="dwithin", distance=1.0)) and roughness(shape, surface) > CROWN:
            found["tree"] += 1
            return True
        return False

    buildings = [b for b in buildings if b.source == "osm" or not stray(b.shape)]
    rows = [r for r in rows if r.tags or not stray(r.quad(0, r.count))]
    print(f"survey outlines left out: {found['street']} on a street or a railway, {found['tree']} crowns of trees")
    return buildings, rows


def roughness(shape, surface: Surface) -> float:
    """Share of the cells that leave the plane through the three by three cells around them. A roof has few, a crown has many."""
    rs, cs, x0, z0 = surface.window(shape.bounds, 2)
    h = surface.height[rs, cs]
    if min(h.shape) < 5:
        return 0.0
    block = np.lib.stride_tricks.sliding_window_view(h, (3, 3))
    at = np.arange(-1, 2)
    mean = block.mean((2, 3))
    dx, dz = (block * at).sum((2, 3)) / 6, (block * at[:, None]).sum((2, 3)) / 6
    plane = mean[..., None, None] + dx[..., None, None] * at + dz[..., None, None] * at[:, None]
    rough = np.abs(block - plane).max((2, 3)) > ROUGH
    # The squares at the walls hold ground too, and that is no sign of a tree.
    inner = shape.buffer(-1.4)
    if inner.is_empty:
        return 0.0
    inside = raster([inner], x0 + 1, z0 + 1, rough.shape[1], rough.shape[0]) > 0
    return float(rough[inside].mean()) if inside.sum() >= 4 else 0.0
