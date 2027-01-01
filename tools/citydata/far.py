"""Coarse heights around the city: Gosport, Portsdown, Hayling and the Isle of Wight on the horizon.

LiDAR covers the first kilometres. Beyond it there is no survey in this project, so the land is a smooth surface
through a few well-known heights. It is only for the view: the player cannot fly that far.
"""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from scipy.interpolate import RBFInterpolator
from shapely.geometry import Polygon, box

from areas import AREA
from common import Lidar, raster, sea_area
from terrain import FAR, join, neighbour

# Outlines in British National Grid, hundreds of metres (easting without its first digit 4, northing), read from the general shape of the coast.
WIGHT = [(445, 966), (495, 965), (503, 958), (513, 962), (523, 957), (536, 950), (541, 940), (551, 933), (557, 929), (566, 928), (576, 929),
         (586, 930), (594, 929), (604, 926), (615, 924), (621, 921), (629, 917), (632, 911), (633, 904), (637, 899), (637, 893), (632, 890),
         (636, 887), (642, 888), (651, 884), (658, 878), (655, 872), (648, 867), (641, 861), (640, 855), (632, 853), (620, 852), (608, 847),
         (598, 838), (588, 826), (584, 815), (445, 815)]
HAYLING = [(713, 1038), (709, 1026), (712, 1015), (705, 1005), (697, 1003), (688, 998), (690, 992), (703, 988), (720, 984), (738, 981),
           (748, 984), (742, 992), (738, 1003), (741, 1012), (735, 1025), (727, 1036)]
MAINLAND_EAST = [(696, 1130), (696, 1052), (706, 1049), (716, 1050), (727, 1052), (739, 1050), (748, 1046), (752, 1030), (770, 1030), (770, 1130)]
MAINLAND_WEST = [(445, 1130), (445, 1052), (480, 1050), (497, 1042), (520, 1032), (536, 1023), (548, 1013), (560, 1003), (572, 993), (580, 990), (580, 1130)]
MAINLAND_NORTH = [(440, 1130), (440, 1098), (770, 1098), (770, 1130)]
# The land south of Chichester, and the downs behind it.
MANHOOD = [(769, 1130), (769, 1000), (781, 980), (797, 967), (808, 959), (826, 947), (843, 932), (852, 919), (862, 926), (872, 942), (880, 960), (880, 1130)]
# Known heights: easting, northing (hundreds of metres), metres above sea level.
HEIGHTS = [
    # The chalk ridge from Culver to Arreton, and the lower clay country north of it.
    (640, 856, 95), (632, 857, 104), (623, 858, 100), (614, 860, 45), (607, 866, 98), (600, 868, 124), (590, 870, 112), (580, 874, 130),
    (570, 875, 126), (560, 873, 122), (550, 873, 128), (540, 873, 133), (528, 871, 116), (515, 868, 98), (500, 867, 80), (470, 868, 100),
    (600, 912, 42), (590, 918, 38), (580, 915, 58), (570, 912, 62), (585, 900, 50), (600, 895, 45), (565, 898, 55), (550, 915, 45),
    (540, 925, 38), (530, 940, 42), (520, 947, 52), (510, 940, 50), (500, 920, 45), (500, 895, 40), (530, 890, 42), (615, 912, 36),
    (622, 905, 40), (625, 895, 32), (612, 882, 6), (622, 876, 3), (608, 875, 40), (640, 876, 26), (650, 877, 24), (610, 852, 14),
    (590, 850, 22), (575, 850, 32), (560, 850, 40), (540, 845, 48), (520, 845, 55), (580, 835, 60), (570, 820, 150), (550, 820, 160), (530, 825, 90),
    (700, 1000, 3), (720, 1000, 5), (730, 990, 4), (720, 1020, 6), (730, 1025, 5),
    (710, 1065, 10), (730, 1065, 12), (750, 1060, 9), (710, 1085, 35), (735, 1090, 45), (750, 1100, 55), (700, 1110, 58), (730, 1125, 75),
    (560, 1015, 9), (550, 1030, 10), (535, 1040, 14), (520, 1055, 20), (545, 1060, 16), (500, 1065, 28), (470, 1080, 38), (530, 1085, 35),
    (550, 1090, 32), (520, 1115, 48), (570, 1115, 50), (610, 1115, 48), (650, 1115, 52), (680, 1120, 66), (480, 1120, 42),
]

