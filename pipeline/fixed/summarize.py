"""Turn problems into the small files the map reads."""

import hmac
import os
from collections import Counter, defaultdict
from datetime import date, timedelta
from hashlib import sha256
from itertools import groupby
from math import cos, radians, sin, sqrt
from statistics import mean, median

from .episodes import CAME_BACK_DAYS, Episode
from .forecast import MIN_BASE, Forecast
from .luck import clear_change, unusual
from .outcomes import OUTCOMES
from .series import Series

FRAMES = 16
WINDOW_DAYS = 28
HISTORY_DAYS = 180
MIN_FOR_CHANGE = 20
BIG_CHANGE = 0.03
MIN_FOR_SPEED = 400  # closings; a hundred in each quarter
AT_ONCE = timedelta(minutes=1)
MANY_CALLS = 3


def answers_in(as_of: date) -> date:
    """The newest closings that have had their full 30 days to come back."""
    return as_of - timedelta(days=CAME_BACK_DAYS)


def frame_days(as_of: date) -> list[date]:
    """The last closing day of each frame. A frame covers the 28 days up to it."""
    return [answers_in(as_of) - timedelta(days=7 * (FRAMES - 1 - i)) for i in range(FRAMES)]


def _frames_holding(day: date, newest: date) -> range:
    """The frames whose 28 days include this day."""
    age = (newest - day).days
    if age < 0:
        return range(0)
    # A frame ending k weeks before the newest covers ages 7k .. 7k+27.
    newest_k, oldest_k = max(0, -(-(age - WINDOW_DAYS + 1) // 7)), age // 7
    return range(max(0, FRAMES - 1 - oldest_k), FRAMES - newest_k) if newest_k < FRAMES else range(0)


def _reasons(closed: list[Episode]) -> list[dict]:
    """What the city meant by "closed", most common first."""
    total, back = Counter(e.outcome for e in closed), Counter(e.outcome for e in closed if e.returned)
    return [{"code": code, "closed": n, "back": back[code]} for code, n in total.most_common()]


def _streaks(closed: list[Episode]) -> list[dict]:
    """How often closings came back, by how many times in a row the place already had: 0, 1, 2, and 3 or more."""
    groups = [[e for e in closed if min(e.run, 3) == n] for n in range(4)]
    return [{"closed": len(g), "back": sum(e.returned for e in g)} for g in groups]


def _speed(closed: list[Episode]) -> list[dict] | None:
    """The closings split into four equal groups, quickest first, and how often each came back.

    Records opened and closed in the same minute are left out: they look like work logged after it was done.
    """
    closed = [e for e in closed if e.end - e.start >= AT_ONCE]
    if len(closed) < MIN_FOR_SPEED:
        return None
    ranked = sorted(closed, key=lambda e: e.end - e.start)
    quarters = [ranked[i * len(ranked) // 4:(i + 1) * len(ranked) // 4] for i in range(4)]
    return [{"days": round(median((e.end - e.start).total_seconds() for e in q) / 86_400, 1),
             "back": round(sum(e.returned for e in q) / len(q), 3), "closed": len(q)} for q in quarters]


def _quick(episodes: list[Episode], newest: date) -> float | None:
    """Of the problems reported in four weeks, the share the city closed within 30 days."""
    asked = [e for e in episodes if newest - timedelta(days=WINDOW_DAYS) < e.start.date() <= newest]
    done = sum(e.end is not None and e.end - e.start <= timedelta(days=CAME_BACK_DAYS) for e in asked)
    return round(done / len(asked), 3) if asked else None


def series_file(series: Series, episodes: list[Episode], areas, as_of: date, expected: frozenset[str] = frozenset()) -> dict:
    """Of the problems closed in each four weeks, how many were reported again within 30 days.

    `expected` holds the neighborhoods where we expect the most returns.
    """
    newest = answers_in(as_of)
    closed, back = defaultdict(lambda: [0] * FRAMES), defaultdict(lambda: [0] * FRAMES)
    by_place = [defaultdict(lambda: [0, 0]) for _ in range(FRAMES)]
    latest = []
    for e in episodes:
        frames = _frames_holding(e.end.date(), newest) if e.end else range(0)
        if not frames:
            continue
        if FRAMES - 1 in frames:
            latest.append(e)
        area = areas.find(e.lat, e.lng)
        for i in frames:
            counts = by_place[i][area, e.place]
            counts[0] += 1
            counts[1] += e.returned
            for where in {area, "*"}:
                closed[where][i] += 1
                back[where][i] += e.returned
    stands_out = [unusual([(area, n, b) for (area, _), (n, b) in counts.items()]) for counts in by_place]
    now, before = FRAMES - 1, FRAMES - 5

    def places(frame: int, area_id: str = "*") -> list[tuple[int, int]]:
        return [(n, b) for (area, _), (n, b) in by_place[frame].items() if area_id in (area, "*")]

    def entry(area_id: str, name: str) -> dict:
        n, b = closed[area_id], back[area_id]
        moved = min(n[now], n[before]) >= MIN_FOR_CHANGE and clear_change(places(before, area_id), places(now, area_id))
        return {
            "id": area_id, "name": name, "closed": n, "back": b,
            "change": round(b[now] / n[now] - b[before] / n[before], 3) if moved else None,
            "unusual": [int(area_id in found) for found in stands_out],
            "expected": area_id in expected,
        }

    return {
        "id": series.id, "asOf": str(as_of), "frames": [str(d) for d in frame_days(as_of)],
        "city": {"closed": closed["*"], "back": back["*"]},
        "trend": trend(places(before), places(now)),
        "quick": _quick(episodes, newest), "reasons": _reasons(latest), "speed": _speed(latest), "streaks": _streaks(latest),
        "areas": [entry(area_id, name) for area_id, name in areas.names.items()],
    }


def block_spots(episodes: list[Episode]) -> dict[str, tuple[float, float]]:
    """Where to draw each place: around the middle of its block, so a dot never marks one house. Crossings stay put."""
    newest = {e.place: e for e in episodes}
    blocks = defaultdict(list)
    for e in newest.values():
        blocks[e.block, round(e.lat, 2), round(e.lng, 2)].append(e)  # the same block name can exist across town
    spots, taken = {}, Counter()
    for (label, *_), here in blocks.items():
        if " & " in label:
            spots.update({e.place: (round(e.lat, 4), round(e.lng, 4)) for e in here})
            continue
        lat, lng = (mean(e.lat for e in here), mean(e.lng for e in here)) if len(here) >= 3 else (here[0].lat, here[0].lng)
        middle = (round(lat, 4), round(lng, 4)) if len(here) >= 3 else (round(lat, 3), round(lng, 3))
        for e in sorted(here, key=lambda e: sha256(e.place.encode()).digest()):
            step = taken[middle]  # neighbors fan out about 8 meters apart
            taken[middle] += 1
            away, angle = 0.00007 * sqrt(step), 2.4 * step
            spots[e.place] = (round(middle[0] + away * sin(angle), 5), round(middle[1] + away * cos(angle) / cos(radians(lat)), 5))
    return spots


def spans(history: list[Episode], day0: date) -> list[list]:
    """One place's problems as [first day, closing day, reports, what "closed" meant], or [first day, null, reports] while open."""
    out = []
    for e in history:
        if e.end is None:
            out.append([max(0, (e.start.date() - day0).days), None, e.reports])
        elif e.end.date() >= day0:
            out.append([max(0, (e.start.date() - day0).days), (e.end.date() - day0).days, e.reports, OUTCOMES.index(e.outcome)])
    return out


def link_key(series: str, place: str) -> str:
    """Tells apart places on one block in a link, and stays the same from day to day.

    It uses the ledger's secret, so nobody can find the house by trying numbers, but it doesn't match the ledger's IDs.
    """
    return hmac.new(os.environ.get("LEDGER_KEY", "").encode(), f"link|{series}|{place}".encode(), sha256).hexdigest()[:5]


def places_file(series: Series, episodes: list[Episode], as_of: date, flagged: frozenset[str] = frozenset(),
                spots: dict[str, tuple[float, float]] | None = None, always: frozenset[str] = frozenset(),
                weekly: dict[str, int] = {}) -> dict:
    """A dot for every place where a problem closed or came back in the last 28 days, or is still waiting.

    `flagged` places get a ring. `always` holds the link keys of places that must be there because the page links to them.
    """
    day0 = as_of - timedelta(days=HISTORY_DAYS)
    recent = as_of - timedelta(days=WINDOW_DAYS - 1)
    out = {"id": series.id, "day0": str(day0), "lat": [], "lng": [], "times": [], "open": [], "flag": [], "weekly": [], "key": [], "block": [], "spans": []}
    spots = spots or block_spots(episodes)
    for place, group in groupby(episodes, key=lambda e: e.place):
        history = list(group)
        last = history[-1]
        times = sum(e.back and recent <= e.start.date() <= as_of for e in history)
        closed = any(e.end and recent <= e.end.date() <= as_of for e in history)
        waiting = last.end is None and ((as_of - last.start.date()).days >= CAME_BACK_DAYS or last.reports >= MANY_CALLS)
        key = link_key(series.id, place)
        if not (times or closed or waiting or key in always):
            continue
        lat, lng = spots[place]
        row = {"lat": lat, "lng": lng, "times": times, "open": int(last.end is None), "flag": int(place in flagged), "weekly": weekly.get(place, 0),
               "key": key, "block": last.block, "spans": spans(history, day0)}
        for key, value in row.items():
            out[key].append(value)
    return out


def repeats_file(city: str, places: dict[str, dict], as_of: date) -> dict:
    """Every place in the city where something came back in the last 28 days, small enough to load with the page."""
    out = {}
    for problem, file in places.items():
        rows = [(lat, lng, times) for lat, lng, times in zip(file["lat"], file["lng"], file["times"]) if times]
        out[problem] = {key: [row[i] for row in rows] for i, key in enumerate(("lat", "lng", "times"))}
    return {"id": city, "asOf": str(as_of), "problems": out}


def numbers(summary: dict, episodes: list[Episode] | None, as_of: date | None) -> dict:
    """The city-wide figures shown beside the map. `yesterday` is empty while a series is paused."""
    closed, back = summary["city"]["closed"], summary["city"]["back"]
    now, month_ago = -1, -5
    share = lambda i: round(back[i] / closed[i], 3) if closed[i] else None
    started = [e for e in episodes if e.start.date() == as_of] if episodes is not None else None
    return {
        "share": share(now), "before": share(month_ago), "closed": [closed[month_ago], closed[now]], "quick": summary.get("quick"),
        "yesterday": None if started is None else {"new": len(started), "back": sum(e.back for e in started)},
    }


def trend(before: list[tuple[int, int]], now: list[tuple[int, int]]) -> str:
    """Pairs are (closed, came back) for each place. Up or down only when it is a real step, and more than luck."""
    share = lambda pairs: sum(b for _, b in pairs) / max(1, sum(n for n, _ in pairs))
    step = share(now) - share(before)
    if abs(step) < BIG_CHANGE - 1e-9 or not clear_change(before, now):
        return "flat"
    return "up" if step > 0 else "down"


def forecast_entry(series: Series, ours: Forecast, scores: list[dict], since: str | None, as_of: date) -> dict:
    """What the page says about our forecast. Final 30-day scores replace early 7-day ones as soon as there are any.

    A list we couldn't match to its places has no score, so it must not hide the others.
    """
    if ours.mode == "none":
        return {"mode": "none", "why": "weak" if ours.test and ours.test.base >= MIN_BASE else "rare"}
    recent = [s for s in scores if s["series"] == series.id and s["closed_all"]
              and 0 <= (as_of - date.fromisoformat(s["made_on"])).days - s["days"] < WINDOW_DAYS]
    days = max((s["days"] for s in recent), default=None)
    total, lists = Counter(), sum(s["days"] == days for s in recent)
    for s in recent:
        if s["days"] == days:
            total.update({k: v for k, v in s.items() if isinstance(v, int)})
    return {
        "mode": ours.mode,
        "flagged": sum(r["by"] in (ours.mode, "both") for r in ours.rows),
        "since": since,
        "test": {"base": round(ours.test.base, 3), "ours": round(getattr(ours.test, ours.mode), 3)},
        "score": {
            "days": days, "lists": lists, "flagged": total[f"flagged_{ours.mode}"], "back": total[f"back_{ours.mode}"],
            "ruleBack": total["back_rule"], "baseRate": round(total["back_all"] / total["closed_all"], 3),
        } if days and total["closed_all"] else None,
    }
