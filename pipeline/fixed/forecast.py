"""Each morning, name the closed problems most likely to come back. Later, count how many did."""

import argparse
import csv
import hashlib
import hmac
import os
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from itertools import accumulate
from math import ceil, log1p
from pathlib import Path
from typing import Callable, Literal

from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .areas import AreaIndex
from .clean import Report, drop_floods
from .episodes import CAME_BACK_DAYS, SAME_PROBLEM, Episode, end_of, load, merge
from .outcomes import without_duplicates
from .series import SERIES

GEO = Path(__file__).resolve().parents[2] / "site" / "public" / "geo"
RULE_DAYS = 45
TOP = 0.10
MIN_EXAMPLES, MIN_RETURNS = 500, 50
TRAIN_FROM, TRAIN_TO = 120, CAME_BACK_DAYS + 1  # days before today; newer ones have no answer yet
TEST_WEEKS = 6
MIN_BASE, MIN_LIFT, MIN_EDGE = 0.05, 1.4, 0.02
SCORE_DAYS = (7, CAME_BACK_DAYS)
LEDGER_COLUMNS = ("made_on", "series", "place_id", "block", "closed_on", "by", "score")
SCORE_COLUMNS = ("made_on", "series", "days", "flagged_model", "back_model", "flagged_rule", "back_rule", "closed_all", "back_all", "not_found")
MOST_FOUND = 0.5  # with fewer of its places found, a list can't be scored

Mode = Literal["model", "rule", "none"]


@dataclass(frozen=True)
class Backtest:
    """Of the problems each method would have flagged, the share that came back."""
    base: float  # all closed problems
    rule: float
    model: float | None


def choose(b: Backtest) -> Mode:
    model = b.model or 0.0
    if b.base < MIN_BASE or max(b.rule, model) < MIN_LIFT * b.base:
        return "none"
    return "model" if model - b.rule >= MIN_EDGE - 1e-9 else "rule"


class History:
    """What was known about each place and neighborhood at any moment. Never looks past the moment asked about."""

    def __init__(self, reports: list[Report], episodes: list[Episode], find: Callable[[float, float], str | None]):
        self.episodes = episodes
        self._find = find
        self._opened: dict[str, list[datetime]] = defaultdict(list)
        for r in reports:
            self._opened[r.place].append(r.opened)
        for times in self._opened.values():
            times.sort()
        self._starts: dict[str, list[datetime]] = defaultdict(list)
        self._backs: dict[str, list[bool]] = defaultdict(list)
        for e in episodes:  # merge() returns them in time order within a place
            self._starts[e.place].append(e.start)
            self._backs[e.place].append(e.back)
        self._area_starts: dict[str | None, list[datetime]] = defaultdict(list)
        area_backs: dict[str | None, list[int]] = defaultdict(list)
        for e in sorted(episodes, key=lambda e: e.start):
            for area in {find(e.lat, e.lng), "*"}:
                self._area_starts[area].append(e.start)
                area_backs[area].append(e.back)
        self._area_backs = {area: [0, *accumulate(backs)] for area, backs in area_backs.items()}

    def reports_before(self, ep: Episode, days: int) -> int:
        times = self._opened[ep.place]
        return bisect_right(times, ep.end) - bisect_left(times, ep.end - timedelta(days=days))

    def came_back(self, place: str, closed: datetime, days: int) -> bool:
        times = self._opened.get(place, [])
        i = bisect_right(times, closed + SAME_PROBLEM)
        return i < len(times) and (times[i].date() - closed.date()).days <= days

    def _area_share(self, area: str | None, until: datetime) -> tuple[int, int]:
        starts = self._area_starts.get(area, [])
        first, last = bisect_left(starts, until - timedelta(days=60)), bisect_right(starts, until)
        backs = self._area_backs.get(area, [0])
        return last - first, backs[last] - backs[first]

    def features(self, ep: Episode) -> list[float]:
        starts, backs = self._starts[ep.place], self._backs[ep.place]
        known = bisect_right(starts, ep.end)
        recent = known - bisect_left(starts, ep.end - timedelta(days=90))
        city_n, city_back = self._area_share("*", ep.end)
        city = city_back / city_n if city_n else 0.0
        n, back = self._area_share(self._find(ep.lat, ep.lng), ep.end)
        return [
            log1p(self.reports_before(ep, RULE_DAYS)),
            log1p(recent),
            log1p((ep.end - ep.start).total_seconds() / 86_400),
            log1p(ep.reports),
            (sum(backs[:known]) + 2 * city) / (known - 1 + 2),  # how often this place came back so far
            (back + 20 * city) / (n + 20),  # and its neighborhood
        ]


def rule_score(ep: Episode, history: History) -> int:
    return history.reports_before(ep, RULE_DAYS)


