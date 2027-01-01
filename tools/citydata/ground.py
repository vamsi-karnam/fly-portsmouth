"""Ground areas in paint order, piers and pontoons, and the coast lines with their kind."""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

import fpb
from areas import AREA
from codes import GROUND
from common import Lidar, area_of, boundary, mapped_coast, osm, polygons, sea_area, way_xy
from terrain import FINE, Terrain, dock_area

BEACH, WALL, PIER, ROCKS = 0, 1, 2, 3

# Later groups lie on top of earlier groups. Inside a group large areas come first.
ORDER = [
    {"open"}, {"garden", "allotment", "field"}, {"yard", "paved", "rail"}, {"grass", "wood", "cemetery"}, {"mud", "saltmarsh"},
    {"sand", "shingle"}, {"promenade"}, {"asphalt"}, {"pitch", "playground"}, {"lake", "dock"}, {"pier", "pontoon"},
]
RANK = {kind: k for k, group in enumerate(ORDER) for kind in group}
# Smallest useful area (m2) and outline tolerance (m) for each kind.
SMALLEST = dict(open=300, field=400, garden=400, grass=60, wood=80, asphalt=60, paved=60, pitch=60, playground=40, yard=200, lake=25, mud=300, saltmarsh=200)
SHAPE = dict(open=2.0, field=1.6, garden=1.6, wood=1.6, grass=0.8, mud=2.0, saltmarsh=2.0, allotment=1.4, yard=1.2, cemetery=1.0, asphalt=0.6, lake=0.7,
             shingle=1.0, sand=1.0, rail=1.2, paved=0.8, dock=0.4, pier=0.3, pontoon=0.4, promenade=0.6)


def country(t: dict) -> str | None:
    """Rules that only an area with farms needs. Portsmouth has a few fields, which its files show as allotments."""
    landuse, tourism = t.get("landuse"), t.get("tourism")
    if landuse == "farmland":
        return "field"
    if t.get("natural") == "shoal":
        return "sand"
    if tourism in ("caravan_site", "camp_site") or t.get("wetland") == "wet_meadow" or landuse in ("military", "religious"):
        return "grass"  # the barracks of Thorney Island are an old airfield
    if landuse == "fairground" or tourism == "theme_park":
        return "paved"
    if landuse in ("greenhouse_horticulture", "farmyard") or t.get("amenity") == "boat_storage":
        return "yard"
    if t.get("sport") == "sailing" or t.get("waterway") == "boatyard":
        return "shingle"  # boats stand on gravel beside the water, as at Black Point
    return None


def rule(t: dict) -> str | None:
    if AREA.rural and (kind := country(t)):
        return kind
    natural, landuse, leisure, amenity = t.get("natural"), t.get("landuse"), t.get("leisure"), t.get("amenity")
    if natural == "wetland":
        return "mud" if t.get("wetland") in ("tidalflat", "mud") else "saltmarsh"
    if natural == "mud":
        return "mud"
    if natural in ("beach", "shingle", "sand"):
        # The beaches of Portsmouth are shingle, also where the tag gives no surface.
        return "sand" if t.get("surface") == "sand" or natural == "sand" else "shingle"
    if natural == "water" or landuse in ("reservoir", "basin"):
        return "lake"
    if natural in ("wood", "scrub") or landuse == "forest":
        return "wood"
    if leisure in ("pitch", "track"):
        return "pitch"
    if leisure == "playground":
        return "playground"
    if leisure in ("park", "garden", "golf_course", "common", "nature_reserve", "recreation_ground", "dog_park") or natural in ("grassland", "heath"):
        return "grass"
    if landuse in ("grass", "recreation_ground", "meadow", "village_green", "greenfield"):
        return "grass"
    if landuse == "residential":
        return "garden"
    if landuse == "cemetery" or amenity == "grave_yard":
        return "cemetery"
    if landuse == "allotments" or leisure == "allotments" or landuse in ("farmland", "farmyard", "orchard"):
        return "allotment"
    if landuse == "railway":
        return "rail"
    if landuse in ("industrial", "military", "construction", "brownfield", "garages", "port", "depot"):
        return "yard"
    if amenity == "parking" and t.get("parking") not in ("multi-storey", "underground", "rooftop"):
        return "asphalt"
    if t.get("place") == "square" or t.get("area:highway") or landuse in ("retail", "commercial"):
        return "paved"
    return None


def country_side():
    """Where the country begins: not at Eastney Point, and north of Langstone Harbour east of the last streets of Farlington."""
    return box(5735, -3000, 20000, 9000).union(box(6900, -9000, 20000, -3000))


