"""Road network: OpenStreetMap ways as edges between junction nodes, with traffic controls and traffic counts.

Footways that only repeat the pavement of a road become the pavement flag of that road. Short private stubs go.
Edges that meet at a node without a choice are joined, so a street is one edge from junction to junction.
"""

from __future__ import annotations

import json
from collections import Counter, defaultdict

import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree

import fpb
from areas import AREA
from codes import CONTROL, ROAD, ROAD_FLAG
from common import SOURCE, boundary, osm, way_xy

CLASS = {
    "motorway": "motorway", "trunk": "trunk", "primary": "primary", "secondary": "secondary", "tertiary": "tertiary",
    "unclassified": "residential", "residential": "residential", "service": "service", "living_street": "livingStreet",
    "pedestrian": "pedestrian", "footway": "footway", "cycleway": "cycleway", "path": "path", "bridleway": "path",
    "steps": "steps", "track": "track", "busway": "service",
}
DEFAULT_WIDTH = dict(
    motorway=11.0, trunk=8.5, primary=8.0, secondary=7.5, tertiary=7.0, residential=5.8, service=3.6,
    livingStreet=5.0, pedestrian=6.0, footway=2.0, cycleway=2.4, path=1.6, steps=2.0, track=2.8, rail=2.6,
)
# Slips of the pen in the map.
SPELLING = {"Norflok Crescent": "Norfolk Crescent"}
# Ballast of a narrow railway, metres. The game tells it from the main line by this width.
NARROW = 1.5
DEFAULT_SPEED = dict(motorway=70, trunk=50, primary=30, secondary=30, tertiary=30, residential=20, service=10, livingStreet=10, rail=60)
MOTOR = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "service", "livingStreet"}
STREETS = MOTOR - {"service", "motorway"}
WALKS = {"footway", "path", "cycleway", "steps", "pedestrian", "track"}
CLOSED = {"no", "private"}
# The small railway on the sea front of Hayling Island has a gauge of 60 cm.
RAILS = {"rail", "narrow_gauge"} if AREA.rural else {"rail"}
# How far a drawn line may be from the mapped line, metres. Nobody sees 40 cm on a park path.
TOLERANCE = dict(service=0.35, footway=0.5, path=0.6, cycleway=0.45, track=0.6, steps=0.3, pedestrian=0.4, rail=0.3)

# Typical daily flow where no count point is near. The unit is vehicles in both directions.
USUAL_FLOW = dict(motorway=60000, trunk=40000, primary=17000, secondary=11000, tertiary=6500, residential=900, livingStreet=300, service=120)

SEAFRONT = ("Clarence Esplanade", "South Parade", "Eastney Esplanade", "Southsea Esplanade", "Clarence Parade", "Long Curtain Road",
            "Pier Road", "Avenue de Caen", "Millennium Promenade", "Southsea Promenade")


class Edge:
    """One stretch of road with constant properties."""

    __slots__ = ("a", "b", "xy", "cls", "props", "controls", "name")

    def __init__(self, a, b, xy, cls, props, name) -> None:
        self.a, self.b, self.xy, self.cls, self.props, self.name = a, b, xy, cls, props, name
        self.controls: list[tuple[float, int, int]] = []  # distance from a, type, direction

    @property
    def length(self) -> float:
        return float(np.hypot(*np.diff(self.xy, axis=0).T).sum())

    def reverse(self) -> None:
        total = self.length
        self.a, self.b, self.xy = self.b, self.a, self.xy[::-1]
        self.controls = [(total - at, kind, -way) for at, kind, way in self.controls]
        f = self.props["flags"]
        left, right = f & ROAD_FLAG["pavementLeft"], f & ROAD_FLAG["pavementRight"]
        f &= ~(ROAD_FLAG["pavementLeft"] | ROAD_FLAG["pavementRight"])
        self.props = self.props | dict(
            lanesF=self.props["lanesB"], lanesB=self.props["lanesF"],
            flags=f | (ROAD_FLAG["pavementRight"] if left else 0) | (ROAD_FLAG["pavementLeft"] if right else 0))


