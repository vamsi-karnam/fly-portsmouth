"""Building types, shop fronts, bay windows and colours.

Rules, not measurements: OpenStreetMap tags come first, then size, shape, height, neighbours, land use, shops nearby
and the postcode sector. The colours follow what each part of Portsmouth looks like. Roof darkness comes from the
LiDAR return intensity where it is clear.
"""

from __future__ import annotations

import re
import zlib

import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

from areas import AREA
from common import area_of, osm, polygons, project, way_xy
from footprints import Building, Row, sides

RED, ORANGE, BUFF, DARK_RED, CREAM, WHITE, STONE, CONCRETE, METAL, GLASS, PANEL, FLINT, GREEN, PINK, NAVY, WOOD = range(16)
SLATE, OLD_SLATE, CLAY, BROWN_TILE, LIGHT_RED, FELT, MEMBRANE, METAL_ROOF, COPPER, GRAVEL = range(10)

SHOP_STREETS = {
    "Commercial Road", "Palmerston Road", "Osborne Road", "Albert Road", "London Road", "High Street", "Fratton Road",
    "Elm Grove", "Marmion Road", "Kingston Road", "Arundel Street", "Charlotte Street", "Clarendon Road", "Cosham High Street",
    "Copnor Road", "Winter Road", "Eastney Road", "Highland Road", "Queen Street", "The Hard", "Castle Road", "Tangier Road",
    "Allaway Avenue", "Havant Road", "Gunwharf Quays", "Portland Road", "New Road", "Milton Road", "Spur Road", "Lake Road",
}
if AREA.rural:
    SHOP_STREETS |= {"Mengham Road", "Station Road", "Rails Lane", "Creek Road", "Sea Front", "Southwood Road", "Langstone Road"}
FOOD = {"cafe", "fast_food", "restaurant", "pub", "bar", "ice_cream", "bank", "pharmacy", "post_office", "nightclub", "bureau_de_change"}

TAG_TYPE = {
    "house": "terrace", "terrace": "terrace", "semidetached_house": "semi", "detached": "detached", "bungalow": "detached",
    "apartments": "flats", "dormitory": "flats", "residential": "flats", "retail": "shop", "supermarket": "shop", "kiosk": "shop",
    "commercial": "office", "office": "office", "industrial": "industrial", "manufacture": "industrial", "workshop": "industrial",
    "warehouse": "warehouse", "school": "school", "kindergarten": "school", "college": "university", "church": "church",
    "chapel": "church", "cathedral": "church", "mosque": "church", "temple": "church", "synagogue": "church", "garage": "garage",
    "garages": "garage", "hospital": "hospital", "university": "university", "hotel": "hotel", "roof": "canopy",
    "canopy": "canopy", "walkway": "canopy", "shed": "shed", "hut": "shed", "beach_hut": "shed", "greenhouse": "shed",
    "pub": "pub", "train_station": "station", "transportation": "station", "civic": "civic", "public": "civic",
    "government": "civic", "fire_station": "civic", "parking": "carPark", "grandstand": "stadium", "stadium": "stadium",
    "sports_centre": "civic", "sports_hall": "civic", "pavilion": "civic", "toilets": "civic", "bunker": "fort", "military": "military",
    "historic": "military", "gatehouse": "fort", "service": "shed", "substation": "shed", "bus_shelter": "canopy", "tower": "generic",
    "barn": "warehouse", "farm": "detached", "clubhouse": "civic", "museum": "civic", "air-supported": "civic", "atrium": "generic",
}
if AREA.rural:
    TAG_TYPE |= {"static_caravan": "detached", "houseboat": "shed", "tower": "fort"}
HOUSES = {"terrace", "semi", "detached"}


def dice(*key) -> float:
    """A repeatable random number from 0 to 1 for any key."""
    return (zlib.crc32(repr(key).encode()) & 0xFFFFFFFF) / 2**32