def polygons_by_kind(zone: Polygon) -> list[tuple[str, Polygon]]:
    items: list[tuple[str, Polygon]] = []
    docks = dock_area()

    def add(kind: str, shape, tolerance: float | None = None) -> None:
        if shape is None or shape.is_empty or not shape.intersects(zone):
            return
        for p in polygons(shape.intersection(zone).simplify(SHAPE.get(kind, 0.8) if tolerance is None else tolerance)):
            if p.area >= SMALLEST.get(kind, 12) and p.is_valid:
                items.append((kind, p))

    for e in osm("areas"):
        t = e.get("tags", {})
        kind = rule(t)
        if kind == "lake" and (shape := area_of(e)) is not None:
            if docks.contains(shape.representative_point()) or t.get("tidal") == "yes" and shape.area > 100000:
                continue
        if kind and "building" not in t:
            add(kind, area_of(e))
    if AREA.rural:
        # Land without any use on the map is paved in the city. In the country it is grass.
        add("open", (country_side().difference(sea_area())).buffer(-1.0))
    for p in polygons(docks):
        add("dock", p.buffer(-0.9))
    add_piers(add, docks)
    add_promenade(add)
    return items


def add_piers(add, docks) -> None:
    """Decks over water. Lines get a usual width. Pontoons float: they belong to marinas or have the tag."""
    marinas = unary_union([p for e in osm("areas") if e.get("tags", {}).get("leisure") == "marina" for p in polygons(area_of(e))])
    water = unary_union([sea_area(), docks])
    for e in osm("areas"):
        t = e.get("tags", {})
        if t.get("man_made") != "pier" or "building" in t:
            continue
        shape = area_of(e)
        if shape is None and e["type"] == "way":
            width = float(t["width"]) if t.get("width", "").replace(".", "").isdigit() else 2.4
            shape = LineString(way_xy(e)).buffer(width / 2, cap_style=2, join_style=2)
        if shape is None:
            continue
        floats = t.get("floating") == "yes" or marinas.contains(shape.representative_point())
        if water.intersects(shape):
            add("pontoon" if floats else "pier", shape.buffer(0))


def add_promenade(add) -> None:
    """The walk along the sea front: wide paths near the Southsea shore."""
    shore = sea_area().boundary
    wide = []
    for e in osm("highways"):
        t = e["tags"]
        if t.get("highway") not in ("pedestrian", "footway", "cycleway", "path"):
            continue
        line = way_xy(e)
        west, east, north = AREA.promenade
        if len(line) < 2 or line[:, 1].mean() < north or not west < line[:, 0].mean() < east:
            continue
        if t.get("area") == "yes":
            add("paved", area_of(e))
            continue
        s = LineString(line)
        named = any(w in t.get("name", "") for w in ("Esplanade", "Promenade", "Parade"))
        if named or (t["highway"] == "pedestrian" and shore.distance(s.centroid) < 45):
            wide.append(s.buffer(4.5 if named else 3.5, cap_style=2, join_style=1, quad_segs=2))
    for e in osm("areas"):
        if e.get("tags", {}).get("area:highway") and shore.distance(Point(way_xy(e).mean(0)) if e["type"] == "way" else area_of(e)) < 60:
            wide.append(area_of(e))
    if wide:
        add("promenade", unary_union([w for w in wide if w is not None]))


# ---------------------------------------------------------------- coast

