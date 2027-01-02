"""One command: download, measure, and write everything the site needs."""

import argparse
import json
import os
import traceback
from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from pathlib import Path
from urllib.error import HTTPError

from .areas import AreaIndex
from .clean import Report, drop_floods
from .episodes import end_of, merge, read
from .forecast import (add_scores, busiest, forecast, known_on, new_scores, read_ledger, read_scores, still_waiting,
                       write_ledger)
from .fetch import MissingDataset, OldCopy, fetch_all, get_json
from .guard import HELD, check, read_held, write_held
from .outcomes import without_duplicates
from .routine import weekly
from .series import CITIES, SERIES, Series
from .steps import front, lead_city, next_steps, proof
from .summarize import HISTORY_DAYS, block_spots, forecast_entry, numbers, places_file, repeats_file, series_file

ROOT = Path(__file__).resolve().parents[2]
GEO = ROOT / "site" / "public" / "geo"
UNREADABLE = "Something in this data couldn't be read"


def last_complete_day(reports: list[Report], today: date) -> date:
    """The day before the newest report. Never later than yesterday, whatever date a city typed."""
    return min(max(r.opened for r in reports).date(), today) - timedelta(days=1)


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))


def why_not(error: Exception) -> str:
    """What a visitor needs to know, without technical detail."""
    if isinstance(error, MissingDataset):
        return "The city hasn't published this year's data yet"
    if isinstance(error, OldCopy):
        return "The city's data site only offered an old copy"
    return "The city's data site didn't answer"


def _read_safely(rows: list[dict], series: Series) -> list[Report] | None:
    try:
        return read(rows, series)
    except Exception:  # one series must never stop the other sixteen
        traceback.print_exc()
        return None


def _measure(series: Series, reports: list[Report], areas: AreaIndex, as_of: date, saved: list[dict],
             past_scores: list[dict], keeps_ledger: bool, located: float) -> dict:
    """Everything the page needs about one healthy series. `saved` holds its forecast lists so far."""
    kept, floods = drop_floods(reports)
    episodes = merge(without_duplicates(kept), end_of(as_of))
    spots = block_spots(episodes)
    ours = forecast(kept, episodes, areas.find, as_of)
    print(f"{series.id:14} as of {as_of}  {len(episodes):7} problems  left out: {len(floods)}  forecast: {ours.mode}, {len(ours.rows)} flagged")
    todays = [r for r in saved if r["made_on"] == str(as_of)]
    make = ours.rows if keeps_ledger and not todays else []
    ours = replace(ours, rows=todays or ours.rows)  # the page shows the list we saved, never a newer guess
    lists = saved + make
    waiting = still_waiting(lists if keeps_ledger else ours.rows, ours.mode, episodes, as_of)
    done = {(r["made_on"], r["series"], r["days"]) for r in past_scores}
    scored = new_scores(series.id, saved, kept, as_of, done)
    summary = series_file(series, episodes, areas, as_of, busiest(waiting, areas.find))
    since = min((r["made_on"] for r in lists), default=None)
    picks = frozenset(e.place for e in waiting if e.end and e.end.date() == as_of)
    routines = weekly(episodes, as_of - timedelta(days=HISTORY_DAYS))
    summary["next"] = next_steps(series, episodes, picks, spots, as_of, routines)
    summary["proof"] = proof(series, episodes, spots, as_of, routines)
    linked = [p for found in summary["next"].values() for p in found["places"]] + [summary["proof"] or {}]
    dots = places_file(series, episodes, as_of, frozenset(e.place for e in waiting), spots, frozenset(p["key"] for p in linked if p), routines)
    return {
        "summary": summary, "dots": dots,
        "list": make, "scored": scored,
        "entry": {**numbers(summary, episodes, as_of), "located": round(located, 2), "trend": summary["trend"],
                  "forecast": forecast_entry(series, ours, past_scores + scored, since, as_of)},
    }


