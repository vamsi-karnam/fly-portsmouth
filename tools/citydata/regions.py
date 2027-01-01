"""Buildings of the city: footprints, heights, types and colours, written as one file for each 2 km square."""

from __future__ import annotations

import json
import pickle
from collections import defaultdict

import numpy as np
from shapely.geometry import Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree

import classify
import footprints as fp
import fpb
import maprows
import strays
from codes import BUILDING, BUILDING_FLAG, ROOF
from areas import AREA
from common import BUILD, CACHE, ROOT, Lidar, boundary
from footprints import Building, Row
from fpb import morton
from places import is_hut_row
from roofs import Roofs, main_axis, robust_line
from terrain import Terrain

REGION = 2000
LANDMARKS = ROOT / "src" / "landmarks" / ("footprints-hayling.json" if AREA.rural else "footprints.json")
HOUSES = {"terrace", "semi", "detached"}
# Heights to use when the survey shows nothing, for example for a building that is newer than the flight (2020).
USUAL = dict(terrace=8.0, semi=7.8, detached=7.5, flats=11.0, tower=36.0, shop=8.0, office=11.0, industrial=8.0, warehouse=9.0,
             school=7.5, church=11.0, garage=2.6, hospital=9.0, civic=7.5, hotel=11.0, pub=8.5, university=13.0, station=6.0,
             military=8.0, shed=2.3, canopy=4.5, carPark=10.0, stadium=12.0, pier=6.0, fort=6.0, generic=6.0)


def landmark_ids() -> set[str]:
    if not LANDMARKS.exists():
        return set()
    items = json.loads(LANDMARKS.read_text("utf-8"))
    return {key[0] + key.split("/")[1] for item in items for key in item["osm"] if "/" in key}


def landmark_areas() -> list[Polygon]:
    """Ground that the hand-made landmark models cover. Nothing from the survey may stand there a second time."""
    if not LANDMARKS.exists():
        return []
    items = json.loads(LANDMARKS.read_text("utf-8"))
    return [Polygon(ring) for item in items for ring in item.get("area", [])]