def pick(choices: list[tuple[int, float]], *key) -> int:
    r = dice(*key) * sum(w for _, w in choices)
    for value, weight in choices:
        r -= weight
        if r <= 0:
            return value
    return choices[-1][0]


class Context:
    """Streets, land use, shops and postcodes, ready for quick questions."""

    def __init__(self) -> None:
        self.streets, self.street_tags = [], []
        for e in osm("highways"):
            t = e["tags"]
            kind = t.get("highway", "").removesuffix("_link")
            if kind in ("residential", "tertiary", "secondary", "primary", "trunk", "unclassified", "living_street", "pedestrian", "service", "footway"):
                line = way_xy(e)
                if len(line) > 1 and t.get("tunnel", "no") == "no":
                    self.streets.append(LineString(line))
                    self.street_tags.append((kind, t.get("name", "")))
        self.main = [i for i, (k, _) in enumerate(self.street_tags) if k not in ("service", "footway")]
        self.main_tree = STRtree([self.streets[i] for i in self.main])
        self.all_tree = STRtree(self.streets)

        self.use, self.use_kind = [], []
        for e in osm("areas"):
            t = e.get("tags", {})
            kind = t.get("landuse") if t.get("landuse") in ("industrial", "retail", "commercial", "military", "port", "residential", "garages", "railway") else None
            if t.get("amenity") in ("school", "college", "university", "hospital", "kindergarten"):
                kind = t["amenity"]
            if t.get("leisure") in ("allotments",) or t.get("landuse") == "allotments":
                kind = "allotments"
            if kind:
                for p in polygons(area_of(e)):
                    self.use.append(p)
                    self.use_kind.append(kind)
        self.use_tree = STRtree(self.use)

        rows = [e for e in osm("points") if set(e.get("tags", {})) & {"shop", "amenity", "tourism", "office", "leisure"}]
        self.poi_xy = project([e["lon"] for e in rows], [e["lat"] for e in rows])
        self.poi = [e["tags"] for e in rows]
        self.poi_tree = cKDTree(self.poi_xy)

        code_xy, codes = [], []
        for e in osm("buildings"):
            m = re.match(r"^(PO\d+ \d)[A-Z]{2}", e.get("tags", {}).get("addr:postcode", ""))
            if m and e["type"] == "way":
                code_xy.append(way_xy(e)[:-1].mean(0))
                codes.append(m.group(1))
        self.code_tree, self.codes = cKDTree(np.array(code_xy)), codes

    def sector(self, x: float, z: float) -> str:
        _, near = self.code_tree.query((x, z), k=5)
        names = [self.codes[i] for i in near]
        return max(set(names), key=names.count)

    def land_use(self, p: Point) -> str:
        found = [int(i) for i in self.use_tree.query(p, predicate="within")]
        return self.use_kind[min(found, key=lambda i: self.use[i].area)] if found else ""

    def street(self, p: Point) -> tuple[str, str, np.ndarray, float]:
        """Class and name of the nearest real street, the nearest point on it, and the distance."""
        k = self.main[int(self.main_tree.nearest(p))]
        line = self.streets[k]
        q = line.interpolate(line.project(p))
        return *self.street_tags[k], np.array([q.x, q.y]), p.distance(q)

    def shops_near(self, shape: Polygon, reach: float = 2.0) -> list[dict]:
        c, r = shape.centroid, shape.hausdorff_distance(shape.centroid) + reach
        wide = shape.buffer(reach)
        return [self.poi[i] for i in self.poi_tree.query_ball_point((c.x, c.y), r) if wide.contains(Point(self.poi_xy[i]))]


def is_shop(tags: dict) -> bool:
    return ("shop" in tags and tags["shop"] not in ("vacant", "storage_rental")) or tags.get("amenity") in FOOD


# ---------------------------------------------------------------- types

