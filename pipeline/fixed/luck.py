"""Is a neighborhood really different, or did it draw a few unlucky buildings?

One building can report the same problem twenty times, so counting reports as if they were
independent finds "patterns" everywhere. Both tests here count buildings instead.
"""

from collections import defaultdict
from math import sqrt

import numpy as np

MIN_NEW, MIN_BACK = 10, 5
CHANCE = 0.004
DRAWS = 4000
CLEAR = 2.58  # standard errors: luck alone passes 1 time in 100


def unusual(places: list[tuple[str | None, int, int]]) -> set[str]:
    """`places` holds (neighborhood, new problems, repeats) for every place in the city.

    Returns the neighborhoods with more repeats than all but 1 in 250 random groups of as many places from the same city.
    """
    new, back = sum(n for _, n, _ in places), sum(b for _, _, b in places)
    if not back or back == new:
        return set()
    usual = back / new
    extra = np.array([b - usual * n for _, n, b in places])
    groups = defaultdict(list)
    for i, (area, _, _) in enumerate(places):
        if area is not None:
            groups[area].append(i)
    rng = np.random.default_rng(0)  # the same data always gives the same map
    found = set()
    for area, members in groups.items():
        above = extra[members].sum()
        if sum(places[i][1] for i in members) < MIN_NEW or sum(places[i][2] for i in members) < MIN_BACK or above <= 0:
            continue
        if above < 2 * extra.std() * sqrt(len(members)):
            continue  # far too ordinary to be worth drawing for
        by_luck = sum(int((rng.choice(extra, (DRAWS // 10, len(members))).sum(axis=1) >= above).sum()) for _ in range(10))
        if (by_luck + 1) / (DRAWS + 1) < CHANCE:
            found.add(area)
    return found


def _share(places: list[tuple[int, int]]) -> tuple[float, float]:
    """The share of new problems that are repeats, and how far off it could be."""
    new = sum(n for n, _ in places)
    share = sum(b for _, b in places) / new
    between = sum((b - share * n) ** 2 for n, b in places) * len(places) / max(1, len(places) - 1)
    return share, max(between, new * share * (1 - share)) / new**2


def clear_change(before: list[tuple[int, int]], now: list[tuple[int, int]]) -> bool:
    """Whether a neighborhood's share moved by more than its own buildings could by luck. Pairs are (new, repeats) per place."""
    if not sum(n for n, _ in before) or not sum(n for n, _ in now):
        return False
    (was, off_was), (is_, off_is) = _share(before), _share(now)
    return abs(is_ - was) > CLEAR * sqrt(off_was + off_is)
