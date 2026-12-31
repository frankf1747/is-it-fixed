"""The cities and problems on the map. The only place their names are typed."""

from dataclasses import dataclass


@dataclass(frozen=True)
class City:
    id: str
    name: str
    domain: str
    datasets: tuple[str, ...]  # empty when the city publishes one per year
    id_f: str
    opened_f: str
    closed_f: str
    address_f: str
    lat_f: str
    lng_f: str
    note_f: str
    zip_f: str | None = None
    by_month: bool = False  # too slow to answer for the whole window at once


@dataclass(frozen=True)
class Series:
    id: str
    city: str
    problem: str
    label: str
    noun: str
    where: str


CITIES = {
    c.id: c
    for c in (
        City("nyc", "New York", "data.cityofnewyork.us", ("erm2-nwe9",), "unique_key",
             "created_date", "closed_date", "incident_address", "latitude", "longitude",
             "resolution_description", "incident_zip"),
        City("la", "Los Angeles", "data.lacity.org", (), "casenumber",
             "createddate", "closeddate", "locator_gis_returned_address",
             "geolocation__latitude__s", "geolocation__longitude__s", "resolution_code__c", by_month=True),
        City("chi", "Chicago", "data.cityofchicago.org", ("v6vf-nfxy",), "sr_number",
             "created_date", "closed_date", "street_address", "latitude", "longitude", "status"),
        City("sf", "San Francisco", "data.sf.gov", ("vw6y-z8j6",), "service_request_id",
             "requested_datetime", "closed_date", "address", "lat", "long", "status_notes"),
    )
}

TYPE_FIELD = {"nyc": "complaint_type", "la": "type", "chi": "sr_type", "sf": "service_name"}

# problem: (label, noun used in sentences)
PROBLEMS = {
    "heat": ("No heat", "no-heat problems"),
    "rats": ("Rats", "rat problems"),
    "dumping": ("Dumping", "dumping problems"),
    "graffiti": ("Graffiti", "graffiti problems"),
    "lights": ("Streetlights", "streetlight problems"),
    "potholes": ("Potholes", "pothole problems"),
    "streets": ("Dirty streets", "dirty-street problems"),
}


def _series(city: str, problem: str, type_name: str, extra: str = "", label: str | None = None,
            noun: str | None = None) -> Series:
    # Compared in lower case: New York renamed HEAT/HOT WATER to Heat/Hot Water in Nov 2026.
    where = f"lower({TYPE_FIELD[city]})='{type_name}'{extra}"
    default_label, default_noun = PROBLEMS[problem]
    return Series(f"{city}-{problem}", city, problem, label or default_label, noun or default_noun, where)


_CHI = " and duplicate=false"

SERIES = (
    _series("nyc", "heat", "heat/hot water"),
    _series("nyc", "rats", "rodent"),
    _series("nyc", "dumping", "illegal dumping"),
    _series("nyc", "graffiti", "graffiti"),
    _series("nyc", "lights", "street light condition"),
    _series("nyc", "potholes", "street condition", " and lower(descriptor)='pothole'"),
    _series("la", "dumping", "illegal dumping item pickup"),
    _series("la", "potholes", "street pavement issues", label="Potholes and pavement",
            noun="pavement problems"),
    _series("la", "lights", "streetlight repair services"),
    _series("chi", "graffiti", "graffiti removal request", _CHI),
    _series("chi", "rats", "rodent baiting/rat complaint", _CHI),
    _series("chi", "potholes", "pothole in street complaint", _CHI),
    _series("chi", "dumping", "fly dumping complaint", _CHI),
    _series("chi", "lights", "street light out complaint", _CHI),
    _series("sf", "graffiti", "graffiti public"),
    _series("sf", "streets", "street and sidewalk cleaning"),
    _series("sf", "lights", "streetlights"),
)
