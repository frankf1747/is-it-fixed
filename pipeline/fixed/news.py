"""What happened yesterday, told through single places."""

from datetime import date, timedelta
from itertools import groupby

from .episodes import CAME_BACK_DAYS, Episode
from .series import CITIES, Series
from .summarize import HISTORY_DAYS, link_key, spans

MIN_TIMES = 3  # came back at least this often before it is news
STRONG = 5  # enough to lead the page
SHOWN = 4


def series_news(series: Series, episodes: list[Episode], spots: dict[str, tuple[float, float]], as_of: date) -> list[dict]:
    """At most one place that came back on `as_of`, and one that has now held for a month after coming back often."""
    day0 = as_of - timedelta(days=HISTORY_DAYS)
    best: dict[str, tuple[int, str, dict]] = {}
    for place, group in groupby(episodes, key=lambda e: e.place):
        history = list(group)
        last = history[-1]
        times = sum(e.back for e in history)
        if times < MIN_TIMES or last.block == "Unnamed place":
            continue
        if last.back and last.start.date() == as_of:
            kind, gap = "back", max(1, (last.start.date() - history[-2].end.date()).days)
        elif last.end and (as_of - last.end.date()).days == CAME_BACK_DAYS:
            kind, gap = "held", CAME_BACK_DAYS
        else:
            continue
        if kind not in best or (times, place) > best[kind][:2]:
            lat, lng = spots[place]
            best[kind] = (times, place, {
                "problem": series.problem, "kind": kind, "times": times, "gap": gap, "lat": lat, "lng": lng,
                "block": last.block, "key": link_key(series.id, place), "day0": str(day0), "spans": spans(history, day0)})
    return [item for _, _, item in best.values()]


def front_page(found: list[dict], day: date) -> list[dict]:
    """The day's stories for one city, the lead first. The lead takes turns between problems, so the page keeps changing."""
    back = sorted((i for i in found if i["kind"] == "back"), key=lambda i: (-i["times"], i["problem"]))
    held = sorted((i for i in found if i["kind"] == "held"), key=lambda i: (-i["times"], i["problem"]))
    strong = sorted((i for i in back if i["times"] >= STRONG), key=lambda i: i["problem"])
    turn = day.toordinal() + day.toordinal() // len(CITIES)  # a city leads every fourth day; don't give it the same subject each time
    lead = strong[turn % len(strong)] if strong else (back or held or [None])[0]
    if lead is None:
        return []
    rest = [i for i in back if i is not lead][: SHOWN - 1] + [i for i in held if i is not lead][:1]
    return [lead, *rest]


def lead_city(news: dict[str, list[dict]], day: date) -> str | None:
    """Which city opens the site today."""
    ready = [city for city, items in news.items() if items]
    return ready[day.toordinal() % len(ready)] if ready else None