def coast_lines(land: Terrain, dtm: Lidar) -> list[tuple[int, np.ndarray]]:
    """The coast (mean high water, land on the left) cut into pieces of one kind."""
    x0, z0, step, nx, nz = FINE
    frame = box(x0 - 200, z0 - 200, x0 + step * nx + 200, z0 + step * nz + 200)
    lines = mapped_coast()
    merged = linemerge(MultiLineString(lines)).intersection(frame)
    near_city = boundary().buffer(700)
    beach = STRtree(_shapes(natural={"beach", "shingle", "sand"}))
    rock = STRtree([s.buffer(5) for s in _shapes(natural={"bare_rock"}, man_made={"breakwater", "groyne"})])
    pier = STRtree([s.buffer(1.5) for s in _shapes(man_made={"pier"})])
    out = []
    for g in getattr(merged, "geoms", [merged]):
        if g.geom_type != "LineString" or g.length < 20:
            continue
        ring = g.is_ring
        detail = near_city.intersects(g)
        # Kinds are measured every 8 m, then smoothed, so one parked boat does not break a wall.
        s = np.arange(4, max(g.length, 9), 8.0)
        p = np.array([g.interpolate(d).coords[0] for d in s])
        ahead = np.array([g.interpolate(min(d + 3, g.length)).coords[0] for d in s]) - np.array([g.interpolate(max(d - 3, 0)).coords[0] for d in s])
        t = ahead / np.maximum(np.hypot(*ahead.T), 1e-6)[:, None]
        left = np.stack([t[:, 1], -t[:, 0]], 1)
        top = np.nanmax(np.stack([np.nan_to_num(dtm.at(*(p + left * d).T), nan=-9) for d in (3, 5, 8)]), axis=0)
        low = np.min(np.stack([np.nan_to_num(dtm.at(*(p - left * d).T), nan=-2) for d in (6, 9, 13)]), axis=0)
        kind = np.where((top > 1.6) & (low < -0.9) & (top - low > 3.0), WALL, BEACH)
        for k, q in enumerate(p):
            spot = Point(q)
            seaward = Point(q - left[k] * 6)
            if len(rock.query(spot, predicate="within")):
                kind[k] = ROCKS
            elif kind[k] == WALL and len(beach.query(seaward, predicate="within")):
                kind[k] = BEACH
            elif len(pier.query(Point(q + left[k] * 2), predicate="within")):
                kind[k] = PIER
        kind = _majority(kind, 5, ring)
        edges = np.concatenate([[0], s[:-1][np.diff(kind) != 0] + 4, [g.length]])
        for a, b in zip(edges[:-1], edges[1:]):
            piece = _between(g, a, b)
            if piece is None:
                continue
            code = int(kind[min(int((a + b) / 2 // 8), len(kind) - 1)])
            tolerance = (0.35 if code in (WALL, PIER) else 0.9) if detail and near_city.intersects(piece) else 3.0
            out.append((code, np.array(piece.simplify(tolerance).coords)))
    return out


def _shapes(**wanted) -> list:
    out = []
    for e in osm("areas"):
        t = e.get("tags", {})
        if any(t.get(k) in v for k, v in wanted.items()):
            shape = area_of(e)
            if shape is None and e["type"] == "way":
                shape = LineString(way_xy(e)).buffer(1.5)
            if shape is not None:
                out.append(shape)
    return out


def _majority(kind: np.ndarray, size: int, ring: bool) -> np.ndarray:
    votes = np.stack([ndimage.uniform_filter1d((kind == k).astype(float), size, mode="wrap" if ring else "nearest") for k in range(4)])
    return votes.argmax(0)


def _between(line: LineString, a: float, b: float) -> LineString | None:
    if b - a < 0.5:
        return None
    coords = np.array(line.coords)
    along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(coords, axis=0).T))])
    inner = coords[(along > a + 0.05) & (along < b - 0.05)]
    return LineString([line.interpolate(a).coords[0], *inner, line.interpolate(b).coords[0]])


# ---------------------------------------------------------------- file

def build(land: Terrain, dtm: Lidar) -> dict[str, np.ndarray]:
    city = boundary()
    items = []
    reach = box(*AREA.reach) if AREA.reach else None
    if AREA.joint:
        reach = reach | box(*AREA.joint)
    for zone, coarse in ((city.buffer(250), False), (city.buffer(1600).difference(city.buffer(250)), True)):
        zone = zone & reach if reach else zone
        for kind, p in polygons_by_kind(zone):
            if coarse:
                # Outside the city only the large shapes matter.
                if p.area < 2500 and kind not in ("pier", "pontoon", "dock"):
                    continue
                q = p.simplify(4.0)
                p = max(polygons(q), key=lambda s: s.area) if polygons(q) else p
            items.append((RANK[kind], -p.area, kind, p))
    if AREA.joint:
        # The land behind the last mapped field, as far as the heights go: a strip of grass and not of paving.
        left, _, right, _ = AREA.reach
        strip = box(left, AREA.joint[1] - 300, right, AREA.reach[1] + 1).difference(box(*AREA.joint))
        items += [(RANK["open"], -p.area, "open", p) for p in polygons(strip)]
    items.sort(key=lambda i: i[:2])
    rings, types, holes = [], [], []
    for _, _, kind, p in items:
        p = orient(p)
        for k, r in enumerate([p.exterior, *(h for h in p.interiors if Polygon(h).area > 20)]):
            rings.append(np.array(r.coords)[:-1])
            types.append(GROUND["grass" if kind == "open" else kind])
            holes.append(min(k, 1))
    coast = coast_lines(land, dtm)
    out = fpb.pack_lines(rings) | dict(type=np.array(types, np.uint8), ring=np.array(holes, np.uint8))
    out |= fpb.pack_lines([line for _, line in coast], "c") | dict(ckind=np.array([k for k, _ in coast], np.uint8))
    edge = np.round(np.array((Polygon(AREA.edge) if AREA.edge else city.simplify(3)).exterior.coords) * 10).astype(np.int64)
    return out | dict(bx=edge[:, 0].astype(np.int32), bz=edge[:, 1].astype(np.int32))
