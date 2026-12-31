"""Download reports from the four cities' public data sites."""

import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from itertools import product
from pathlib import Path

from .series import CITIES, SERIES, City, Series

PAGE = 50_000
TRIES = 3
MONTH = {"timeout": 30, "tries": 4}  # a month answers in seconds or stalls, so ask again sooner
COPIES = 10  # times to ask before accepting that only an old copy is on offer
OLD_HOURS = 12  # Chicago's copies are always an hour or two apart; New York's can be a day
LA_CATALOG = "https://data.lacity.org/api/catalog/v1?" + urllib.parse.urlencode(
    {"domains": "data.lacity.org", "search_context": "data.lacity.org", "q": "MyLA311 Cases", "limit": 50}
)

LA_NAME = re.compile(r"MyLA311 Cases (?:[A-Z][a-z]+ )?(20\d\d)(?: to (?:[A-Z][a-z]+ )?(20\d\d))?")


class MissingDataset(Exception):
    """The city has not published a dataset we need."""


class Blocked(Exception):
    """The data site refused us. Stop, never work around it."""


class OldCopy(Exception):
    """The data site has newer data, but kept answering from an old copy."""


def _is_old(headers) -> bool:
    refreshed = headers.get("X-SODA2-Secondary-Last-Modified")
    if headers.get("X-SODA2-Data-Out-Of-Date") != "true" or not refreshed:
        return False
    return (datetime.now(timezone.utc) - parsedate_to_datetime(refreshed)).total_seconds() > OLD_HOURS * 3600


def get_json(url: str, timeout: int = 55, tries: int = TRIES):
    """The answer from an up-to-date copy. The site picks a copy each time, so asking again usually finds one."""
    for _ in range(COPIES):
        data, old = _ask(url, timeout, tries)
        if not old:
            return data
        time.sleep(3)
    raise OldCopy(urllib.parse.urlsplit(url).netloc)


def _ask(url: str, timeout: int, tries: int):
    request = urllib.request.Request(url, headers={"User-Agent": "is-it-fixed"})
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read()), _is_old(response.headers)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                raise Blocked(f"{urllib.parse.urlsplit(url).netloc} answered {error.code}") from error
            if error.code < 500 or attempt == tries:
                raise
        except (OSError, HTTPException, json.JSONDecodeError):  # no answer, or one that broke off partway
            if attempt == tries:
                raise
        time.sleep(2 * attempt)


def months(since: date, today: date) -> list[tuple[date | None, date | None]]:
    """Everything before the year `since` is in, then each month to today. The last one has no end."""
    starts = [date(year, month, 1) for year in range(since.year, today.year + 1) for month in range(1, 13)]
    starts = [None] + [start for start in starts if start <= today]
    return list(zip(starts, starts[1:] + [None]))


def build_query(city: City, series: Series, since: date, limit: int, offset: int,
                opened: tuple[date | None, date | None] = (None, None)) -> str:
    fields = {
        "id": city.id_f, "opened": city.opened_f, "closed": city.closed_f, "address": city.address_f,
        "lat": city.lat_f, "lng": city.lng_f, "note": city.note_f, "zip": city.zip_f,
    }
    columns = ", ".join(f if f == name else f"{f} as {name}" for name, f in fields.items() if f)
    first, end = opened
    between = (f" and {city.opened_f}>='{first}'" if first else "") + (f" and {city.opened_f}<'{end}'" if end else "")
    return (
        f"select {columns} where {series.where}{between}"
        f" and ({city.opened_f}>='{since}' or {city.closed_f}>='{since}')"
        f" order by {city.id_f} limit {limit} offset {offset}"
    )


def la_datasets(since: date, today: date, catalog: list[dict]) -> tuple[str, ...]:
    """Los Angeles publishes one dataset per year. Return those covering the window.

    The new year's dataset can appear days late. Until then last year's will do: the daily check
    pauses the maps once its newest report is too old.
    """
    by_year = {}
    for entry in catalog:
        if name := LA_NAME.fullmatch(entry["name"].strip()):
            first, last = int(name[1]), int(name[2] or name[1])
            by_year.update(dict.fromkeys(range(first, last + 1), entry["id"]))
    needed = [year for year in range(since.year, today.year + 1) if year < today.year or year in by_year]
    for year in needed:
        if year not in by_year:
            raise MissingDataset(f"No Los Angeles dataset for {year}")
    if not needed:
        raise MissingDataset(f"No Los Angeles dataset for {today.year}")
    return tuple(dict.fromkeys(by_year[year] for year in needed))


def fetch_la_catalog() -> list[dict]:
    return [{"id": r["resource"]["id"], "name": r["resource"]["name"]} for r in get_json(LA_CATALOG)["results"]]


def fetch_series(series: Series, since: date, today: date) -> list[dict]:
    city = CITIES[series.city]
    rows: list[dict] = []
    parts, patience = (months(since, today), MONTH) if city.by_month else ([(None, None)], {})
    datasets = city.datasets or la_datasets(since, today, fetch_la_catalog())
    for dataset, opened in product(datasets, parts):
        offset = 0
        while True:
            query = build_query(city, series, since, PAGE, offset, opened)
            url = f"https://{city.domain}/resource/{dataset}.json?" + urllib.parse.urlencode({"$query": query})
            page = get_json(url, **patience)
            rows += page
            if len(page) < PAGE:
                break
            offset += PAGE
    return rows


def fetch_all(since: date, today: date) -> dict[str, list[dict] | Exception]:
    """Every series, six at a time. A failed series holds its error, not an empty list."""
    blocked: set[str] = set()

    def one(series: Series):
        if series.city in blocked:
            return Blocked(f"{series.city} already refused us today")
        try:
            return fetch_series(series, since, today)
        except Blocked as error:
            blocked.add(series.city)
            return error
        except Exception as error:  # one broken city must not stop the others
            return error

    with ThreadPoolExecutor(6) as pool:
        return dict(zip((s.id for s in SERIES), pool.map(one, SERIES)))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--since", type=date.fromisoformat, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    failed = False
    for series_id, rows in fetch_all(args.since, date.today()).items():
        if isinstance(rows, Exception):
            failed = True
            print(f"{series_id:14} FAILED {rows!r}")
            continue
        (args.out / f"{series_id}.json").write_text(json.dumps(rows))
        opened = sorted(r["opened"] for r in rows if r.get("opened"))
        print(f"{series_id:14} {len(rows):7}  {opened[0][:10] if opened else '-'} to {opened[-1][:16] if opened else '-'}")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
