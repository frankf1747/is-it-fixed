from datetime import datetime

from factories import rep

from fixed.episodes import merge


def test_ten_neighbors_one_cold_building_is_one_problem():
    eps = merge([rep("2026-12-01", "2026-12-04") for _ in range(10)])
    assert len(eps) == 1 and eps[0].reports == 10


def test_report_within_a_day_of_closing_is_the_same_problem():
    assert len(merge([rep("2026-12-01", "2026-12-04"), rep("2026-12-04T20:00", "2026-12-06")])) == 1


def test_report_nine_days_later_came_back():
    first, second = merge([rep("2026-12-01", "2026-12-04"), rep("2026-12-13", None)])
    assert second.back and not first.back
    assert first.returned and not second.returned


def test_report_31_days_later_is_a_new_problem():
    first, second = merge([rep("2026-11-01", "2026-11-04"), rep("2026-12-05", None)])
    assert not second.back and not first.returned


def test_an_open_case_keeps_the_problem_open():
    eps = merge([rep("2026-12-01", None), rep("2026-12-02", "2026-12-03"), rep("2026-12-19", "2026-12-20")])
    assert len(eps) == 1 and eps[0].end is None


def test_other_places_do_not_mix():
    eps = merge([rep("2026-12-01", "2026-12-02"), rep("2026-12-10", None, address="12 ELM STREET")])
    assert [e.back for e in eps] == [False, False]


def test_a_report_nobody_ever_closed_does_not_hide_the_ones_after_it():
    """712 reports from one Bronx building used to count as a single problem, because one was never closed."""
    forgotten = rep("2026-07-05", None)
    later = [rep("2026-07-06", "2026-07-08"), rep("2026-07-20", "2026-07-22"), rep("2026-12-10", "2026-12-12")]
    eps = merge([forgotten, *later])
    assert [(str(e.start.date()), str(e.end.date()), e.back) for e in eps] == [
        ("2026-07-05", "2026-07-08", False), ("2026-07-20", "2026-07-22", True), ("2026-12-10", "2026-12-12", False)]


def test_a_problem_the_city_never_closed_at_all_stays_open():
    (only,) = merge([rep("2026-07-05", None), rep("2026-12-10", None)])
    assert only.end is None and only.reports == 2


def test_a_recent_open_report_is_still_being_worked_on():
    (only,) = merge([rep("2026-12-01", None), rep("2026-12-05", "2026-12-06"), rep("2026-12-15", "2026-12-16")])
    assert only.end is None


def test_a_problem_remembers_what_the_city_said_when_it_closed():
    (only,) = merge([rep("2026-07-05", None), rep("2026-07-06", "2026-07-08", note="The Department of Sanitation cleaned the location."),
                     rep("2026-07-06", "2026-07-07", note="N/A")], as_of=datetime(2026, 12, 20))
    assert only.outcome == "done"


def test_thirty_days_are_calendar_days():
    """Closed in the morning of November 1, reported in the evening of December 1: day 30 counts, day 31 doesn't."""
    first, second = merge([rep("2026-10-30", "2026-11-01T08:00"), rep("2026-12-01T20:00", None)])
    assert first.returned and second.back
    first, second = merge([rep("2026-10-30", "2026-11-01T20:00"), rep("2026-12-02T08:00", None)])
    assert not first.returned and not second.back