EAST = [
    (780, 990, 4), (800, 980, 5), (820, 965, 4), (845, 945, 6), (853, 928, 8), (865, 950, 3), (830, 990, 6), (860, 980, 6), (790, 1010, 5), (820, 1015, 7), (850, 1020, 10),
    (780, 1045, 6), (800, 1048, 8), (830, 1050, 14), (860, 1055, 22), (760, 1075, 14), (790, 1075, 24), (820, 1080, 42), (850, 1085, 60), (735, 1105, 50), (755, 1110, 75),
    (780, 1110, 95), (807, 1110, 206), (795, 1120, 140), (825, 1115, 165), (850, 1115, 130), (870, 1110, 170),
]
if AREA.rural:
    HEIGHTS += EAST


def place(e: float, n: float) -> tuple[float, float]:
    return 400000 + e * 100 - 463000, 100000 - n * 100


def frame(points) -> Polygon:
    return Polygon([place(e, n) for e, n in points])


def heights(dtm: Lidar) -> np.ndarray:
    x0, z0, step, nx, nz = FAR
    gx, gz = np.meshgrid(x0 + step * np.arange(nx), z0 + step * np.arange(nz))
    e, n = gx + 463000, 100000 - gz
    grid = lambda shapes: raster(shapes, x0 - step / 2, z0 - step / 2, nx, nz, step) > 0  # noqa: E731

    # Mean of the survey around each point, so one tree or quarry does not make a hill.
    survey = np.full(gx.shape, np.nan)
    inside = (e >= Lidar.E0 + 60) & (e < Lidar.E1 - 60) & (n >= Lidar.N0 + 60) & (n < Lidar.N1 - 60)
    around = [dtm.at(gx[inside] + i, gz[inside] + j) for i in (-40, 0, 40) for j in (-40, 0, 40)]
    with np.errstate(all="ignore"):
        import warnings

        warnings.simplefilter("ignore", RuntimeWarning)
        survey[inside] = np.nanmedian(np.stack(around), axis=0)

    mapped = grid([box(*AREA.frame)])
    sea = grid([sea_area()]) & mapped
    guess = grid([frame(p) for p in (WIGHT, HAYLING, MAINLAND_EAST, MAINLAND_WEST, MAINLAND_NORTH, *([MANHOOD] if AREA.rural else []))])
    known = np.isfinite(survey) & (gz < 4000)
    land = np.where(mapped, ~sea, np.where(known, survey > 0.8, guess))

    # A smooth surface through the known heights, the survey near its edge, and low ground along the coasts.
    use = known & land & ((gx + gz) // step % 7 == 0) & (gz // step % 6 == 0)
    coast = land & ~ndimage.binary_erosion(land, border_value=1) & ((gx // step + gz // step) % 4 == 0) & ~known
    points = np.concatenate([[place(*p[:2]) for p in HEIGHTS], np.stack([gx[use], gz[use]], 1), np.stack([gx[coast], gz[coast]], 1)])
    values = np.concatenate([[p[2] for p in HEIGHTS], survey[use], np.full(coast.sum(), 5.0)])
    model = RBFInterpolator(points / 1000, values, neighbors=40, kernel="linear", smoothing=0.02)
    empty = land & ~known
    h = np.where(known, survey, 0.0)
    h[empty] = model(np.stack([gx[empty], gz[empty]], 1) / 1000)
    # Small hills and valleys, so that the ridge does not look like a sheet.
    noise = ndimage.gaussian_filter(np.random.default_rng(5).normal(size=h.shape), 4)
    h = np.where(empty, h * (1 + 0.12 * noise / noise.std()), h)
    h = np.where(land, np.maximum(h, 3.0), h)
    # No step where the survey ends.
    soft = ndimage.gaussian_filter(np.where(land, h, 0), 1.5) / np.maximum(ndimage.gaussian_filter(land.astype(float), 1.5), 1e-3)
    seam = ndimage.binary_dilation(empty, iterations=3) & land
    h = np.where(seam, np.maximum(soft, 3.0), h)

    offshore = ndimage.distance_transform_edt(~land) * step
    # South of the city the survey shows the water of other tides, not banks.
    flats = ~land & known & (survey > -1.4) & ((gz < 1500) | (gx > 4800) & (gz < 3500))
    h = np.where(land, h, np.where(flats, survey, np.maximum(-3.0 - offshore / 60, -14.0)))
    if not AREA.reach:
        return h
    # The far land of Portsmouth goes on around this grid, so its border has the same heights.
    _, _, grid_there, there = neighbour()
    border = (gx <= x0) | (gz >= z0 + step * (nz - 1))
    return join(h, FAR, there, grid_there, border, 900)
