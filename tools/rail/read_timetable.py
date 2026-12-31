"""Reads the trains from the published timetable, for tools/rail/timetable.py.

    python tools/rail/read_timetable.py ptt18-december-2026.pdf trains.json

The PDF is table 18, "Fareham and Havant to Portsmouth, 13 December 2026 until 15 May 2027", with all operators:
https://www.southwesternrailway.com/-/media/files/plan-my-journey/timetables/december-2026/ptt18-december-2026.pdf
Needs pypdf. Each train becomes {day, down, op, note, page, t: [[station, "a" or "d", "hhmm"], ...]}.
"""

import json
import re
import sys
from collections import Counter
from pathlib import Path

from pypdf import PdfReader

CODE = {"Fareham": "FRM", "Portchester": "PTC", "Cosham": "CSA", "Havant": "HAV", "Bedhampton": "BDH", "Hilsea": "HLS",
        "Fratton": "FTN", "Portsmouth & Southsea": "PMS", "Portsmouth Harbour": "PMH"}


def words(page):
    """Every piece of text with its place on the page."""
    out = []

    def visit(text, cm, tm, font, size):
        if text.strip():
            x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
            y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
            out.append((round(x, 1), round(y, 1), text.rstrip("\n")))

    page.extract_text(visitor_text=visit)
    return out


def trains_of(number, page):
    small = [(x, y, t) for x, y, t in words(page) if t.count("\n") <= 5 and y > 5]
    head = " ".join(t for x, y, t in small if y > 255)
    title = re.search(r"MONDAY TO FRIDAY|SATURDAY|SUNDAY", head)
    if not title:
        return
    day = {"MONDAY TO FRIDAY": "wk", "SATURDAY": "sa", "SUNDAY": "su"}[title[0]]
    down = "Fareham - Cosham - Havant - Portsmouth" in head
    rows = {round(y): CODE[t.strip()] for x, y, t in reversed(small) if t.strip() in CODE and x < 40}
    kinds = {round(y): t.strip() for x, y, t in small if t.strip() in "ads" and 78 < x < 82}
    for ox, top, op in small:
        if op.strip() not in ("SW", "SN", "GW"):
            continue
        # The times of one train stand below its operator, down to the next block of the table.
        left = ox - 1.8
        low = max([y for x, y, t in small if t == "Operator" and y < top - 5] or [0])
        calls, note = [], ""
        for x, y, t in small:
            t = t.strip()
            if not low < y < top - 3:
                continue
            if abs(x - left) < 4.2 and re.match(r"^\d{4}[a-z]?$", t):
                row = min(rows, key=lambda r: abs(r - y))
                if abs(row - y) >= 1.5:
                    sys.exit(f"page {number}: no station beside {t}")
                calls.append((y, rows[row], kinds.get(row, "?"), t))
            elif abs(x - left) < 7 and re.match(r"^[A-G]$", t):
                note += t
        calls.sort(key=lambda c: -c[0])
        yield {"day": day, "down": down, "op": op.strip(), "note": note, "page": number, "t": [c[1:] for c in calls]}


if __name__ == "__main__":
    pdf, out = map(Path, sys.argv[1:3])
    trains = [t for n, page in enumerate(PdfReader(pdf).pages) for t in trains_of(n, page)]
    out.write_text(json.dumps(trains, indent=0), encoding="utf8")
    print(len(trains), "trains", dict(Counter((t["day"], t["op"]) for t in trains)))
