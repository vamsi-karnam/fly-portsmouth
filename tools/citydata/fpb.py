"""Writer and helpers for the .fpb container. The format is described in docs/data-format.md."""

from __future__ import annotations

import gzip
import json
import struct
from pathlib import Path

import numpy as np

CODES = {"int8": "i8", "uint8": "u8", "int16": "i16", "uint16": "u16", "int32": "i32", "uint32": "u32", "float32": "f32"}


def write(path: Path, kind: str, meta: dict, sections: dict[str, np.ndarray]) -> int:
    """Write one container and return its size in bytes. The output is identical for identical input."""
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


def encode_lines(lines: list[np.ndarray], prefix: str = "") -> dict[str, np.ndarray]:
    """Encode lines or rings, each an (n, 2) array of metres (x, z), as a first point plus int16 deltas."""
    counts, x0, z0, dx, dz = [], [], [], [], []
    for line in lines:
        q = np.round(np.asarray(line, dtype=np.float64) * 10).astype(np.int64)
        q = _split_long_steps(q)
        counts.append(len(q))
        x0.append(q[0, 0])
        z0.append(q[0, 1])
        d = np.diff(q, axis=0)
        dx.append(d[:, 0])
        dz.append(d[:, 1])
    join = lambda parts: np.concatenate(parts).astype(np.int16) if parts else np.zeros(0, np.int16)  # noqa: E731
    if counts and max(counts) > 65535:
        raise ValueError("a line has too many points")
    small = not counts or max(counts) < 256
    return {
        f"{prefix}n": np.array(counts, np.uint8 if small else np.uint16),
        f"{prefix}x0": np.array(x0, np.int32),
        f"{prefix}z0": np.array(z0, np.int32),
        f"{prefix}dx": join(dx),
        f"{prefix}dz": join(dz),
    }


def _split_long_steps(q: np.ndarray, limit: int = 32000) -> np.ndarray:
    """Insert points where a step does not fit in int16 decimetres (3.2 km)."""
    if len(q) < 2 or np.abs(np.diff(q, axis=0)).max() <= limit:
        return q
    out = [q[0]]
    for a, b in zip(q[:-1], q[1:]):
        parts = int(np.ceil(np.abs(b - a).max() / limit))
        out += [a + (b - a) * k // parts for k in range(1, parts + 1)]
    return np.array(out)


def delta_grid(height: np.ndarray) -> np.ndarray:
    """Heights in metres (rows = z, columns = x) to int16 decimetre deltas along each row."""
    q = np.round(height * 10).astype(np.int32)
    out = np.empty_like(q)
    out[:, 1:] = np.diff(q, axis=1)
    out[0, 0] = q[0, 0]
    out[1:, 0] = np.diff(q[:, 0])
    if np.abs(out).max() > 32767:
        raise ValueError("a height step is too large")
    return out.astype(np.int16)
