import json
from datetime import date, datetime, timedelta

import pytest
from factories import HEAT, rep

from fixed.areas import AreaIndex
from fixed.episodes import merge
from fixed.forecast import known_on, place_id
from fixed.run import last_complete_day
from fixed.outcomes import OUTCOMES
from fixed.summarize import link_key, places_file, repeats_file, series_file

AS_OF = date(2026, 12, 20)
NOW = datetime(2026, 12, 20, 23, 59)


class OneArea:
    """Everything is in one neighborhood."""

    names = {"BK0101": "Greenpoint"}

    def find(self, lat, lng):
        return "BK0101" if lat > 0 else None


def closings(n, back=0, day="2026-11-10", street="OAK", outcome="Completed"):
    """`n` problems at different places, all closed on `day`. The first `back` of them were reported again five days later."""
    closed = datetime.fromisoformat(day)
    reports = []
    for i in range(n):
        address = f"{i + 1} {street} STREET"
        reports.append(rep((closed - timedelta(days=2)).isoformat(), closed.isoformat(), address=address, note=outcome))
        if i < back:
            reports.append(rep((closed + timedelta(days=5)).isoformat(), None, address=address))
    return reports


def summary(reports):
    return series_file(HEAT, merge(reports, NOW), OneArea(), AS_OF)


def test_sixteen_weekly_frames_each_cover_28_days_of_closings():
    """Every closing we count has had its full 30 days to come back."""
    edge = [rep("2026-10-20", day, address=f"{i} A STREET") for i, day in enumerate(
        ("2026-10-23T23:59", "2026-10-24", "2026-11-20T23:59", "2026-11-21"))]
    f = summary(edge)
    assert len(f["frames"]) == 16
    assert f["frames"][0] == "2026-08-07" and f["frames"][-1] == "2026-11-20"
    assert f["city"]["closed"][-1] == 2
    assert f["city"]["closed"][-2] == 2  # Oct 17 to Nov 13 holds the first two


def test_closed_problems_that_came_back_are_counted_with_their_neighborhood():
    f = summary(closings(40, back=10))
    area = f["areas"][0]
    assert (area["name"], area["closed"][-1], area["back"][-1]) == ("Greenpoint", 40, 10)
    assert (f["city"]["closed"][-1], f["city"]["back"][-1]) == (40, 10)


def test_an_arrow_needs_enough_closings_in_both_months():
    before = closings(60, day="2026-10-10", street="ELM")
    assert summary(closings(18, back=18) + before)["areas"][0]["change"] is None
    assert summary(closings(60, back=60) + before)["areas"][0]["change"] == 1


def test_places_outside_every_boundary_count_for_the_city_only():
    f = summary([rep("2026-11-01", "2026-11-05", lat=-1.0)])
    assert f["city"]["closed"][-1] == 1 and sum(f["areas"][0]["closed"]) == 0


def test_what_closed_meant_and_how_often_each_kind_came_back():
    f = summary(closings(60, back=30, outcome="AR-Request Completed") + closings(40, back=20, street="ELM", outcome="QC-Item Not Out"))
    assert f["reasons"] == [{"code": "done", "closed": 60, "back": 30}, {"code": "nothing", "closed": 40, "back": 20}]


def test_quick_and_slow_closings_are_compared():
    quick = [rep("2026-11-09", "2026-11-10", address=f"{i} OAK STREET") for i in range(200)]
    slow = [rep("2026-11-02", "2026-11-12", address=f"{i} ELM STREET") for i in range(200)]
    again = [rep("2026-11-20", None, address=f"{i} ELM STREET") for i in range(200)]
    assert summary(quick + slow + again)["speed"] == [
        {"days": 1.0, "back": 0.0, "closed": 100}, {"days": 1.0, "back": 0.0, "closed": 100},
        {"days": 10.0, "back": 1.0, "closed": 100}, {"days": 10.0, "back": 1.0, "closed": 100}]
    assert summary(quick)["speed"] is None  # too few to split in four


def test_each_return_in_a_row_is_counted_on_its_own():
    """Closed on November 1, 6, 11 and 16, and back after each of the first three."""
    place = [rep(f"2026-11-{d:02}", f"2026-11-{d + 1:02}") for d in (1, 6, 11, 16)]
    assert summary(place + closings(10))["streaks"] == [
        {"closed": 11, "back": 1}, {"closed": 1, "back": 1}, {"closed": 1, "back": 1}, {"closed": 1, "back": 0}]


