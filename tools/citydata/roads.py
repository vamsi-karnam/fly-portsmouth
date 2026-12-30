"""Road network: splits OpenStreetMap ways into edges between junction nodes and adds traffic controls."""

from __future__ import annotations

from collections import Counter, defaultdict

import numpy as np
from shapely.geometry import Point

import fpb
from codes import CONTROL, ROAD, ROAD_FLAG
from common import boundary, osm, project

CLASS = {
    "motorway": "motorway", "trunk": "trunk", "primary": "primary", "secondary": "secondary", "tertiary": "tertiary",
    "unclassified": "residential", "residential": "residential", "service": "service", "living_street": "livingStreet",
    "pedestrian": "pedestrian", "footway": "footway", "cycleway": "cycleway", "path": "path", "bridleway": "path",
    "steps": "steps", "track": "track", "busway": "service",
}
DEFAULT_WIDTH = dict(
    motorway=11.0, trunk=8.5, primary=8.0, secondary=7.5, tertiary=7.0, residential=5.8, service=3.6,
    livingStreet=5.0, pedestrian=6.0, footway=2.0, cycleway=2.4, path=1.6, steps=2.0, track=2.8,
)
DEFAULT_SPEED = dict(motorway=70, trunk=50, primary=30, secondary=30, tertiary=30, residential=20, service=10, livingStreet=10)
MOTOR = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "service", "livingStreet"}


def number(text: str | None) -> float | None:
    try:
        return float(str(text).split()[0].replace("m", ""))
    except (ValueError, IndexError, AttributeError):
        return None


