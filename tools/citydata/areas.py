"""The areas of the game. Each one is built on its own from the same kind of sources with the same steps.

Choose one with the environment variable FP_AREA. Without it the scripts work on Portsmouth, exactly as they did before
there was a second area. All areas share one frame: x = easting - 463000, z = -(northing - 100000).
"""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Area:
    name: str
    # Folders below data/raw, data/cache and city. Portsmouth keeps the places that it always had.
    folder: str
    # Part of the national grid that the survey grids cover: east, north, east, north.
    lidar: tuple[int, int, int, int]
    # Survey tiles by product.
    tiles: dict[str, tuple[str, ...]]
    # Height grids: x0, z0, step, nx, nz.
    fine: tuple[int, int, int, int, int]
    far: tuple[int, int, int, int, int]
    # The mapped coast is complete inside this frame: x, z, x, z.
    frame: tuple[int, int, int, int]
    # OpenStreetMap download: south, west, north, east.
    bbox: str
    # Department for Transport: id of the authority and name of the file.
    counts: tuple[int, str]
    # The part that is built in full, x and z. None: the boundary of the council.
    zone: tuple[tuple[float, float], ...] | None = None
    # Where the wind turns the gull back. None: the same line.
    edge: tuple[tuple[float, float], ...] | None = None
    # Roads and ground areas stop here: x, z, x, z. None: no limit. The area beside it has the rest.
    reach: tuple[int, int, int, int] | None = None
    # Streets of the neighbour that go on behind the line between the areas: x, z, x, z.
    joint: tuple[int, int, int, int] | None = None
    # Buoys belong to the area with their square.
    water: tuple[int, int, int, int] = (-5200, -7200, 6300, 4200)
    # Paths near the shore can be a promenade here: x from, x to, z from.
    promenade: tuple[int, int, int] = (-200, 5600, 700)
    # Most trees that the files hold.
    trees: int = 26000
    # Farmland, holiday parks and a small railway: the country has some rules of its own.
    rural: bool = False


CITY_TILES = ("SU6000", "SZ6095", "SU6500", "SZ6595", "SU6005", "SU6505")
WEST_TILES = ("SU5500", "SU5505")
# The harbour mouth and Langstone Harbour lie on tiles of the city. The others are new.
SEAM_TILES = ("SU6500", "SZ6595", "SU6505")
ISLAND_TILES = ("SU7000", "SZ7095", "SU7005")
EAST_TILES = ("SU7500", "SZ7595", "SU7505")

AREAS = {
    "portsmouth": Area(
        name="portsmouth",
        folder="",
        lidar=(455000, 95000, 470000, 110000),
        tiles=dict(dtm=CITY_TILES + WEST_TILES, dsm=CITY_TILES + WEST_TILES, vom=CITY_TILES, intensity=CITY_TILES),
        fine=(-5200, -7600, 10, 1161, 1321),
        far=(-12000, -12000, 100, 241, 291),
        frame=(-6700, -9500, 7300, 5900),
        bbox="50.742,-1.185,50.868,-1.005",
        counts=(82, "aadf_portsmouth_2025.json"),
    ),
    # Hayling Island with both harbours and the waterfront of Langstone. Thorney Island and East Head are only for the view.
    "hayling": Area(
        name="hayling",
        folder="hayling",
        lidar=(467000, 95000, 480000, 108000),
        tiles=dict(
            dtm=SEAM_TILES + ISLAND_TILES + EAST_TILES,
            dsm=SEAM_TILES + ISLAND_TILES + EAST_TILES,
            # The national survey of 2020 has no trees and no brightness for the eastern tiles.
            vom=SEAM_TILES + ISLAND_TILES,
            intensity=SEAM_TILES + ISLAND_TILES,
        ),
        fine=(5300, -7100, 10, 791, 1041),
        far=(6000, -12000, 100, 181, 211),
        frame=(4700, -7900, 16900, 4900),
        bbox="50.752,-1.045,50.866,-0.865",
        counts=(65, "aadf_hampshire_2025.json"),
        # Whole squares of 500 m, like the line between the files of the two areas in src/core/areas.ts. The tip of Eastney lies
        # in them too, so that each square has one owner. The south of Havant behind them is a simple background.
        zone=((6500, -5500), (13000, -5500), (13000, 3000), (5500, 3000), (5500, -3000), (6000, -3000), (6000, -5000), (6500, -5000)),
        # It begins well inside Portsmouth and the Solent, so there is no line between the areas.
        edge=((5000, -3300), (5600, -4500), (6900, -4870), (8250, -4870), (8560, -5090), (9120, -5090), (9420, -4830), (10900, -4700),
              (11900, -4450), (12330, -3600), (12420, -1800), (12330, -400), (12480, 600), (12480, 1900), (11800, 2750), (9000, 2800),
              (6400, 2900), (5000, 2600), (4200, 2300), (4200, 700), (5000, 500), (5300, -400), (5300, -2400)),
        reach=(5300, -6400, 13900, 3900),
        # Farlington and Bedhampton, as far as the files of Portsmouth show them.
        joint=(5900, -6900, 6620, -5200),
        water=(5500, -7000, 12900, 4200),
        promenade=(6000, 12500, 700),
        trees=18000,
        rural=True,
    ),
}

AREA = AREAS[os.environ.get("FP_AREA", "portsmouth")]