def number(text: str | None) -> float | None:
    try:
        return float(str(text).split()[0].replace("m", ""))
    except (ValueError, IndexError, AttributeError):
        return None


# ---------------------------------------------------------------- choice of ways

def load_ways(margin: float) -> list[tuple[dict, str, list[int], np.ndarray]]:
    city = boundary()
    wide, near = city.buffer(margin), city.buffer(60)
    if AREA.reach:
        wide, near = wide & box(*AREA.reach), near & box(*AREA.reach)
    if AREA.joint:
        wide = wide | box(*AREA.joint)
    out = []
    for w in [*osm("highways"), *osm("rail")]:
        t = w.get("tags", {})
        if w["type"] != "way":
            continue
        if "railway" in t and "highway" not in t:
            if t["railway"] not in RAILS or t.get("service") in ("yard", "crossover"):
                continue
            cls = "rail"
        else:
            tag = t.get("highway", "")
            if tag.removesuffix("_link") not in CLASS or t.get("area") == "yes":
                continue
            cls = CLASS[tag.removesuffix("_link")]
        if cls == "footway" and t.get("footway") in ("crossing", "traffic_island", "access_aisle", "link"):
            continue  # the crossing itself is a control on the road
        if t.get("indoor") == "yes" or t.get("access") == "no" and cls in WALKS:
            continue
        xy = way_xy(w)
        zone = wide if cls in STREETS or cls in ("motorway", "rail") else near
        keep = [zone.contains(Point(p)) for p in xy]
        if not any(keep):
            continue
        first, last = keep.index(True), len(keep) - 1 - keep[::-1].index(True)
        if last > first:
            out.append((w, cls, w["nodes"][first : last + 1], xy[first : last + 1]))
    return out


def base_width(cls: str, t: dict, lanes: int, oneway: bool) -> float:
    given = number(t.get("width"))
    if given and 1 < given < 25:
        return given
    if cls not in MOTOR or cls == "service":
        return DEFAULT_WIDTH[cls]
    if t["highway"].endswith("_link"):
        return max(4.0, lanes * 3.5)
    lane = 3.3 if cls in ("motorway", "trunk", "primary") else 2.9
    return max(3.6 if oneway else DEFAULT_WIDTH[cls], lanes * lane)


