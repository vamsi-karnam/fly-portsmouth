"""Download the traffic counts of Portsmouth (local authority 82) from the Department for Transport.

Licence: Open Government Licence v3.0. The response is cached in data/raw/dft. Delete it by hand to refresh it.

Usage:
    .venv/Scripts/python tools/citydata/download_counts.py
"""

from __future__ import annotations

import urllib.parse
import urllib.request

from common import RAW

YEAR = 2025
TARGET = RAW / "dft" / f"aadf_portsmouth_{YEAR}.json"
ENDPOINT = "https://roadtraffic.dft.gov.uk/api/average-annual-daily-flow?"


def main() -> None:
    if TARGET.exists():
        print("skip  traffic counts")
        return
    query = urllib.parse.urlencode({"filter[local_authority_id]": 82, "filter[year]": YEAR, "page[size]": 250})
    request = urllib.request.Request(ENDPOINT + query, headers={"User-Agent": "citydata-build/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=90) as response:
        payload = response.read()
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_bytes(payload)
    print(f"ok    traffic counts, {len(payload)} bytes")


if __name__ == "__main__":
    main()
