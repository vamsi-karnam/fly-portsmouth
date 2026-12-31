"""Writes footprints.json: the OpenStreetMap buildings that each hand-made landmark model replaces.

Run:
  LANDMARK_SOLIDS=solids.json npx vitest run tests/landmarks.test.ts     (writes the solids of all models)
  .venv/Scripts/python src/landmarks/build_footprints.py solids.json
Without the argument the areas of the last run stay as they are.

The city data build reads the result, so that no building is drawn twice:
  osm   map buildings that get the landmark flag. Building parts inside them are added automatically.
  area  outlines of the ground that the model itself covers. Houses, blocks and trees that the LiDAR survey finds
        there are parts of the landmark, for example the Hot Walls or the stands of Fratton Park, and must be left out.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "citydata"))
from common import area_of, osm  # noqa: E402
from shapely.geometry import MultiPoint, Polygon  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

OUT = HERE / "footprints.json"

REPLACED = {
    "spinnaker-tower": ["relation/11106560"],
    "lipstick": ["way/242805752"],
    "gunwharf-quays": ["way/71467863", "way/804674501"],
    "vulcan-building": ["way/71398473"],
    "hms-victory": ["way/32393527"],
    "hms-warrior": ["way/32393579"],
    "mary-rose": ["way/303687511"],
    "hms-m33": ["way/42679015"],
    "victory-gate": ["relation/4104605", "way/65699220"],
    "boathouses": ["way/31044557", "way/32393483", "relation/4104606", "relation/4119334"],
    "semaphore-tower": ["way/481219650", "way/1092047869", "way/481219652"],
    "storehouses": ["relation/4119329", "way/609579175", "way/609578773", "way/1092078387"],
    "harbour-station": ["way/192089869", "way/192089872", "way/192089874", "way/192089877", "way/192089878",
                        "way/192089884", "way/1343768027"],
    "gosport-ferry": ["way/62237715"],
    "guildhall": ["way/32394291"],
    "civic-offices": ["relation/9503623"],
    "st-johns-cathedral": ["way/32136389"],
    "portsmouth-southsea-station": ["way/37705010", "way/1452353550", "way/1452353552", "way/1452370083"],
    "portsmouth-cathedral": ["way/32394647"],
    "garrison-church": ["way/32394661"],
    "round-tower": ["way/114853960", "way/32394638"],
    "square-tower": ["way/438300975"],
    "kings-theatre": ["way/436412285"],
    "fratton-park": ["way/193896996", "way/193896998", "way/193897000", "way/193897002", "way/215608313"],
    "clarence-pier": ["way/71465499", "way/106840018", "way/106840036", "way/106840038", "way/106840050",
                      "way/32394757"],
    "hoverport": ["way/43762643"],
    "southsea-castle": ["relation/16431"],
    "d-day-story": ["way/24774513", "way/971394413"],
    "blue-reef": ["way/71465495", "way/76130940"],
    "pyramids": ["way/23911248"],
    "south-parade-pier": ["way/250333008", "way/250333010"],
    "spitbank-fort": ["way/3580387"],
    "horse-sand-fort": ["way/1285260499", "relation/17934886"],
    "eastney-barracks": ["way/1534019596", "way/1534019597", "way/1534019598", "way/1534019599", "way/1534019600",
                         "way/1534019601", "way/1534019602", "way/684465660", "way/684465661", "way/684465662",
                         "way/684465663", "way/684465667", "way/977670535", "way/1534019609", "way/1534019610",
                         "way/42560346", "way/1533259861", "way/1533259862", "way/1533259866", "way/1533259869",
                         "way/1533259871", "way/1533259872", "way/1533259875"],
    "fort-widley": ["way/239072892", "way/239072891", "way/239128073", "way/355459841", "way/355459842",
                    "way/1597027605", "way/1597027606"],
    "port-solent": ["way/27072975", "way/42734643", "way/42734637", "way/29889433", "way/1251685780",
                    "way/411495770", "way/32536497", "way/486662772", "way/154063377"],
    "portchester-castle": ["way/978196088", "way/485508417", "way/259067193"],
    "st-marys-church": ["way/261092325"],
    "carnegie-library": ["way/448097367"],
    "kingston-prison": ["way/32146765", "way/1452706713", "way/1452618787"],
    "fratton-superstore": ["way/506232559"],
    "fratton-shops": ["way/1225293494", "way/1225293495", "way/1225293496"],
    "lakeside": ["way/1560310953", "way/1540371918", "way/1560311519", "way/1560311520", "way/1560304097",
                 "way/737240577", "way/737240578", "way/42498796", "way/1540374847", "way/1540374848",
                 "way/1540374849", "way/1540374850", "way/1540374851", "way/1540375660", "way/1540378227",
                 "way/1540378693", "way/1509647330", "way/1509647331", "way/1509647332", "way/1560491717",
                 "way/1560491719", "way/1560491722", "way/1560310947", "way/1560310949", "way/1560310950",
                 "way/1560310951", "way/1560306268", "way/1560306269", "way/1560306270", "way/1560306569",
                 "way/1540888613", "way/1511004699"],
    "queen-alexandra-hospital": ["relation/7328259", "way/484901377", "way/484901378"],
    "st-philips": ["way/866713607"],
    "wymering-manor": ["way/491692048"],
    "north-superstore": ["way/502158996", "way/502158995"],
    "north-discount": ["way/578665412"],
    "motorway-hotel": ["way/92032208"],
    "hilsea-lido": ["way/484819670", "way/484819673", "way/226358656"],
    "mountbatten-centre": ["way/114823562"],
    "great-salterns": ["way/422875900"],
    "international-port": ["way/143967553", "way/1435853259"],
}


def areas(path: Path) -> dict[str, list]:
    """Ground outlines of the models, a little larger than their solids."""
    out = {}
    for model in json.loads(path.read_text("utf-8")):
        parts = []
        for xs, zs, bottom, top in model["solids"]:
            if top - bottom > 1:
                hull = MultiPoint(list(zip(xs, zs))).convex_hull
                parts.append(Polygon(zip(xs, zs)).buffer(2) if len(xs) > 4 and Polygon(zip(xs, zs)).is_valid else hull.buffer(2))
        ground = unary_union(parts)
        rings = [Polygon(g.exterior).simplify(0.5) for g in getattr(ground, "geoms", [ground]) if g.area > 30]
        if rings:
            out[model["id"]] = [[[round(x, 1), round(z, 1)] for x, z in g.exterior.coords[:-1]] for g in rings]
    return out


def main() -> None:
    elements = {f"{e['type']}/{e['id']}": e for e in osm("buildings")}
    shapes = {}
    for key, element in elements.items():
        try:
            shapes[key] = area_of(element)
        except (KeyError, ValueError):
            shapes[key] = None
    out = []
    for name, ids in REPLACED.items():
        found = []
        for key in ids:
            shape = shapes.get(key)
            if shape is None:
                print(f"warning: {name}: {key} has no area in the extract")
                continue
            found.append(key)
            hull = shape.convex_hull.buffer(0.5) if name == "spinnaker-tower" else shape.buffer(0.5)
            for other, part in shapes.items():
                if part is None or other in ids or "building:part" not in elements[other].get("tags", {}):
                    continue
                if hull.contains(part.representative_point()) and part.area < shape.area * 1.02:
                    found.append(other)
        out.append({"id": name, "osm": sorted(set(found), key=lambda k: (ids.index(k) if k in ids else 99, k))})
    if len(sys.argv) > 1:
        ground = areas(Path(sys.argv[1]))
    else:
        ground = {row["id"]: row["area"] for row in json.loads(OUT.read_text("utf-8")) if "area" in row}
    for name in ground:
        if name not in REPLACED:
            out.append({"id": name, "osm": []})
    for row in out:
        if row["id"] in ground:
            row["area"] = ground[row["id"]]
    text = "[\n" + ",\n".join("  " + json.dumps(row) for row in out) + "\n]\n"
    OUT.write_text(text, "utf-8", newline="\n")
    print(f"{len(out)} landmarks, {sum(len(r['osm']) for r in out)} features, {sum(len(r.get('area', [])) for r in out)} areas")


if __name__ == "__main__":
    main()
