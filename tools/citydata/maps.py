"""Draw check maps of the built city files to test-output/citydata, to look at them by eye.

Usage:
    .venv/Scripts/python tools/citydata/maps.py height,type,roof,wall,colour,flags,ground,network [x0,z0,x1,z1] [pixels per metre]

This is also an independent reader of the file format: it does not share code with the writer.
"""

from __future__ import annotations

import gzip
import json
import struct
import sys

import cv2
import numpy as np

from codes import BUILDING, ROOF
from areas import AREA
from common import BUILD, ROOT

TARGET = ROOT / "test-output" / "citydata" / AREA.folder
TYPES = {"i8": "<i1", "u8": "<u1", "i16": "<i2", "u16": "<u2", "i32": "<i4", "u32": "<u4", "f32": "<f4"}
WALLS = [0x9C5A45, 0xB27A5C, 0xC9A877, 0x7D4A3C, 0xE9E3D5, 0xF3F1EA, 0xD9CBB4, 0xB9B6AE, 0x8F979C, 0x9FB4C4, 0xCFD6D8, 0x6D6F70, 0xC8D9D3, 0xE8D3C3, 0x5F7A8C, 0xA38C6D]
ROOFS = [0x4D5157, 0x64666A, 0x8A5344, 0x73564A, 0x9A6B52, 0x8D8F8E, 0xB4B6B3, 0x6F7D80, 0x7FA394, 0xA7A08F]
GROUNDS = [0x3A6E8C, 0x9A968C, 0x86A860, 0x6FA050, 0x9DB07A, 0xC9B48C, 0xE0D0A0, 0x8C8068, 0x4F8FB0, 0x707070, 0xB8B4AC, 0xA0988C, 0x4F7F45,
           0x7FA070, 0xA8A060, 0x7A7068, 0xD09060, 0x3F7896, 0x909A70, 0xD8CDB8, 0x8A6F52, 0xC0B8A8, 0xB9B36A]


def bgr(value: int) -> tuple[int, int, int]:
    return value & 255, value >> 8 & 255, value >> 16 & 255


def read(name: str) -> tuple[dict, dict[str, np.ndarray]]:
    raw = gzip.decompress((BUILD / f"{name}.fpb").read_bytes())
    assert raw[:4] == b"FPB1"
    size = struct.unpack("<I", raw[4:8])[0]
    head = json.loads(raw[8 : 8 + size])
    start = (8 + size + 3) & ~3
    return head["meta"], {k: np.frombuffer(raw, TYPES[t], n, start + o) for k, (t, o, n) in head["sections"].items()}


def joined(c: dict, name: str, steps: bool = False) -> np.ndarray:
    v = c[name + "l"].astype(np.int64) | c[name + "h"].astype(np.int64) << 8
    bits = 16
    if name + "t" in c:
        v, bits = v | c[name + "t"].astype(np.int64) << 16, 24
    v = np.where(v >= 1 << (bits - 1), v - (1 << bits), v)
    return np.cumsum(v) if steps else v


def lines(c: dict, p: str = "", rings: bool = False) -> list[np.ndarray]:
    out, d = [], 0
    if p + "xl" in c:
        x, z, dx, dz = joined(c, p + "x", True), joined(c, p + "z", True), joined(c, p + "dx"), joined(c, p + "dz")
    else:
        x, z, dx, dz = (c[p + k].astype(np.int64) for k in ("x0", "z0", "dx", "dz"))
    for i, n in enumerate(c[p + "n"].astype(int)):
        step = np.stack([dx[d : d + n - 1], dz[d : d + n - 1]], 1).copy()
        if rings:
            for k in range(2, n - 1):
                step[k] -= step[k - 2]
        out.append(np.concatenate([[[x[i], z[i]]], [x[i], z[i]] + np.cumsum(step, axis=0)]) / 10)
        d += n - 1
    return out


