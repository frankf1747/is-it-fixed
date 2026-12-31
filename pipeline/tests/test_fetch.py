import json
import re
import urllib.error
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import format_datetime
from http.client import IncompleteRead

import pytest

from fixed import fetch
from fixed.fetch import Blocked, MissingDataset, build_query, fetch_series, la_datasets
from fixed.series import CITIES, SERIES

CATALOG = [
    {"id": "73a2-6ar5", "name": "MyLA311 Cases March 2025 to December 2025"},
    {"id": "2cy6-i7zn", "name": "MyLA311 Cases 2026"},
]


def series(series_id):
    return next(s for s in SERIES if s.id == series_id)


def test_type_match_ignores_case():
    q = build_query(CITIES["nyc"], series("nyc-heat"), date(2026, 6, 24), 50000, 0)
    assert "lower(complaint_type)='heat/hot water'" in q


def test_old_cases_that_closed_recently_are_included():
    q = build_query(CITIES["chi"], series("chi-potholes"), date(2026, 6, 24), 50000, 0)
    assert "created_date>='2026-06-24'" in q
    assert "closed_date>='2026-06-24'" in q
    assert " or " in q.lower()


def test_la_uses_every_year_in_the_window():
    assert la_datasets(date(2025, 12, 1), date(2026, 5, 1), CATALOG) == ("73a2-6ar5", "2cy6-i7zn")


def test_la_uses_last_year_until_the_new_dataset_appears():
    """On January 1 the new year's dataset doesn't exist yet. The daily check pauses the map once the old one is 4 days stale."""
    assert la_datasets(date(2026, 7, 5), date(2027, 1, 1), CATALOG) == ("2cy6-i7zn",)


def test_la_missing_an_older_year_is_an_error_not_a_short_history():
    with pytest.raises(MissingDataset, match="2024"):
        la_datasets(date(2024, 12, 1), date(2025, 2, 1), CATALOG)


def test_la_lookalike_datasets_are_ignored():
    copies = [{"id": "aaaa-aaaa", "name": "MyLA311 Cases 2026 (Filtered)"}, {"id": "bbbb-bbbb", "name": "Copy of MyLA311 Cases 2026"}]
    assert la_datasets(date(2026, 1, 5), date(2026, 5, 1), CATALOG + copies) == la_datasets(date(2026, 1, 5), date(2026, 5, 1), CATALOG)


def test_series_ids_are_unique_and_point_at_real_cities():
    assert len({s.id for s in SERIES}) == len(SERIES) == 17
    assert all(s.city in CITIES for s in SERIES)


def test_every_page_is_read_and_fields_get_common_names(monkeypatch):
    rows = [{"id": str(i), "opened": "2026-12-01T00:00:00.000"} for i in range(5)]
    offsets = []

    def fake_get(url):
        offset = int(url.rsplit("offset+", 1)[1])
        offsets.append(offset)
        return rows[offset : offset + 2]

    monkeypatch.setattr(fetch, "get_json", fake_get)
    monkeypatch.setattr(fetch, "PAGE", 2)
    got = fetch_series(series("nyc-rats"), date(2026, 6, 24), date(2026, 12, 21))
    assert [r["id"] for r in got] == ["0", "1", "2", "3", "4"]
    assert offsets == [0, 2, 4]


@pytest.mark.parametrize("code", [403, 429])
def test_a_refusal_stops_at_once(monkeypatch, code):
    calls = []

    def refuse(request, timeout):
        calls.append(request.full_url)
        raise urllib.error.HTTPError(request.full_url, code, "no", {}, None)

    monkeypatch.setattr(fetch.urllib.request, "urlopen", refuse)
    with pytest.raises(Blocked):
        fetch.get_json("https://example.test/a.json")
    assert len(calls) == 1


def test_a_city_that_refused_us_is_not_asked_again_that_day(monkeypatch):
    asked = []

    def refuse(series, since, today):
        asked.append(series.city)
        raise Blocked("no")

    monkeypatch.setattr(fetch, "fetch_series", refuse)
    monkeypatch.setattr(fetch, "ThreadPoolExecutor", lambda n: ThreadPoolExecutor(1))
    out = fetch.fetch_all(date(2026, 6, 24), date(2026, 12, 21))
    assert sorted(asked) == ["chi", "la", "nyc", "sf"] and all(isinstance(e, Blocked) for e in out.values())


class Drops:
    """An answer whose connection breaks while it is being read."""

    headers = {}

    def __init__(self, error):
        self.error = error

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def read(self):
        if self.error:
            raise self.error
        return b"[1]"


DROPS = [ConnectionResetError(104, "Connection reset by peer"), IncompleteRead(b"[")]


@pytest.mark.parametrize("error", DROPS)
def test_a_connection_that_drops_partway_is_tried_again(monkeypatch, error):
    answers = [Drops(error), Drops(None)]
    monkeypatch.setattr(fetch.urllib.request, "urlopen", lambda *_, **__: answers.pop(0))
    monkeypatch.setattr(fetch.time, "sleep", lambda _: None)
    assert fetch.get_json("https://example.test/a.json") == [1]


