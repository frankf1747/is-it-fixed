from datetime import datetime

import pytest
from factories import HEAT, one_report, reports_at, reports_spread, row

from fixed.clean import block_label, drop_floods, place_key, to_reports


@pytest.mark.parametrize("a,b", [
    ("445 LEAVENWORTH ST, SAN FRANCISCO, CA 94102", "445 LEAVENWORTH ST, SAN FRANCISCO, CA 94102, US"),
    ("625 EDDY ST, Virtual, SAN FRANCISCO, CA 94109, US", "625 Eddy St, SAN FRANCISCO, CA 94109"),
    ("610 WEST  145 STREET", "610 West 145 Street"),
    ("MacArthur Park : 2230 W 6TH ST, 90057, LOS ANGELES, CA", "2230 W 6TH ST, LOS ANGELES, CA, 90057"),
])
def test_same_place_despite_format_changes(a, b):
    assert place_key(a, None) == place_key(b, None)


def test_same_street_in_two_zips_is_two_places():
    assert place_key("10 MAIN STREET", "10044") != place_key("10 MAIN STREET", "11354")


def test_blank_address_is_not_a_place():
    assert place_key("  ", "10044") is None


@pytest.mark.parametrize("address,label", [
    ("610 WEST  145 STREET", "600 block of West 145 Street"),
    ("30-70 34 STREET", "30-00 block of 34 Street"),
    ("8 GOUGH ST, SAN FRANCISCO, CA 94103, US", "0 block of Gough St"),
    ("WILSHIRE BLVD & ALVARADO ST", "Wilshire Blvd & Alvarado St"),
    ("INTERSECTION CEDAR ST, LARKIN ST, SAN FRANCISCO, CA 94109, US", "Cedar St & Larkin St"),
    ("2230 W 6TH ST, LOS ANGELES, CA, 90057", "2200 block of W 6th St"),
    ("1250 MAIN ST APT 4B", "1200 block of Main St"),
    ("1250 MAIN ST #12", "1200 block of Main St"),
    ("AGUA VISTA PARK, 801 TERRY A FRANCOIS BLVD, SAN FRANCISCO, CA 94158, US", "800 block of Terry A Francois Blvd"),
    ("FLORENCE ST & END (000 Block of), SAN FRANCISCO, CA 94133, US", "0 block of Florence St"),
    ("8821 N LAUREL CANYON BLVD, P 59381", "8800 block of N Laurel Canyon Blvd"),
    ("412 E LINNIE CANAL WALK, VENICE 90291", "400 block of E Linnie Canal Walk"),
    # units, spaces and penthouses, with and without a comma
    ("15811 OLDEN ST, SPC 66, LOS ANGELES, CA, 91342", "15800 block of Olden St"),
    ("1730 MALCOLM AVE, PH 200-400, LOS ANGELES, CA, 90024", "1700 block of Malcolm Ave"),
    ("462 DUBOCE AVE, 109, SAN FRANCISCO, CA 94117", "400 block of Duboce Ave"),
    ("1250 MAIN ST SPC 12", "1200 block of Main St"),
    ("417 FOERSTER ST, YES, SAN FRANCISCO, CA 94127, US", "400 block of Foerster St"),
    ("1640 W MARTIN LUTHER KING, JR BLVD, LOS ANGELES, CA, 90062", "1600 block of W Martin Luther King Jr Blvd"),
    # a house number after a park's name
    ("GRATTAN PLAYGROUND 1180 STANYAN ST, SAN FRANCISCO, CA 94117", "1100 block of Stanyan St"),
    ("SOMEWHERE MINI PARK 351 9TH AVE, SAN FRANCISCO, CA 94118", "300 block of 9th Ave"),
    # crossings have no house number to hide
    ("8TH ST & CONCORD ST", "8th St & Concord St"),
    ("252ND ST and FRAMPTON AVE", "252nd St & Frampton Ave"),
    ("1 164TH ST & ESTRELLA AVE, int A-A, LOS ANGELES, CA, 90247", "164th St & Estrella Ave"),
    ("INTERSECTION VALENCIA ST, 17TH ST, SAN FRANCISCO, CA 94110", "Valencia St & 17th St"),
    ("INTERSECTION EL CAMINO DEL MAR, END (1300 block of), SAN FRANCISCO, CA 94121", "1300 block of El Camino Del Mar"),
    ("123 & 125 MAIN ST", "100 block of Main St"),
    # New York's oddities
    ("EAST   59 STREET", "East 59 Street"),
    ("-999 188 STREET", "188 Street"),
    ("358W WEST   51 STREET", "300 block of West 51 Street"),
    ("500 1/2 EAST   84 STREET", "500 block of East 84 Street"),
    ("7608 Rockaway Blvd Woodhaven NY 11421", "7600 block of Rockaway Blvd Woodhaven"),
    ("3736", "Unnamed place"),
    ("4601-A7 HENRY HUDSON PARKWAY", "4600 block of Henry Hudson Parkway"),
    ("Y:34.210106 X:-118.455498", "Unnamed place"),
    ("151 & PENROSE ST, LOS ANGELES, CA, 91352", "Penrose St"),
])
def test_block_hides_the_house_number(address, label):
    assert block_label(address) == label


