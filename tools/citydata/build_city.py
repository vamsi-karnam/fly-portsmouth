"""Build the city files in /city from the raw downloads. Run download_osm.py and download_survey.py first.

Usage:
    .venv/Scripts/python tools/citydata/build_city.py
"""

from __future__ import annotations

import datetime as dt
import json
from collections import defaultdict

import numpy as np
from rasterio import features
from rasterio.transform import from_origin
from shapely.geometry import Point
from shapely.geometry.polygon import orient

import fpb
import roads
from codes import BUILDING, GROUND, PLACE, ROOF
from common import OUT, Lidar, area_of, boundary, osm, polygons, project, way_xy

REGION = 2000


class Names:
    def __init__(self) -> None:
        self.items, self.lookup = [""], {"": 0}

    def index(self, text: str) -> int:
        if text not in self.lookup:
            self.lookup[text] = len(self.items)
            self.items.append(text)
        return self.lookup[text]


def ground_rules(t: dict) -> str | None:
    natural, landuse, leisure, amenity = t.get("natural"), t.get("landuse"), t.get("leisure"), t.get("amenity")
    if natural in ("wetland",):
        return "mud" if t.get("wetland") in ("tidalflat", "mud") else "saltmarsh"
    if natural == "mud":
        return "mud"
    if natural in ("beach", "shingle", "sand"):
        return "sand" if t.get("surface") == "sand" or natural == "sand" else "shingle"
    if natural == "water" or landuse in ("reservoir", "basin"):
        return "dock" if t.get("water") in ("dock", "harbour", "basin", "lock") else "lake"
    if natural in ("wood", "scrub") or landuse == "forest":
        return "wood"
    if leisure == "pitch":
        return "pitch"
    if leisure == "playground":
        return "playground"
    if leisure in ("park", "garden", "golf_course", "common", "nature_reserve", "recreation_ground") or natural in ("grassland", "heath"):
        return "grass"
    if landuse in ("grass", "recreation_ground", "meadow", "village_green", "greenfield"):
        return "grass"
    if landuse == "residential":
        return "garden"
    if landuse in ("cemetery",) or amenity == "grave_yard":
        return "cemetery"
    if landuse in ("allotments", "farmland", "farmyard", "orchard"):
        return "allotment"
    if landuse == "railway":
        return "rail"
    if landuse in ("industrial", "military", "construction", "brownfield", "garages", "port", "depot"):
        return "yard"
    if amenity == "parking":
        return "asphalt"
    if t.get("place") == "square" or t.get("area:highway") or landuse in ("retail", "commercial"):
        return "paved"
    return None


def build_ground() -> dict[str, np.ndarray]:
    zone = boundary().buffer(1500)
    items = []
    for e in osm("areas"):
        kind = ground_rules(e.get("tags", {}))
        shape = area_of(e) if kind else None
        if shape is None or not shape.intersects(zone):
            continue
        for p in polygons(shape.intersection(zone).simplify(0.6)):
            if p.area > 12:
                items.append((p.area, kind, p))
    items.sort(key=lambda i: -i[0])
    rings, types, ring = [], [], []
    for _, kind, p in items:
        p = orient(p)
        for k, r in enumerate([p.exterior, *p.interiors]):
            rings.append(np.array(r.coords)[:-1])
            types.append(GROUND[kind])
            ring.append(min(k, 1))
    out = fpb.encode_lines(rings) | dict(type=np.array(types, np.uint8), ring=np.array(ring, np.uint8))
    coast = [way_xy(e) for e in osm("areas") if e.get("tags", {}).get("natural") == "coastline"]
    out |= fpb.encode_lines(coast, "c") | dict(ckind=np.zeros(len(coast), np.uint8))
    edge = np.round(np.array(boundary().simplify(3).exterior.coords) * 10).astype(np.int32)
    return out | dict(bx=edge[:, 0], bz=edge[:, 1])


def build_terrain(dtm: Lidar):
    def sample(x0, z0, step, nx, nz):
        xs, zs = x0 + step * np.arange(nx), z0 + step * np.arange(nz)
        gx, gz = np.meshgrid(xs, zs)
        h = dtm.at(gx, gz)
        e, n = gx + 463000, 100000 - gz
        outside = (e < Lidar.E0) | (e >= Lidar.E1) | (n < Lidar.N0) | (n >= Lidar.N1)
        h[outside | np.isnan(h)] = -4.0
        return h

    fine, far = (-5200, -7600, 10, 1161, 1321), (-12000, -12000, 100, 241, 241)
    data = dict(h=fpb.delta_grid(sample(*fine)), far=fpb.delta_grid(sample(*far)))
    return data, dict(fine=list(fine), far=list(far))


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


KIND = {
    "house": "terrace", "terrace": "terrace", "semidetached_house": "semi", "detached": "detached", "apartments": "flats",
    "retail": "shop", "commercial": "office", "office": "office", "industrial": "industrial", "warehouse": "warehouse",
    "school": "school", "church": "church", "chapel": "church", "cathedral": "church", "garage": "garage", "garages": "garage",
    "hospital": "hospital", "university": "university", "hotel": "hotel", "roof": "canopy", "shed": "shed", "pub": "pub",
    "train_station": "station", "civic": "civic", "public": "civic",
}


