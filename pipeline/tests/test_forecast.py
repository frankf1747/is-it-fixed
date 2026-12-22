import csv
from datetime import date, datetime, timedelta

import pytest

from factories import ADDRESS, rep
from fixed.episodes import merge
from fixed.forecast import (Backtest, History, backtest, choose, due, fit, flag, ledger_rows, new_scores, place_id, read_ledger, rule_score,
                            score, write_ledger)

DAY = timedelta(days=1)


def anywhere(lat, lng):
    return "A"


def history(reports):
    return History(reports, merge(reports), anywhere)


def closed_on(reports, day):
    return next(e for e in merge(reports) if e.end and str(e.end.date()) == day)


KNOWN = [rep("2026-10-01", "2026-10-03"), rep("2026-11-20", "2026-11-22"), rep("2026-12-05", "2026-12-06"),
         rep("2026-12-09", "2026-12-10"), rep("2026-12-01", "2026-12-04", address="9 ELM STREET")]


@pytest.mark.parametrize("base,rule,model,want", [
    (0.03, 0.06, 0.08, "none"),  # Chicago potholes: too rare to forecast
    (0.27, 0.70, 0.71, "rule"),  # a tie goes to the simple rule
    (0.27, 0.70, 0.73, "model"),
    (0.55, 0.83, 0.80, "rule"),
    (0.40, 0.50, 0.52, "none"),  # barely better than average
    (0.27, 0.70, None, "rule"),  # not enough history for a model
])
def test_the_forecast_must_earn_its_place(base, rule, model, want):
    assert choose(Backtest(base, rule, model)) == want


def test_the_rule_counts_reports_here_in_the_45_days_before_closing():
    assert rule_score(closed_on(KNOWN, "2026-12-10"), history(KNOWN)) == 3  # Nov 20, Dec 5, Dec 9


def test_features_use_only_what_was_known_that_day():
    ep = closed_on(KNOWN, "2026-12-10")
    later = KNOWN + [rep("2026-12-15", "2026-12-16"), rep("2026-12-14", None, address="9 ELM STREET")]
    assert history(KNOWN).features(ep) == history(later).features(ep)


def test_the_top_tenth_is_flagged_and_at_least_one():
    eps = merge([rep("2026-12-01", "2026-12-02", address=f"{i} OAK STREET") for i in range(1, 31)])
    scores = [1.0] * 30
    scores[7] = scores[20] = scores[25] = 5.0
    assert {e.place for e in flag(eps, scores)} == {eps[7].place, eps[20].place, eps[25].place}
    assert len(flag(eps[:4], [1.0] * 4)) == 1
    assert flag([], []) == []
    assert flag(eps, [1.0] * 30) == flag(eps[::-1], [1.0] * 30)  # ties don't depend on the order


def test_no_model_without_enough_history():
    assert fit(history(KNOWN), date(2026, 12, 10)) is None


def test_a_model_learns_that_busy_places_come_back():
    reports = []
    for week in range(20):
        opened = datetime(2026, 7, 1) + week * 7 * DAY
        for i in range(120):
            if i < 40 or week % 10 == i % 10:  # the first 40 places come back every week, the others every ten
                reports.append(rep(opened.isoformat(), (opened + DAY).isoformat(), address=f"{i} OAK STREET"))
    known = history(reports)
    model = fit(known, date(2026, 11, 14))
    last = [e for e in known.episodes if e.end and e.end.date() == date(2026, 11, 12)]
    chance = dict(zip((e.place.split()[0] for e in last), model.chances([known.features(e) for e in last])))
    assert min(p for i, p in chance.items() if int(i) < 40) > max(p for i, p in chance.items() if int(i) >= 40)


def test_a_list_is_scored_only_when_its_time_is_up():
    assert due(made_on=date(2026, 12, 20), as_of=date(2026, 12, 26), days=7) is False
    assert due(made_on=date(2026, 12, 20), as_of=date(2026, 12, 27), days=7) is True


CLOSED = [rep("2026-12-08", "2026-12-10", address=f"{i} OAK STREET") for i in range(1, 5)] + [rep("2026-12-08", "2026-12-10")]


def rows_for(reports, by_place):
    eps = {e.place: e for e in merge(reports)}
    return ledger_rows(date(2026, 12, 10), [(eps[p + "|"], by, 0.5) for p, by in by_place.items()])


def test_second_run_in_a_day_never_rewrites_the_list(tmp_path):
    f = tmp_path / "2026-12-10.csv"
    assert write_ledger(f, rows_for(CLOSED, {"1 OAK STREET": "both"})) is True
    before = f.read_bytes()
    assert write_ledger(f, rows_for(CLOSED, {"2 OAK STREET": "rule"})) is False and f.read_bytes() == before


def test_ledger_has_no_exact_address(tmp_path):
    f = tmp_path / "2026-12-10.csv"
    write_ledger(f, rows_for(CLOSED, {ADDRESS.replace("  ", " "): "model"}))
    assert "610 WEST" not in f.read_text().upper() and "600 block of West 145 Street" in f.read_text()
    assert read_ledger(f)[0]["place_id"] == place_id("nyc-heat", "610 WEST 145 STREET|")


