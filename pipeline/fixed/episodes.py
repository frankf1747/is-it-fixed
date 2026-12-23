"""Merge reports into problems, and decide whether a problem came back."""

import argparse
import json
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from itertools import groupby
from pathlib import Path

from .clean import Report, drop_floods, to_reports
from .outcomes import outcome, without_duplicates
from .series import SERIES

SAME_PROBLEM = timedelta(days=1)
CAME_BACK_DAYS = 30
FORGOTTEN = timedelta(days=30)
FOREVER = datetime.max - timedelta(days=60)


@dataclass(frozen=True)
class Episode:
    series: str
    place: str
    block: str
    lat: float
    lng: float
    start: datetime
    end: datetime | None  # None while open
    reports: int
    outcome: str  # what the city meant when it closed this
    back: bool  # started 1 to 30 days after the previous problem here closed
    returned: bool = False  # the next problem here started 1 to 30 days after this one closed
    run: int = 0  # how many times in a row it had come back by now


def _believable_ends(group: list[Report], as_of: datetime) -> list[datetime]:
    """When each report stopped being a problem. `group` is one place, oldest first.

    Cities forget to close some reports. If one has been open for a month and a later report at the same
    place was closed, that later closing counts for both.
    """
    ends, next_closing = [], FOREVER
    for report in reversed(group):
        forgotten = report.closed is None and as_of - report.opened > FORGOTTEN
        ends.append(report.closed or (next_closing if forgotten else FOREVER))
        if report.closed:
            next_closing = min(next_closing, report.closed)
    return ends[::-1]


def end_of(day: date) -> datetime:
    return datetime.combine(day, time.max)


def merge(reports: list[Report], as_of: datetime | None = None) -> list[Episode]:
    """`as_of` is the moment the reports describe. Leave it out to use their newest date."""
    as_of = as_of or max((max(r.opened, r.closed or r.opened) for r in reports), default=FOREVER)
    ordered = sorted(reports, key=lambda r: (r.place, r.opened, r.closed or FOREVER))
    episodes = []
    for _, group in groupby(ordered, key=lambda r: r.place):
        here = list(group)
        problems: list[tuple[list[Report], datetime, str]] = []
        for report, end in zip(here, _believable_ends(here, as_of)):
            if problems and report.opened <= problems[-1][1] + SAME_PROBLEM:
                members, until, note = problems[-1]
                members.append(report)
                if end > until or (end == until and report.closed):
                    problems[-1] = (members, end, report.note)
            else:
                problems.append(([report], end, report.note))
        backs = [False] + [(now[0][0].opened.date() - before[1].date()).days <= CAME_BACK_DAYS for before, now in zip(problems, problems[1:])]
        run = 0
        for (members, end, note), back, returned in zip(problems, backs, backs[1:] + [False]):
            first, run = members[0], run + 1 if back else 0
            episodes.append(Episode(first.series, first.place, first.block, first.lat, first.lng, first.opened,
                                    None if end == FOREVER else end, len(members), outcome(note), back, returned, run))
    return episodes


def load(cache: Path, series) -> list[Report]:
    return read(json.loads((cache / f"{series.id}.json").read_text()), series)


def read(rows: list[dict], series) -> list[Report]:
    """The newest report tells us when the city's records were taken."""
    reports = to_reports(rows, series, datetime.max)
    now = max((r.opened for r in reports), default=datetime.max)
    return [replace(r, closed=None) if r.closed and r.closed > now else r for r in reports]


def main() -> None:
    parser = argparse.ArgumentParser(description="How many closed problems were reported again within 30 days?")
    parser.add_argument("cache", type=Path)
    parser.add_argument("--from", dest="start", type=date.fromisoformat, required=True)
    parser.add_argument("--to", dest="stop", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    for series in SERIES:
        reports, floods = drop_floods(load(args.cache, series))
        closed = [e for e in merge(without_duplicates(reports)) if e.end and args.start <= e.end.date() <= args.stop]
        back = sum(e.returned for e in closed)
        print(f"{series.id:14} {back:6} of {len(closed):6} = {back / max(1, len(closed)):.0%}  left out: {len(floods)}")


if __name__ == "__main__":
    main()
