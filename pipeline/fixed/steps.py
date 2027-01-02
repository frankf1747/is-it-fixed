"""What someone could do next, told through single places. Three short lists, new every morning."""

from collections.abc import Iterator
from datetime import date, timedelta
from itertools import groupby

from .episodes import CAME_BACK_DAYS, Episode
from .series import Series
from .summarize import HISTORY_DAYS, WINDOW_DAYS, link_key, spans

IN_A_ROW = 3  # after this many returns in a row, most places come back again
SHOWN = 4
TURNS = 5  # the address that proves the point is one of this many, so the page keeps changing
MIN_CLOSED = 400  # a city's opening number needs at least this many closings
MIN_QUICK = 0.5  # where few problems are ever closed, "few came back" says nothing

Spots = dict[str, tuple[float, float]]


def _by_place(episodes: list[Episode]) -> Iterator[tuple[str, list[Episode], int]]:
    """Each place we can name, its history, and how often it came back."""
    for place, group in groupby(episodes, key=lambda e: e.place):
        history = list(group)
        if history[-1].block != "Unnamed place":
            yield place, history, sum(e.back for e in history)


def _item(series: Series, place: str, history: list[Episode], n: int, spots: Spots, as_of: date, weekly: dict[str, int]) -> dict:
    lat, lng = spots[place]
    return {"block": history[-1].block, "key": link_key(series.id, place), "lat": lat, "lng": lng, "n": n, "weekly": weekly.get(place, 0),
            "spans": spans(history, as_of - timedelta(days=HISTORY_DAYS))}


def next_steps(series: Series, episodes: list[Episode], picks: frozenset[str], spots: Spots, as_of: date,
               weekly: dict[str, int] = {}) -> dict:
    """`stuck` came back on `as_of`, again. `check` was closed that day and we expect it back. `held` reached 30 quiet days.

    `n` is what each list is ordered by: returns in a row, or for `held`, all returns before it held.
    `weekly` places keep their row, with a label: see routine.py.
    """
    found: dict[str, list[tuple[int, int, str, list[Episode]]]] = {"stuck": [], "check": [], "held": []}
    for place, history, times in _by_place(episodes):
        last = history[-1]
        if last.run >= IN_A_ROW and last.start.date() == as_of:
            found["stuck"].append((last.run, times, place, history))
        elif place in picks:
            found["check"].append((last.run, times, place, history))
        elif times >= IN_A_ROW and last.end and (as_of - last.end.date()).days == CAME_BACK_DAYS:
            found["held"].append((times, times, place, history))
    lists, named = {}, set()
    for kind, rows in found.items():
        places = []
        for n, _, place, history in sorted(rows, key=lambda r: (-r[0], -r[1], r[2])):
            if len(places) < SHOWN and history[-1].block not in named:  # two rows with one name would look like a mistake
                named.add(history[-1].block)
                places.append(_item(series, place, history, n, spots, as_of, weekly))
        lists[kind] = {"count": len(rows), "places": places}
    return lists


NEARBY = 0.005  # degrees, about 500 meters


def _near(a: tuple[float, float], b: tuple[float, float]) -> bool:
    return abs(a[0] - b[0]) < NEARBY and abs(a[1] - b[1]) < NEARBY


def proof(series: Series, episodes: list[Episode], spots: Spots, as_of: date, weekly: dict[str, int] = {}) -> dict | None:
    """One address that shows what "came back" means: a long history, and back again on `as_of` if any was.

    Never a `weekly` one or its neighbor. That may be a routine, such as a pickup route, which proves nothing about fixes.
    """
    often = [(times, place, history) for place, history, times in _by_place(episodes)
             if times >= IN_A_ROW and history[-1].back and (as_of - history[-1].start.date()).days < WINDOW_DAYS]
    regular = [spots[place] for place in weekly]
    often = [row for row in often if not any(_near(spots[row[1]], spot) for spot in regular)]
    today = [row for row in often if row[2][-1].start.date() == as_of]
    best = sorted(today or often, key=lambda r: (-r[0], r[1]))[:TURNS]
    if not best:
        return None
    times, place, history = best[as_of.toordinal() % len(best)]
    return _item(series, place, history, times, spots, as_of, weekly)


def front(entries: list[dict], proofs: dict[str, dict | None]) -> dict | None:
    """What one city opens on: the problem that comes back most, and the address that proves it.

    A paused problem's last good number is used only when nothing else is left.
    """
    ready = [e for e in entries if e.get("share") and e["closed"][1] >= MIN_CLOSED and (e.get("quick") or 0) >= MIN_QUICK]
    if not ready:
        return None
    best = max(ready, key=lambda e: (e["status"] == "ok", e["share"]))
    return {"problem": best["problem"], "place": proofs.get(best["problem"])}


def lead_city(fronts: dict[str, dict | None], index: list[dict]) -> str | None:
    """The site opens on the city with the strongest number."""
    shares = {e["city"]: e["share"] for e in index
              if e["status"] == "ok" and fronts.get(e["city"]) and fronts[e["city"]]["problem"] == e["problem"]}
    return max(shares, key=shares.get, default=None)
