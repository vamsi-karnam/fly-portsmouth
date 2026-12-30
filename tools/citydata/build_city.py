"""Build the city files from the raw downloads. Run download_osm.py, download_survey.py and download_counts.py first.

The files go to data/cache/city-build and then, when all of them are ready, to /city.

Usage:
    .venv/Scripts/python tools/citydata/build_city.py [--no-publish]
"""

from __future__ import annotations

import datetime as dt
import json
import sys
import time

import far
import fpb
import ground
import places
import roads
import terrain
import trees
from common import BUILD, Lidar
from outside import outside_buildings
from publish import publish
from regions import City

ATTRIBUTION = [
    "Map data © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0",
    "Heights: © Environment Agency copyright and/or database right 2022. All rights reserved. Open Government Licence v3.0",
    "Traffic counts: Department for Transport, road traffic statistics 2025. Open Government Licence v3.0",
]


class Names:
    """One table of texts for roads and places. Entry 0 is empty."""

    def __init__(self) -> None:
        self.items, self.lookup = [""], {"": 0}

    def index(self, text: str) -> int:
        if text not in self.lookup:
            self.lookup[text] = len(self.items)
            self.items.append(text)
        return self.lookup[text]


def main() -> None:
    started = time.time()
    done = lambda text: print(f"{time.time() - started:6.0f} s  {text}", flush=True)  # noqa: E731
    BUILD.mkdir(parents=True, exist_ok=True)
    write = lambda name, meta, data: done(f"{name} {fpb.write(BUILD / f'{name}.fpb', name, meta, data)} bytes")  # noqa: E731
    names = Names()
    dtm = Lidar("dtm")
    land = terrain.Terrain(dtm)
    done("terrain ready")
    write("roads", {}, roads.build(names))
    write("ground", {}, ground.build(land, dtm))
    write("terrain", dict(fine=list(terrain.FINE), far=list(terrain.FAR)), land.columns | fpb.pack_grid("far", far.heights(dtm))[0])
    spots = places.build(names)
    write("places", dict(names=names.items), spots)
    city = City(land, dtm)
    done("buildings ready")
    outlines = [o for o in outside_buildings(city.surface, land) if not city.in_model(o[0].centroid)]
    done(f"outside buildings {len(outlines)}")
    regions = city.write(trees.tree_points(land, city.shapes + city.models), outlines)
    counts = city.counts | dict(outside=len(outlines))
    done(f"regions {len(regions)}, {sum(r['bytes'] for r in regions)} bytes, {sum(r['buildings'] for r in regions)} entries, {counts}")
    manifest = dict(version=2, built=dt.date.today().isoformat(), counts=counts, regions=regions, attribution=ATTRIBUTION)
    (BUILD / "manifest.json").write_bytes((json.dumps(manifest, indent=1, ensure_ascii=False) + "\n").encode("utf-8"))
    if "--no-publish" not in sys.argv:
        publish()


if __name__ == "__main__":
    main()
