"""Which neighborhood is a point in?"""

import json
from functools import lru_cache
from pathlib import Path

from shapely import STRtree
from shapely.geometry import Point, shape


class AreaIndex:
    def __init__(self, path: Path):
        features = json.loads(Path(path).read_text())["features"]
        self._ids = [f["properties"]["id"] for f in features]
        self.names = {f["properties"]["id"]: f["properties"]["name"] for f in features}
        self._tree = STRtree([shape(f["geometry"]) for f in features])
        self.find = lru_cache(maxsize=None)(self._find)

    def _find(self, lat: float, lng: float) -> str | None:
        hits = self._tree.query(Point(lng, lat), predicate="intersects")
        return self._ids[min(hits)] if len(hits) else None
