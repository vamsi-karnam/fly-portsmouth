"""Build the city files in /city from the raw downloads. Run download_osm.py and download_survey.py first.

Usage:
    .venv/Scripts/python tools/citydata/build_city.py
"""

from __future__ import annotations

import datetime as dt
import json
import time
from collections import defaultdict

import numpy as np
from shapely.geometry import Point

import far
import fpb
import ground
import roads
import terrain
from codes import PLACE
from common import OUT, Lidar, boundary, osm, project
from regions import City

REGION = 2000


class Names:
    def __init__(self) -> None:
        self.items, self.lookup = [""], {"": 0}

    def index(self, text: str) -> int:
        if text not in self.lookup:
            self.lookup[text] = len(self.items)
            self.items.append(text)
        return self.lookup[text]


def build_places(names: Names) -> dict[str, np.ndarray]:
    zone, rows = boundary().buffer(50), []
    food = dict(fast_food="fastFood", cafe="cafe", restaurant="restaurant", pub="pub", bar="pub", ice_cream="iceCream",
                toilets="toilets", bench="bench", post_box="postBox", telephone="phoneBox", waste_basket="bin", taxi="taxi",
                fountain="fountain", bicycle_parking="bikeBay", bicycle_rental="scooterBay")
    for e in osm("points"):
        t = e.get("tags", {})
        kind = food.get(t.get("amenity", ""))
        if t.get("natural") == "tree":
            continue
        if not kind and "shop" in t:
            kind = "shop"
        if kind:
            rows.append((kind, e, t.get("name", "")))
    for e in osm("highway_nodes"):
        kind = {"bus_stop": "busStop", "street_lamp": "streetLamp"}.get(e.get("tags", {}).get("highway", ""))
        if kind:
            rows.append((kind, e, e["tags"].get("name", "")))
    xy = project([e["lon"] for _, e, _ in rows], [e["lat"] for _, e, _ in rows])
    keep = [i for i, p in enumerate(xy) if zone.contains(Point(p))]
    return dict(
        type=np.array([PLACE[rows[i][0]] for i in keep], np.uint8), x=np.round(xy[keep, 0] * 10).astype(np.int32),
        z=np.round(xy[keep, 1] * 10).astype(np.int32), yaw=np.zeros(len(keep), np.uint8),
        name=np.array([names.index(rows[i][2]) for i in keep], np.uint16),
    )


def tree_points() -> dict:
    out = defaultdict(list)
    for e in osm("points"):
        if e.get("tags", {}).get("natural") == "tree":
            x, z = project([e["lon"]], [e["lat"]])[0]
            if boundary().contains(Point(x, z)):
                out[(int(x // REGION), int(z // REGION))].append((x, z, 8.0, 0))
    return {k: np.array(v) for k, v in out.items()}


def main() -> None:
    started = time.time()
    done = lambda text: print(f"{time.time() - started:6.0f} s  {text}", flush=True)  # noqa: E731
    OUT.mkdir(exist_ok=True)
    names = Names()
    dtm = Lidar("dtm")
    land = terrain.Terrain(dtm)
    done("terrain ready")
    done(f"roads {fpb.write(OUT / 'roads.fpb', 'roads', {}, roads.build(names))}")
    done(f"ground {fpb.write(OUT / 'ground.fpb', 'ground', {}, ground.build(land, dtm))}")
    grids = land.columns | fpb.pack_grid("far", far.heights(dtm))[0]
    meta = dict(fine=list(terrain.FINE), far=list(terrain.FAR))
    done(f"terrain {fpb.write(OUT / 'terrain.fpb', 'terrain', meta, grids)}")
    places = build_places(names)
    done(f"places {fpb.write(OUT / 'places.fpb', 'places', dict(names=names.items), places)}")
    city = City(land, dtm)
    done("buildings ready")
    regions = city.write(tree_points())
    done(f"regions {len(regions)}, {sum(r['bytes'] for r in regions)} bytes, {sum(r['buildings'] for r in regions)} buildings")
    manifest = dict(
        version=1, built=dt.date.today().isoformat(), regions=regions,
        attribution=[
            "Map data (c) OpenStreetMap contributors, available under the Open Database License",
            "Heights (c) Environment Agency copyright and/or database right 2022. All rights reserved. Open Government Licence v3.0",
        ],
    )
    fpb.replace_file(OUT / "manifest.json", (json.dumps(manifest, indent=1) + "\n").encode("utf-8"))


if __name__ == "__main__":
    main()