def publish(feed: dict[str, list[dict] | Exception], out: Path, now: datetime,
            previous: Callable[[str], dict | None], as_of: date | None = None,
            ledger: Path | None = None, scores: Path | None = None, paused: Path | None = None) -> None:
    """Measure every series and write the site's files. A series that looks wrong keeps its last good files."""
    files: dict[str, dict] = {}
    index = []
    held = read_held(paused)
    past_scores = read_scores(scores) if scores else []
    lists: dict[Path, list[dict]] = {}
    scored: list[dict] = []
    fronts: dict[str, dict | None] = {}
    for city in CITIES:
        series_here = [s for s in SERIES if s.city == city]
        loaded = {s: _read_safely(feed[s.id], s) for s in series_here if isinstance(feed[s.id], list)}
        everything = [r for reports in loaded.values() for r in reports or ()]
        city_as_of = as_of or (last_complete_day(everything, now.date()) if everything else None)
        areas = AreaIndex(GEO / f"{city}.geojson")
        places, proofs = {}, {}
        for series in series_here:
            problem, good = None, None
            reports = known_on(loaded[series], city_as_of) if loaded.get(series) else []
            if series.id in held:
                problem = held[series.id]["reason"]
            elif isinstance(feed[series.id], Exception):
                problem = why_not(feed[series.id])
            elif loaded[series] is None:
                problem = UNREADABLE
            elif not reports:
                problem = "The city's reports had no usable address or date" if feed[series.id] else "The city sent no reports"
            elif problem := check(reports, city_as_of, now.date()):
                if problem in HELD:
                    held[series.id] = {"series": series.id, "since": str(city_as_of), "reason": problem}
            else:
                saved = [r for path in sorted(ledger.glob(f"*-{series.id}.csv")) for r in read_ledger(path)] if ledger else []
                try:
                    good = _measure(series, reports, areas, city_as_of, saved, past_scores, bool(ledger),
                                    len(loaded[series]) / len(feed[series.id]))
                except Exception:  # one series must never stop the other sixteen
                    traceback.print_exc()
                    problem = UNREADABLE
            if good:
                summary, dots, shown, entry = good["summary"], good["dots"], str(city_as_of), good["entry"]
                scored += good["scored"]
                proofs[series.problem] = summary["proof"]
                if good["list"]:
                    lists[ledger / f"{city_as_of}-{series.id}.csv"] = good["list"]
            else:
                detail = f"  ({feed[series.id]!r})" if isinstance(feed[series.id], Exception) else ""
                print(f"{series.id:14} PAUSED  {problem}{detail}")
                summary, dots = previous(f"{series.id}.json"), previous(f"{series.id}-places.json")
                shown = summary["asOf"] if summary and dots else None
                entry = {**(numbers(summary, None, None) if shown else {}), "trend": None, "forecast": None}
            if summary and dots:
                files[f"{series.id}.json"] = summary
                files[f"{series.id}-places.json"] = places[series.problem] = dots
            index.append({"id": series.id, "city": city, "problem": series.problem, "label": series.label, "noun": series.noun,
                          "asOf": shown, "status": "paused" if problem else "ok", "reason": problem, **entry})
        fronts[city] = front([e for e in index if e["city"] == city], proofs)
        if places:
            files[f"{city}-repeats.json"] = repeats_file(city, places, city_as_of or now.date())
    if paused and held:
        write_held(paused, held)
    if all(s["status"] == "paused" for s in index):
        raise SystemExit("Every series is paused. Nothing was published.")
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        write_json(out / name, data)
    for path, rows in lists.items():
        write_ledger(path, rows)
    if scores:
        add_scores(scores, scored)
    alerts = [f"The {s} list of {day} can't be matched to its places. Has LEDGER_KEY changed?"
              for day, s in sorted({(r["made_on"], r["series"]) for r in scored if r["not_found"] and not r["closed_all"]})]
    write_json(out / "index.json", {"builtAt": now.isoformat(timespec="minutes"), "lead": lead_city(fronts, index), "front": fronts,
                                    "alerts": alerts, "series": index})


def published(url: str | None) -> Callable[[str], dict | None]:
    """Reads files from the site as it is now, to keep showing them while a series is paused."""
    def get(name: str) -> dict | None:
        if not url:
            return None
        try:
            return get_json(f"{url.rstrip('/')}/{name}")
        except HTTPError as error:
            if error.code == 404:  # never published
                return None
            raise  # losing a paused map's last good day is worse than no update today
    return get


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=ROOT / "pipeline" / "cache")
    parser.add_argument("--download", action="store_true", help="fetch fresh reports into the cache first")
    parser.add_argument("--as-of", type=date.fromisoformat, help="pretend it is the morning after this day")
    parser.add_argument("--previous-url", help="where the published data files are, for series that are paused")
    parser.add_argument("--ledger", type=Path, help="folder of dated forecast lists; leave out to make none")
    parser.add_argument("--scores", type=Path, help="the file scores are added to")
    parser.add_argument("--paused", type=Path, help="the file of series a person must check before they are shown again")
    args = parser.parse_args()
    if args.ledger and not os.environ.get("LEDGER_KEY"):
        parser.error("set LEDGER_KEY first: without it, the lists would give away exact addresses")
    now = datetime.combine(args.as_of + timedelta(days=1), time(9)) if args.as_of else datetime.now()
    if args.download:
        args.cache.mkdir(parents=True, exist_ok=True)
        feed = fetch_all(now.date() - timedelta(days=HISTORY_DAYS), now.date())
        for series_id, rows in feed.items():
            if isinstance(rows, list):
                write_json(args.cache / f"{series_id}.json", rows)
    else:
        feed = {s.id: json.loads((args.cache / f"{s.id}.json").read_text()) for s in SERIES}
    publish(feed, args.out, now, published(args.previous_url), args.as_of, args.ledger, args.scores, args.paused)


if __name__ == "__main__":
    main()