def properties(cls: str, t: dict) -> tuple[dict, bool, bool]:
    """Columns of an edge, whether the drawing direction must turn, and whether the pavements were given by a tag."""
    circle = t.get("junction") in ("roundabout", "circular")
    turn = t.get("oneway") == "-1"
    oneway = turn or t.get("oneway") in ("yes", "1", "true") or circle or cls == "motorway"
    if cls in WALKS or cls == "rail":
        oneway = False  # the direction of cycle tracks and rails has no use in the game
    total = int(number(t.get("lanes")) or (1 if oneway else 2))
    forward = int(number(t.get("lanes:forward")) or (total if oneway else max(1, total // 2)))
    back = 0 if oneway else int(number(t.get("lanes:backward")) or max(1, total - forward))
    if cls in WALKS or cls == "rail":
        forward = back = 1
    flag = ROAD_FLAG
    f = flag["oneway"] * oneway
    f |= flag["bridge"] * (t.get("bridge", "no") != "no")
    f |= flag["tunnel"] * (t.get("tunnel", "no") != "no" or t.get("covered") == "yes")
    f |= flag["roundabout"] * circle
    f |= flag["lit"] * (t.get("lit", "yes" if cls in MOTOR and cls != "service" else "no") != "no")
    f |= flag["cycleLane"] * (cls in MOTOR and any(k.startswith("cycleway") and v in ("lane", "track") for k, v in t.items()))
    bus = t.get("highway") == "busway" or "bus" in t and t.get("access", t.get("motor_vehicle")) == "no" or t.get("service") == "bus"
    f |= flag["busOnly"] * bus
    # A car park of a shop is private ground that everybody drives on. Real gates have access=private on the way.
    open_road = cls in MOTOR and t.get("motor_vehicle", t.get("vehicle")) not in CLOSED and t.get("access") not in CLOSED and not bus
    f |= flag["noMotor"] * (not open_road)
    side, both = t.get("sidewalk", ""), t.get("sidewalk:both", "")
    yes = {"yes", "separate"}
    left = side in ("both", "left", "separate", "yes") or both in yes or t.get("sidewalk:left") in yes
    right = side in ("both", "right", "separate", "yes") or both in yes or t.get("sidewalk:right") in yes
    given = any(k.startswith("sidewalk") for k in t)
    if not given and cls in ("primary", "secondary", "tertiary", "residential") and not t["highway"].endswith("_link"):
        left = right = True
    if turn:
        left, right = right, left
    f |= flag["pavementLeft"] * left | flag["pavementRight"] * right
    layer = int(number(t.get("layer")) or (1 if f & flag["bridge"] else 0))
    speed = int(number(t.get("maxspeed")) or DEFAULT_SPEED.get(cls, 0))
    width = NARROW if t.get("railway") == "narrow_gauge" else base_width(cls, t, forward + back, oneway)
    return dict(width=round(width * 10), lanesF=forward, lanesB=back, speed=speed, flags=int(f), layer=layer), turn, given


# ---------------------------------------------------------------- pavements

def side_of(line: LineString, point: np.ndarray) -> tuple[float, float]:
    """Signed distance (left is negative) of a point from a line, and the direction of the line there."""
    s = line.project(Point(point))
    p = np.array(line.interpolate(max(s - 1, 0)).coords[0])
    q = np.array(line.interpolate(min(s + 1, line.length)).coords[0])
    t = (q - p) / max(np.hypot(*(q - p)), 1e-6)
    d = point - np.array(line.interpolate(s).coords[0])
    return float(d @ np.array([-t[1], t[0]])), float(np.arctan2(*t))


def absorb_pavements(ways: list) -> list:
    """Remove footways that run along a road closer than a pavement, and set the pavement flag of that side."""
    roads = [(k, LineString(xy)) for k, (_, cls, _, xy, *_) in enumerate(ways) if cls in STREETS]
    tree = STRtree([s for _, s in roads])
    votes = Counter()
    gone = set()
    for k, (w, cls, _, xy, *_) in enumerate(ways):
        t = w.get("tags", {})
        if cls not in ("footway", "path") or t.get("bridge") or t.get("tunnel"):
            continue
        line = LineString(xy)
        tagged = t.get("footway") == "sidewalk"
        reach = 6.5 if tagged else 2.6
        spots = [np.array(line.interpolate(s).coords[0]) for s in np.arange(min(3, line.length / 2), line.length, 7.0)]
        hits = []
        for p in spots:
            best = None
            for j in tree.query(Point(p), predicate="dwithin", distance=reach + 9):
                road, shape = roads[int(j)]
                off, way = side_of(shape, p)
                clear = abs(off) - ways[road][4]["width"] / 20
                if clear < reach and (best is None or clear < best[0]):
                    here = line.project(Point(p))
                    a, b = np.array(line.interpolate(max(here - 2, 0)).coords[0]), np.array(line.interpolate(min(here + 2, line.length)).coords[0])
                    parallel = abs(np.cos(np.arctan2(*(b - a)) - way)) > 0.85
                    if parallel or tagged:
                        best = (clear, road, off)
            if best:
                hits.append(best)
        if len(hits) >= (0.6 if tagged else 0.8) * len(spots):
            gone.add(k)
            for _, road, off in hits:
                votes[(road, off > 0)] += 1
    for (road, right), n in votes.items():
        if n * 7 > 0.3 * LineString(ways[road][3]).length:
            ways[road][4]["flags"] |= ROAD_FLAG["pavementRight" if right else "pavementLeft"]
    print(f"pavement ways merged into roads: {len(gone)}")
    return [w for k, w in enumerate(ways) if k not in gone]


def clear_medians(ways: list) -> None:
    """The right side of a one-way carriageway has no pavement where the other carriageway lies beside it."""
    lines = [(k, LineString(w[3])) for k, w in enumerate(ways) if w[1] in STREETS and w[4]["flags"] & ROAD_FLAG["oneway"]
             and not w[4]["flags"] & ROAD_FLAG["roundabout"]]
    tree = STRtree([s for _, s in lines])
    for k, line in lines:
        if ways[k][5]:
            continue
        found = 0
        spots = np.linspace(0.15, 0.85, 4)
        for q in spots:
            p = np.array(line.interpolate(q, normalized=True).coords[0])
            _, way = side_of(line, p)
            right = np.array([np.cos(way), np.sin(way)])
            probe = LineString([p + right * 2, p + right * 17])
            for j in tree.query(probe, predicate="intersects"):
                other = lines[int(j)]
                if other[0] != k and np.cos(side_of(other[1], p + right * 8)[1] - way) < -0.8:
                    found += 1
                    break
        if found >= 3:
            ways[k][4]["flags"] &= ~ROAD_FLAG["pavementRight"]


# ---------------------------------------------------------------- edges

def controls_by_node() -> dict[int, tuple[int, int]]:
    out = {}
    for n in osm("highway_nodes"):
        t = n.get("tags", {})
        kind, h, crossing = None, t.get("highway"), t.get("crossing", "")
        if h == "traffic_signals" and crossing != "no":
            kind = "signal"
        elif h == "crossing" and (crossing == "traffic_signals" or t.get("crossing:signals") == "yes"):
            kind = "crossingSignal"
        elif h == "crossing" and (crossing in ("zebra", "marked", "uncontrolled") or t.get("crossing_ref") == "zebra") and t.get("crossing:markings") != "no":
            kind = "zebra"
        elif h == "give_way":
            kind = "giveWay"
        elif h == "stop":
            kind = "stop"
        if kind:
            way = t.get("direction", t.get("traffic_signals:direction", ""))
            out[n["id"]] = (CONTROL[kind], {"forward": 1, "backward": -1}.get(way, 0))
    return out


def split_ways(ways: list) -> list[Edge]:
    uses, ends = Counter(), set()
    for _, _, ids, _, _, _ in ways:
        uses.update(ids)
        ends.update((ids[0], ids[-1]))
        if ids[0] == ids[-1] and len(ids) > 3:
            ends.add(ids[len(ids) // 2])
    control = controls_by_node()
    edges = []
    for w, cls, ids, xy, props, _ in ways:
        cuts = [0] + [k for k in range(1, len(ids) - 1) if uses[ids[k]] > 1 or ids[k] in ends] + [len(ids) - 1]
        for s, e in zip(cuts[:-1], cuts[1:]):
            part = xy[s : e + 1]
            if ids[s] == ids[e]:
                continue
            edge = Edge(ids[s], ids[e], part, cls, dict(props), SPELLING.get(name := w.get("tags", {}).get("name", ""), name) if cls != "rail" else "")
            if cls in MOTOR:
                along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(part, axis=0).T))])
                for k in range(s, e + 1):
                    if hit := control.get(ids[k]):
                        kind, way = hit
                        if k in (s, e) and uses[ids[k]] > 1 and kind in (CONTROL["signal"], CONTROL["giveWay"], CONTROL["stop"]):
                            # At a junction node the control is for traffic that comes to the node.
                            way = -1 if k == s else 1
                        edge.controls.append((float(along[k - s]), kind, way))
            edges.append(edge)
    return edges


def trim_stubs(edges: list[Edge]) -> list[Edge]:
    """Drop short dead ends: private drives, parking spurs and path ends. Then drop small loose pieces of path."""
    limit = dict(service=15, footway=12, path=12, cycleway=12, track=15, steps=0, pedestrian=8)
    while True:
        degree = Counter()
        for e in edges:
            degree.update((e.a, e.b))
        kept = [e for e in edges if e.cls not in limit or min(degree[e.a], degree[e.b]) > 1
                or e.length >= limit[e.cls] * (1.7 if e.props["flags"] & ROAD_FLAG["noMotor"] and e.cls == "service" else 1)]
        if len(kept) == len(edges):
            break
        edges = kept
    ids = {n: k for k, n in enumerate({n for e in edges for n in (e.a, e.b)})}
    graph = coo_matrix((np.ones(len(edges)), ([ids[e.a] for e in edges], [ids[e.b] for e in edges])), (len(ids), len(ids)))
    part = connected_components(graph, directed=False)[1]
    size = Counter()
    for e in edges:
        size[part[ids[e.a]]] += e.length
    return [e for e in edges if size[part[ids[e.a]]] > 60 or e.cls == "rail"]


def join_edges(edges: list[Edge]) -> list[Edge]:
    """Join two edges at a node where nothing else meets and the road stays the same."""
    at = defaultdict(set)
    for k, e in enumerate(edges):
        at[e.a].add(k)
        at[e.b].add(k)
    alive = dict(enumerate(edges))
    for node in list(at):
        if len(at[node]) != 2:
            continue
        i, j = at[node]
        p, q = alive[i], alive[j]
        if p.cls != q.cls or p.name != q.name:
            continue
        if p.b != node and q.b == node:
            i, j, p, q = j, i, q, p
        oneway = p.props["flags"] & ROAD_FLAG["oneway"]
        if p.b != node:
            if oneway:
                continue
            p.reverse()
        if q.a != node:
            if oneway:
                continue
            q.reverse()
        if p.props != q.props or p.a == q.b or len(p.xy) + len(q.xy) > 240:
            continue
        start = p.length
        old = [c for c in p.controls if c[0] < start - 0.05 or c[1:] not in [d[1:] for d in q.controls if d[0] < 0.05]]
        p.controls = old + [(at_ + start, kind, way) for at_, kind, way in q.controls]
        p.xy = np.concatenate([p.xy, q.xy[1:]])
        p.b = q.b
        at[q.b].discard(j)
        at[q.b].add(i)
        at[node].clear()
        del alive[j]
    return list(alive.values())


def close_islands(edges: list[Edge]) -> tuple[int, int]:
    """Streets that cars cannot reach from the rest of the network are not for motor traffic."""
    drive = [e for e in edges if e.cls in MOTOR and not e.props["flags"] & ROAD_FLAG["noMotor"]]
    ids = {n: k for k, n in enumerate({n for e in drive for n in (e.a, e.b)})}
    graph = coo_matrix((np.ones(len(drive)), ([ids[e.a] for e in drive], [ids[e.b] for e in drive])), (len(ids), len(ids)))
    part = connected_components(graph, directed=False)[1]
    main = np.bincount(part).argmax()
    closed = 0
    for e in drive:
        if part[ids[e.a]] != main:
            e.props["flags"] |= ROAD_FLAG["noMotor"]
            closed += 1
    return len(drive) - closed, closed


# ---------------------------------------------------------------- controls, flow, sea front

def orient_controls(edges: list[Edge]) -> None:
    """Signals and give-way lines without a direction are for the traffic that comes to the nearest junction."""
    degree = Counter()
    for e in edges:
        if e.cls in MOTOR:
            degree.update((e.a, e.b))
    for e in edges:
        if not e.controls:
            continue
        total, out = e.length, []
        for at, kind, way in e.controls:
            if kind in (CONTROL["signal"], CONTROL["giveWay"], CONTROL["stop"]):
                if e.props["flags"] & ROAD_FLAG["oneway"]:
                    if way == -1 and at < 0.05:
                        continue  # traffic leaves the junction here
                    way = 1
                elif way == 0:
                    to_b = total - at if degree[e.b] > 2 else 1e9
                    to_a = at if degree[e.a] > 2 else 1e9
                    way = 0 if min(to_a, to_b) > 45 else 1 if to_b < to_a else -1
            out.append((at, kind, way))
        e.controls = sorted(set(out))


def signal_groups(points: np.ndarray) -> np.ndarray:
    """One group for each real junction: signals within a circle of about 80 m, never a chain along a road."""
    if len(points) < 2:
        return np.ones(len(points), int)
    return fcluster(linkage(points, "complete"), 78.0, "distance")


def traffic(edges: list[Edge]) -> None:
    """Daily flow in hundreds. Each road takes the usual flow of its class, moved up or down by the weighted mean of the count points around it."""
    file = SOURCE / "dft" / AREA.counts[1]
    counts = json.loads(file.read_text("utf-8"))["data"]
    xy = np.array([[c["easting"] - 463000, 100000 - c["northing"]] for c in counts], float)
    volume = np.array([c["all_motor_vehicles"] for c in counts], float)
    main = [e for e in edges if e.cls in USUAL_FLOW]
    tree = STRtree([LineString(e.xy) for e in main])
    # The class of the road at each count point gives the local ratio of real to usual traffic.
    klass = []
    for p, c in zip(xy, counts):
        want = {"T": ("motorway", "trunk"), "P": ("primary",)}.get(c["road_category"][0], ("secondary", "tertiary", "residential"))
        if c["road_name"].startswith(("M", "A3(M)")):
            want = ("motorway",)
        near = [main[int(k)] for k in tree.query(Point(p), predicate="dwithin", distance=120)]
        near = [e for e in near if e.cls in want] or near
        klass.append(min(near, key=lambda e: LineString(e.xy).distance(Point(p))).cls if near else want[0])
    ratio = volume / np.array([USUAL_FLOW[k] for k in klass])
    big = np.array([k in ("motorway", "trunk", "primary") for k in klass])
    for e in main:
        middle = np.array(LineString(e.xy).interpolate(0.5, normalized=True).coords[0])
        d = np.hypot(*(xy - middle).T)
        same = np.array([k == e.cls for k in klass])
        group = same if same.any() else ~big if e.cls in ("residential", "livingStreet", "service", "secondary", "tertiary") else big
        weight = group / (d + 150.0) ** 2
        flow = USUAL_FLOW[e.cls] * float((weight * np.clip(ratio, 0.15, 4)).sum() / weight.sum())
        if e.cls in ("residential", "livingStreet", "service"):
            flow = USUAL_FLOW[e.cls]
        if e.props["flags"] & ROAD_FLAG["oneway"] and e.cls != "residential" and not e.props["flags"] & ROAD_FLAG["roundabout"]:
            flow *= 0.5  # one carriageway of two
        e.props["flow"] = max(1, round(flow / 100)) if not e.props["flags"] & ROAD_FLAG["noMotor"] else 0
    order = np.argsort(-volume)[:3]
    print("highest counts:", [(counts[k]["road_name"], int(volume[k])) for k in order])


def mark_seafront(edges: list[Edge]) -> None:
    """The lamps and railings of the sea front follow this flag. Only Southsea has them."""
    if AREA.rural:
        return
    zone = Polygon([(-300, 1150), (900, 1150), (2400, 1250), (4300, 700), (5600, 700), (5600, 2300), (-300, 2300)])
    for e in edges:
        middle = Point(e.xy.mean(0))
        if e.name.startswith(SEAFRONT) and (zone.contains(middle) or e.name in ("Long Curtain Road", "Pier Road", "Millennium Promenade")):
            e.props["flags"] |= ROAD_FLAG["seafront"]


# ---------------------------------------------------------------- file

def build(names, margin: float = 700.0) -> dict[str, np.ndarray]:
    ways = []
    for w, cls, ids, xy in load_ways(margin):
        props, turn, given = properties(cls, w.get("tags", {}))
        if turn:
            ids, xy = ids[::-1], xy[::-1]
        ways.append((w, cls, ids, xy, props, given))
    ways = absorb_pavements(ways)
    clear_medians(ways)
    edges = trim_stubs(split_ways(ways))
    for _ in range(3):
        edges = join_edges(edges)
    drivable, closed = close_islands(edges)
    orient_controls(edges)
    traffic(edges)
    mark_seafront(edges)
    print(f"edges: {len(edges)}, drivable {drivable}, closed islands {closed}")
    return encode(edges, names)


def encode(edges: list[Edge], names) -> dict[str, np.ndarray]:
    place = {}
    for e in edges:
        place.setdefault(e.a, e.xy[0])
        place.setdefault(e.b, e.xy[-1])
    keys = sorted(place, key=lambda n: fpb.morton(*place[n]))
    index = {n: k for k, n in enumerate(keys)}
    if len(keys) >= 65536 or len(edges) >= 65536:
        raise ValueError("too many road nodes or edges for 16 bits")
    nodes = np.round(np.array([place[n] for n in keys]) * 10).astype(np.int64)
    edges.sort(key=lambda e: (index[e.a], index[e.b]))
    counts, steps = [], []
    for e in edges:
        line = np.array(LineString(e.xy).simplify(TOLERANCE.get(e.cls, 0.2)).coords)
        q = np.round(line * 10).astype(np.int64)
        q[0], q[-1] = nodes[index[e.a]], nodes[index[e.b]]
        # Points in between that round to their neighbour have no use.
        keep = np.concatenate([[True], np.abs(np.diff(q[:-1], axis=0)).sum(1) > 3, [True]]) if len(q) > 2 else np.ones(len(q), bool)
        q = q[keep]
        counts.append(len(q) - 2)
        steps.append(np.diff(q[:-1], axis=0))
    steps = np.concatenate(steps) if steps else np.zeros((0, 2), np.int64)
    a, b = np.array([index[e.a] for e in edges]), np.array([index[e.b] for e in edges])
    col = lambda key: np.array([e.props.get(key, 0) for e in edges], np.int64)  # noqa: E731
    out = dict(n=np.array(counts, np.uint8))
    out |= fpb.split("dx", steps[:, 0]) | fpb.split("dz", steps[:, 1])
    out |= fpb.split("a", np.diff(a, prepend=0)) | fpb.split("b", b - a, 3)
    out |= fpb.split("nodeX", np.diff(nodes[:, 0], prepend=0), 3) | fpb.split("nodeZ", np.diff(nodes[:, 1], prepend=0), 3)
    out |= dict(cls=np.array([ROAD[e.cls] for e in edges], np.uint8), width=np.clip(col("width"), 0, 255).astype(np.uint8))
    out |= {k: np.clip(col(k), 0, 255).astype(np.uint8) for k in ("lanesF", "lanesB", "speed")}
    out |= dict(layer=np.clip(col("layer"), -5, 5).astype(np.int8))
    out |= fpb.split("flags", col("flags")) | fpb.split("flow", col("flow")) | fpb.split("name", [names.index(e.name) for e in edges])

    controls = [(k, at, kind, way) for k, e in enumerate(edges) for at, kind, way in e.controls]
    spots = np.array([LineString(edges[k].xy).interpolate(at).coords[0] for k, at, kind, _ in controls if kind == CONTROL["signal"]])
    groups = iter(signal_groups(spots))
    group = [int(next(groups)) if c[2] == CONTROL["signal"] else 0 for c in controls]
    out |= fpb.split("cEdge", np.diff([c[0] for c in controls], prepend=0)) | fpb.split("cAt", [round(c[1] * 10) for c in controls])
    out |= dict(cType=np.array([c[2] for c in controls], np.uint8), cDir=np.array([c[3] for c in controls], np.int8))
    return out | fpb.split("cGroup", group)