class City:
    """All buildings with their fitted roofs, ready to write."""

    def __init__(self, terrain: Terrain, dtm: Lidar) -> None:
        self.terrain = terrain
        surface = fp.Surface(dtm, Lidar("dsm"), Lidar("vom"))
        self.surface = surface
        self.intensity = Lidar("intensity").grid
        self.landmarks = landmark_ids()
        self.models = landmark_areas()
        self.in_model = prep(unary_union(self.models)).contains
        zone = boundary().buffer(5)
        mapped = [b for b in fp.from_map() if (zone.contains(b.shape.centroid) or b.ident in self.landmarks) and not is_hut_row(b.tags)]
        # A landmark keeps its own outline. Rows and new outlines stay away from it.
        self.buildings, self.rows = self._outlines(mapped, surface, terrain)
        self._clear_models()
        self.ctx = classify.Context()
        self.roofs = Roofs(surface)
        self.roofs.align(self.buildings)
        fronts = {}
        for k, b in enumerate(self.buildings):
            near = self.ctx.street(b.shape.centroid)[2]
            self._front_first(b, near)
            fronts[k] = (near, b.fit["ring"][:2])
        self.buildings, more = maprows.join(self.buildings, self.roofs, fronts, self.landmarks)
        self.rows += more
        self._clear_models()
        if AREA.rural:
            self.buildings, self.rows = strays.drop(self.buildings, self.rows, surface)
        self._heights()
        self._describe()
        self._describe_rows()

    def _clear_models(self) -> None:
        """Leave out buildings and single houses of a row that a landmark model replaces but that are not in its list of map features."""
        before = len(self.buildings), sum(r.count for r in self.rows)
        self.buildings = [b for b in self.buildings if b.ident in self.landmarks or not self.in_model(b.shape.centroid)]
        rows = []
        for r in self.rows:
            free = [not self.in_model(r.quad(k, k + 1).centroid) for k in range(r.count)]
            if all(free):
                rows.append(r)
                continue
            start = 0
            for k in range(r.count + 1):
                if k == r.count or not free[k]:
                    if k > start:
                        rows.append(r.part(start, k))
                    start = k + 1
        self.rows = rows
        print(f"left out for the landmark models: {before[0] - len(self.buildings)} buildings, {before[1] - sum(r.count for r in rows)} houses of rows")

    # ------------------------------------------------------------ outlines (slow, cached)

    @staticmethod
    def _outlines(mapped, surface, terrain) -> tuple[list[Building], list[Row]]:
        key = [len(mapped), surface.height.shape, float(surface.height[::97, ::89].sum()), (fp.__file__, _stamp(fp.__file__))]
        cache = CACHE / "outlines.pkl"
        if cache.exists():
            old, value = pickle.loads(cache.read_bytes())
            if old == key:
                return value
        kept, rows, finder = fp.find_rows(mapped, surface, terrain.tidal_shape)
        value = (fp.add_blocks(kept, finder), rows)
        cache.write_bytes(pickle.dumps((key, value)))
        return value

    # ------------------------------------------------------------ heights

    def _heights(self) -> None:
        # Rows with a level top are blocks of flats or shops: one building each.
        rows, blocks = [], []
        for r in self.rows:
            self._fit_row(r)
            if r.fit["block"] or r.fit["roof"] == "flat" and r.count == 1 or r.fit["eaves"] > 20:
                b = Building(orient(r.quad(0, r.count)), {"building": "yes"}, "row", "lidar")
                blocks.append(b)
            else:
                rows.append(r)
        self.rows = rows
        self.buildings += blocks
        parts = []
        for b in self.buildings:
            if b.ident not in self.landmarks:
                parts += self.roofs.levels(b)
        for b in self.buildings + parts:
            if b.ident in self.landmarks:
                # The game draws a model instead. The entry only tells how high the top is.
                b.fit |= self.roofs.top(b)
                continue
            b.fit |= self.roofs.fit(b) or {}
            if "low" in b.fit and not b.fit.get("part"):
                b.fit |= dict(roof="flat", eaves=b.fit["low"], rise=0.0)
        self.buildings += parts
        print(f"tall parts: {len(parts)}, blocks from rows: {len(blocks)}")

    @staticmethod
    def _fit_row(r: Row) -> None:
        columns = np.arange(0.25, r.depth, 0.5)
        level = np.median(r.height[:, : len(columns)], axis=0)[: len(columns)]
        inside = (columns > 0.8) & (columns < r.depth - 0.8)
        v, level = columns[inside], level[inside]
        flat = float(np.percentile(level, 60))
        r.fit |= dict(roof="flat", eaves=flat, rise=0.0)
        error_flat = float(np.sqrt(((level - np.median(level)) ** 2).mean()))
        gable = 1 - np.abs(v - r.depth / 2) / (r.depth / 2)
        eaves, rise, error = robust_line(gable, level)
        lean_eaves, lean_rise, lean_error = robust_line(v / r.depth, level)
        if rise > 0.7 and eaves > 1.8 and error < 0.85 * error_flat and rise < 7:
            r.fit |= dict(roof="gabled", eaves=eaves, rise=rise)
        elif abs(lean_rise) > 1.2 and lean_error < 0.6 * error_flat and min(lean_eaves, lean_eaves + lean_rise) > 1.8:
            # The high side is at the front for a negative slope.
            r.fit |= dict(roof="lean", eaves=min(lean_eaves, lean_eaves + lean_rise), rise=abs(lean_rise), back=lean_rise > 0)
        if r.fit["roof"] == "gabled" and r.count <= 2 and len(r.height) >= 6:
            middle = np.median(r.height[:, max(0, len(columns) // 2 - 2) : len(columns) // 2 + 3], axis=1)
            ends = (middle[:2].mean() + middle[-2:].mean()) / 2
            if middle[len(middle) // 2 - 1 : len(middle) // 2 + 2].mean() - ends > 0.45 * r.fit["rise"]:
                r.fit["roof"] = "hipped"

    # ------------------------------------------------------------ types, colours, fronts

    def _describe(self) -> None:
        shapes = [b.shape for b in self.buildings] + [r.quad(0, r.count) for r in self.rows]
        self.shape_tree, self.shapes = STRtree(shapes), shapes
        self.shop_points = np.array([self.ctx.poi_xy[i] for i, t in enumerate(self.ctx.poi) if classify.is_shop(t)])
        from scipy.spatial import cKDTree

        self.shop_tree = cKDTree(self.shop_points)
        for k, b in enumerate(self.buildings):
            c = b.shape.centroid
            fit = b.fit
            measured = "eaves" in fit and fit["eaves"] + fit["rise"] > 2.0
            if not measured:
                fit |= dict(roof="flat", eaves=3.0, rise=0.0, ridge=main_axis(b.shape), back=False)
            touching = len(self.shape_tree.query(b.shape, predicate="dwithin", distance=0.7)) - 1
            kind = classify.building_type(b, self.ctx, touching)
            if not measured:
                self._usual_height(b, kind)
            self._apply_tags(b, kind)
            on_water = bool(self.terrain.tidal_shape.contains(c)) and kind not in ("fort",)
            if on_water:
                kind = "pier"
            b.fit["kind"], b.fit["water"] = kind, on_water
            sector = self.ctx.sector(c.x, c.y)
            street, name, near, away = self.ctx.street(c)
            self._front_first(b, near)
            row_key = (name, round(b.fit["ridge"], 1), sector)
            top = fit["eaves"] + fit["rise"]
            # Houses in one street share a colour. About one in six is painted or was rebuilt.
            if kind in HOUSES and classify.dice(b.ident, "odd") > 0.17:
                wall = classify.wall_colour(kind, sector, c.x, c.y, b.shape.area, top, row_key)
            else:
                wall = classify.wall_colour(kind, sector, c.x, c.y, b.shape.area, top, b.ident)
                if kind in HOUSES:
                    wall = classify.pick([(classify.CREAM, 3), (classify.WHITE, 3), (wall, 2), (classify.GREEN, 0.3), (classify.PINK, 0.3)], b.ident, "odd")
            fit["wall"] = self._tag_colour(b.tags, wall)
            light = self._intensity(b.shape, self.roofs.offset(b))
            roof_key = row_key if light is None else b.ident
            fit["roofColour"] = classify.roof_colour(kind, fit["roof"], sector, light, b.shape.area, roof_key)
            flags = 0
            if b.ident in self.landmarks:
                flags |= BUILDING_FLAG["landmark"]
            if self._shop_front(b.shape, b.tags, kind, name, away):
                flags |= BUILDING_FLAG["shopfront"]
            if kind in ("terrace", "semi") and self._has_bays(sector, b.shape, near):
                flags |= BUILDING_FLAG["bay"]
            if b.source == "lidar":
                flags |= BUILDING_FLAG["estimated"]
            fit["flags"] = flags

    def _describe_rows(self) -> None:
        for r in self.rows:
            shape = r.quad(0, r.count)
            c = shape.centroid
            use = self.ctx.land_use(c)
            touching = len(self.shape_tree.query(shape, predicate="dwithin", distance=1.2)) - 1
            r.fit["single"] = r.fit["roof"] == "hipped"
            kind = "terrace" if r.count >= 3 or touching >= 1 else "semi" if r.count == 2 else "detached"
            if r.fit["single"]:
                kind = "semi" if r.count == 2 else "detached"
            top = r.fit["eaves"] + r.fit["rise"]
            if top < 4.2 and r.fit["eaves"] < 3.2:
                kind = "garage"
            elif use in ("industrial", "port"):
                kind = "industrial"
            elif use in ("school", "university", "college", "hospital", "military"):
                kind = {"college": "university"}.get(use, use)
            sector = self.ctx.sector(c.x, c.y)
            street, name, near, away = self.ctx.street(c)
            key = (name, round(float(np.arctan2(*r.along)) % np.pi, 1), sector)
            base_wall = classify.wall_colour(kind, sector, c.x, c.y, shape.area / r.count, top, key)
            walls, roofs, shops = [], [], []
            lights = [self._intensity(r.quad(k, k + 1), (0, 0)) for k in range(r.count)]
            seen = [v for v in lights if v is not None]
            row_light = float(np.median(seen)) if seen else None
            row_roof = classify.roof_colour(kind, r.fit["roof"], sector, row_light, 50, key)
            for k in range(r.count):
                ident = (round(float(r.origin[0])), round(float(r.origin[1])), k)
                wall = base_wall
                if kind in HOUSES and classify.dice(ident, "odd") < 0.17:
                    wall = classify.pick([(classify.CREAM, 3), (classify.WHITE, 3), (classify.RED, 2), (classify.BUFF, 1),
                                          (classify.GREEN, 0.3), (classify.PINK, 0.3)], ident, "odd")
                walls.append(wall)
                # A house shows its own roof colour only when its return is clearly different from the row.
                light = lights[k]
                own = light is not None and row_light is not None and not 0.72 < light / max(row_light, 1) < 1.4
                roofs.append(classify.roof_colour(kind, r.fit["roof"], sector, light, 50, ident) if own else row_roof)
                shops.append(self._shop_front(r.quad(k, k + 1), {}, kind, name, away))
            flags = 0 if r.tags else BUILDING_FLAG["estimated"]
            if kind in ("terrace", "semi") and self._has_bays(sector, shape, near):
                flags |= BUILDING_FLAG["bay"]
            if r.fit.get("back"):
                flags |= BUILDING_FLAG["leanFlip"]
            r.fit |= dict(kind=kind, walls=walls, roofs=roofs, shops=shops, flags=flags)

    def _usual_height(self, b: Building, kind: str) -> None:
        """No survey height: take the middle of the neighbours of a similar size, or the usual height of the type."""
        near = [self.buildings[i] for i in self.shape_tree.query(b.shape, predicate="dwithin", distance=25) if i < len(self.buildings)]
        tops = [n.fit["eaves"] + n.fit["rise"] for n in near if n is not b and "wall" in n.fit and n.fit.get("measured", True)
                and 0.5 < n.shape.area / b.shape.area < 2]
        top = float(np.median(tops)) if len(tops) >= 3 and kind in HOUSES | {"flats", "shop"} else USUAL.get(kind, 6.0)
        pitched = kind in HOUSES | {"church", "pub"} and b.shape.area < 500
        rise = min(3.2, 0.36 * top) if pitched else 0.0
        b.fit |= dict(roof="gabled" if pitched else "flat", eaves=top - rise, rise=rise, ridge=main_axis(b.shape), back=False, measured=False)

    @staticmethod
    def _apply_tags(b: Building, kind: str) -> None:
        """Correct the survey with tags where a tag is more reliable: small roofs and explicit shapes."""
        fit, t = b.fit, b.tags
        shape = {"flat": "flat", "gabled": "gabled", "hipped": "hipped", "pyramidal": "pyramid", "skillion": "lean", "dome": "dome",
                 "round": "dome", "gambrel": "mansard", "mansard": "mansard", "half-hipped": "hipped", "cone": "pyramid"}.get(t.get("roof:shape", ""))
        if shape and not fit.get("part") and shape != fit["roof"] and shape != "lean":
            total = fit["eaves"] + fit["rise"]
            rise = 0.0 if shape == "flat" else max(fit["rise"], min(0.3 * total, 4.0))
            fit |= dict(roof=shape, rise=rise, eaves=total - rise)
        if kind in ("shed", "garage") and fit["eaves"] + fit["rise"] > 5.5:
            # A tree above a shed, not a tall shed.
            fit |= dict(roof="flat", eaves=2.6, rise=0.0)
        if kind == "canopy":
            fit |= dict(roof="flat", eaves=max(fit["eaves"] + 0.6 * fit["rise"], 2.6), rise=0.0)

    @staticmethod
    def _tag_colour(tags: dict, colour: int) -> int:
        named = {"white": classify.WHITE, "#eeeeee": classify.WHITE, "#f5f5f5": classify.WHITE, "yellow": classify.BUFF,
                 "brown": classify.DARK_RED, "red": classify.RED, "blue": classify.NAVY, "#555555": classify.CONCRETE}
        material = {"stone": classify.STONE, "glass": classify.GLASS, "plaster": classify.CREAM, "wood": classify.WOOD}
        text = tags.get("building:colour", "").lower()
        if text in named:
            return named[text]
        return material.get(tags.get("building:material", ""), colour)

    def _intensity(self, shape: Polygon, offset) -> float | None:
        i, j = offset
        small = shape.buffer(-1.0)
        if small.is_empty:
            return None
        x0, z0, x1, z1 = small.bounds
        rs, cs, ox, oz = self.surface.window((x0 + j, z0 + i, x1 + j, z1 + i))
        from common import raster

        mask = raster([small], ox - j, oz - i, cs.stop - cs.start, rs.stop - rs.start) > 0
        values = self.intensity[rs, cs][mask]
        values = values[np.isfinite(values)]
        return float(np.median(values)) if len(values) >= 6 else None

    def _shop_front(self, shape: Polygon, tags: dict, kind: str, street: str, away: float) -> bool:
        if kind in ("garage", "shed", "canopy", "industrial", "warehouse", "church", "school", "fort", "pub", "hospital", "tower", "pier"):
            return False
        if classify.is_shop(tags) and tags.get("amenity") != "pub":
            return True
        if any(classify.is_shop(p) and p.get("amenity") not in ("pub",) for p in self.ctx.shops_near(shape, 1.5)):
            return True
        if street not in classify.SHOP_STREETS or away > 22 or kind not in HOUSES | {"flats", "generic", "shop", "office"}:
            return False
        c = shape.centroid
        # Between shops on a shopping street the ground floor is a shop too, also when nobody has mapped it.
        return len(self.shop_tree.query_ball_point((c.x, c.y), 26)) >= 3

    def _has_bays(self, sector: str, shape: Polygon, near: np.ndarray) -> bool:
        """Terraces with a small front garden usually have bay windows. Houses at the pavement edge usually have none."""
        if sector not in classify.VICTORIAN | classify.SOUTHSEA:
            return False
        return shape.distance(Point(near)) > 7.6

    @staticmethod
    def _front_first(b: Building, near: np.ndarray) -> None:
        """Start the ring with the wall that faces the street, so the game knows where to put the door."""
        ring = np.array(b.shape.exterior.coords)[:-1]
        area = float(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1]))
        if area > 0:  # clockwise when seen from above (z points south)
            ring = ring[::-1]
        edge = np.roll(ring, -1, axis=0) - ring
        length = np.maximum(np.hypot(*edge.T), 1e-6)
        out = np.stack([-edge[:, 1], edge[:, 0]], 1) / length[:, None]
        to = near - (ring + edge / 2)
        away = np.maximum(np.hypot(*to.T), 1e-6)
        facing = (out * to).sum(1) / away
        score = away - 6 * facing - np.minimum(length, 6)
        b.fit["ring"] = np.roll(ring, -int(score.argmin()), axis=0)

    # ------------------------------------------------------------ files

    def base_of(self, ring: np.ndarray, water: bool) -> tuple[float, float]:
        """Lowest ground at the walls, and how far the middle of the building stands above it."""
        middle = float(self.terrain.at(*ring.mean(0)))
        if water:
            return 3.6, 0.0
        ground = self.terrain.at(ring[:, 0], ring[:, 1])
        if middle < 1.5:
            # At a dock or a quay the ground falls into the water. The building stands on the quay.
            dry = ground[ground > 2.4]
            return (float(dry.min()) if len(dry) else 3.2), 0.0
        ground = ground[ground > min(middle, 2.6) - 0.6]
        base = float(min(ground.min(), middle)) if len(ground) else middle
        return base, middle - base

    def write(self, trees: dict | None = None, outlines: list | None = None) -> list[dict]:
        cells: dict[tuple[int, int], dict] = defaultdict(lambda: dict(buildings=[], rows=[], outline=[]))
        for b in self.buildings:
            c = b.shape.centroid
            cells[(int(c.x // REGION), int(c.y // REGION))]["buildings"].append(b)
        for r in self.rows:
            c = r.origin + r.along / 2
            cells[(int(c[0] // REGION), int(c[1] // REGION))]["rows"].append(r)
        for shape in outlines or []:
            c = shape[0].centroid
            cells[(int(c.x // REGION), int(c.y // REGION))]["outline"].append(shape)
        for key in trees or {}:
            cells[key]  # a square with trees only still needs a file
        rows = [(1 if r.fit["single"] else r.count, bool(r.tags)) for r in self.rows]
        self.counts = dict(
            openstreetmap=sum(b.source == "osm" and not b.fit.get("part") for b in self.buildings) + sum(n for n, mapped in rows if mapped),
            lidar=sum(b.source != "osm" for b in self.buildings) + sum(n for n, mapped in rows if not mapped),
            wings=sum(0 if r.fit["single"] else sum(w > 0 for w in r.wings) for r in self.rows),
            parts=sum(b.source == "osm" and bool(b.fit.get("part")) for b in self.buildings))
        manifest = []
        for (i, j), cell in sorted(cells.items()):
            sections = self._encode(cell) | encode_trees((trees or {}).get((i, j)))
            size = fpb.write(BUILD / f"region_{i}_{j}.fpb", "region", dict(i=i, j=j), sections)
            houses = sum(1 if r.fit["single"] else r.count for r in cell["rows"])
            wings = sum(0 if r.fit["single"] else sum(w > 0 for w in r.wings) for r in cell["rows"])
            manifest.append(dict(i=i, j=j, buildings=len(cell["buildings"]) + len(cell["outline"]) + houses + wings, bytes=size))
        return manifest

    def _encode(self, cell: dict) -> dict[str, np.ndarray]:
        col = defaultdict(list)
        items = sorted(cell["buildings"], key=lambda b: morton(b.shape.centroid.x, b.shape.centroid.y))
        for b in items:
            fit = b.fit
            ring = snap_ring(fit["ring"], fit["kind"])
            base, above = self.base_of(ring, fit["water"])
            flags = fit["flags"] | (BUILDING_FLAG["leanFlip"] if fit.get("back") and fit["roof"] == "lean" else 0)
            col["ring"].append(ring)
            for key, value in dict(base=base, eaves=max(fit["eaves"] + above, 1.8), rise=fit["rise"], roof=ROOF[fit["roof"]],
                                   ridge=relative_ridge(ring, fit["ridge"]), type=BUILDING[fit["kind"]], wall=fit["wall"],
                                   roofColour=fit["roofColour"], flags=flags).items():
                col[key].append(value)
        for shape, height in sorted(cell["outline"], key=lambda o: morton(o[0].centroid.x, o[0].centroid.y)):
            ring = np.array(orient(shape, -1).exterior.coords)[:-1]
            look = outline_look(shape, height)
            base, above = self.base_of(ring, False)
            col["ring"].append(ring)
            for key, value in dict(base=base, eaves=max(look["eaves"] + above, 1.8), rise=look["rise"], roof=ROOF[look["roof"]],
                                   ridge=relative_ridge(ring, look["ridge"]), type=BUILDING["outline"], wall=look["wall"],
                                   roofColour=look["roofColour"], flags=BUILDING_FLAG["outline"]).items():
                col[key].append(value)
        dm = lambda name, top: np.clip(np.round(np.array(col[name], float) * 10), 0 if top else -32768, top or 32767).astype(np.int64)  # noqa: E731
        out = fpb.pack_rings(col["ring"])
        out |= fpb.split("base", np.diff(dm("base", 0), prepend=0))
        out |= fpb.split("eaves", dm("eaves", 32767))
        out |= dict(rise=dm("rise", 255).astype(np.uint8))
        out |= {k: np.array(col[k], np.uint8) for k in ("roof", "ridge", "type", "wall", "roofColour", "flags")}
        return out | self._encode_rows(cell["rows"])

    def _encode_rows(self, rows: list[Row]) -> dict[str, np.ndarray]:
        col, house = defaultdict(list), defaultdict(list)
        rows = sorted(rows, key=lambda r: morton(*(r.origin + r.along / 2)))
        for r in rows:
            fit, single = r.fit, r.fit["single"]
            count = 1 if single else r.count
            corners = np.array([p for k in range(r.count + 1) for p in (r.origin + r.along * k / r.count, r.origin + r.along * k / r.count + r.inward * r.depth)])
            ground = self.terrain.at(corners[:, 0], corners[:, 1])
            # A row at a marina or a quay stands on the quay, not in the water behind it.
            dry = ground > 2.4
            ground = np.where(dry, ground, np.median(ground[dry]) if dry.any() else 3.2).reshape(-1, 2).min(1)
            t = np.linspace(0, 1, len(ground))
            slope = np.polyfit(t, ground, 1)[0] if len(t) > 2 else ground[-1] - ground[0]
            start = float((ground - slope * t).min())
            centre = float(self.terrain.at(*(r.origin + r.along / 2 + r.inward * r.depth / 2)))
            above = max(0.0, centre - (start + slope / 2))
            q0, q1 = np.round(r.origin * 10), np.round((r.origin + r.along) * 10)
            for key, value in dict(
                X=q0[0], Z=q0[1], U=q1[0] - q0[0], V=q1[1] - q0[1], D=round(r.depth * 10), N=count, B=round(start * 10),
                S=np.clip(round(slope * 10), -127, 127), E=min(round((fit["eaves"] + above) * 10), 255), R=min(round(fit["rise"] * 10), 255),
                F=ROOF[fit["roof"]], T=BUILDING[fit["kind"]], L=fit["flags"], G=0 if single else round(r.reach * 10),
                H=0 if single else round(min(max(r.fit["wing"], 2.4), 9.0) * 10),
            ).items():
                col[key].append(int(value))
            for k in range(count):
                house["w"].append(fit["walls"][k])
                house["c"].append(fit["roofs"][k])
                house["s"].append((0 if single else r.wings[k]) | (4 if fit["shops"][k] else 0))
        if not rows:
            return {}
        out = fpb.split("rX", np.diff(col["X"], prepend=0), 3) | fpb.split("rZ", np.diff(col["Z"], prepend=0), 3)
        out |= fpb.split("rU", np.array(col["U"])) | fpb.split("rV", np.array(col["V"])) | fpb.split("rB", np.diff(col["B"], prepend=0))
        out |= {f"r{k}": np.array(col[k], np.uint8) for k in "DNERFTLGH"} | dict(rS=np.array(col["S"], np.int8))
        return out | {f"h{k}": np.array(v, np.uint8) for k, v in house.items()}


def _stamp(path: str) -> str:
    import hashlib

    return hashlib.sha1(open(path, "rb").read()).hexdigest()[:12]


def outline_look(shape: Polygon, height: float) -> dict:
    """Roof and colours of a building outside the city, from its size only."""
    short, long = fp.sides(shape)
    key = (round(shape.centroid.x), round(shape.centroid.y))
    # The whole street has one colour, so a view over Gosport is not a mosaic.
    street = (round(shape.centroid.x / 90), round(shape.centroid.y / 90))
    house = short < 13 and height < 11 and shape.area < 1200
    if not house:
        wall = classify.pick([(classify.PANEL, 2), (classify.METAL, 2), (classify.BUFF, 2), (classify.RED, 2), (classify.CONCRETE, 1)], key)
        colour = classify.pick([(classify.FELT, 2), (classify.MEMBRANE, 2), (classify.METAL_ROOF, 2), (classify.GRAVEL, 1)], key)
        return dict(eaves=height, rise=0.0, roof="flat", ridge=0.0, wall=wall, roofColour=colour)
    rise = min(0.32 * short, 0.42 * height)
    wall = classify.pick([(classify.RED, 5), (classify.ORANGE, 2), (classify.BUFF, 2), (classify.CREAM, 1), (classify.WHITE, 1)], street)
    colour = classify.pick([(classify.BROWN_TILE, 3), (classify.CLAY, 3), (classify.OLD_SLATE, 2), (classify.LIGHT_RED, 1)], street, "roof")
    return dict(eaves=height - 0.55 * rise, rise=rise, roof="gabled", ridge=main_axis(shape), wall=wall, roofColour=colour)


def snap_ring(ring: np.ndarray, kind: str) -> np.ndarray:
    """Remove points that nobody can see. Sheds and garages become simple boxes."""
    tolerance = {"shed": 0.6, "garage": 0.6, "canopy": 0.5}.get(kind, 0.3)
    if kind in ("shed", "garage") and len(ring) > 4:
        box = Polygon(ring).minimum_rotated_rectangle
        if box.area < 1.35 * Polygon(ring).area:
            corner = np.array(orient(box, -1).exterior.coords)[:-1]
            return np.roll(corner, -int(np.hypot(*(corner - ring[0]).T).argmin()), axis=0)
    slim = Polygon(np.roll(ring, 1, axis=0)).simplify(tolerance)
    if slim.geom_type != "Polygon" or len(slim.exterior.coords) < 4 or not slim.is_valid:
        return ring
    out = np.array(slim.exterior.coords)[:-1]
    first = np.hypot(*(out - ring[0]).T)
    return np.roll(out, -int(first.argmin()), axis=0) if first.min() < 0.01 else out


def relative_ridge(ring: np.ndarray, ridge: float) -> int:
    """Ridge angle measured from the first wall: nearly always 0 or a right angle, so it packs well."""
    step = np.round(ring[1] * 10) - np.round(ring[0] * 10)
    front = np.arctan2(step[0], -step[1])
    return int(round(((ridge - front) % np.pi) * 256 / np.pi)) % 256


def encode_trees(trees: np.ndarray | None) -> dict[str, np.ndarray]:
    """Trees: columns x, z, height, kind."""
    if trees is None or not len(trees):
        return fpb.split("tx", [], 3) | fpb.split("tz", [], 3) | dict(th=np.zeros(0, np.uint8), tk=np.zeros(0, np.uint8))
    trees = trees[np.argsort([morton(x, z) for x, z in trees[:, :2]])]
    # Half a metre is exact enough for a tree.
    q = np.round(trees[:, :2] * 2).astype(np.int64)
    return fpb.split("tx", np.diff(q[:, 0], prepend=0), 3) | fpb.split("tz", np.diff(q[:, 1], prepend=0), 3) | dict(
        th=np.clip(np.round(trees[:, 2] * 5), 0, 255).astype(np.uint8), tk=trees[:, 3].astype(np.uint8))

