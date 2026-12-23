from datetime import date, datetime, timedelta

import pytest
from factories import HEAT, rep

from fixed.episodes import merge
from fixed.steps import front, lead_city, next_steps, proof
from fixed.summarize import block_spots, link_key, numbers, trend

D = date(2026, 12, 20)
NOW = datetime(2026, 12, 20, 23, 59)


def often(times, address="610 WEST 145 STREET", last="2026-12-20", gap=9):
    """Closed the day after each report, and back every `gap` days, most recently on `last`."""
    end = datetime.fromisoformat(last)
    days = [end - timedelta(days=gap * i) for i in reversed(range(times + 1))]
    return [rep(d.isoformat(), (d + timedelta(days=1)).isoformat() if d != end else None, address=address, note="Completed") for d in days]


def steps(reports, picks=()):
    episodes = merge(reports, NOW)
    return next_steps(HEAT, episodes, frozenset(rep(D.isoformat(), address=a).place for a in picks), block_spots(episodes), D)


def shown(found):
    return [(p["block"], p["n"]) for p in found["places"]]


def test_a_place_that_came_back_three_times_in_a_row_needs_something_different():
    found = steps(often(8) + often(3, "12 ELM STREET") + often(2, "14 PINE STREET") + often(12, "9 FIR STREET", last="2026-12-19"))
    assert found["stuck"]["count"] == 2  # not the one that came back twice, nor the one that came back the day before
    assert shown(found["stuck"]) == [("600 block of West 145 Street", 8), ("0 block of Elm Street", 3)]
    first = found["stuck"]["places"][0]
    assert len(first["spans"]) == 9 and first["key"] == link_key("nyc-heat", rep(D.isoformat()).place)


def test_only_returns_in_a_row_count():
    """It came back four times, but it held for two months in between."""
    reports = often(3, last="2026-09-20")
    reports[-1] = rep("2026-09-20", "2026-09-21", note="Completed")
    assert steps(reports + often(1))["stuck"]["count"] == 0


def test_the_forecasts_picks_are_places_to_check_while_they_are_still_closed():
    reports = often(5)
    reports[-1] = rep("2026-12-19", "2026-12-20", note="Completed")
    found = steps(reports, picks=["610 WEST 145 STREET"])
    assert shown(found["check"]) == [("600 block of West 145 Street", 5)] and found["stuck"]["count"] == 0
    assert steps(reports)["check"] == {"count": 0, "places": []}


def test_a_place_is_never_on_two_lists():
    reports = often(5)
    reports[-1] = rep("2026-12-20T08:00", "2026-12-20T20:00", note="Completed")  # came back and closed the same day
    found = steps(reports, picks=["610 WEST 145 STREET"])
    assert (found["stuck"]["count"], found["check"]["count"]) == (1, 0)


def test_a_place_that_kept_coming_back_and_reached_thirty_quiet_days_is_holding():
    reports = often(5, last="2026-11-19")
    reports[-1] = rep("2026-11-19", "2026-11-20", note="Completed")
    assert shown(steps(reports)["held"]) == [("600 block of West 145 Street", 5)]
    reports[-1] = rep("2026-11-19", "2026-11-21", note="Completed")
    assert steps(reports)["held"]["count"] == 0  # 29 days is too soon to say


def test_places_we_cannot_name_are_on_no_list():
    assert steps(often(8, "40.71, -73.95"))["stuck"]["count"] == 0


def test_lists_are_short_but_say_how_many_there_are():
    found = steps([r for i in range(9) for r in often(3 + i, f"{i}05 ELM STREET")])["stuck"]
    assert found["count"] == 9 and [p["n"] for p in found["places"]] == [11, 10, 9, 8]


def test_a_block_is_listed_once_even_when_two_of_its_buildings_qualify():
    closed_today = often(6, "18 ELM STREET")
    closed_today[-1] = rep("2026-12-19", "2026-12-20", address="18 ELM STREET", note="Completed")
    found = steps(often(9, "12 ELM STREET") + often(8, "14 ELM STREET") + often(3, "5 FIR STREET") + closed_today, picks=["18 ELM STREET"])
    assert found["stuck"]["count"] == 3 and shown(found["stuck"]) == [("0 block of Elm Street", 9), ("0 block of Fir Street", 3)]
    assert found["check"] == {"count": 1, "places": []}


def prove(reports, day=D):
    episodes = merge(reports, NOW)
    return proof(HEAT, episodes, block_spots(episodes), day)


def test_the_page_proves_its_point_with_one_address_that_came_back_that_day():
    assert prove(often(8) + often(12, "9 FIR STREET", last="2026-12-15"))["block"] == "600 block of West 145 Street"
    assert prove(often(12, "9 FIR STREET", last="2026-12-15"))["block"] == "0 block of Fir Street"  # nobody came back today
    assert prove(often(2)) is None


def test_the_address_takes_turns():
    streets = ["ELM", "FIR", "OAK"]
    seen = {prove([r for s in streets for r in often(6, f"5 {s} STREET", last=(D + timedelta(days=i)).isoformat())], D + timedelta(days=i))["block"] for i in range(3)}
    assert len(seen) == 3


def entry(problem, share, closed=5000, quick=0.9, status="ok"):
    return {"problem": problem, "share": share, "closed": [closed, closed], "quick": quick, "status": status}


def test_a_city_opens_on_the_problem_that_comes_back_most():
    here = [entry("heat", 0.6), entry("rats", 0.05), entry("graffiti", 0.8, closed=30), entry("lights", 0.7, quick=0.07), entry("dumping", None)]
    assert front(here, {"heat": {"block": "x"}}) == {"problem": "heat", "place": {"block": "x"}}
    assert front([entry("heat", 0.6, status="paused"), entry("rats", 0.05)], {}) == {"problem": "rats", "place": None}
    assert front([entry("heat", 0.6, status="paused")], {})["problem"] == "heat"  # its last good number is better than none
    assert front([entry("graffiti", 0.8, closed=30)], {}) is None


def test_the_site_opens_on_the_city_with_the_strongest_number():
    index = [{**entry("heat", 0.6), "city": "nyc"}, {**entry("streets", 0.41), "city": "sf"}]
    fronts = {"nyc": {"problem": "heat"}, "sf": {"problem": "streets"}, "la": None}
    assert lead_city(fronts, index) == "nyc"
    assert lead_city(fronts, [{**index[0], "status": "paused"}, index[1]]) == "sf"
    assert lead_city({"nyc": None}, index) is None


def test_the_numbers_for_one_series():
    summary = {"city": {"closed": [0] * 11 + [200, 0, 0, 0, 400], "back": [0] * 11 + [20, 0, 0, 0, 100]}, "quick": 0.9}
    episodes = merge([rep("2026-12-01", "2026-12-18"), rep("2026-12-20", None), rep("2026-12-20", None, address="9 ELM ST")])
    assert numbers(summary, episodes, D) == {
        "share": 0.25, "before": 0.1, "closed": [200, 400], "quick": 0.9, "yesterday": {"new": 2, "back": 1}}


@pytest.mark.parametrize("places, before, now, want", [
    (400, 0.10, 0.25, "up"), (400, 0.25, 0.10, "down"), (400, 0.10, 0.12, "flat"),
    (30, 0.10, 0.20, "flat"),  # three buildings, then six: could be luck
])
def test_a_city_trend_must_be_bigger_than_luck(places, before, now, want):
    pairs = lambda share: [(1, int(i < places * share)) for i in range(places)]
    assert trend(pairs(before), pairs(now)) == want