def build(names, margin: float = 700.0) -> dict[str, np.ndarray]:
    zone = boundary().buffer(margin)
    ways, uses, ends = [], Counter(), set()
    for w in osm("highways"):
        tag = w["tags"]["highway"]
        base = tag.removesuffix("_link")
        if base not in CLASS or w["tags"].get("area") == "yes" or tag == "proposed":
            continue
        xy = project([p["lon"] for p in w["geometry"]], [p["lat"] for p in w["geometry"]])
        keep = [zone.contains(Point(p)) for p in xy]
        if not any(keep):
            continue
        first, last = keep.index(True), len(keep) - 1 - keep[::-1].index(True)
        ids = w["nodes"][first : last + 1]
        if len(ids) < 2:
            continue
        ways.append((w, CLASS[base], ids, xy[first : last + 1], tag.endswith("_link")))
        uses.update(ids)
        ends.update((ids[0], ids[-1]))
        if ids[0] == ids[-1] and len(ids) > 3:
            ends.add(ids[len(ids) // 2])

    controls_at = {}
    for n in osm("highway_nodes"):
        tags = n.get("tags", {})
        kind, h, crossing = None, tags.get("highway"), tags.get("crossing", "")
        if h == "traffic_signals":
            kind = "signal"
        elif h == "crossing" and "traffic_signals" in (crossing, tags.get("crossing:signals") == "yes" and "traffic_signals"):
            kind = "crossingSignal"
        elif h == "crossing" and (crossing in ("zebra", "marked", "uncontrolled") or tags.get("crossing_ref") == "zebra"):
            kind = "zebra"
        elif h == "give_way":
            kind = "giveWay"
        elif h == "stop":
            kind = "stop"
        if kind:
            controls_at[n["id"]] = (kind, {"forward": 1, "backward": -1}.get(tags.get("direction", ""), 0))

    node_index: dict[int, int] = {}
    node_xy: list[np.ndarray] = []
    col = defaultdict(list)
    lines, controls = [], []

    def node(osm_id: int, xy: np.ndarray) -> int:
        if osm_id not in node_index:
            node_index[osm_id] = len(node_xy)
            node_xy.append(xy)
        return node_index[osm_id]

    for w, cls, ids, xy, link in ways:
        t = w["tags"]
        oneway = t.get("oneway") in ("yes", "1", "true") or t.get("junction") in ("roundabout", "circular") or cls == "motorway"
        if t.get("oneway") == "-1":
            ids, xy, oneway = ids[::-1], xy[::-1], True
        total = number(t.get("lanes")) or (1 if oneway else 2)
        forward = int(number(t.get("lanes:forward")) or (total if oneway else max(1, total // 2)))
        backward = 0 if oneway else int(number(t.get("lanes:backward")) or max(1, total - forward))
        width = number(t.get("width")) or DEFAULT_WIDTH[cls]
        if not t.get("width") and cls in MOTOR and cls != "service":
            width = max(width if not oneway else 3.6, (forward + backward) * (3.3 if cls in ("motorway", "trunk", "primary") else 2.9))
            if link:
                width = max(4.0, forward * 3.5)
        flags = 0
        flags |= ROAD_FLAG["oneway"] * oneway
        flags |= ROAD_FLAG["bridge"] * (t.get("bridge", "no") != "no")
        flags |= ROAD_FLAG["tunnel"] * (t.get("tunnel", "no") != "no" or t.get("covered") == "yes")
        flags |= ROAD_FLAG["roundabout"] * (t.get("junction") in ("roundabout", "circular"))
        flags |= ROAD_FLAG["lit"] * (t.get("lit", "yes" if cls in MOTOR and cls != "service" else "no") != "no")
        side = t.get("sidewalk", t.get("sidewalk:both", ""))
        default = cls in ("residential", "tertiary", "secondary", "primary") and side == ""
        flags |= ROAD_FLAG["pavementLeft"] * (side in ("both", "left", "yes") or default)
        flags |= ROAD_FLAG["pavementRight"] * (side in ("both", "right", "yes") or default)
        flags |= ROAD_FLAG["cycleLane"] * any(k.startswith("cycleway") and v in ("lane", "track") for k, v in t.items())
        flags |= ROAD_FLAG["busOnly"] * (t["highway"] == "busway" or t.get("access") == "no" and "bus" in t)
        motor = cls in MOTOR and t.get("motor_vehicle") not in ("no", "private") and t.get("access") not in ("no", "private")
        flags |= ROAD_FLAG["noMotor"] * (not motor)
        speed = int(number(t.get("maxspeed")) or DEFAULT_SPEED.get(cls, 0))

        cuts = [0] + [k for k in range(1, len(ids) - 1) if uses[ids[k]] > 1 or ids[k] in ends] + [len(ids) - 1]
        for s, e in zip(cuts[:-1], cuts[1:]):
            part = xy[s : e + 1]
            along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(part, axis=0).T))])
            edge = len(lines)
            for k in range(s, e + 1):
                hit = controls_at.get(ids[k])
                # A control on a shared junction node belongs to every edge that meets there.
                if hit and (k < e or e == len(ids) - 1 or uses[ids[k]] > 1):
                    controls.append((edge, along[k - s], CONTROL[hit[0]], hit[1], part[k - s]))
            lines.append(simplify(part))
            for key, value in dict(
                cls=ROAD[cls], width=round(width * 10), lanesF=forward, lanesB=backward, speed=speed, flags=flags,
                layer=int(number(t.get("layer")) or (1 if flags & 2 else 0)), name=names.index(t.get("name", "")),
                a=node(ids[s], part[0]), b=node(ids[e], part[-1]), flow=0,
            ).items():
                col[key].append(value)

    groups = cluster([c[4] for c in controls if c[2] == CONTROL["signal"]], 45.0)
    signal_group = iter(groups)
    c_group = [next(signal_group) + 1 if c[2] == CONTROL["signal"] else 0 for c in controls]
    types = dict(cls=np.uint8, width=np.uint8, lanesF=np.uint8, lanesB=np.uint8, speed=np.uint8, flags=np.uint16,
                 layer=np.int8, name=np.uint16, a=np.uint16, b=np.uint16, flow=np.uint16)
    out = fpb.encode_lines(lines)
    out |= {k: np.array(np.clip(v, np.iinfo(types[k]).min, np.iinfo(types[k]).max), types[k]) for k, v in col.items()}
    nodes = np.round(np.array(node_xy) * 10).astype(np.int32)
    assert len(nodes) < 65536
    out |= dict(
        nodeX=nodes[:, 0], nodeZ=nodes[:, 1],
        cEdge=np.array([c[0] for c in controls], np.uint16), cAt=np.array([round(c[1] * 10) for c in controls], np.uint16),
        cType=np.array([c[2] for c in controls], np.uint8), cDir=np.array([c[3] for c in controls], np.int8),
        cGroup=np.array(c_group, np.uint16),
    )
    return out


def simplify(xy: np.ndarray, tolerance: float = 0.15) -> np.ndarray:
    from shapely.geometry import LineString

    return np.array(LineString(xy).simplify(tolerance).coords) if len(xy) > 2 else xy


def cluster(points: list[np.ndarray], reach: float) -> list[int]:
    """Groups points that are closer than the reach, through chains."""
    if not points:
        return []
    from scipy.sparse.csgraph import connected_components
    from scipy.spatial import cKDTree

    tree = cKDTree(np.array(points))
    graph = tree.sparse_distance_matrix(tree, reach)
    return connected_components(graph, directed=False)[1].tolist()
