"""Turn raw rows into reports: one spelling per place, no exact addresses, believable dates."""

import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta
from math import isfinite

from .series import Series

FLOOD_REPORTS = 200
FLOOD_SHARE = 0.10
FLOOD_DAYS = 28


@dataclass(frozen=True)
class Report:
    series: str
    place: str
    block: str
    lat: float
    lng: float
    opened: datetime
    closed: datetime | None  # None while open
    note: str


def _street(address: str) -> str:
    text = address.upper().split(" : ")[-1]
    text = re.split(r", (?:SAN FRANCISCO|LOS ANGELES)\b", text)[0]
    text = re.sub(r", \d{5}$", "", text.replace(", VIRTUAL", ""))
    return re.sub(r"\s+", " ", text).strip()


def place_key(address: str, zip_code: str | None) -> str | None:
    street = _street(address or "")
    return f"{street}|{zip_code or ''}" if street else None


def _title(text: str) -> str:
    return " ".join(word.capitalize() for word in text.split())


_ORDINAL = r"(?!\d+(?:ST|ND|RD|TH)\b)"
_HOUSE = re.compile(_ORDINAL + r"(\d+)(?:-(\d+))?(?:-?[A-Z]+\d*)?(?: \d/\d)? (.*[A-Z].*)$")
_STREET_TYPE = r"(?:ST|STREET|AVE?|AVENUE|BLVD|RD|ROAD|DR|DRIVE|WAY|PL|PLACE|LN|LANE|CT|TER)"
_HOUSE_INSIDE = re.compile(r"(?!HWY|I-)\D+ (\d+ (?:\S+ )+" + _STREET_TYPE + ")$")  # GRATTAN PLAYGROUND 1180 STANYAN ST
_UNIT = re.compile(r" (?:(?:APT|UNIT|STE|SUITE|ROOM|RM|SPC|SPACE|PH|LOT|FLOOR|BSMT|BLDG|TRLR|REAR)\b|#).*$")


def _house(part: str) -> str | None:
    """`1250 MAIN ST APT 4` becomes `1200 block of Main St`. None when there is no house number."""
    if not (match := _HOUSE.match(part)):
        return None
    first, second, name = match.groups()
    name = _title(re.sub(r"(?: NY)? \d{5}$", "", _UNIT.sub("", name)))
    if second and len(second) <= 2:  # Queens style: 30-70 is house 70 on block 30
        return f"{first}-00 block of {name}"
    return f"{int(first) // 100 * 100} block of {name}"


def block_label(address: str) -> str:
    """What we publish instead of an address. Built only from parts we recognize, so nothing slips through."""
    street = _street(address).replace(", JR ", " JR ")
    crossing = street.startswith("INTERSECTION ")
    parts = street.removeprefix("INTERSECTION ").split(", ")
    if not crossing:
        parts = re.split(r" (?:&|AND) ", parts[0]) + parts[1:] if re.search(r" (?:&|AND) ", parts[0]) else parts
        crossing = len(re.split(r" (?:&|AND) ", street.split(", ")[0])) == 2
    if crossing and len(parts) > 1:
        a, b = re.sub(_ORDINAL + r"^\d+ (?=.*[A-Z])", "", parts[0]), parts[1]
        if b.startswith("END"):
            dead_end = re.search(r"\((\d+) BLOCK OF\)", b)
            return f"{int(dead_end[1])} block of {_title(a)}" if dead_end else _title(a)
        if not _HOUSE.match(b):
            return " & ".join(_title(side) for side in (a, b) if re.search("[A-Z]{2}|^[A-Z]$", side))
    if re.match(r"-\d+ ", street):  # New York writes -999 for "no number"
        return _title(re.sub(r"^-\d+ ", "", parts[0]))
    if label := next((label for part in parts if (label := _house(part))), None):
        return label
    if inside := _HOUSE_INSIDE.match(parts[0]):
        return _house(inside[1]) or "Unnamed place"
    has_name = re.search("[A-Z]", parts[0]) and not re.search(r"\d\.\d", parts[0])  # some "addresses" are coordinates
    return _title(parts[0]) if has_name else "Unnamed place"


def _one_spot(address: str, label: str) -> bool:
    """A house number or a crossing. A whole street or park is too big to say the same problem came back."""
    return " block of " in label or " & " in label or _street(address).startswith("INTERSECTION ")


def _moment(text: str) -> datetime:
    """The cities write local times. If one starts to name its time zone, the clock time still counts."""
    return datetime.fromisoformat(text).replace(tzinfo=None)


def _report(row: dict, series: Series, now: datetime) -> Report | None:
    address = row.get("address") or ""
    place = place_key(address, row.get("zip"))
    lat, lng = float(row.get("lat") or 0), float(row.get("lng") or 0)
    label = block_label(address)
    if not (place and _one_spot(address, label) and lat and lng and isfinite(lat) and isfinite(lng) and row.get("opened")):
        return None
    opened = _moment(row["opened"])
    closed = _moment(row["closed"]) if row.get("closed") else None
    if closed and not opened <= closed <= now:
        closed = None
    return Report(series.id, place, label, lat, lng, opened, closed, str(row.get("note") or ""))


def to_reports(rows: list[dict], series: Series, now: datetime) -> list[Report]:
    """Leaves out rows without an exact enough address, a spot or a date. One unreadable row never stops the rest."""
    reports = []
    for row in rows:
        try:
            report = _report(row, series, now)
        except (AttributeError, KeyError, OverflowError, TypeError, ValueError):
            continue
        if report:
            reports.append(report)
    return reports


def drop_floods(reports: list[Report]) -> tuple[list[Report], list[str]]:
    """Leave out a single address that would drown the rest of its series."""
    if not reports:
        return [], []
    since = max(r.opened for r in reports) - timedelta(days=FLOOD_DAYS)
    recent = Counter(r.place for r in reports if r.opened >= since)
    total = sum(recent.values())
    floods = [p for p, n in recent.items() if n > FLOOD_REPORTS and n > FLOOD_SHARE * total]
    return [r for r in reports if r.place not in floods], floods
