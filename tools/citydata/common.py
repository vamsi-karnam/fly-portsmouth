"""Shared helpers: projection, OpenStreetMap geometry and LiDAR grids."""

from __future__ import annotations

import json
import os
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import rasterio
import shapely
from affine import Affine
from pyproj import Transformer
from rasterio import features
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

from areas import AREA

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
# The survey tiles are shared by all areas. The map, the counts and the caches have a folder for each area.
SOURCE = RAW / AREA.folder
CACHE = ROOT / "data" / "cache" / AREA.folder
# The build writes here. publish.py then moves the finished files to /city.
BUILD = Path(os.environ.get("FP_CITY_OUT", CACHE / "city-build"))
ORIGIN_E, ORIGIN_N = 463000.0, 100000.0

_to_grid = Transformer.from_crs(4326, 27700, always_xy=True, only_best=False)

# Without the OSTN15 grid file pyproj falls back to a seven-parameter shift that is 1.5 m off here. The error is
# the same (within 0.15 m) over the whole city, so a constant puts the map on the LiDAR. Measured against OSTN15.
OSTN15_FIX_E, OSTN15_FIX_N = -0.95, 1.19


def project(lon, lat) -> np.ndarray:
    """WGS84 to the game frame. Returns an (n, 2) array of x, z in metres."""
    e, n = _to_grid.transform(np.asarray(lon, float), np.asarray(lat, float))
    return np.stack([np.asarray(e) + OSTN15_FIX_E - ORIGIN_E, ORIGIN_N - np.asarray(n) - OSTN15_FIX_N], axis=-1)


@lru_cache(maxsize=None)
def osm(name: str) -> list[dict]:
    return json.loads((SOURCE / "osm" / f"{name}.json").read_text("utf-8"))["elements"]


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
    """The edge of the area that is built in full: the council boundary (the largest part), or the squares of a later area."""
    if AREA.zone:
        return Polygon(AREA.zone)
    return max(polygons(area_of(osm("boundary")[0])), key=lambda p: p.area)


class Lidar:
    """One LiDAR product as a 1 m grid. Cells without data are NaN.

    Reading the zip archives takes about 20 s for each product, so the joined grid is cached in data/cache.
    The cache key holds the names and sizes of the tiles: a new tile makes a new cache by itself.
    """

    E0, N0, E1, N1 = AREA.lidar

    def __init__(self, product: str) -> None:
        paths = sorted(p for p in (RAW / "lidar").glob(f"{product}_*.zip") if p.stem.split("_")[1] in AREA.tiles[product])
        self.tiles = [p.stem for p in paths]
        key = ["v2"] + [[p.name, p.stat().st_size] for p in paths]
        CACHE.mkdir(parents=True, exist_ok=True)
        cache, note = CACHE / f"lidar_{product}.npy", CACHE / f"lidar_{product}.json"
        if cache.exists() and note.exists() and json.loads(note.read_text("utf-8")) == key:
            self.grid = np.load(cache)
            return
        self.grid = np.full((self.N1 - self.N0, self.E1 - self.E0), np.nan, np.float32)
        for path in paths:
            self._add(path)
        np.save(cache, self.grid)
        note.write_text(json.dumps(key), "utf-8")

    def _add(self, path: Path) -> None:
        with zipfile.ZipFile(path) as z:
            # The vegetation archives also hold a hill-shade picture ("_HS_"), which is not data.
            names = [n for n in z.namelist() if n.lower().endswith(".tif") and "_HS_" not in n]
        for name in names:
            with rasterio.open(f"/vsizip/{path.as_posix()}/{name}") as src:
                data = src.read(1).astype(np.float32)
                data[(data < -40) | (data > 70000)] = np.nan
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

    def index(self, x, z) -> tuple[np.ndarray, np.ndarray]:
        """Row and column of game positions."""
        col = np.floor(np.asarray(x) - GRID_X0).astype(int)
        row = np.floor(np.asarray(z) - GRID_Z0).astype(int)
        return np.clip(row, 0, self.grid.shape[0] - 1), np.clip(col, 0, self.grid.shape[1] - 1)

    def at(self, x, z) -> np.ndarray:
        r, c = self.index(x, z)
        return self.grid[r, c]


# Game position of the north-west corner of the LiDAR grid. Row = z - GRID_Z0, column = x - GRID_X0.
GRID_X0, GRID_Z0 = Lidar.E0 - ORIGIN_E, ORIGIN_N - Lidar.N1


def raster(shapes, x0: float, z0: float, nx: int, nz: int, step: float = 1.0, dtype=np.uint8) -> np.ndarray:
    """Burn shapes, or (shape, value) pairs, into a grid. A cell belongs to a shape when its centre is inside."""
    shapes = [s for s in shapes if not (s[0] if isinstance(s, tuple) else s).is_empty]
    if not shapes:
        return np.zeros((nz, nx), dtype)
    if nx * nz * len(shapes) < 60000 and not isinstance(shapes[0], tuple):
        # The rasteriser needs several milliseconds to start. For one building a direct point test is far quicker.
        gx, gz = np.meshgrid(x0 + step * (np.arange(nx) + 0.5), z0 + step * (np.arange(nz) + 0.5))
        out = np.zeros(nx * nz, bool)
        for shape in shapes:
            shapely.prepare(shape)
            out |= shapely.contains_xy(shape, gx.ravel(), gz.ravel())
        return out.reshape(nz, nx).astype(dtype)
    return features.rasterize(shapes, (nz, nx), transform=Affine(step, 0, x0, 0, step, z0), fill=0, dtype=dtype)


# The map draws a coast line around the broken Mulberry caisson in Langstone Harbour. It is a wreck with the sea inside and no
# land, and its walls are a model of the game.
# The files of Portsmouth keep the line: the square belongs to the island.
WRECKS = {481207690} if AREA.rural else set()


def mapped_coast() -> list[LineString]:
    return [LineString(way_xy(e)) for e in osm("areas") if e.get("tags", {}).get("natural") == "coastline" and e["id"] not in WRECKS]


@lru_cache(maxsize=1)
def sea_area():
    """The part of the map outside the coast line (mean high water): sea, harbours, creeks, beaches and mud.

    OpenStreetMap draws the coast with the land on the left, which tells the two sides apart.
    """
    coast = mapped_coast()
    frame = box(*AREA.frame)
    faces = polygonize(unary_union(coast + [frame.exterior]).intersection(frame))
    parts = [LineString(p) for line in coast for p in zip(line.coords[:-1], line.coords[1:])]
    tree, sea = STRtree(parts), []
    for face in faces:
        ring = np.array(face.exterior.coords)
        middle, votes = (ring[:-1] + ring[1:]) / 2, 0
        for m in middle[:: max(1, len(middle) // 60)]:
            near = parts[tree.nearest(Point(m))]
            if near.distance(Point(m)) > 0.05:
                continue
            a, b = np.array(near.coords)
            left = np.array([b[1] - a[1], a[0] - b[0]])
            votes += -1 if face.contains(Point(m + left / np.hypot(*left) * 0.5)) else 1
        if votes > 0:
            sea.append(face)
    return unary_union(sea)
