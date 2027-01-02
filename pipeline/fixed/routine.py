"""Places that come back on the same weekday, again and again. That looks like a routine, such as a pickup day, not a failed fix."""

from collections import Counter
from datetime import date
from itertools import groupby
from math import comb

from .episodes import Episode

MIN_TIMES = 8
MOSTLY = 0.5
CHANCE = 1e-4  # thousands of places are tested every day, so one in a thousand would not be rare enough


def _by_chance(n: int, k: int, p: float) -> float:
    """How often a place with `n` problems would have `k` or more of them on a weekday that usually gets a share `p`."""
    return sum(comb(n, i) * p**i * (1 - p) ** (n - i) for i in range(k, n + 1))


def weekly(episodes: list[Episode], day0: date) -> dict[str, int]:
    """Each such place and its weekday: 1 is Monday, 7 is Sunday. Compared with how busy that weekday is everywhere."""
    recent = [e for e in episodes if e.start.date() >= day0]
    usual = Counter(e.start.isoweekday() for e in recent)
    found = {}
    for place, group in groupby(recent, key=lambda e: e.place):
        days = Counter(e.start.isoweekday() for e in group)
        n, (day, k) = days.total(), days.most_common(1)[0]
        if n >= MIN_TIMES and k >= MOSTLY * n and _by_chance(n, k, usual[day] / len(recent)) < CHANCE:
            found[place] = day
    return found
