"""Everything around each city, so the map can fade it. Run after build.sh: `uv run python ../geo/outside.py` in `pipeline`."""

import json
from pathlib import Path

from shapely import Polygon, box, set_precision, unary_union
from shapely.geometry import mapping, shape

GEO = Path(__file__).resolve().parents[1] / "site" / "public" / "geo"
SLIVER = 0.0004  # about 40 m: closes hairline gaps between neighborhoods
AROUND = 3  # degrees


def solid(part):
    """Without its small holes. A hole the size of a town, like Beverly Hills, stays."""
    return Polygon(part.exterior, [ring for ring in part.interiors if Polygon(ring).area > 1e-4])


for city in ("nyc", "la", "chi", "sf"):
    areas = json.loads((GEO / f"{city}.geojson").read_text())["features"]
    whole = unary_union([shape(f["geometry"]).buffer(SLIVER) for f in areas]).buffer(-SLIVER)
    whole = unary_union([solid(p) for p in getattr(whole, "geoms", [whole])]).simplify(0.0003)
    west, south, east, north = whole.bounds
    outside = set_precision(box(west - AROUND, south - AROUND, east + AROUND, north + AROUND).difference(whole), 1e-4)
    path = GEO / f"{city}-outside.geojson"
    path.write_text(json.dumps({"type": "Feature", "properties": {}, "geometry": mapping(outside)}, separators=(",", ":")))
    print(city, outside.geom_type, path.stat().st_size // 1000, "KB")