def test_a_list_is_scored_against_what_happened_next():
    rows = rows_for(CLOSED, {"1 OAK STREET": "both", "2 OAK STREET": "model", "3 OAK STREET": "rule"})
    after = CLOSED + [
        rep("2026-12-11T12:00", None, address="1 OAK STREET"),  # counts: more than a day after closing
        rep("2026-12-11", None, address="2 OAK STREET"),  # the same problem, reported again within a day
        rep("2026-12-20", None, address="3 OAK STREET"),  # day 10: too late for the 7-day score
        rep("2026-12-12", None, address="4 OAK STREET"),  # came back, nobody flagged it
    ]
    week = score("nyc-heat", rows, after, date(2026, 12, 10), 7)
    month = score("nyc-heat", rows, after, date(2026, 12, 10), 30)
    assert week == {"made_on": "2026-12-10", "series": "nyc-heat", "days": 7, "flagged_model": 2, "back_model": 1,
                    "flagged_rule": 2, "back_rule": 1, "closed_all": 5, "back_all": 2, "not_found": 0}
    assert (month["back_model"], month["back_rule"], month["back_all"]) == (1, 2, 3)


def test_ledger_ids_cannot_be_guessed_back_into_an_address(monkeypatch):
    monkeypatch.setenv("LEDGER_KEY", "one")
    first = place_id("nyc-heat", "610 WEST 145 STREET|10031")
    assert first == place_id("nyc-heat", "610 WEST 145 STREET|10031") and len(first) == 12
    monkeypatch.setenv("LEDGER_KEY", "two")
    assert place_id("nyc-heat", "610 WEST 145 STREET|10031") != first


def test_a_place_we_can_no_longer_find_is_reported_not_counted_as_wrong():
    rows = rows_for(CLOSED, {"1 OAK STREET": "both", "2 OAK STREET": "both", "3 OAK STREET": "both"})
    after = [r for r in CLOSED if not r.place.startswith("3 ")] + [rep("2026-12-13", None, address="1 OAK STREET")]
    result = score("nyc-heat", rows, after, date(2026, 12, 10), 7)
    assert (result["flagged_model"], result["back_model"], result["not_found"]) == (2, 1, 1)


def test_a_list_we_mostly_cannot_match_gets_no_result(monkeypatch):
    """A new LEDGER_KEY once turned every forecast into "0 came back"."""
    rows = rows_for(CLOSED, {"1 OAK STREET": "both", "2 OAK STREET": "both", "3 OAK STREET": "both"})
    monkeypatch.setenv("LEDGER_KEY", "another key")
    after = CLOSED + [rep("2026-12-13", None, address="1 OAK STREET")]
    result = score("nyc-heat", rows, after, date(2026, 12, 10), 7)
    assert result == {"made_on": "2026-12-10", "series": "nyc-heat", "days": 7, "flagged_model": 0, "back_model": 0,
                      "flagged_rule": 0, "back_rule": 0, "closed_all": 0, "back_all": 0, "not_found": 3}


def test_duplicates_neither_close_a_problem_nor_bring_it_back():
    rows = rows_for(CLOSED, {"1 OAK STREET": "both"})
    after = CLOSED + [rep("2026-12-13", "2026-12-14", address="1 OAK STREET", note="DUP-Duplicate SR"),
                      rep("2026-12-08", "2026-12-10", address="9 OAK STREET", note="DUP-Duplicate SR")]
    result = score("nyc-heat", rows, after, date(2026, 12, 10), 7)
    assert (result["back_model"], result["closed_all"]) == (0, 5)


def weekly(places=120, weeks=24, busy=40):
    """The first `busy` places come back every week, the others every ten."""
    reports = []
    for week in range(weeks):
        opened = datetime(2026, 6, 24) + week * 7 * DAY
        reports += [rep(opened.isoformat(), (opened + DAY).isoformat(), address=f"{i} OAK STREET")
                    for i in range(places) if i < busy or week % 10 == i % 10]
    return reports


def test_a_test_on_past_weeks_cannot_see_the_future():
    """Everything after the 30-day answers is rewritten. The picks and their results must not move."""
    day = date(2026, 11, 1)
    reports = weekly()
    later = datetime(2026, 12, 2)
    changed = [r for r in reports if r.opened < later] + [rep("2026-12-05", None, address=f"{i} OAK STREET") for i in range(120)] * 3
    assert backtest(reports, anywhere, [day]) == backtest(changed, anywhere, [day])
    # and what happened in between decides the result, but not who was picked
    silent = [r for r in reports if r.opened <= datetime(2026, 11, 2)]
    assert backtest(reports, anywhere, [day]).rule > 0 and backtest(silent, anywhere, [day]).rule == 0


def test_a_test_on_past_weeks_does_not_know_what_will_be_called_a_duplicate():
    """On November 1 the second report is still open, so the problem is too. Nine days later the city calls it a duplicate."""
    day = date(2026, 11, 1)
    def places(closed, note):
        out = []
        for i in range(60):
            out += [rep("2026-10-26", "2026-10-29", address=f"{i} FIR STREET"), rep("2026-10-27", closed, address=f"{i} FIR STREET", note=note)]
        return out
    assert backtest(weekly() + places("2026-11-10", "DUP-Duplicate SR"), anywhere, [day]) == backtest(weekly() + places(None, ""), anywhere, [day])


def test_the_model_never_learns_from_weeks_without_an_answer():
    reports = weekly()
    known = history(reports)
    seen = []
    features = known.features
    known.features = lambda e: seen.append(e.end.date()) or features(e)
    assert fit(known, date(2026, 11, 30)) is not None
    assert max(seen) <= date(2026, 10, 30) and min(seen) >= date(2026, 8, 2)


def test_a_forecast_is_scored_by_the_same_calendar_days():
    reports = [rep("2026-10-30", "2026-11-01T08:00"), rep("2026-11-08T20:00", None)]
    known = history(reports)
    assert known.came_back(reports[0].place, reports[0].closed, 7) and not known.came_back(reports[0].place, reports[0].closed, 6)