def test_close_dates_in_the_future_or_before_opening_count_as_open():
    now = datetime(2026, 12, 21)
    assert one_report("2026-12-01", "2033-03-01", now).closed is None
    assert one_report("2026-12-01", "2026-11-30", now).closed is None
    assert one_report("2026-12-01", "2026-12-03", now).closed == datetime(2026, 12, 3)


def test_rows_without_a_location_are_skipped():
    rows = [row(), row(address=None), row(lat=None), row(lat="0", lng="0")]
    assert len(to_reports(rows, HEAT, datetime(2026, 12, 21))) == 1


@pytest.mark.parametrize("broken", [{"lat": "north"}, {"opened": "yesterday"}, {"closed": "soon"}, {"lng": "nan"}])
def test_an_unreadable_row_is_skipped_not_fatal(broken):
    assert len(to_reports([row(), {**row(), **broken}], HEAT, datetime(2026, 12, 21))) == 1


@pytest.mark.parametrize("junk", [None, [], "text", 7, {"opened": 5}, {**row(), "address": 610}, {**row(), "address": {"human_address": "x"}},
                                  {**row(), "opened": ["2026-12-01"]}, {**row(), "lat": {"a": 1}}, {**row(), "lat": 10**400}])
def test_a_row_of_the_wrong_shape_is_skipped_not_fatal(junk):
    assert len(to_reports([junk, row()], HEAT, datetime(2026, 12, 21))) == 1


def test_a_city_that_starts_adding_time_zones_can_still_be_read():
    (report,) = to_reports([row("2026-12-01T08:00:00Z", "2026-12-02T08:00:00.000-05:00")], HEAT, datetime(2026, 12, 21))
    assert report.opened == datetime(2026, 12, 1, 8) and report.closed == datetime(2026, 12, 2, 8)


def test_a_note_that_is_a_number_is_still_a_note():
    assert to_reports([{**row(), "note": 1004}], HEAT, datetime(2026, 12, 21))[0].note == "1004"


def test_one_address_flooding_a_series_is_dropped_and_named():
    kept, dropped = drop_floods(reports_at("2230 W 6TH ST", 300) + reports_spread(700))
    assert len(kept) == 700
    assert dropped == [place_key("2230 W 6TH ST", None)]


def test_a_busy_address_in_a_big_series_is_kept():
    kept, dropped = drop_floods(reports_at("2230 W 6TH ST", 300) + reports_spread(5000))
    assert len(kept) == 5300 and dropped == []


def test_a_report_must_name_one_spot_not_a_whole_street_or_park():
    """Two potholes a mile apart on Queens Boulevard are not the same pothole coming back."""
    for address in ("QUEENS BOULEVARD", "-999 CENTRAL PARK", "Not associated with a specific address, SAN FRANCISCO, CA"):
        assert to_reports([row(address=address)], HEAT, datetime(2026, 12, 20)) == [], address
    for address in ("610 WEST 145 STREET", "30-70 31 STREET", "BROADWAY & WEST 145 STREET", "Intersection 8TH ST, MISSION ST, SAN FRANCISCO, CA"):
        assert len(to_reports([row(address=address)], HEAT, datetime(2026, 12, 20))) == 1, address