def building_type(b: Building, ctx: Context, touching: int) -> str:
    t, fit, area = b.tags, b.fit, b.shape.area
    tag = t["building"]
    height = fit["eaves"] + fit["rise"]
    centre = b.shape.centroid
    amenity, use = t.get("amenity", ""), ctx.land_use(centre)
    name = t.get("name", "").lower()
    if amenity == "place_of_worship" or tag in ("church", "cathedral", "chapel"):
        return "church"
    if t.get("tourism") in ("hotel", "guest_house", "hostel"):
        return "hotel"
    if amenity == "pub":
        return "pub"
    if amenity == "parking" and tag not in ("roof", "garage"):
        return "carPark"
    if t.get("historic") in ("fort", "city_gate", "castle", "tower", "bunker") or t.get("military") == "bunker":
        return "fort"
    if amenity in ("school", "kindergarten", "childcare") or "school" in name:
        return "school"
    if amenity in ("university", "college", "library") and "university" in name:
        return "university"
    if amenity in ("hospital", "clinic", "doctors") or "hospital" in name:
        return "hospital"
    if amenity in ("community_centre", "library", "theatre", "townhall", "police", "fire_station", "courthouse", "arts_centre",
                   "cinema", "social_facility", "toilets") or t.get("tourism") in ("museum", "gallery", "aquarium") or t.get("leisure"):
        return "civic"
    if is_shop(t) or t.get("shop") == "vacant":
        return "shop"
    if "office" in t:
        return "office"
    if t.get("power") or t.get("man_made") in ("works", "storage_tank", "silo", "pumping_station", "water_works", "wastewater_plant"):
        return "industrial"
    known = TAG_TYPE.get(tag)
    if known == "flats" and tag == "residential" and area < 110:
        known = "terrace" if touching >= 1 else "detached"
    if AREA.rural and known == "flats" and tag == "residential" and area <= 450 and height < 9.5:
        # One outline for a pair of houses, as in the estates of West Hayling.
        known = "semi" if touching else "detached"
    if known == "terrace" and tag == "house" and touching == 0 and area > 25:
        known = "detached"
    if known == "terrace" and height > 14:
        known = "flats"
    if known and tag != "yes":
        return "tower" if known in ("flats", "office", "generic", "university") and height > 30 else known

    # The tag says only "yes": decide from the shape and the surroundings.
    short, long = sides(b.shape)
    if height > 30:
        return "tower"
    if use in ("military",) or (use == "port" and area > 200):
        return "military" if use == "military" else "warehouse"
    if use in ("school", "kindergarten") and area > 40:
        return "school"
    if use == "hospital":
        return "hospital"
    if use in ("university", "college") and area > 60:
        return "university"
    if use == "allotments":
        return "shed"
    if area < 34 and height < 4.2:
        return "garage" if 12 < area and short > 2.2 else "shed"
    if height < 3.6 and area < 400 and (use in ("garages", "residential", "") and long > 2.2 * short):
        return "garage"
    shops = [p for p in ctx.shops_near(b.shape) if is_shop(p)]
    if use == "industrial":
        return "warehouse" if area > 1500 else "industrial"
    if use == "retail" and area > 60:
        return "shop"
    if use == "commercial" and area > 60:
        return "office"
    if shops and height < 25:
        return "shop"
    if area < 34:
        return "shed"
    if area <= 200 and height < 13:
        return "terrace" if touching >= 2 else "semi" if touching == 1 else "detached" if height > 3.6 else "garage"
    if AREA.rural and area <= 450 and height < 9.5 and use in ("residential", ""):
        # Large bungalows and villas on large plots. A block of flats of this size is rare in the country.
        return "semi" if touching else "detached"
    if height > 9.5 or (area < 1100 and height > 5.5 and use in ("residential", "")):
        return "flats"
    if area > 700:
        return "warehouse" if height < 12 else "office"
    return "generic"


# ---------------------------------------------------------------- colours

