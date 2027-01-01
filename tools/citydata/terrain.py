"""Terrain: LiDAR ground heights on land, survey heights on beaches and mud, and a modelled sea bed.

The survey was flown near low water, so mud flats and beaches are real. Under water the laser only sees the
surface (about -1.8 to -2.2 m), so the bed below that level is a simple model: it falls away from natural
shores and is deep right up to quay walls.
"""

from __future__ import annotations

import subprocess
from functools import lru_cache

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

import fpb
from areas import AREA
from common import CACHE, GRID_X0, GRID_Z0, ROOT, Lidar, area_of, boundary, osm, polygons, raster, sea_area, way_xy

# x0, z0, step, nx, nz
FINE, FAR = AREA.fine, AREA.far
WORK = 5  # metres between the nodes of the working grid

# The sea level in the game goes up to +2.6 m. Land behind the coast line is never lower than this.
DRY_LAND = 2.7
SURVEY_WATER = -1.6

# Closed or tidal docks that the coast line does not follow.
DOCK_NAMES = ("Basin", "Lock", "North Camber", "South Camber")

# Streets that must stay whole where they run along the shore.
STREETS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "pedestrian",
           "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}


def soft_floor(h: np.ndarray) -> np.ndarray:
    """Lift low land gently above the highest tide. Heights above 3.2 m stay exact."""
    return np.where(h >= 3.2, h, DRY_LAND + 0.5 * np.exp((np.minimum(h, 3.2) - 3.2) / 0.5))


@lru_cache(maxsize=1)
def neighbour() -> tuple[tuple, np.ndarray, tuple, np.ndarray]:
    """Fine and far heights of Portsmouth, exactly as the game reads them from /city."""
    plain = CACHE / "portsmouth-terrain.bin"
    subprocess.run(["node", str(ROOT / "tools/citydata/seam.ts"), str(ROOT / "city/terrain.fpb"), str(plain)], check=True)
    meta, columns = fpb.read_plain(plain)
    return meta["fine"], fpb.unpack_grid(columns, "h", *meta["fine"][3:]), meta["far"], fpb.unpack_grid(columns, "far", *meta["far"][3:])


