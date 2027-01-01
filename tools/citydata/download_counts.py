"""Download the traffic counts of an area from the Department for Transport: Portsmouth is authority 82, Hampshire is 65.

Licence: Open Government Licence v3.0. The response is cached in data/raw/dft. Delete it by hand to refresh it.

Usage:
    .venv/Scripts/python tools/citydata/download_counts.py
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request

from areas import AREA
from common import ORIGIN_E, ORIGIN_N, SOURCE

YEAR = 2025
TARGET = SOURCE / "dft" / AREA.counts[1]
ENDPOINT = "https://roadtraffic.dft.gov.uk/api/average-annual-daily-flow?"


def page(number: int) -> bytes:
    query = urllib.parse.urlencode({"filter[local_authority_id]": AREA.counts[0], "filter[year]": YEAR, "page[size]": 250, "page[number]": number})
    request = urllib.request.Request(ENDPOINT + query, headers={"User-Agent": "citydata-build/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read()


def main() -> None:
    if TARGET.exists():
        print("skip  traffic counts")
        return
    payload = page(1)
    if AREA.zone:
        # A county has many pages. Only the points near the area matter.
        first = json.loads(payload)
        rows = first["data"] + [row for k in range(2, first["last_page"] + 1) for row in json.loads(page(k))["data"]]
        x0, z0, x1, z1 = AREA.frame
        rows = [r for r in rows if x0 < r["easting"] - ORIGIN_E < x1 and z0 < ORIGIN_N - r["northing"] < z1]
        payload = json.dumps(dict(data=rows)).encode("utf-8")
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_bytes(payload)
    print(f"ok    traffic counts, {len(payload)} bytes")


if __name__ == "__main__":
    main()