class Model:
    def __init__(self, rows: list[list[float]], answers: list[bool]):
        self._model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=500)).fit(rows, answers)

    def chances(self, rows: list[list[float]]) -> list[float]:
        return [float(p) for p in self._model.predict_proba(rows)[:, 1]] if rows else []


def fit(history: History, as_of: date) -> Model | None:
    first, last = as_of - timedelta(days=TRAIN_FROM), as_of - timedelta(days=TRAIN_TO)
    examples = [e for e in history.episodes if e.end and first <= e.end.date() <= last]
    answers = [history.came_back(e.place, e.end, CAME_BACK_DAYS) for e in examples]
    if len(examples) < MIN_EXAMPLES or not MIN_RETURNS <= sum(answers) < len(examples):
        return None
    return Model([history.features(e) for e in examples], answers)


def place_id(series: str, place: str) -> str:
    """Lets us find a flagged place again. The key keeps others from working the address back out of it."""
    return hmac.new(os.environ.get("LEDGER_KEY", "").encode(), f"{series}|{place}".encode(), hashlib.sha256).hexdigest()[:12]


def flag(episodes: list[Episode], scores: list[float]) -> list[Episode]:
    ranked = sorted(zip(episodes, scores), key=lambda pair: (-pair[1], hashlib.sha256(pair[0].place.encode()).digest()))
    return [e for e, _ in ranked[: ceil(TOP * len(ranked))]]


def known_on(reports: list[Report], day: date) -> list[Report]:
    """The reports as they stood at the end of `day`."""
    end = end_of(day)
    return [replace(r, closed=None, note="") if r.closed and r.closed > end else r for r in reports if r.opened <= end]


def backtest(reports: list[Report], find, as_ofs: list[date]) -> Backtest | None:
    """Pretend to stand on each day with only that day's knowledge, flag a week of closings, and see what came back."""
    truth = History(without_duplicates(reports), [], find)
    tally = defaultdict(lambda: [0, 0])
    modelled = True
    for day in as_ofs:
        known = without_duplicates(known_on(reports, day))
        history = History(known, merge(known, end_of(day)), find)
        closed = [e for e in history.episodes if e.end and day - timedelta(days=7) < e.end.date() <= day]
        model = fit(history, day)
        modelled = modelled and model is not None
        picks = {"base": closed, "rule": flag(closed, [rule_score(e, history) for e in closed])}
        if model:
            picks["model"] = flag(closed, model.chances([history.features(e) for e in closed]))
        for name, chosen in picks.items():
            tally[name][0] += len(chosen)
            tally[name][1] += sum(truth.came_back(e.place, e.end, CAME_BACK_DAYS) for e in chosen)
    if not tally["base"][0]:
        return None
    share = {name: back / n for name, (n, back) in tally.items() if n}
    return Backtest(share["base"], share["rule"], share.get("model") if modelled else None)


def test_days(as_of: date) -> list[date]:
    """Six weeks whose answers are all in."""
    return [as_of - timedelta(days=CAME_BACK_DAYS + 7 * i) for i in reversed(range(TEST_WEEKS))]


test_days.__test__ = False  # not a pytest test


@dataclass(frozen=True)
class Forecast:
    mode: Mode
    test: Backtest | None
    rows: list[dict]


def forecast(reports: list[Report], episodes: list[Episode], find, as_of: date) -> Forecast:
    """`reports` as known on `as_of`, duplicates included: a past week must not know which reports would be called one later.

    Flags what closed that day by both methods, so the two can be compared later.
    """
    test = backtest(reports, find, test_days(as_of))
    mode = choose(test) if test else "none"
    if mode == "none":
        return Forecast(mode, test, [])
    history = History(without_duplicates(reports), episodes, find)
    closed = [e for e in episodes if e.end and e.end.date() == as_of]
    by_rule = {e.place for e in flag(closed, [rule_score(e, history) for e in closed])}
    model = fit(history, as_of)
    chances = model.chances([history.features(e) for e in closed]) if model else [None] * len(closed)
    by_model = {e.place for e in flag(closed, chances)} if model else set()
    picks = [(e, "both" if e.place in by_rule & by_model else "model" if e.place in by_model else "rule", chance)
             for e, chance in zip(closed, chances) if e.place in by_rule | by_model]
    return Forecast(mode, test, ledger_rows(as_of, picks))


def ledger_rows(made_on: date, picks: list[tuple[Episode, str, float | None]]) -> list[dict]:
    """One line per flagged place. `score` is the model's chance, blank when there is no model."""
    rows = [{"made_on": str(made_on), "series": e.series, "place_id": place_id(e.series, e.place), "block": e.block,
             "closed_on": str(e.end.date()), "by": by, "score": "" if chance is None else f"{chance:.3f}"}
            for e, by, chance in picks]
    return sorted(rows, key=lambda r: (r["series"], r["place_id"]))