VICTORIAN = {"PO1 5", "PO2 0", "PO2 7", "PO2 8", "PO4 0", "PO4 8", "PO4 9", "PO5 1", "PO5 2", "PO3 6"}
SOUTHSEA = {"PO5 1", "PO5 2", "PO5 3"}
ESTATES = {"PO1 4", "PO5 4", "PO1 1", "PO6 3", "PO6 4", "PO3 5"}


def sea_front(x: float, z: float) -> bool:
    """The blocks that look over Southsea Common and the sea: Clarence Parade, South Parade, Western Parade."""
    return z > 1330 + max(0.0, 2050 - x) * -0.42 and 700 < x < 3700 and z > 850


def owen_villas(x: float, z: float) -> bool:
    """The stucco villas of Thomas Ellis Owen around Kent Road, Portland Road and Queens Crescent."""
    return 1080 < x < 1950 and 880 < z < 1420


def island_colour(kind: str, area: float, height: float, key) -> int | None:
    """Bungalows and houses from 1920 to 1970: brick, a lot of painted render, and white holiday homes."""
    if kind == "detached" and area < 52 and height < 4.6:
        return pick([(WHITE, 4), (CREAM, 5), (GREEN, 0.5), (PANEL, 1)], key, "w")
    if kind in HOUSES:
        return pick([(RED, 3.4), (ORANGE, 1.4), (BUFF, 1.5), (DARK_RED, 0.8), (CREAM, 2.0), (WHITE, 2.6)], key, "w")
    if kind == "flats":
        return pick([(RED, 3), (BUFF, 2), (ORANGE, 1.5), (WHITE, 2), (CREAM, 1.5)], key, "w")
    return None


def wall_colour(kind: str, sector: str, x: float, z: float, area: float, height: float, key) -> int:
    if AREA.rural:
        own = island_colour(kind, area, height, key)
        if own is not None:
            return own
        sector, x, z = "", 0.0, 0.0
    old_town = sector == "PO1 2" and x < 620
    if kind in ("terrace", "semi", "detached"):
        if old_town:
            return pick([(DARK_RED, 4), (RED, 3), (STONE, 1.5), (CREAM, 2), (WHITE, 1)], key, "w")
        if owen_villas(x, z):
            return pick([(WHITE, 4), (CREAM, 4), (RED, 2), (BUFF, 1)], key, "w")
        if sea_front(x, z):
            return pick([(WHITE, 4), (CREAM, 3), (RED, 3), (DARK_RED, 1)], key, "w")
        if sector in SOUTHSEA:
            return pick([(RED, 6), (DARK_RED, 2), (BUFF, 1.5), (CREAM, 1.5), (WHITE, 1)], key, "w")
        if sector in VICTORIAN:
            return pick([(RED, 6.5), (ORANGE, 1.5), (DARK_RED, 1.2), (BUFF, 0.8), (CREAM, 0.6)], key, "w")
        if sector in ("PO6 1", "PO6 2", "PO7 5", "PO2 9"):
            return pick([(RED, 5), (ORANGE, 2), (CREAM, 2.5), (WHITE, 1.5), (BUFF, 1)], key, "w")
        if sector in ("PO6 3", "PO6 4"):
            return pick([(ORANGE, 4), (RED, 4), (BUFF, 2), (CREAM, 1.5)], key, "w")
        return pick([(ORANGE, 3), (RED, 4), (BUFF, 2), (DARK_RED, 1)], key, "w")
    if kind == "flats":
        if sea_front(x, z) or owen_villas(x, z):
            return pick([(WHITE, 4), (CREAM, 3), (RED, 2), (BUFF, 1.5)], key, "w")
        if sector == "PO1 3" and x < 250 and z > -150:
            return pick([(CREAM, 3), (ORANGE, 2), (PANEL, 2), (WHITE, 1)], key, "w")
        if height > 17:
            return pick([(CONCRETE, 2), (PANEL, 3), (BUFF, 2), (RED, 2)], key, "w")
        return pick([(RED, 4), (ORANGE, 2.5), (BUFF, 2), (DARK_RED, 1), (CREAM, 1)], key, "w")
    if kind == "tower":
        return pick([(PANEL, 4), (CONCRETE, 2), (WHITE, 1.5), (GLASS, 1), (BUFF, 1)], key, "w")
    if kind == "shop":
        if area > 900:
            return pick([(PANEL, 3), (METAL, 2), (ORANGE, 2), (RED, 1)], key, "w")
        return pick([(RED, 4), (CREAM, 2), (WHITE, 1.5), (BUFF, 1.5), (DARK_RED, 1)], key, "w")
    if kind == "pub":
        return pick([(CREAM, 2), (WHITE, 2), (RED, 2), (GREEN, 0.8), (DARK_RED, 1)], key, "w")
    if kind == "hotel":
        return pick([(WHITE, 3), (CREAM, 3), (RED, 1), (PANEL, 1)], key, "w")
    if kind in ("industrial", "warehouse"):
        return pick([(METAL, 4), (PANEL, 3), (CONCRETE, 1), (NAVY, 1), (RED, 1)], key, "w")
    if kind == "church":
        return pick([(FLINT, 2), (STONE, 3), (RED, 3), (DARK_RED, 1)], key, "w")
    if kind == "fort":
        return pick([(STONE, 3), (FLINT, 1), (DARK_RED, 1.5)], key, "w")
    if kind == "military":
        return pick([(DARK_RED, 3), (RED, 3), (BUFF, 1), (METAL, 2 if area > 1500 else 0.2)], key, "w")
    if kind in ("office", "university", "hospital", "civic", "carPark", "station", "stadium"):
        return pick([(CONCRETE, 2.5), (PANEL, 2), (RED, 2), (BUFF, 1.5), (GLASS, 1 if height > 9 else 0.1)], key, "w")
    if kind == "school":
        return pick([(RED, 4), (ORANGE, 1), (BUFF, 2), (PANEL, 1)], key, "w")
    if kind == "shed":
        return pick([(WOOD, 4), (CONCRETE, 1), (GREEN, 0.4)], key, "w")
    if kind == "garage":
        return pick([(RED, 2), (CONCRETE, 3), (BUFF, 1)], key, "w")
    if kind == "canopy":
        return PANEL
    return pick([(RED, 3), (BUFF, 1), (CONCRETE, 1), (PANEL, 1)], key, "w")


