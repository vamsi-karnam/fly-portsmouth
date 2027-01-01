"""Download the OpenStreetMap features that the game needs, through the Overpass API.

Licence: Open Database License (ODbL) 1.0, (c) OpenStreetMap contributors.
The responses are cached in data/raw/osm. Delete a file by hand to refresh it.

Usage:
    python tools/citydata/download_osm.py
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

from areas import AREA

RAW = Path(__file__).resolve().parents[2] / "data" / "raw" / AREA.folder / "osm"
ENDPOINT = "https://overpass-api.de/api/interpreter"

# South, west, north, east. For Portsmouth this is the boundary plus a margin for Gosport, Hayling and Portchester.
BBOX = AREA.bbox
CITY = 'area["ref:gss"="E06000044"]["boundary"="administrative"]->.city;'

QUERIES = {
    "boundary": 'relation["ref:gss"="E06000044"]["boundary"="administrative"];out geom;',
    "buildings": f'(way["building"]({BBOX});relation["building"]({BBOX});way["building:part"]({BBOX}););out geom qt;',
    "highways": f'way["highway"]({BBOX});out geom qt;',
    "highway_nodes": f'(node["highway"]({BBOX});node["traffic_calming"]({BBOX});node["barrier"]({BBOX}););out qt;',
    "rail": f'(way["railway"]({BBOX});node["railway"="station"]({BBOX}););out geom qt;',
    "areas": (
        f'(way["landuse"]({BBOX});relation["landuse"]({BBOX});way["leisure"]({BBOX});relation["leisure"]({BBOX});'
        f'way["natural"]({BBOX});relation["natural"]({BBOX});way["amenity"]({BBOX});relation["amenity"]({BBOX});'
        f'way["waterway"]({BBOX});way["man_made"]({BBOX});relation["man_made"]({BBOX});way["military"]({BBOX});'
        f'way["place"~"square|island|islet"]({BBOX});relation["place"~"square|island|islet"]({BBOX});'
        f'way["area:highway"]({BBOX});way["barrier"]({BBOX}););out geom qt;'
    ),
    "points": (
        f'(node["amenity"]({BBOX});node["shop"]({BBOX});node["tourism"]({BBOX});node["historic"]({BBOX});'
        f'node["natural"="tree"]({BBOX});node["leisure"]({BBOX});node["man_made"]({BBOX});node["emergency"]({BBOX});'
        f'node["public_transport"]({BBOX});node["seamark:type"]({BBOX}););out qt;'
    ),
    "named": f'{CITY}(way["tourism"](area.city);way["historic"](area.city);relation["historic"](area.city);way["shop"](area.city););out geom qt;',
    "routes": f'{CITY}(relation["route"~"bus|ferry"](area.city););out geom qt;',
    "ferries": f'way["route"="ferry"]({BBOX});out geom qt;',
}
if AREA.name != "portsmouth":
    # There is no council with the borders of a later area, so its features come from the rectangle. Holiday parks are ground here.
    del QUERIES["boundary"]
    QUERIES["areas"] = QUERIES["areas"].replace("(way", f'(way["tourism"~"caravan_site|camp_site|theme_park"]({BBOX});way', 1)
    QUERIES["named"] = f'(way["tourism"]({BBOX});way["historic"]({BBOX});relation["historic"]({BBOX});way["shop"]({BBOX}););out geom qt;'
    QUERIES["routes"] = f'relation["route"~"bus|ferry|bicycle|railway"]({BBOX});out geom qt;'


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    for name, query in QUERIES.items():
        target = RAW / f"{name}.json"
        if target.exists():
            print(f"skip  {name}")
            continue
        body = urllib.parse.urlencode({"data": f"[out:json][timeout:240];{query}"}).encode()
        request = urllib.request.Request(ENDPOINT, data=body, headers={"User-Agent": "citydata-build/1.0"})
        for attempt in range(1, 6):
            try:
                with urllib.request.urlopen(request, timeout=300) as response:
                    payload = response.read()
                count = len(json.loads(payload)["elements"])
                target.write_bytes(payload)
                print(f"ok    {name}: {count} elements, {len(payload) / 1e6:.1f} MB", flush=True)
                break
            except (OSError, ValueError) as error:
                print(f"retry {name} attempt {attempt}: {error}", flush=True)
                time.sleep(30 * attempt)
        time.sleep(6)


if __name__ == "__main__":
    main()
