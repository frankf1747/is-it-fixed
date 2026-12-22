"""Small builders so tests read like the situations they describe."""

from datetime import datetime, timedelta

from fixed.clean import Report, block_label, place_key, to_reports
from fixed.series import SERIES

HEAT = next(s for s in SERIES if s.id == "nyc-heat")
ADDRESS = "610 WEST  145 STREET"


def when(text):
    return datetime.fromisoformat(text) if text else None


def rep(opened, closed=None, address=ADDRESS, series="nyc-heat", lat=40.8261, lng=-73.9502, note=""):
    return Report(series, place_key(address, None), block_label(address), lat, lng,
                  when(opened), when(closed), note)


def row(opened="2026-12-01", closed=None, address=ADDRESS, lat="40.8261", lng="-73.9502"):
    return {"id": "1", "opened": opened, "closed": closed, "address": address, "lat": lat, "lng": lng}


def one_report(opened, closed, now):
    return to_reports([row(opened, closed)], HEAT, now)[0]


def reports_at(address, n):
    start = datetime(2026, 12, 1)
    return [rep((start + timedelta(minutes=i)).isoformat(), address=address) for i in range(n)]


def reports_spread(n):
    start = datetime(2026, 12, 1)
    return [rep((start + timedelta(minutes=i)).isoformat(), address=f"{i + 1} ELM STREET") for i in range(n)]