def join(own: np.ndarray, grid, other: np.ndarray, other_grid, theirs: np.ndarray, width: float) -> np.ndarray:
    """Take the heights of the neighbour where the ground is his, and change over to the own ones within a short way.

    The two grids have the same nodes where both exist.
    """
    x0, z0, step, nx, nz = grid
    px, pz, _, pnx, pnz = other_grid
    i, j = np.meshgrid((x0 - px) // step + np.arange(nx), (z0 - pz) // step + np.arange(nz))
    have = (i >= 0) & (j >= 0) & (i < pnx) & (j < pnz)
    values = np.where(have, other[np.clip(j, 0, pnz - 1), np.clip(i, 0, pnx - 1)], own)
    away = ndimage.distance_transform_edt(~(theirs & have)) * step
    share = np.where(have, np.clip(1 - away / width, 0, 1), 0)
    return own + (values - own) * share


def join_fine(fine: np.ndarray) -> np.ndarray:
    grid, heights, _, _ = neighbour()
    x0, z0, step, nx, nz = FINE
    gx, gz = np.meshgrid(x0 + step * np.arange(nx), z0 + step * np.arange(nz))
    # The line between the files of the two areas, see src/core/areas.ts.
    return join(fine, FINE, heights, grid, (gx <= 5500) | (gx <= 6000) & (gz <= -3000), 120)


def dock_area():
    """Docks, basins and marinas inside the coast line. Some have lock gates, but the game fills them all with sea."""
    docks = []
    for e in osm("areas"):
        t = e.get("tags", {})
        dock = t.get("natural") == "water" and (
            t.get("name", "").endswith(DOCK_NAMES) or t.get("name", "").startswith(("Basin", "8 Dock"))
        )
        marina = t.get("leisure") == "marina" and t.get("name") in (None, "Port Solent Marina") and e["id"] == 23224461
        if dock or marina:
            shape = area_of(e)
            if shape is not None:
                docks.append(shape.buffer(1.0))
    basins = unary_union(docks)
    # A lock is mapped as a canal, up to its gates. It must reach the open water, or a thin plate of land closes its mouth.
    canals = [area_of(e) for e in osm("areas") if e.get("tags", {}).get("water") in ("canal", "lock")]
    mouths = sea_area().buffer(9)
    return unary_union([basins, *(c.buffer(1.0).union(c.buffer(9).intersection(mouths)) for c in canals if c is not None and c.distance(basins) < 3)])


def tagged(*pairs: tuple[str, set[str]]) -> list[Polygon]:
    out = []
    for e in osm("areas"):
        t = e.get("tags", {})
        if any(t.get(k) in values for k, values in pairs):
            out += polygons(area_of(e))
    return out


class Terrain:
    """Heights on a 5 m working grid, and the exact surface that the game shows."""

    def __init__(self, dtm: Lidar) -> None:
        self.x0, self.z0 = FINE[0], FINE[1]
        self.nx, self.nz = (FINE[3] - 1) * FINE[2] // WORK + 1, (FINE[4] - 1) * FINE[2] // WORK + 1
        docks = dock_area()
        self.tidal_shape = unary_union([sea_area(), docks])
        self.tidal = self._nodes([self.tidal_shape]) > 0
        self.docks = self._nodes([docks]) > 0
        land, sea = self._block_heights(dtm)
        self.survey_land = land
        self.h = self._land(land)
        bed = self._bed(sea)
        self.h = np.where(self.tidal, bed, self.h)
        self._lakes()
        self._banks(dtm)
        s = FINE[2] // WORK
        self.fine_tidal = self.tidal[::s, ::s]
        fine = self._outside(self.h[::s, ::s])
        self.columns, self.fine = fpb.pack_grid("h", join_fine(fine) if AREA.reach else fine, DRY_LAND)

    def _outside(self, fine: np.ndarray) -> np.ndarray:
        """Outside the council boundary nobody lands. Slightly smoother land there halves its size in the file."""
        x0, z0, step, nx, nz = FINE
        land = ~self.fine_tidal
        smooth = ndimage.gaussian_filter(np.where(land, fine, 0), 1.6) / np.maximum(ndimage.gaussian_filter(land.astype(float), 1.6), 1e-3)
        near = raster([boundary().buffer(150)], x0 - step / 2, z0 - step / 2, nx, nz, step) > 0
        return np.where(land & ~near, np.where(fine >= DRY_LAND, np.maximum(smooth, DRY_LAND), smooth), fine)

    def _nodes(self, shapes) -> np.ndarray:
        return raster(shapes, self.x0 - WORK / 2, self.z0 - WORK / 2, self.nx, self.nz, WORK)

    def _block_heights(self, dtm: Lidar) -> tuple[np.ndarray, np.ndarray]:
        """Survey height of the land part and of the sea part of each 5 m cell.

        The map and the survey differ by 1 to 2 m at quay walls. High land pixels and low sea pixels are the safe
        choice there, because they keep the top of the quay level and the water open.
        """
        w, h = self.nx * WORK, self.nz * WORK
        px, pz = self.x0 - 2, self.z0 - 2
        block = np.full((h, w), np.nan, np.float32)
        r0, c0 = pz - int(GRID_Z0), px - int(GRID_X0)
        r1, c1 = min(r0 + h, dtm.grid.shape[0]), min(c0 + w, dtm.grid.shape[1])
        block[: r1 - r0, : c1 - c0] = dtm.grid[r0:r1, c0:c1]
        water = raster([self.tidal_shape], px, pz, w, h) > 0
        cells = lambda a: a.reshape(self.nz, WORK, self.nx, WORK).swapaxes(1, 2).reshape(self.nz, self.nx, -1)  # noqa: E731
        block, water = cells(block), cells(water)

        def quantile(values: np.ndarray, q: float) -> np.ndarray:
            count = np.isfinite(values).sum(-1)
            ordered = np.sort(values, -1)
            pick = np.clip((q * (count - 1)).round().astype(int), 0, WORK * WORK - 1)
            return np.where(count > 0, np.take_along_axis(ordered, pick[..., None], -1)[..., 0], np.nan)

        return quantile(np.where(water, np.nan, block), 0.6), quantile(np.where(water, block, np.nan), 0.3)

    def _land(self, land: np.ndarray) -> np.ndarray:
        gaps = np.isnan(land)
        near = ndimage.distance_transform_edt(gaps, return_distances=False, return_indices=True)
        h = land[tuple(near)]
        # Beyond the survey the land fades to a plain 6 m plateau (Alverstoke and Browndown).
        far = ndimage.distance_transform_edt(gaps) * WORK
        h = np.where(far > 60, h + (6.0 - h) * np.clip((far - 60) / 400, 0, 1), h)

        shore = tagged(("natural", {"beach", "shingle", "sand", "mud", "wetland", "bare_rock"}))
        self.shore = self._nodes(shore) > 0
        inland = ~self.tidal & ~self.shore
        away = ndimage.distance_transform_edt(inland) * WORK
        # The quay stays level up to its edge: a cell at the wall takes the height just behind it.
        firm = np.where(inland, h, -np.inf)
        behind = ndimage.maximum_filter(np.where(inland & (away > WORK), firm, -np.inf), 5)
        edge = inland & (ndimage.distance_transform_edt(~self.tidal) * WORK <= 7.5)
        step = behind - h
        h = np.where(edge & np.isfinite(behind) & (step > 0.4) & (step < 4) & (behind > 2.4), behind, h)
        blend = np.clip(away / 15.0, 0, 1)
        lifted = soft_floor(h)
        return np.where(inland, h + (lifted - h) * np.where(h > 1.9, 1.0, blend), h)

    def _bed(self, sea: np.ndarray) -> np.ndarray:
        x = self.x0 + WORK * np.arange(self.nx)
        z = self.z0 + WORK * np.arange(self.nz)
        gx, gz = np.meshgrid(x, z)
        offshore = ndimage.distance_transform_edt(self.tidal | self.shore) * WORK
        wet = np.isnan(sea) | (sea < SURVEY_WATER)
        # In the Solent some flight strips were flown at a higher tide. Away from the beach that is water, not a bank.
        # Off Hayling Island the banks at the two harbour mouths are real.
        if not AREA.rural:
            wet |= (gz > 1500) & (gx < 4800) & (offshore > 130)
            wet |= (gz > 2600) & (offshore > 600)
        wet = (wet | self.docks) & self.tidal
        # A map line that is 2 m off leaves slices of quay on the water side. They are not a shore. A salt marsh in front of
        # a sea wall is lower than a quay: it reaches up to the highest tides.
        quay = 2.2 if AREA.rural else 0.8
        wall = ndimage.distance_transform_edt(~(~self.tidal & ~self.shore & (self.h > 2.4))) * WORK
        wet |= self.tidal & ~self.shore & (wall <= 7.5) & (np.nan_to_num(sea, nan=9) > quay)
        # Boats and pontoons leave small bumps in the water surface.
        wet = (wet | ndimage.binary_closing(wet, iterations=2)) & self.tidal
        dry = self.tidal & ~wet
        blobs, count = ndimage.label(dry)
        size = ndimage.sum_labels(dry, blobs, np.arange(count + 1))
        dry &= size[blobs] > 12
        wet = self.tidal & ~dry

        gentle = dry | (self.shore & ~self.tidal)
        distance = ndimage.distance_transform_edt(~gentle) * WORK
        solent = np.clip((gz - 1200) / 1500, 0, 1)
        deep = 8.0 + 5.0 * solent
        bed = SURVEY_WATER - 0.2 - deep * (1 - np.exp(-distance / 85.0))
        bed = np.where((wall < 25) & (distance > 12) | self.docks, np.minimum(bed, -5.5), bed)
        bed = np.where(wet, bed, np.where(np.isnan(sea), -2.0, sea))
        smooth = ndimage.gaussian_filter(np.where(self.tidal, bed, 0), 1.5) / np.maximum(
            ndimage.gaussian_filter(self.tidal.astype(np.float32), 1.5), 1e-3)
        smooth = np.where(wall < 25, np.minimum(smooth, bed), smooth)
        self.wet = wet
        return np.where(wet, np.minimum(smooth, SURVEY_WATER), bed)

    def _banks(self, dtm: Lidar) -> None:
        """Where a street runs along the shore, the slope to the sea starts behind it.

        The shore crosses the cells of the grid, so without this the sea cuts notches into the street.
        """
        x0, z0, step, nx, nz = FINE
        s = step // WORK
        bank = np.full((nz, nx), -np.inf)
        for e in osm("highways"):
            t = e.get("tags", {})
            if t.get("highway") not in STREETS or t.get("bridge", "no") != "no" or t.get("tunnel", "no") != "no":
                continue
            line = LineString(way_xy(e))
            at = np.arange(0, line.length + 3, 3.0)
            points = lambda d: shapely.get_coordinates(shapely.line_interpolate_point(line, d))  # noqa: B023, E731
            p, ahead = points(at), points(at + 1) - points(np.maximum(at - 1, 0))
            side = np.stack([ahead[:, 1], -ahead[:, 0]], 1) / np.maximum(np.hypot(*ahead.T), 1e-6)[:, None]
            level = np.nan_to_num(dtm.at(*p.T), nan=-9)
            for offset in (-5, 0, 5):
                i, j = ((p + side * offset - (x0, z0)) // step).astype(int).T
                # Lower streets are slipways and hards. The tide covers them in reality too.
                use = (level > 2.0) & (i >= 0) & (j >= 0) & (i < nx - 1) & (j < nz - 1)
                for di, dj in ((0, 0), (1, 0), (0, 1), (1, 1)):
                    np.maximum.at(bank, (j[use] + dj, i[use] + di), soft_floor(level[use]))
        raised = self.tidal[::s, ::s] & ~self.docks[::s, ::s] & np.isfinite(bank)
        self.h[::s, ::s] = np.where(raised, np.maximum(self.h[::s, ::s], bank), self.h[::s, ::s])
        print(f"banks: {raised.sum()} grid points beside streets raised")

    def _lakes(self) -> None:
        """Lakes and moats lie a little below their banks. The game paints them at terrain height."""
        self.lakes = np.zeros_like(self.tidal)
        for e in osm("areas"):
            t = e.get("tags", {})
            if t.get("natural") != "water" and t.get("landuse") not in ("reservoir", "basin"):
                continue
            for p in polygons(area_of(e)):
                if p.area < 150 or self.tidal_shape.contains(p.representative_point()):
                    continue
                x0, z0, x1, z1 = p.bounds
                c0, c1 = int((x0 - self.x0) // WORK) - 4, int((x1 - self.x0) // WORK) + 6
                r0, r1 = int((z0 - self.z0) // WORK) - 4, int((z1 - self.z0) // WORK) + 6
                if c0 < 0 or r0 < 0 or c1 > self.nx or r1 > self.nz:
                    continue
                window = (slice(r0, r1), slice(c0, c1))
                shape = (r1 - r0, c1 - c0)
                ox, oz = self.x0 + c0 * WORK - WORK / 2, self.z0 + r0 * WORK - WORK / 2
                inside = raster([p], ox, oz, shape[1], shape[0], WORK) > 0
                bank = (raster([p.buffer(9)], ox, oz, shape[1], shape[0], WORK) > 0) & ~inside & ~self.tidal[window]
                if not inside.any() or not bank.any():
                    continue
                level = max(float(np.percentile(self.h[window][bank], 15)) - 0.5, DRY_LAND - 0.1)
                self.h[window] = np.where(inside & ~self.tidal[window], level, self.h[window])
                self.lakes[window] |= inside

    def at(self, x, z) -> np.ndarray:
        """Height of the surface that the game draws: bilinear on the 10 m grid."""
        x0, z0, step, nx, nz = FINE
        fx = np.clip((np.asarray(x, float) - x0) / step, 0, nx - 1.001)
        fz = np.clip((np.asarray(z, float) - z0) / step, 0, nz - 1.001)
        ix, iz = fx.astype(int), fz.astype(int)
        tx, tz, h = fx - ix, fz - iz, self.fine
        return (h[iz, ix] * (1 - tx) + h[iz, ix + 1] * tx) * (1 - tz) + (h[iz + 1, ix] * (1 - tx) + h[iz + 1, ix + 1] * tx) * tz
