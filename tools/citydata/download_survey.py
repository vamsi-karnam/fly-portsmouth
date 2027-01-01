"""Download Environment Agency survey tiles that cover Portsmouth and Hayling Island.

Source: Defra Survey Data Download (https://environment.data.gov.uk/survey).
Licence: Open Government Licence v3.0.
Attribution: (c) Environment Agency copyright and/or database right 2022. All rights reserved.

The portal serves 5 km tiles and supports several tiles for a small area. This script asks
for one tile at a time, pauses between requests, and skips files that are already complete.

Usage:
    python tools/citydata/download_survey.py lidar
    python tools/citydata/download_survey.py intensity
    python tools/citydata/download_survey.py hayling
"""

from __future__ import annotations


import http.client
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

from areas import CITY_TILES, EAST_TILES, ISLAND_TILES, WEST_TILES

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
BASE = "https://environment.data.gov.uk/tiles/collections/survey"

# 5 km British National Grid tiles: CITY_TILES touch the Portsmouth council boundary. WEST_TILES are the harbour, Gosport and
# Portchester, for the terrain and the simple buildings outside the boundary. ISLAND_TILES and EAST_TILES belong to Hayling Island.

PRODUCTS = {
    "lidar": [
        ("dtm", "lidar_composite_dtm/2022/1", CITY_TILES + WEST_TILES),
        ("dsm", "lidar_composite_last_return_dsm/2022/1", CITY_TILES + WEST_TILES),
        ("vom", "national_lidar_programme_vom/2020/1", CITY_TILES),
    ],
    # Return intensity separates dark slate and felt roofs from bright clay tiles.
    "intensity": [
        ("intensity", "national_lidar_programme_intensity/2020/1", CITY_TILES),
    ],
    "hayling": [
        ("dtm", "lidar_composite_dtm/2022/1", ISLAND_TILES + EAST_TILES),
        ("dsm", "lidar_composite_last_return_dsm/2022/1", ISLAND_TILES + EAST_TILES),
        ("vom", "national_lidar_programme_vom/2020/1", ISLAND_TILES),
        ("intensity", "national_lidar_programme_intensity/2020/1", ISLAND_TILES),
    ],
}

PAUSE_SECONDS = 8
RETRIES = 5


def is_complete(path: Path) -> bool:
    """True when the file is a readable zip archive."""
    if not path.exists():
        return False
    try:
        with zipfile.ZipFile(path) as archive:
            return len(archive.infolist()) > 0
    except zipfile.BadZipFile:
        return False


def fetch(url: str, target: Path) -> None:
    partial = target.with_suffix(".part")
    for attempt in range(1, RETRIES + 1):
        try:
            started = time.time()
            request = urllib.request.Request(url, headers={"User-Agent": "citydata-build/1.0"})
            with urllib.request.urlopen(request, timeout=600) as response, open(partial, "wb") as out:
                while chunk := response.read(1 << 20):
                    out.write(chunk)
            partial.replace(target)
            if not is_complete(target):
                raise OSError("the downloaded file is not a valid zip archive")
            size = target.stat().st_size / 1e6
            print(f"ok    {target.name}  {size:.1f} MB  {time.time() - started:.0f} s", flush=True)
            return
        except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
            wait = 60 * attempt
            print(f"retry {target.name}  attempt {attempt}: {error}; waiting {wait} s", flush=True)
            time.sleep(wait)
    print(f"FAILED {target.name}", flush=True)


def main() -> None:
    group = sys.argv[1] if len(sys.argv) > 1 else "lidar"
    if group not in PRODUCTS:
        raise SystemExit(f"unknown group '{group}', expected one of: {', '.join(PRODUCTS)}")
    for short, product, tiles in PRODUCTS[group]:
        folder = RAW / "lidar"
        folder.mkdir(parents=True, exist_ok=True)
        for tile in tiles:
            target = folder / f"{short}_{tile}.zip"
            if is_complete(target):
                print(f"skip  {target.name}", flush=True)
                continue
            fetch(f"{BASE}/{product}/{tile}", target)
            time.sleep(PAUSE_SECONDS)


if __name__ == "__main__":
    main()
