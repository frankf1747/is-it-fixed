from datetime import date

from factories import HEAT
from fixed.forecast import Backtest, Forecast
from fixed.summarize import forecast_entry

D = date(2026, 12, 20)


def due(day, days, flagged, back, rule, all_, back_all, series="nyc-heat"):
    return {"made_on": day, "series": series, "days": days, "flagged_model": flagged, "back_model": back,
            "flagged_rule": flagged, "back_rule": rule, "closed_all": all_, "back_all": back_all}


OURS = Forecast("model", Backtest(0.27, 0.67, 0.72), [{"by": "both"}, {"by": "model"}, {"by": "rule"}])


def test_before_the_first_score_the_test_on_past_weeks_is_shown():
    assert forecast_entry(HEAT, OURS, [], "2026-12-20", D) == {
        "mode": "model", "flagged": 2, "since": "2026-12-20", "test": {"base": 0.27, "ours": 0.72}, "score": None}


def test_early_scores_are_used_until_a_final_one_exists():
    early = [due("2026-12-10", 7, 10, 4, 3, 100, 20), due("2026-12-11", 7, 10, 6, 6, 100, 30), due("2026-12-11", 7, 9, 9, 9, 9, 9, "la-dumping")]
    assert forecast_entry(HEAT, OURS, early, "2026-12-10", D)["score"] == {
        "days": 7, "lists": 2, "flagged": 20, "back": 10, "ruleBack": 9, "baseRate": 0.25}
    final = early + [due("2026-11-15", 30, 48, 41, 38, 476, 243)]
    assert forecast_entry(HEAT, OURS, final, "2026-11-15", D)["score"]["days"] == 30


def test_only_lists_that_came_due_in_the_last_28_days_count():
    old = [due("2026-10-01", 30, 10, 1, 1, 100, 10), due("2026-11-15", 30, 48, 41, 38, 476, 243)]
    assert forecast_entry(HEAT, OURS, old, "2026-10-01", D)["score"]["flagged"] == 48


def test_no_forecast_says_why():
    rare = Forecast("none", Backtest(0.02, 0.02, 0.04), [])
    weak = Forecast("none", Backtest(0.40, 0.50, 0.52), [])
    assert forecast_entry(HEAT, rare, [], None, D) == {"mode": "none", "why": "rare"}
    assert forecast_entry(HEAT, weak, [], None, D) == {"mode": "none", "why": "weak"}


def test_a_list_we_could_not_match_never_hides_the_scores_we_have():
    unmatched = due("2026-11-18", 30, 0, 0, 0, 0, 0)
    early = due("2026-12-10", 7, 10, 7, 6, 100, 30)
    assert forecast_entry(HEAT, OURS, [unmatched, early], "2026-11-15", D)["score"]["days"] == 7