def buildings() -> dict[str, list]:
    """All buildings with rows expanded to houses."""
    out = {k: [] for k in ("ring", "base", "eaves", "rise", "roof", "type", "wall", "roofColour", "flags", "wing")}
    for item in json.loads((BUILD / "manifest.json").read_text("utf-8"))["regions"]:
        _, c = read(f"region_{item['i']}_{item['j']}")
        rings = lines(c, "", True)
        out["ring"] += rings
        out["base"] += list(joined(c, "base", True) / 10)
        out["eaves"] += list(joined(c, "eaves") / 10)
        out["rise"] += list(c["rise"] / 10)
        for k in ("roof", "type", "wall", "roofColour", "flags"):
            out[k] += list(c[k])
        out["wing"] += [False] * len(rings)
        if "rN" not in c:
            continue
        x, z, u, v, b = joined(c, "rX", True), joined(c, "rZ", True), joined(c, "rU"), joined(c, "rV"), joined(c, "rB", True)
        h = 0
        for r, n in enumerate(c["rN"].astype(int)):
            o, a = np.array([x[r], z[r]]) / 10, np.array([u[r], v[r]]) / 10
            inward = np.array([a[1], -a[0]]) / max(np.hypot(*a), 1e-6)
            slope = c["rS"][r] / 10
            for q in range(n):
                p0, p1, depth = o + a * q / n, o + a * (q + 1) / n, c["rD"][r] / 10
                parts = [(np.array([p0, p1, p1 + inward * depth, p0 + inward * depth]), c["rE"][r] / 10, c["rR"][r] / 10, c["rF"][r], False)]
                side = c["hs"][h] & 3
                if side:
                    w0, w1 = (q + 0.44 if side == 2 else q) / n, (q + 0.56 if side == 1 else q + 1) / n
                    s0, s1, reach = o + a * w0 + inward * depth, o + a * w1 + inward * depth, c["rG"][r] / 10
                    parts.append((np.array([s0, s1, s1 + inward * reach, s0 + inward * reach]), c["rH"][r] / 10 - 0.5, 1.0, ROOF["lean"], True))
                for ring, eaves, rise, roof, wing in parts:
                    for k, value in dict(ring=ring, base=b[r] / 10 + min(slope * q / n, slope * (q + 1) / n), eaves=eaves, rise=rise, roof=roof, type=c["rT"][r], wall=c["hw"][h],
                                         roofColour=c["hc"][h], flags=c["rL"][r], wing=wing).items():
                        out[k].append(value)
                h += 1
    return out


ROAD_LOOK = {0: (0, 0, 190, 5), 1: (0, 60, 220, 5), 2: (0, 110, 255, 4), 3: (0, 170, 255, 3), 4: (0, 215, 255, 3), 5: (70, 70, 70, 2), 6: (150, 150, 150, 1),
             7: (120, 60, 160, 2), 8: (200, 80, 200, 2), 9: (120, 170, 60, 1), 10: (190, 140, 0, 1), 11: (90, 140, 60, 1), 12: (0, 0, 0, 1), 13: (90, 140, 60, 1), 14: (20, 20, 20, 3)}
COAST_LOOK = [(90, 160, 230), (40, 40, 200), (150, 0, 150), (0, 0, 0)]


def network(image: np.ndarray, place, s: float) -> None:
    """Roads, one-way arrows, controls, coast kinds, places and trees."""
    _, c = read("roads")
    nx, nz = joined(c, "nodeX", True) / 10, joined(c, "nodeZ", True) / 10
    a = joined(c, "a", True)
    b, flags = a + joined(c, "b"), joined(c, "flags")
    dx, dz, d = joined(c, "dx") / 10, joined(c, "dz") / 10, 0
    paths = []
    for e, n in enumerate(c["n"].astype(int)):
        start = np.array([nx[a[e]], nz[a[e]]])
        inner = start + np.cumsum(np.stack([dx[d : d + n], dz[d : d + n]], 1), axis=0)
        d += n
        paths.append(np.concatenate([[start], inner, [[nx[b[e]], nz[b[e]]]]]))
    for e in np.argsort(-c["cls"].astype(int), kind="stable"):
        *colour, width = ROAD_LOOK[c["cls"][e]]
        if flags[e] & 512 and c["cls"][e] < 8:
            colour = [210, 190, 190]
        if flags[e] & 1024:
            colour = [230, 60, 0]
        cv2.polylines(image, [place(paths[e])], False, colour, max(1, round(width * min(s, 1.5))), cv2.LINE_AA, 4)
        if flags[e] & 1 and s > 0.8 and len(paths[e]) > 1:
            m = len(paths[e]) // 2
            p, q = paths[e][m - 1], paths[e][m]
            middle, step = (p + q) / 2, (q - p) / max(np.hypot(*(q - p)), 1e-6) * 5
            cv2.arrowedLine(image, tuple(int(v) >> 4 for v in place(middle - step)), tuple(int(v) >> 4 for v in place(middle + step)), (255, 255, 255), 1, cv2.LINE_AA, 0, 0.5)
    _, g = read("ground")
    for line, kind in zip(lines(g, "c"), g["ckind"]):
        cv2.polylines(image, [place(line)], False, COAST_LOOK[kind], 2, cv2.LINE_AA, 4)
    dot = lambda x, z, colour, r: cv2.circle(image, tuple(int(v) for v in place(np.array([x, z]))), int(r * 16), colour, -1, cv2.LINE_AA, 4)  # noqa: E731
    for item in json.loads((BUILD / "manifest.json").read_text("utf-8"))["regions"]:
        _, r = read(f"region_{item['i']}_{item['j']}")
        for x, z, h in zip(joined(r, "tx", True) / 2, joined(r, "tz", True) / 2, r["th"] / 5):
            dot(x, z, (40, 130, 30), max(1, h * 0.28 * s))
    _, p = read("places")
    for x, z, t in zip(joined(p, "x", True) / 10, joined(p, "z", True) / 10, p["type"]):
        dot(x, z, (0, 0, 255) if t < 3 else (255, 0, 0) if t < 10 else (0, 140, 255) if t < 20 else (200, 0, 200), 2.5)


