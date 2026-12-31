"""Notice when a city changes its feed, so a change in paperwork is never shown as a change in the city."""

import csv
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from .clean import Report

MAX_AGE_DAYS = 4
DROP = 0.3  # of the quietest of the last four weeks. Chicago graffiti fell to 37% of usual in Thanksgiving week, a renamed category to almost nothing
UNKNOWN = 0.5  # share of familiar addresses, against the usual
MIN_FAMILIAR = 40  # familiar addresses a week should have before their absence means something
WEEKS = 4
SEEN_DAYS = 30
MIN_USUAL = 20  # reports a week; below this a week says little


HELD = ("Reports dropped suddenly", "Addresses changed format")
HOLD_COLUMNS = ("series", "since", "reason")


def read_held(path: Path | None) -> dict[str, dict]:
    """Series a person must look at before they are shown again. Delete a line from the file to clear it."""
    if not path or not path.exists():
        return {}
    with path.open(newline="") as f:
        return {row["series"]: row for row in csv.DictReader(f)}


def write_held(path: Path, held: dict[str, dict]) -> None:
    with path.open("w", newline="") as f:
        writer = csv.DictWriter(f, HOLD_COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(held[series] for series in sorted(held))


def _week(as_of: date, ago: int) -> tuple[date, date]:
    last = as_of - timedelta(days=7 * ago)
    return last - timedelta(days=6), last


def _known_share(by_day: dict[date, list[str]], first: date, last: date) -> float | None:
    """How many of a week's addresses, as we group them, were also reported in the 30 days before."""
    week = [place for day, places in by_day.items() if first <= day <= last for place in places]
    before = {place for day, places in by_day.items() if first - timedelta(days=SEEN_DAYS) <= day < first for place in places}
    return sum(place in before for place in week) / len(week) if len(week) >= MIN_USUAL else None


def check(reports: list[Report], as_of: date, today: date) -> str | None:
    """A plain reason to pause this series, or None when it looks normal."""
    if (today - as_of).days > MAX_AGE_DAYS:
        return f"No new data since {as_of:%B} {as_of.day}"
    by_day: dict[date, list[str]] = {}
    for r in reports:
        by_day.setdefault(r.opened.date(), []).append(r.place)
    counts = Counter({day: len(places) for day, places in by_day.items()})
    weeks = [_week(as_of, ago) for ago in range(WEEKS + 1)]
    volume = [sum(n for day, n in counts.items() if first <= day <= last) for first, last in weeks]
    # Against the quietest recent week: a holiday after a busy month is a big drop, a renamed category is nearly nothing.
    if median(volume[1:]) >= MIN_USUAL and volume[0] < DROP * min(volume[1:]):
        return "Reports dropped suddenly"
    known = [_known_share(by_day, first, last) for first, last in weeks]
    past = [share for share in known[1:] if share is not None]
    if known[0] is not None and past:
        familiar = median(past)
        if familiar * volume[0] >= MIN_FAMILIAR and known[0] < UNKNOWN * familiar:
            return "Addresses changed format"
    return None
