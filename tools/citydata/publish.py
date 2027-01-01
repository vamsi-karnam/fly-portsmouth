"""Pack a finished build for the game, copy it to /city (or to the folder of its area there) and check it there.

The build writes to data/cache/city-build. squeeze.ts packs its files into data/cache/city-packed and compares each of
them with its source, so nothing is lost. A build that stops halfway leaves the running game alone. The temporary file
of each swap stays in the folder of the packed files, so /city never holds anything but the city.

Needs Node 22.18 or later.

Usage:
    .venv/Scripts/python tools/citydata/publish.py [build folder]
"""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

import fpb
from areas import AREA
from common import BUILD, ROOT

TARGET = ROOT / "city" / AREA.folder
# The files of all areas together may not grow beyond this. A player who flies everywhere loads them all.
MOST = 1_800_000
PACKED = BUILD.parent / "city-packed"


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else ""


def pack(build: Path, packed: Path = PACKED) -> Path:
    subprocess.run(["node", str(ROOT / "tools/citydata/squeeze.ts"), str(build), str(packed)], check=True)
    shutil.copyfile(build / "manifest.json", packed / "manifest.json")
    return packed


def publish(build: Path = BUILD, target: Path = TARGET) -> None:
    build = pack(build)
    # The manifest goes last: it lists regions that must exist by then.
    regions = json.loads((build / "manifest.json").read_text("utf-8"))["regions"]
    names = ["terrain.fpb", "roads.fpb", "ground.fpb", "places.fpb", *(f"region_{r['i']}_{r['j']}.fpb" for r in regions), "manifest.json"]
    files = [build / name for name in names]
    others = sum(f.stat().st_size for f in (ROOT / "city").rglob("*.fpb") if f.parent != target)
    total = others + sum(f.stat().st_size for f in files)
    print(f"all areas together: {total} bytes, the limit is {MOST}")
    if total > MOST:
        raise SystemExit("NOT PUBLISHED. The map data would be larger than the limit.")
    target.mkdir(exist_ok=True)
    changed, refused = 0, []
    for file in files:
        if digest(file) == digest(target / file.name):
            continue
        try:
            fpb.replace_file(target / file.name, file.read_bytes(), build / f"{file.name}.swap")
            changed += 1
        except PermissionError:
            refused.append(file.name)
    different = [f.name for f in files if digest(f) != digest(target / f.name)]
    strange = sorted({f.name for f in target.glob("*.fpb")} - {f.name for f in files})
    print(f"published to {target}: {changed} of {len(files)} files changed, {len(files) - len(different)} files have the hash of the build")
    if strange:
        print("files in /city that this build did not make, delete them by hand:", ", ".join(strange))
    if different or strange:
        raise SystemExit(f"NOT COMPLETE. Refused by another program: {refused}. Different from the build: {different}. Run publish.py again.")


if __name__ == "__main__":
    publish(Path(sys.argv[1]) if len(sys.argv) > 1 else BUILD)