def palette(count: int) -> list[tuple[int, int, int]]:
    hue = np.array([[[int(k * 180 * 0.381966 * 2.7) % 180, 150 + 40 * (k % 3), 255 - 45 * (k % 2)]] for k in range(count)], np.uint8)
    return [tuple(int(v) for v in c[0]) for c in cv2.cvtColor(hue, cv2.COLOR_HSV2BGR)]


def legend(image: np.ndarray, names: list[str], colours: list) -> None:
    cv2.rectangle(image, (0, 0), (190, 18 * len(names) + 8), (255, 255, 255), -1)
    for k, (name, colour) in enumerate(zip(names, colours)):
        cv2.rectangle(image, (6, 6 + 18 * k), (20, 18 + 18 * k), colour, -1)
        cv2.putText(image, name, (26, 17 + 18 * k), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 1, cv2.LINE_AA)


def main() -> None:
    kinds = (sys.argv[1] if len(sys.argv) > 1 else "height,type,roof,wall,ground").split(",")
    x0, z0, x1, z1 = map(float, sys.argv[2].split(",")) if len(sys.argv) > 2 else (5300, -7000, 13200, 3300) if AREA.rural else (-5000, -7200, 6400, 2200)
    s = float(sys.argv[3]) if len(sys.argv) > 3 else 0.17
    size = (int((z1 - z0) * s), int((x1 - x0) * s), 3)
    TARGET.mkdir(parents=True, exist_ok=True)
    place = lambda p: np.round((p - [x0, z0]) * s * 16).astype(np.int32)  # noqa: E731
    b = buildings() if set(kinds) - {"ground", "network"} else None
    _, ground = read("ground")
    rings = lines(ground, "", False) if "xl" not in ground else lines(ground)
    base = np.full(size, bgr(GROUNDS[1]), np.uint8)
    for ring, kind, hole in zip(rings, ground["type"], ground["ring"]):
        if not hole:
            cv2.fillPoly(base, [place(ring)], bgr(GROUNDS[kind]), cv2.LINE_AA, 4)
    for kind in kinds:
        image = (base if kind in ("ground", "wall", "colour", "network") else base // 3 + 150).copy()
        order = range(len(b["ring"])) if b else []
        if kind == "height":
            top = np.clip(np.array(b["eaves"]) + np.array(b["rise"]) , 0, 30) / 30
            colours = cv2.applyColorMap((top * 255).astype(np.uint8).reshape(-1, 1), cv2.COLORMAP_TURBO)[:, 0]
            order = np.argsort(top)
        for k in order:
            if kind == "height":
                colour = tuple(int(v) for v in colours[k])
            elif kind == "type":
                colour = TYPE_COLOURS[b["type"][k]]
            elif kind == "roof":
                colour = ROOF_SHAPES[b["roof"][k]]
            elif kind == "wall":
                colour = bgr(WALLS[b["wall"][k]])
            elif kind == "colour":
                colour = bgr(ROOFS[b["roofColour"][k]])
            elif kind == "flags":
                f = b["flags"][k]
                colour = (0, 0, 255) if f & 1 else (0, 200, 255) if f & 2 else (255, 120, 0) if f & 8 else (90, 90, 90)
            else:
                continue
            cv2.fillPoly(image, [place(b["ring"][k])], colour, cv2.LINE_AA, 4)
            if s >= 1:
                cv2.polylines(image, [place(b["ring"][k])], True, (40, 40, 40), 1, cv2.LINE_AA, 4)
        if kind == "network":
            network(image, place, s)
        if kind == "type":
            legend(image, list(BUILDING), TYPE_COLOURS)
        if kind == "roof":
            legend(image, list(ROOF), ROOF_SHAPES)
        cv2.imwrite(str(TARGET / f"map-{kind}.png"), image)
        print(TARGET / f"map-{kind}.png")


TYPE_COLOURS, ROOF_SHAPES = palette(len(BUILDING)), palette(len(ROOF))

if __name__ == "__main__":
    main()
