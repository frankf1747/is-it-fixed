"""Download reports from the four cities' public data sites."""

import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from http.client import HTTPException
from pathlib import Path

from .series import CITIES, SERIES, City, Series

PAGE = 50_000
TRIES = 3
LA_CATALOG = "https://data.lacity.org/api/catalog/v1?" + urllib.parse.urlencode(
    {"domains": "data.lacity.org", "search_context": "data.lacity.org", "q": "MyLA311 Cases", "limit": 50}
)

LA_NAME = re.compile(r"MyLA311 Cases (?:[A-Z][a-z]+ )?(20\d\d)(?: to (?:[A-Z][a-z]+ )?(20\d\d))?")


class MissingDataset(Exception):
    """The city has not published a dataset we need."""


class Blocked(Exception):
    """The data site refused us. Stop, never work around it."""


def get_json(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": "is-it-fixed"})
    for attempt in range(1, TRIES + 1):
        try:
            with urllib.request.urlopen(request, timeout=55) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                raise Blocked(f"{urllib.parse.urlsplit(url).netloc} answered {error.code}") from error
            if error.code < 500 or attempt == TRIES:
                raise
        except (OSError, HTTPException, json.JSONDecodeError):  # no answer, or one that broke off partway
            if attempt == TRIES:
                raise
        time.sleep(2 * attempt)


def build_query(city: City, series: Series, since: date, limit: int, offset: int) -> str:
    fields = {
        "id": city.id_f, "opened": city.opened_f, "closed": city.closed_f, "address": city.address_f,
        "lat": city.lat_f, "lng": city.lng_f, "note": city.note_f, "zip": city.zip_f,
    }
    columns = ", ".join(f if f == name else f"{f} as {name}" for name, f in fields.items() if f)
    return (
        f"select {columns} where {series.where}"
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
    for dataset in city.datasets or la_datasets(since, today, fetch_la_catalog()):
        offset = 0
        while True:
            query = build_query(city, series, since, PAGE, offset)
            url = f"https://{city.domain}/resource/{dataset}.json?" + urllib.parse.urlencode({"$query": query})
            page = get_json(url)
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