def test_how_many_problems_get_closed_within_a_month():
    """Los Angeles streetlights rarely come back, because they rarely get closed."""
    done = [rep("2026-11-01", "2026-11-10", address=f"{i} OAK STREET") for i in range(1)]
    waiting = [rep("2026-11-01", None, address=f"{i} ELM STREET") for i in range(3)]
    too_new = [rep("2026-12-01", None, address=f"{i} FIR STREET") for i in range(9)]
    assert summary(done + waiting + too_new)["quick"] == 0.25


def test_places_never_carry_an_exact_address():
    eps = merge([rep("2026-12-01", "2026-12-02"), rep("2026-12-10", None)])
    text = json.dumps(places_file(HEAT, eps, AS_OF))
    assert "600 block of West 145 Street" in text and "610 West" not in text and "610 WEST" not in text


def test_a_place_shows_its_history_and_how_often_it_came_back():
    eps = merge([rep("2026-12-01", "2026-12-02", note="Completed"), rep("2026-12-10", "2026-12-12", note="QC-Item Not Out"), rep("2026-12-18", None)])
    f = places_file(HEAT, eps, AS_OF)
    day = lambda d: (date.fromisoformat(d) - date.fromisoformat(f["day0"])).days
    assert f["times"] == [2]
    assert f["spans"] == [[[day("2026-12-01"), day("2026-12-02"), 1, OUTCOMES.index("done")],
                           [day("2026-12-10"), day("2026-12-12"), 1, OUTCOMES.index("nothing")], [day("2026-12-18"), None, 1]]]
    assert f["open"] == [1]


def test_a_place_gets_a_dot_while_it_waits_only_if_it_waits_long_or_many_people_call():
    lone = places_file(HEAT, merge([rep("2026-12-10", None)], NOW), AS_OF)
    assert lone["lat"] == []
    waiting = places_file(HEAT, merge([rep("2026-11-10", None)], NOW), AS_OF)
    crowd = places_file(HEAT, merge([rep("2026-12-10", None)] * 3, NOW), AS_OF)
    assert waiting["open"] == crowd["open"] == [1] and waiting["times"] == [0]


def test_the_busiest_building_is_never_missing():
    """It vanished once: one report was never closed, and swallowed 711 others."""
    reports = [rep("2026-07-05", None)]
    for week in range(20):
        opened = datetime(2026, 7, 20) + timedelta(days=7 * week)
        reports += [rep(opened.isoformat(), (opened + timedelta(days=2)).isoformat())] * 5
    f = places_file(HEAT, merge(reports, NOW), AS_OF)
    assert len(f["spans"][0]) == 20 and f["times"][0] >= 1


def test_two_places_on_one_block_can_be_told_apart_in_a_link():
    two = [rep("2026-12-05", "2026-12-06", address="12 ELM STREET"), rep("2026-12-01", "2026-12-06", address="14 ELM STREET")]
    f = places_file(HEAT, merge(two), AS_OF)
    assert f["block"] == ["0 block of Elm Street"] * 2 and len(set(f["key"])) == 2


def test_a_link_still_finds_its_place_after_older_reports_expire(monkeypatch):
    monkeypatch.setenv("LEDGER_KEY", "secret")
    kept = [rep("2026-12-05", "2026-12-06", address="12 ELM STREET")]
    older = [rep("2026-07-01", "2026-07-02", address="14 ELM STREET")]
    before, after = (places_file(HEAT, merge(r), AS_OF)["key"] for r in (older + kept, kept))
    assert before == after


def test_a_link_gives_away_neither_the_address_nor_the_forecast_list(monkeypatch):
    place = rep("2026-12-05").place
    monkeypatch.setenv("LEDGER_KEY", "one")
    first = link_key("nyc-heat", place)
    assert len(first) == 5 and first not in place_id("nyc-heat", place)
    monkeypatch.setenv("LEDGER_KEY", "two")
    assert link_key("nyc-heat", place) != first  # without the key, nobody can try out house numbers


