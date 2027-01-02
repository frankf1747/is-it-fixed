from dataclasses import replace
from datetime import date, datetime, timedelta

from factories import HEAT, rep

from fixed.episodes import merge
from fixed.routine import weekly
from fixed.steps import next_steps, proof
from fixed.summarize import block_spots, places_file

D = date(2026, 12, 23)  # a Wednesday
NOW = datetime(2026, 12, 23, 23, 59)
DAY0 = D - timedelta(days=180)


def back_every(days, times, address):
    """Closed the day after each report. The last one came on D and is still open."""
    opened = [datetime(2026, 12, 23) - timedelta(days=days * i) for i in reversed(range(times))]
    return [rep(o.isoformat(), (o + timedelta(days=1)).isoformat() if o.date() != D else None, address=address, note="Completed") for o in opened]


def city():
    """Ordinary places, reported on every day of the week alike."""
    return [rep((datetime(2026, 11, 2) + timedelta(days=i % 28)).isoformat(), (datetime(2026, 11, 3) + timedelta(days=i % 28)).isoformat(),
                address=f"{i + 1} OTHER STREET") for i in range(280)]


def found(reports):
    episodes = merge(reports + city(), NOW)
    return episodes, {e.block: day for e in episodes if (day := weekly(episodes, DAY0).get(e.place))}


def test_a_place_reported_on_the_same_weekday_again_and_again_is_weekly():
    _, days = found(back_every(7, 12, "510 YARMOUTH AVENUE") + back_every(5, 20, "20 ELM STREET"))
    assert days == {"500 block of Yarmouth Avenue": 3}  # Wednesday; every fifth day falls on all of them


def test_a_few_reports_on_one_weekday_can_be_chance():
    assert found(back_every(7, 6, "510 YARMOUTH AVENUE"))[1] == {}


def test_a_weekday_that_is_busy_everywhere_makes_no_place_weekly():
    wednesdays = [r for i in range(60) for r in back_every(7, 12, f"{i}10 ELM STREET")]
    assert found(wednesdays)[1] == {}


def test_only_the_history_the_page_shows_counts():
    old = [rep((datetime(2026, 5, 6) - timedelta(days=7 * i)).isoformat(), (datetime(2026, 5, 7) - timedelta(days=7 * i)).isoformat(), address="5 FIR STREET") for i in range(12)]
    assert found(old)[1] == {}


def test_a_weekly_place_is_labeled_on_the_lists_and_is_never_the_proof():
    episodes, _ = found(back_every(7, 12, "510 YARMOUTH AVENUE") + [replace(r, lat=r.lat + 0.05) for r in back_every(5, 9, "20 ELM STREET")])
    days, spots = weekly(episodes, DAY0), block_spots(episodes)
    stuck = next_steps(HEAT, episodes, frozenset(), spots, D, days)["stuck"]["places"]
    assert [(p["block"], p["weekly"]) for p in stuck] == [("500 block of Yarmouth Avenue", 3), ("0 block of Elm Street", 0)]
    assert proof(HEAT, episodes, spots, D, days)["block"] == "0 block of Elm Street"
    dots = places_file(HEAT, episodes, D, weekly=days)
    assert dict(zip(dots["block"], dots["weekly"]))["500 block of Yarmouth Avenue"] == 3


def test_the_proof_is_never_next_to_a_weekly_place_either():
    """A pickup route covers several streets, and not every address on it is regular enough for the label."""
    for away, want in ((0, None), (0.05, "0 block of Elm Street")):
        other = [replace(r, lat=r.lat + away) for r in back_every(5, 9, "20 ELM STREET")]
        episodes, _ = found(back_every(7, 12, "510 YARMOUTH AVENUE") + other)
        shown = proof(HEAT, episodes, block_spots(episodes), D, weekly(episodes, DAY0))
        assert (shown and shown["block"]) == want
