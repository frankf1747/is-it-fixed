from datetime import date, datetime, timedelta

import pytest
from factories import HEAT, rep

from fixed.episodes import merge
from fixed.news import front_page, lead_city, series_news
from fixed.summarize import block_spots, link_key, numbers, trend

D = date(2026, 12, 20)
NOW = datetime(2026, 12, 20, 23, 59)


def often(times, address="610 WEST 145 STREET", last="2026-12-20", gap=9):
    """Closed the day after each report, and back every `gap` days, most recently on `last`."""
    end = datetime.fromisoformat(last)
    days = [end - timedelta(days=gap * i) for i in reversed(range(times + 1))]
    return [rep(d.isoformat(), (d + timedelta(days=1)).isoformat() if d != end else None, address=address, note="Completed") for d in days]


def news(reports):
    episodes = merge(reports, NOW)
    return series_news(HEAT, episodes, block_spots(episodes), D)


def test_the_news_is_the_place_that_came_back_yesterday_and_has_done_so_most():
    found = news(often(8) + often(3, "12 ELM STREET") + often(12, "9 FIR STREET", last="2026-12-19"))
    assert [(i["kind"], i["block"], i["times"], i["gap"]) for i in found] == [("back", "600 block of West 145 Street", 8, 8)]
    assert len(found[0]["spans"]) == 9 and found[0]["key"] == link_key("nyc-heat", rep(D.isoformat()).place) and found[0]["problem"] == "heat"


def test_a_place_that_came_back_once_is_not_news():
    assert news(often(2)) == []


def test_good_news_is_news_too():
    """A place that kept coming back has now been quiet for its whole first month."""
    reports = often(5, last="2026-11-19")
    reports[-1] = rep("2026-11-19", "2026-11-20", note="Completed")
    assert [(i["kind"], i["times"], i["gap"]) for i in news(reports)] == [("held", 5, 30)]


def test_places_we_cannot_name_are_not_news():
    assert news(often(8, "40.71, -73.95")) == []


def item(problem, times, kind="back"):
    return {"problem": problem, "kind": kind, "times": times, "block": problem}


def test_the_front_page_changes_its_subject_every_day():
    found = [item("heat", 20), item("rats", 6), item("lights", 8), item("graffiti", 5, "held")]
    leads = [front_page(found, D + timedelta(days=i))[0]["problem"] for i in range(6)]
    assert set(leads) == {"heat", "rats", "lights"} and all(a != b for a, b in zip(leads, leads[1:]))
    today = front_page(found, D)
    assert [i["kind"] for i in today] == ["back", "back", "back", "held"] and [i["times"] for i in today[1:3]] == sorted((i["times"] for i in today[1:3]), reverse=True)


def test_thin_stories_do_not_lead_while_there_is_a_better_one():
    found = [item("heat", 20), item("rats", 3)]
    assert {front_page(found, D + timedelta(days=i))[0]["problem"] for i in range(4)} == {"heat"}
    assert front_page([item("rats", 3)], D)[0]["problem"] == "rats"
    assert front_page([item("rats", 7, "held")], D)[0]["kind"] == "held"
    assert front_page([], D) == []


def test_the_opening_city_takes_turns_and_skips_cities_without_news():
    full = {c: [item("heat", 9)] for c in ("nyc", "la", "chi", "sf")}
    assert {lead_city(full, D + timedelta(days=i)) for i in range(4)} == {"nyc", "la", "chi", "sf"}
    assert {lead_city({**full, "la": []}, D + timedelta(days=i)) for i in range(4)} == {"nyc", "chi", "sf"}
    assert lead_city({"nyc": [], "la": []}, D) is None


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