@pytest.mark.parametrize("error", DROPS)
def test_a_connection_that_keeps_dropping_gives_up(monkeypatch, error):
    tries = []
    monkeypatch.setattr(fetch.urllib.request, "urlopen", lambda *_, **__: tries.append(1) or Drops(error))
    monkeypatch.setattr(fetch.time, "sleep", lambda _: None)
    with pytest.raises(type(error)):
        fetch.get_json("https://example.test/a.json")
    assert len(tries) == fetch.TRIES


def cases(first, last, closed_after=20):
    """One case a day, each closed `closed_after` days later."""
    days = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    return [{"id": str(d), "opened": f"{d}T09:30:00.000", "closed": f"{d + timedelta(days=closed_after)}T10:00:00.000"} for d in days]


def answers(rows, asked, stall=()):
    """A stand-in for Los Angeles: applies the date limits in the request, and can stall on chosen requests."""

    def urlopen(request, timeout):
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)["$query"][0]
        asked.append(q)
        if len(asked) in stall:
            raise TimeoutError("The read operation timed out")
        after = re.findall(r"(createddate|closeddate)>='([\d-]+)'", q)
        before = re.findall(r"createddate<'([\d-]+)'", q)
        name = {"createddate": "opened", "closeddate": "closed"}
        keep = []
        for r in rows:
            limits = [r[name[f]] >= d for f, d in after]
            if " or " in q:  # (opened since or closed since), after any other limits
                limits = [all(limits[:-2]), any(limits[-2:])]
            if all(limits) and all(r["opened"] < d for d in before):
                keep.append(r)
        return Answer(keep)

    return urlopen


class Answer:
    def __init__(self, rows, headers=None):
        self.rows, self.headers = rows, headers or {}

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def read(self):
        return json.dumps(self.rows).encode()


SINCE, TODAY = date(2026, 6, 24), date(2026, 12, 21)


def la(monkeypatch, rows, stall=()):
    asked = []
    monkeypatch.setattr(fetch, "fetch_la_catalog", lambda: CATALOG)
    monkeypatch.setattr(fetch.time, "sleep", lambda _: None)
    monkeypatch.setattr(fetch.urllib.request, "urlopen", answers(rows, asked, stall))
    return fetch_series(series("la-dumping"), SINCE, TODAY), asked


def test_los_angeles_is_asked_a_month_at_a_time_and_nothing_is_lost_or_doubled(monkeypatch):
    rows = cases(date(2025, 11, 1), TODAY)
    got, asked = la(monkeypatch, rows)
    wanted = [r["id"] for r in rows if r["opened"] >= str(SINCE) or r["closed"] >= str(SINCE)]
    assert sorted(r["id"] for r in got) == wanted
    assert len(asked) == 13  # before this year, then January to December


def test_a_very_old_case_that_closed_recently_is_kept(monkeypatch):
    old = {"id": "old", "opened": "2025-03-02T09:00:00.000", "closed": "2026-12-01T09:00:00.000"}
    assert la(monkeypatch, [old])[0] == [old]


def test_only_the_month_that_stalled_is_asked_again(monkeypatch):
    rows = cases(date(2026, 1, 1), TODAY)
    got, asked = la(monkeypatch, rows, stall=(5, 6))
    assert len(asked) == 15 and asked[4] == asked[5] == asked[6]
    assert len({r["id"] for r in got}) == len(got)


def test_other_cities_still_get_one_request(monkeypatch):
    asked = []
    monkeypatch.setattr(fetch, "get_json", lambda url: asked.append(url) or [])
    fetch_series(series("nyc-heat"), SINCE, TODAY)
    assert len(asked) == 1


def copy(rows, hours, behind=True):
    """An answer from a copy of the data last refreshed `hours` ago, which says whether a newer one exists."""
    then = datetime.now(timezone.utc) - timedelta(hours=hours)
    return Answer(rows, {"X-SODA2-Data-Out-Of-Date": str(behind).lower(),
                         "X-SODA2-Secondary-Last-Modified": format_datetime(then, usegmt=True)})


def ask(monkeypatch, *copies):
    left = list(copies)
    monkeypatch.setattr(fetch.urllib.request, "urlopen", lambda *_, **__: left.pop(0) if len(left) > 1 else left[0])
    monkeypatch.setattr(fetch.time, "sleep", lambda _: None)
    return fetch.get_json("https://example.test/a.json")


def test_yesterdays_copy_is_asked_again(monkeypatch):
    """New York answers from two copies, and one can be a day behind. That looked like reports had suddenly dropped."""
    old, new = copy(["old"], 25), copy(["new"], 1, behind=False)
    assert ask(monkeypatch, old, old, old, old, new) == ["new"]


def test_a_copy_an_hour_behind_is_fine(monkeypatch):
    assert ask(monkeypatch, copy(["an hour old"], 2)) == ["an hour old"]


def test_the_newest_copy_is_fine_however_old_it_is(monkeypatch):
    assert ask(monkeypatch, copy(["newest there is"], 90, behind=False)) == ["newest there is"]


def test_only_ever_getting_an_old_copy_is_an_error(monkeypatch):
    with pytest.raises(fetch.OldCopy):
        ask(monkeypatch, copy(["old"], 25))
