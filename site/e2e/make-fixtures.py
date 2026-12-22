"""Cuts today's real New York data down to small, frozen files for the browser tests.

Run from site/ after building real data:  python3 e2e/make-fixtures.py
"""

import json
from pathlib import Path

DATA, OUT, KEEP = Path("public/data"), Path("e2e/fixtures"), 150


def read(name):
    return json.loads((DATA / name).read_text())


def write(name, content):
    (OUT / name).write_text(json.dumps(content, separators=(",", ":"), ensure_ascii=False))


index = read("index.json")
index["lead"] = "nyc"
index["series"] = [s for s in index["series"] if s["city"] == "nyc" or s["problem"] == "heat" or s["id"] in ("la-dumping", "chi-rats")]
for s in index["series"]:
    if s["id"] == "nyc-rats":
        s |= {"status": "paused", "reason": "Reports dropped suddenly", "asOf": "2026-12-19", "trend": None, "forecast": None, "yesterday": None}
write("index.json", index)
for s in index["series"]:
    if s["city"] == "nyc":
        write(f"{s['id']}.json", read(f"{s['id']}.json"))

places = read("nyc-heat-places.json")
lead = next(n for n in index["news"]["nyc"] if n["problem"] == "heat")
rows = range(len(places["block"]))
first = next(i for i in rows if (places["block"][i], places["key"][i]) == (lead["block"], lead["key"]))
news = {(n["block"], n["key"]) for n in index["news"]["nyc"] if n["problem"] == "heat"}
others = [i for i in rows if i != first and (places["block"][i], places["key"][i]) in news]
keep = [first, *others] + [i for i in rows if i != first and i not in others][:: len(rows) // KEEP][: KEEP - 1 - len(others)]
write("nyc-heat-places.json", {k: [v[i] for i in keep] if isinstance(v, list) else v for k, v in places.items()})
write("la-dumping.json", read("la-dumping.json"))  # a second city, to travel between them
write("la-dumping-places.json", {k: v[:20] if isinstance(v, list) else v for k, v in read("la-dumping-places.json").items()})
write("la-repeats.json", {"id": "la", "asOf": index["builtAt"][:10], "problems": {}})
write("nyc-repeats.json", read("nyc-repeats.json"))
