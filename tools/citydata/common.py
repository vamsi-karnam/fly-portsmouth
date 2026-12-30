"""Shared helpers: projection, OpenStreetMap geometry and LiDAR grids."""

from __future__ import annotations

import json
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon
from shapely.ops import linemerge, polygonize, unary_union
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
CACHE = ROOT / "data" / "cache"
OUT = ROOT / "city"
ORIGIN_E, ORIGIN_N = 463000.0, 100000.0

_to_grid = Transformer.from_crs(4326, 27700, always_xy=True)


def project(lon, lat) -> np.ndarray:
    """WGS84 to the game frame. Returns an (n, 2) array of x, z in metres."""
    e, n = _to_grid.transform(np.asarray(lon, float), np.asarray(lat, float))
    return np.stack([np.asarray(e) - ORIGIN_E, ORIGIN_N - np.asarray(n)], axis=-1)


@lru_cache(maxsize=None)
def osm(name: str) -> list[dict]:
    return json.loads((RAW / "osm" / f"{name}.json").read_text("utf-8"))["elements"]


def way_xy(element: dict) -> np.ndarray:
    g = [p for p in element["geometry"] if p]
    return project([p["lon"] for p in g], [p["lat"] for p in g])


def area_of(element: dict) -> Polygon | MultiPolygon | None:
    """Polygon of a closed way or a multipolygon relation, in the game frame."""
    if element["type"] == "way":
        xy = way_xy(element)
        if len(xy) < 4 or np.abs(xy[0] - xy[-1]).max() > 0.05:
            return None
        shape = Polygon(xy)
    else:
        outer, inner = [], []
        for member in element.get("members", []):
            if member["type"] == "way" and member.get("geometry"):
                line = LineString(way_xy(member)) if len(member["geometry"]) > 1 else None
                if line is not None:
                    (inner if member.get("role") == "inner" else outer).append(line)
        if not outer:
            return None
        shape = unary_union(list(polygonize(unary_union(outer))))
        if inner:
            shape = shape.difference(unary_union(list(polygonize(unary_union(inner)))))
    if not shape.is_valid:
        shape = shape.buffer(0)
    return None if shape.is_empty else shape


def polygons(shape) -> list[Polygon]:
    if shape is None or shape.is_empty:
        return []
    if shape.geom_type == "Polygon":
        return [shape]
    return [g for g in getattr(shape, "geoms", []) if g.geom_type == "Polygon"]


@lru_cache(maxsize=1)
def boundary() -> Polygon:
    """The council boundary (the largest part)."""
    return max(polygons(area_of(osm("boundary")[0])), key=lambda p: p.area)


class Lidar:
    """One LiDAR product as a 1 m grid. Cells without data are NaN."""

    E0, N0, E1, N1 = 455000, 95000, 470000, 110000

    def __init__(self, product: str) -> None:
        self.grid = np.full((self.N1 - self.N0, self.E1 - self.E0), np.nan, np.float32)
        self.tiles: list[str] = []
        for path in sorted((RAW / "lidar").glob(f"{product}_*.zip")):
            with zipfile.ZipFile(path) as z:
                names = [n for n in z.namelist() if n.lower().endswith(".tif")]
            for name in names:
                with rasterio.open(f"/vsizip/{path.as_posix()}/{name}") as src:
                    data = src.read(1).astype(np.float32)
                    data[(data < -40) | (data > 1000)] = np.nan
                    if src.nodata is not None:
                        data[data == np.float32(src.nodata)] = np.nan
                    col = int(round(src.bounds.left)) - self.E0
                    row = self.N1 - int(round(src.bounds.top))
                    r0, c0 = max(row, 0), max(col, 0)
                    r1 = min(row + data.shape[0], self.grid.shape[0])
                    c1 = min(col + data.shape[1], self.grid.shape[1])
                    if r1 > r0 and c1 > c0:
                        part = data[r0 - row : r1 - row, c0 - col : c1 - col]
                        view = self.grid[r0:r1, c0:c1]
                        view[:] = np.where(np.isnan(part), view, part)
            self.tiles.append(path.stem)

    def index(self, x, z) -> tuple[np.ndarray, np.ndarray]:
        """Row and column of game positions."""
        col = np.floor(np.asarray(x) + ORIGIN_E - self.E0).astype(int)
        row = np.floor(self.N1 - (ORIGIN_N - np.asarray(z))).astype(int)
        return np.clip(row, 0, self.grid.shape[0] - 1), np.clip(col, 0, self.grid.shape[1] - 1)

    def at(self, x, z) -> np.ndarray:
        r, c = self.index(x, z)
        return self.grid[r, c]


__all__ = ["linemerge"]