def test_a_place_in_the_news_is_always_on_the_map():
    """It closed 30 days ago, just outside the four weeks the dots cover, and every link to it was dead."""
    eps = merge([rep("2026-11-19", "2026-11-20")], NOW)
    assert places_file(HEAT, eps, AS_OF)["block"] == []
    key = link_key("nyc-heat", eps[0].place)
    assert places_file(HEAT, eps, AS_OF, always=frozenset({key}))["key"] == [key]


def test_records_opened_and_closed_in_the_same_minute_say_nothing_about_speed():
    """Chicago's crews seem to log graffiti they have already painted over."""
    at_once = [rep(f"2026-11-0{1 + i % 9}T10:00:00", f"2026-11-0{1 + i % 9}T10:00:20", address=f"{i + 1} ELM STREET") for i in range(900)]
    assert summary(at_once)["speed"] is None


def test_the_newest_day_is_left_out_because_it_is_incomplete():
    reports = [rep("2026-12-20T10:00", "2026-12-21T01:00"), rep("2026-12-21T02:00", None, address="1 A ST")]
    assert last_complete_day(reports, AS_OF + timedelta(days=1)) == AS_OF
    kept = known_on(reports, AS_OF)
    assert len(kept) == 1 and kept[0].closed is None  # not closed yet as of that day


def test_a_report_dated_in_the_future_does_not_move_the_newest_day():
    reports = [rep("2026-12-21T08:00"), rep("2027-03-01T08:00")]
    assert last_complete_day(reports, date(2026, 12, 21)) == date(2026, 12, 20)


def test_a_point_finds_its_neighborhood(tmp_path):
    square = {"type": "Polygon", "coordinates": [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]}
    path = tmp_path / "x.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"id": "A", "name": "Alpha"}, "geometry": square}]}))
    index = AreaIndex(path)
    assert index.find(0.5, 0.5) == "A" and index.find(5, 5) is None and index.names == {"A": "Alpha"}


def test_the_opening_map_gets_only_places_that_came_back_without_history():
    came_back = merge([rep("2026-12-01", "2026-12-02"), rep("2026-12-10", "2026-12-12")])
    quiet = merge([rep("2026-12-01", "2026-12-02", address="9 ELM STREET")])
    places = places_file(HEAT, came_back + quiet, AS_OF)
    f = repeats_file("nyc", {"heat": places}, AS_OF)
    assert f["id"] == "nyc" and f["asOf"] == "2026-12-20"
    assert f["problems"]["heat"] == {"lat": [40.826], "lng": [-73.95], "times": [1]}


def test_dots_never_sit_on_one_exact_address():
    lonely = rep("2026-12-01", "2026-12-10", address="4712 OAK STREET", lat=40.82613, lng=-73.95027)
    f = places_file(HEAT, merge([lonely]), AS_OF)
    assert (f["lat"], f["lng"]) == ([40.826], [-73.95])


def test_neighbors_on_a_block_share_its_middle_without_covering_each_other():
    block = [rep("2026-12-01", "2026-12-10", address=f"47{n:02} OAK STREET", lat=40.8260 + n / 1e4, lng=-73.9502) for n in (0, 4, 8)]
    f = places_file(HEAT, merge(block), AS_OF)
    points = list(zip(f["lat"], f["lng"]))
    assert len(set(points)) == 3
    assert all(abs(lat - 40.8264) < 0.0003 and abs(lng + 73.9502) < 0.0003 for lat, lng in points)
    assert points[0] != (40.826, -73.9502)


def test_a_crossing_keeps_its_real_spot():
    f = places_file(HEAT, merge([rep("2026-12-01", "2026-12-10", address="8TH ST & CONCORD ST", lat=40.82613, lng=-73.95027)]), AS_OF)
    assert (f["lat"], f["lng"]) == ([40.8261], [-73.9503])


def test_arrows_and_icons_need_more_than_luck():
    then = closings(200, back=40, day="2026-10-10")
    area = lambda now: summary(then + closings(200, back=now, day="2026-11-10", street="ELM"))["areas"][0]
    assert area(120)["change"] == 0.4
    assert area(48)["change"] is None  # 20% to 24% is noise
    assert area(120)["unusual"] == [0] * 16  # the only neighborhood can't differ from its own city