def build_regions(dtm: Lidar, dsm: Lidar) -> list[dict]:
    zone, regions = boundary(), defaultdict(list)
    for e in osm("buildings"):
        if "building" not in e.get("tags", {}):
            continue
        for p in polygons(area_of(e)):
            if zone.contains(p.centroid) and p.area > 6:
                regions[(int(p.centroid.x // REGION), int(p.centroid.y // REGION))].append((e["tags"], orient(p.simplify(0.25))))
    trees = defaultdict(list)
    for e in osm("points"):
        if e.get("tags", {}).get("natural") == "tree":
            x, z = project([e["lon"]], [e["lat"]])[0]
            trees[(int(x // REGION), int(z // REGION))].append((x, z))
    manifest = []
    for (i, j), items in sorted(regions.items()):
        col = defaultdict(list)
        for tags, p in items:
            ring = np.array(p.exterior.coords)[:-1]
            col["ring"].append(ring[::-1])
            base, top = heights(p, dtm, dsm)
            kind = KIND.get(tags["building"], "generic")
            if kind == "generic" and p.area < 130:
                kind = "terrace"
            pitched = kind in ("terrace", "semi", "detached", "church") and p.area < 400
            total = top if top else (6.0 if p.area < 200 else 9.0)
            rise = min(3.0, total * 0.35) if pitched else 0.0
            box = np.array(p.minimum_rotated_rectangle.exterior.coords)
            sides = np.diff(box, axis=0)[:2]
            long = sides[np.argmax(np.hypot(*sides.T))]
            ridge = np.arctan2(long[0], -long[1]) % np.pi
            for key, value in dict(
                base=base, eaves=total - rise, rise=rise, roof=ROOF["gabled"] if pitched else ROOF["flat"],
                ridge=ridge * 256 / np.pi, type=BUILDING[kind], wall=0 if pitched else 7, roofColour=0 if pitched else 5,
                flags=0,
            ).items():
                col[key].append(value)
        t = np.array(trees.get((i, j), np.zeros((0, 2)))).reshape(-1, 2)
        sections = fpb.encode_lines(col["ring"]) | dict(
            base=np.round(np.array(col["base"]) * 10).astype(np.int16), eaves=np.round(np.array(col["eaves"]) * 10).astype(np.uint16),
            rise=np.round(np.array(col["rise"]) * 10).astype(np.uint8), ridge=np.array(col["ridge"]).astype(np.uint8),
            tx=np.round(t[:, 0] * 10).astype(np.int32), tz=np.round(t[:, 1] * 10).astype(np.int32),
            th=np.full(len(t), 40, np.uint8), tk=np.zeros(len(t), np.uint8),
        ) | {k: np.array(col[k], np.uint8) for k in ("roof", "type", "wall", "roofColour", "flags")}
        size = fpb.write(OUT / f"region_{i}_{j}.fpb", "region", dict(i=i, j=j), sections)
        manifest.append(dict(i=i, j=j, buildings=len(items), bytes=size))
    return manifest


def heights(p, dtm: Lidar, dsm: Lidar) -> tuple[float, float | None]:
    x0, z0, x1, z1 = p.bounds
    (r0, r1), (c0, c1) = dtm.index([x0, x1], [z0, z1])
    ground = dtm.grid[r0 : r1 + 1, c0 : c1 + 1]
    base = float(np.nanpercentile(ground, 20)) if np.isfinite(ground).any() else 3.0
    surface = dsm.grid[r0 : r1 + 1, c0 : c1 + 1]
    mask = features.rasterize([p], surface.shape, transform=from_origin(np.floor(x0), -np.floor(z0), 1, 1), fill=0,
                              all_touched=False) if False else None
    values = surface[np.isfinite(surface)] if mask is None else surface[mask > 0]
    top = float(np.percentile(values, 75)) - base if values.size else None
    return base, top if top and top > 2.2 else None


def main() -> None:
    OUT.mkdir(exist_ok=True)
    names = Names()
    dtm, dsm = Lidar("dtm"), Lidar("dsm")
    print("dtm", dtm.tiles, "dsm", dsm.tiles)
    print("roads", fpb.write(OUT / "roads.fpb", "roads", {}, roads.build(names)))
    print("ground", fpb.write(OUT / "ground.fpb", "ground", {}, build_ground()))
    data, meta = build_terrain(dtm)
    print("terrain", fpb.write(OUT / "terrain.fpb", "terrain", meta, data))
    print("places", fpb.write(OUT / "places.fpb", "places", dict(names=None) | dict(names=(build := build_places(names)) and names.items), build))
    regions = build_regions(dtm, dsm)
    print("regions", len(regions), sum(r["bytes"] for r in regions), sum(r["buildings"] for r in regions))
    manifest = dict(
        version=1, built=dt.date.today().isoformat(), regions=regions,
        attribution=[
            "Map data (c) OpenStreetMap contributors, available under the Open Database License",
            "Heights (c) Environment Agency copyright and/or database right 2022. All rights reserved. Open Government Licence v3.0",
        ],
    )
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", "utf-8")


if __name__ == "__main__":
    main()
