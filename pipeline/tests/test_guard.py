from datetime import date, datetime, timedelta

from factories import rep
from fixed.guard import check

AS_OF = date(2026, 12, 20)


def reports(per_day, first, last, address=lambda n: f"{n} OAK STREET", places=50):
    """`per_day` reports a day from `first` to `last` days before AS_OF, going round the same places."""
    out = []
    n = 0
    for ago in range(first, last - 1, -1):
        day = datetime.combine(AS_OF - timedelta(days=ago), datetime.min.time())
        for i in range(per_day):
            n += 1
            out.append(rep((day + timedelta(minutes=i)).isoformat(), address=address(n % places + 1)))
    return out


def test_a_steady_feed_is_fine():
    assert check(reports(20, 60, 0), AS_OF, AS_OF + timedelta(days=1)) is None


def test_a_renamed_category_pauses():
    assert check(reports(20, 60, 7) + reports(2, 6, 0), AS_OF, AS_OF) == "Reports dropped suddenly"


def test_a_feed_that_stops_completely_pauses():
    assert check(reports(20, 60, 7), AS_OF, AS_OF) == "Reports dropped suddenly"


def test_a_new_address_format_pauses():
    new_spelling = reports(20, 6, 0, address=lambda n: f"{n} OAK ST, SPRINGFIELD, 00000")
    assert check(reports(20, 60, 7) + new_spelling, AS_OF, AS_OF) == "Addresses changed format"


def test_a_quiet_holiday_week_does_not_pause():
    assert check(reports(20, 60, 7) + reports(12, 6, 0), AS_OF, AS_OF) is None


def test_old_data_pauses_and_says_since_when():
    fine = reports(20, 60, 0)
    assert check(fine, AS_OF, AS_OF + timedelta(days=4)) is None
    assert check(fine, AS_OF, AS_OF + timedelta(days=5)) == "No new data since December 20"


def test_too_few_reports_to_judge_addresses_is_not_a_format_change():
    assert check(reports(1, 60, 0, places=1000), AS_OF, AS_OF) is None


def test_a_problem_that_rarely_repeats_is_not_judged_on_its_addresses():
    """Potholes: about 1 address in 20 was seen before, so a week with none is ordinary."""
    seldom = reports(20, 60, 7, places=1000) + reports(1, 40, 7, address=lambda n: "1 OAK STREET", places=1)
    new_streets = reports(20, 6, 0, address=lambda n: f"{n} PINE STREET", places=1000)
    assert check(seldom + new_streets, AS_OF, AS_OF) is None


def test_a_thanksgiving_week_does_not_pause():
    assert check(reports(20, 60, 7) + reports(8, 6, 0), AS_OF, AS_OF) is None


def test_a_holiday_week_after_a_busy_month_does_not_pause():
    """New York potholes, December 28, 2026: 50 mapped reports, after weeks of 89, 218, 291 and 176."""
    weeks = reports(13, 34, 28) + reports(31, 27, 21) + reports(41, 20, 14) + reports(25, 13, 7) + reports(7, 6, 0)
    assert check(weeks, AS_OF, AS_OF) is None


def test_a_renamed_category_pauses_even_after_a_quiet_week():
    weeks = reports(41, 34, 14) + reports(13, 13, 7) + reports(3, 6, 0)
    assert check(weeks, AS_OF, AS_OF) == "Reports dropped suddenly"
