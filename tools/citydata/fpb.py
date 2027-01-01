"""Writer and helpers for the .fpb container. The format is described in docs/data-format.md."""

from __future__ import annotations

import gzip
import json
import os
import struct
import time
from pathlib import Path

import numpy as np

CODES = {"int8": "i8", "uint8": "u8", "int16": "i16", "uint16": "u16", "int32": "i32", "uint32": "u32", "float32": "f32"}


def write(path: Path, kind: str, meta: dict, sections: dict[str, np.ndarray]) -> int:
    """Write one container into the build folder and return its size in bytes. Identical input gives identical output."""
    header: dict = {"kind": kind, "meta": meta, "sections": {}}
    body = bytearray()
    for name, array in sections.items():
        array = np.ascontiguousarray(array)
        body += b"\0" * (-len(body) % 4)
        header["sections"][name] = [CODES[array.dtype.name], len(body), int(array.size)]
        body += array.astype(array.dtype.newbyteorder("<")).tobytes()
    text = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    raw = b"FPB1" + struct.pack("<I", len(text)) + text
    raw += b"\0" * (-len(raw) % 4)
    packed = gzip.compress(raw + bytes(body), compresslevel=9, mtime=0)
    path.write_bytes(packed)
    return len(packed)


def replace_file(path: Path, data: bytes, partial: Path | None = None, patience: float = 12.0) -> None:
    """Swap the file in one step, so a running game never reads half a file.

    Windows refuses the swap while another program reads the old file. Such a read is short, so try again for a while.
    """
    partial = partial or path.with_suffix(".tmp")
    partial.write_bytes(data)
    end = time.monotonic() + patience
    while True:
        try:
            os.replace(partial, path)
            return
        except PermissionError:
            if time.monotonic() > end:
                raise
            time.sleep(0.05)


def _split_long_steps(q: np.ndarray, limit: int = 32000) -> np.ndarray:
    """Insert points where a step does not fit in int16 decimetres (3.2 km)."""
    if len(q) < 2 or np.abs(np.diff(q, axis=0)).max() <= limit:
        return q
    out = [q[0]]
    for a, b in zip(q[:-1], q[1:]):
        parts = int(np.ceil(np.abs(b - a).max() / limit))
        out += [a + (b - a) * k // parts for k in range(1, parts + 1)]
    return np.array(out)


def grid_step(guess: int) -> int:
    """Size of one step in decimetres: fine on land, coarser between the tides, coarse under water."""
    return 3 if guess >= 20 else 5 if guess > -35 else 9


def pack_grid(name: str, height: np.ndarray, dry: float = 2.7) -> tuple[dict[str, np.ndarray], np.ndarray]:
    """Heights (rows = z, columns = x) as steps from the mean of the left and the upper neighbour.

    Land is exact to 0.1 m. Returns the columns and the heights that the game will read. A height that is above the
    highest tide stays above it.
    """
    nx, floor = height.shape[1], round(dry * 10)
    above, steps, read = [0] * nx, [], []
    for row in np.round(height * 10).astype(int).tolist():
        left, line, out = above[0], [], []
        for value, up in zip(row, above):
            guess = (left + up) >> 1
            step = grid_step(guess)
            q = (value - guess + step // 2) // step
            left = guess + q * step
            if left < floor <= value:
                q, left = q + 1, left + step
            line.append(q)
            out.append(left)
        steps.append(line)
        read.append(out)
        above = out
    return split(name, np.array(steps).ravel()), np.array(read) / 10


def read_plain(path: Path) -> tuple[dict, dict[str, np.ndarray]]:
    """Meta data and columns of a plain container."""
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[4:8])[0]
    head, start = json.loads(raw[8 : 8 + size]), (8 + size + 3) & ~3
    types = {code: name for name, code in CODES.items()}
    return head["meta"], {k: np.frombuffer(raw, np.dtype(types[t]).newbyteorder("<"), n, start + at) for k, (t, at, n) in head["sections"].items()}


def unpack_grid(columns: dict[str, np.ndarray], name: str, nx: int, nz: int) -> np.ndarray:
    """The heights that pack_grid stored, in metres."""
    steps = (columns[name + "l"].astype(int) | columns[name + "h"].astype(np.int8).astype(int) << 8).reshape(nz, nx).tolist()
    above, read = [0] * nx, []
    for row in steps:
        left, out = above[0], []
        for q, up in zip(row, above):
            guess = (left + up) >> 1
            left = guess + q * grid_step(guess)
            out.append(left)
        read.append(out)
        above = out
    return np.array(read) / 10


def split(name: str, values, size: int = 2) -> dict[str, np.ndarray]:
    """Integers as byte columns: low, high and, for size 3, a top byte ("l", "h", "t"). Two's complement.

    The high bytes are nearly all equal, so gzip packs them to almost nothing.
    """
    v = np.asarray(values, np.int64)
    limit = 1 << (8 * size - 1)
    if len(v) and (v.min() < -limit or v.max() >= limit):
        raise ValueError(f"{name}: a value does not fit in {size} bytes")
    return {name + "lht"[k]: ((v >> (8 * k)) & 0xFF).astype(np.uint8) for k in range(size)}


def pack_lines(lines: list[np.ndarray], prefix: str = "", predict: bool = False) -> dict[str, np.ndarray]:
    """Lines in decimetres. The first point is a step from the first point of the line before.

    With predict, each step from the third on is stored as its sum with the step two places before: walls come in
    parallel pairs, so the sum is near 0 for rectangles.
    """
    counts, first, dx, dz = [], [], [], []
    for line in lines:
        q = _split_long_steps(np.round(np.asarray(line, np.float64) * 10).astype(np.int64))
        counts.append(len(q))
        first.append(q[0])
        d = np.diff(q, axis=0)
        if predict and len(d) > 2:
            d = np.concatenate([d[:2], d[2:] + d[:-2]])
        dx.append(d[:, 0])
        dz.append(d[:, 1])
    start = np.array(first, np.int64).reshape(-1, 2)
    small = not counts or max(counts) < 256
    out = {f"{prefix}n": np.array(counts, np.uint8 if small else np.uint16)}
    out |= split(f"{prefix}x", np.diff(start[:, 0], prepend=0), 3) | split(f"{prefix}z", np.diff(start[:, 1], prepend=0), 3)
    join = lambda parts: np.concatenate(parts) if parts else np.zeros(0, np.int64)  # noqa: E731
    return out | split(f"{prefix}dx", join(dx)) | split(f"{prefix}dz", join(dz))


def pack_rings(rings: list[np.ndarray], prefix: str = "") -> dict[str, np.ndarray]:
    return pack_lines(rings, prefix, predict=True)


def morton(x: float, z: float) -> int:
    """Neighbours in space become neighbours in the file, which keeps the steps between them small."""
    a, b, key = int((x + 20000) / 8), int((z + 20000) / 8), 0
    for k in range(13):
        key |= ((a >> k) & 1) << (2 * k) | ((b >> k) & 1) << (2 * k + 1)
    return key