def roof_colour(kind: str, roof: str, sector: str, intensity: float | None, area: float, key) -> int:
    """Dark returns are slate or felt, bright returns are clay, concrete tile or light membrane."""
    i = intensity
    if roof == "flat":
        if i is None:
            return pick([(FELT, 4), (GRAVEL, 1), (MEMBRANE, 1)], key, "r")
        return FELT if i < 230 else GRAVEL if i < 420 else MEMBRANE
    if kind in ("industrial", "warehouse", "canopy", "stadium") or (kind in ("shop", "generic", "station") and area > 900):
        if i is None:
            return METAL_ROOF
        return METAL_ROOF if i < 260 else FELT if i < 420 else MEMBRANE
    if kind == "church" and dice(key, "copper") < 0.06:
        return COPPER
    if i is None:
        old = sector in VICTORIAN or sector in SOUTHSEA or sector == "PO1 2"
        return pick([(SLATE, 4), (OLD_SLATE, 2), (BROWN_TILE, 2), (CLAY, 2)] if old else [(BROWN_TILE, 4), (CLAY, 3), (LIGHT_RED, 1), (OLD_SLATE, 1)], key, "r")
    if i < 125:
        return SLATE
    if i < 185:
        return pick([(OLD_SLATE, 3), (BROWN_TILE, 2)], key, "r")
    if i < 270:
        return pick([(BROWN_TILE, 3), (CLAY, 2)], key, "r")
    return pick([(CLAY, 3), (LIGHT_RED, 2)], key, "r")


__all__ = ["Building", "Context", "Row", "building_type", "roof_colour", "wall_colour"]