def write_ledger(path: Path, rows: list[dict]) -> bool:
    """Writes the day's list once. A second run the same day changes nothing."""
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("x", newline="") as f:
            writer = csv.DictWriter(f, LEDGER_COLUMNS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    except FileExistsError:
        return False
    return True


def read_ledger(path: Path) -> list[dict]:
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def due(made_on: date, as_of: date, days: int) -> bool:
    return as_of >= made_on + timedelta(days=days)


def score(series: str, rows: list[dict], reports: list[Report], made_on: date, days: int) -> dict:
    """How one day's list did, next to everything else that closed that day.

    A flagged place we can no longer find is counted in `not_found`, never as a wrong forecast.
    When most are missing, something is broken on our side, so the list gets no result at all.
    """
    then = without_duplicates(known_on(reports, made_on))
    closed = {place_id(series, e.place): e for e in merge(then, end_of(made_on)) if e.end and e.end.date() == made_on}
    truth = History(without_duplicates(reports), [], lambda lat, lng: None)
    listed = [r for r in rows if r["series"] == series]
    found = [r for r in listed if r["place_id"] in closed]
    if len(found) < MOST_FOUND * len(listed):
        found, closed = [], {}
    back = {pid for pid, e in closed.items() if truth.came_back(e.place, e.end, days)}
    ours = {who: [r["place_id"] for r in found if r["by"] in (who, "both")] for who in ("model", "rule")}
    return {
        "made_on": str(made_on), "series": series, "days": days,
        "flagged_model": len(ours["model"]), "back_model": sum(p in back for p in ours["model"]),
        "flagged_rule": len(ours["rule"]), "back_rule": sum(p in back for p in ours["rule"]),
        "closed_all": len(closed), "back_all": len(back), "not_found": len(listed) - len(found),
    }


def still_waiting(rows: list[dict], mode: Mode, episodes: list[Episode], as_of: date) -> list[Episode]:
    """Places flagged in the last 7 days that have not come back, for the rings on the map."""
    first = str(as_of - timedelta(days=6))
    waiting = {r["place_id"]: r["closed_on"] for r in rows if r["by"] in (mode, "both") and first <= r["made_on"] <= str(as_of)}
    newest = {e.place: e for e in episodes}  # merge() returns them in time order
    named = ((waiting.get(place_id(e.series, e.place)), e) for e in newest.values()) if waiting else ()
    return [e for closed_on, e in named if closed_on and str(e.start.date()) <= closed_on]


def busiest(places: list[Episode], find, n: int = 5) -> frozenset[str]:
    """The neighborhoods holding most of these places."""
    counts = Counter(area for e in places if (area := find(e.lat, e.lng)))
    return frozenset(area for area, _ in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))[:n])


def read_scores(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="") as f:
        return [{k: v if k in ("made_on", "series") else int(v) for k, v in row.items()} for row in csv.DictReader(f)]


def new_scores(series: str, rows: list[dict], reports: list[Report], as_of: date, done: set[tuple]) -> list[dict]:
    """Scores for this series' lists whose time is up and that have none yet."""
    made = sorted({r["made_on"] for r in rows if r["series"] == series})
    return [score(series, [r for r in rows if r["made_on"] == day], reports, date.fromisoformat(day), days)
            for day in made for days in SCORE_DAYS
            if due(date.fromisoformat(day), as_of, days) and (day, series, days) not in done]


def add_scores(path: Path, rows: list[dict]) -> None:
    if not rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    fresh = not path.exists()
    with path.open("a", newline="") as f:
        writer = csv.DictWriter(f, SCORE_COLUMNS, lineterminator="\n")
        if fresh:
            writer.writeheader()
        writer.writerows(sorted(rows, key=lambda r: (r["made_on"], r["series"], r["days"])))


def _test_one(job: tuple[Path, int, list[date]]) -> tuple[str, Backtest | None]:
    cache, i, days = job
    series = SERIES[i]
    reports, _ = drop_floods(load(cache, series))
    return series.id, backtest(reports, AreaIndex(GEO / f"{series.city}.geojson").find, days)


def main() -> None:
    parser = argparse.ArgumentParser(description="How well would past forecasts have done?")
    parser.add_argument("command", choices=["backtest"])
    parser.add_argument("cache", type=Path)
    parser.add_argument("--first", type=date.fromisoformat, default=date(2026, 10, 11))
    args = parser.parse_args()
    days = [args.first + timedelta(days=7 * i) for i in range(TEST_WEEKS)]
    print("| Series | All closed | Simple rule | Model | We would show |\n|---|---|---|---|---|")
    with ProcessPoolExecutor(4) as pool:
        for name, b in pool.map(_test_one, [(args.cache, i, days) for i in range(len(SERIES))]):
            print(f"| {name} | {b.base:.0%} | {b.rule:.0%} | {'-' if b.model is None else f'{b.model:.0%}'} | {choose(b)} |" if b else f"| {name} | - | - | - | none |", flush=True)


if __name__ == "__main__":
    main()
