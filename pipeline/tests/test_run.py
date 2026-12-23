import json
from datetime import date, datetime, timedelta
from urllib.error import HTTPError

import pytest

from fixed.fetch import MissingDataset
from fixed import run as run_module
from fixed.run import publish, published
from fixed.series import SERIES

NOW = datetime(2026, 12, 21, 9)
OLD_AS_OF = "2026-12-19"


def rows(days=60):
    """Twenty reports a day at the same fifty places, each closed the next day."""
    out = []
    for ago in range(days, -1, -1):
        opened = datetime(2026, 12, 21, 1) - timedelta(days=ago)
        for i in range(20):
            out.append({"id": f"{ago}-{i}", "opened": (opened + timedelta(minutes=i)).isoformat(),
                        "closed": (opened + timedelta(hours=20)).isoformat() if ago else None,
                        "address": f"{(ago * 20 + i) % 50 + 1} OAK STREET", "lat": "40.7", "lng": "-73.9"})
    return out


def uneven(days=170):
    """Twenty problems close each day: two at four places that keep coming back, eighteen at places seen once."""
    out = rows(days)
    for n, r in enumerate(out):
        i = n % 20
        r["address"] = f"{n // 20 * 2 % 4 + i + 1} OAK STREET" if i < 2 else f"{n} ELM STREET"
    return out


def old_files(name):
    series = name.removesuffix(".json").removesuffix("-places")
    if name.endswith("-places.json"):
        return {"id": series, "day0": "2026-06-22", "lat": [1.0], "lng": [2.0], "times": [3], "flag": [0], "block": ["old"], "spans": [[]]}
    return {"id": series, "asOf": OLD_AS_OF, "frames": [], "city": {"closed": [100] * 16, "back": [30] * 16}, "quick": 0.9, "areas": []}


def run(tmp_path, broken=None, error=None, previous=old_files):
    feed = {s.id: rows() for s in SERIES}
    for series_id in feed:
        if broken in (series_id, "all"):
            feed[series_id] = error or [r for r in rows() if r["opened"] < "2026-12-10"]
    publish(feed, tmp_path, NOW, previous)
    index = json.loads((tmp_path / "index.json").read_text())
    return {s["id"]: s for s in index["series"]}


def test_a_good_day_updates_everything(tmp_path):
    out = run(tmp_path)
    assert {s["status"] for s in out.values()} == {"ok"} and len(out) == len(SERIES)
    entry = out["sf-streets"]
    assert (entry["city"], entry["problem"], entry["label"], entry["noun"]) == ("sf", "streets", "Dirty streets", "dirty-street problems")
    assert (entry["asOf"], entry["status"], entry["reason"]) == ("2026-12-20", "ok", None)
    assert entry["yesterday"]["new"] == 20 and entry["forecast"]["mode"] == "none" and entry["trend"] == "flat"
    assert entry["located"] == 1.0


def test_a_paused_series_keeps_its_last_good_data_and_the_others_still_update(tmp_path):
    out = run(tmp_path, broken="sf-streets")
    assert out["sf-streets"]["status"] == "paused" and out["sf-streets"]["asOf"] == OLD_AS_OF
    assert out["sf-streets"]["reason"] == "Reports dropped suddenly"
    assert (out["sf-streets"]["share"], out["sf-streets"]["yesterday"], out["sf-streets"]["forecast"]) == (0.3, None, None)
    assert out["nyc-heat"]["status"] == "ok" and out["nyc-heat"]["asOf"] == "2026-12-20"
    assert json.loads((tmp_path / "sf-streets-places.json").read_text())["block"] == ["old"]
    assert json.loads((tmp_path / "sf-repeats.json").read_text())["problems"]["streets"]["times"] == [3]


@pytest.mark.parametrize("error, reason", [
    (MissingDataset("x"), "The city hasn't published this year's data yet"),
    (OSError("secret detail"), "The city's data site didn't answer"),
])
def test_a_failed_download_pauses_with_a_plain_reason(tmp_path, error, reason):
    assert run(tmp_path, broken="la-lights", error=error)["la-lights"]["reason"] == reason


def test_a_paused_series_without_old_data_is_listed_but_has_no_file(tmp_path):
    out = run(tmp_path, broken="sf-streets", previous=lambda name: None)
    assert out["sf-streets"]["status"] == "paused" and out["sf-streets"]["asOf"] is None
    assert not (tmp_path / "sf-streets.json").exists()


def test_nothing_is_published_if_every_series_fails(tmp_path):
    with pytest.raises(SystemExit):
        run(tmp_path, broken="all", previous=lambda name: None)
    assert list(tmp_path.iterdir()) == []


def test_the_newest_unfinished_day_is_left_out(tmp_path):
    """The feed ends on the morning of December 21, so that day is only half told."""
    feed = {s.id: rows() + [{**r, "id": "x", "opened": "2026-12-21T02:00:00", "address": f"{i} NEW STREET"} for i, r in enumerate(rows()[:30])]
            for s in SERIES}
    publish(feed, tmp_path, NOW, old_files)
    heat = next(s for s in json.loads((tmp_path / "index.json").read_text())["series"] if s["id"] == "nyc-heat")
    assert heat["asOf"] == "2026-12-20" and heat["yesterday"]["new"] == 20


def test_each_morning_adds_one_list_and_never_rewrites_it(tmp_path):
    ledger = tmp_path / "ledger"
    feed = {s.id: uneven() for s in SERIES}
    publish(feed, tmp_path / "a", NOW, old_files, ledger=ledger, scores=tmp_path / "scores.csv")
    names = sorted(p.name for p in ledger.iterdir())
    assert len(names) == len(SERIES) and "2026-12-20-nyc-heat.csv" in names
    heat = ledger / "2026-12-20-nyc-heat.csv"
    before = heat.read_bytes()
    assert before.count(b"nyc-heat") == 2  # a tenth of the twenty problems that closed that day
    publish({**feed, "nyc-heat": uneven(days=100)}, tmp_path / "b", NOW, old_files, ledger=ledger, scores=tmp_path / "scores.csv")
    assert heat.read_bytes() == before


def test_the_page_always_shows_the_saved_list(tmp_path):
    ledger = tmp_path / "ledger"
    feed = {s.id: uneven() for s in SERIES}
    publish(feed, tmp_path / "a", NOW, old_files, ledger=ledger)
    saved = (ledger / "2026-12-20-nyc-heat.csv").read_text().splitlines()
    (ledger / "2026-12-20-nyc-heat.csv").write_text("\n".join(saved[:2]) + "\n")  # as if the first run knew less
    publish(feed, tmp_path / "b", NOW, old_files, ledger=ledger)
    entry = next(s for s in json.loads((tmp_path / "b" / "index.json").read_text())["series"] if s["id"] == "nyc-heat")
    assert entry["forecast"]["flagged"] == 1
    assert sum(json.loads((tmp_path / "b" / "nyc-heat-places.json").read_text())["flag"]) == 1


def test_a_series_that_recovers_later_the_same_day_still_gets_its_list(tmp_path):
    ledger = tmp_path / "ledger"
    feed = {s.id: uneven() for s in SERIES}
    publish({**feed, "nyc-heat": OSError("down")}, tmp_path / "a", NOW, old_files, ledger=ledger)
    assert not (ledger / "2026-12-20-nyc-heat.csv").exists()
    publish(feed, tmp_path / "b", NOW, old_files, ledger=ledger)
    assert (ledger / "2026-12-20-nyc-heat.csv").read_text().count("nyc-heat") == 2


def test_a_changed_feed_stays_paused_until_a_person_clears_it(tmp_path):
    held = tmp_path / "paused.csv"
    broken = [r for r in rows() if r["opened"] < "2026-12-10"]
    def heat(feed, name):
        publish({**{s.id: rows() for s in SERIES}, "nyc-heat": feed}, tmp_path / name, NOW, old_files, paused=held)
        return next(s for s in json.loads((tmp_path / name / "index.json").read_text())["series"] if s["id"] == "nyc-heat")
    assert heat(broken, "a")["status"] == "paused"
    assert held.read_text() == "series,since,reason\nnyc-heat,2026-12-20,Reports dropped suddenly\n"
    assert heat(rows(), "b")["reason"] == "Reports dropped suddenly"  # looks normal again, but nobody has checked
    held.write_text("series,since,reason\n")
    assert heat(rows(), "c")["status"] == "ok"


def test_a_site_that_was_down_is_not_held(tmp_path):
    held = tmp_path / "paused.csv"
    publish({**{s.id: rows() for s in SERIES}, "nyc-heat": OSError("down")}, tmp_path / "a", NOW, old_files, paused=held)
    assert not held.exists()


@pytest.mark.parametrize("spoil", [
    lambda r: {**r, "address": None}, lambda r: {**r, "lat": "north"}, lambda r: {**r, "opened": "yesterday"}])
def test_an_unusable_series_pauses_alone(tmp_path, spoil):
    feed = {s.id: rows() for s in SERIES}
    feed["sf-streets"] = [spoil(r) for r in feed["sf-streets"]]
    publish(feed, tmp_path, NOW, old_files)
    status = {s["id"]: (s["status"], s["reason"]) for s in json.loads((tmp_path / "index.json").read_text())["series"]}
    assert status["sf-streets"] == ("paused", "The city's reports had no usable address or date")
    assert status["sf-lights"] == ("ok", None)


def test_a_feed_that_cannot_even_be_opened_pauses_alone(tmp_path, monkeypatch):
    real = run_module.read
    def read(rows, series):
        if series.id == "sf-streets":
            raise RuntimeError("surprise")
        return real(rows, series)
    monkeypatch.setattr(run_module, "read", read)
    out = run(tmp_path)
    assert (out["sf-streets"]["status"], out["sf-streets"]["reason"]) == ("paused", "Something in this data couldn't be read")
    assert out["sf-lights"]["status"] == "ok"


def test_every_city_opens_on_its_strongest_number_with_one_address_as_proof(tmp_path):
    feed = {s.id: rows() for s in SERIES}
    feed["sf-streets"] = [r for r in feed["sf-streets"] if r["opened"] < "2026-12-10"]  # paused
    publish(feed, tmp_path, NOW, old_files)
    index = json.loads((tmp_path / "index.json").read_text())
    assert set(index["front"]) == {"nyc", "la", "chi", "sf"} and index["lead"] in index["front"]
    assert index["front"]["sf"]["problem"] != "streets"
    place = index["front"]["nyc"]["place"]
    assert place["block"] == "0 block of Oak Street" and place["n"] >= 3


def test_every_listed_place_can_be_opened(tmp_path):
    publish({s.id: uneven() for s in SERIES}, tmp_path, NOW, old_files)
    listed = 0
    for series in SERIES:
        summary, places = (json.loads((tmp_path / f"{series.id}{kind}.json").read_text()) for kind in ("", "-places"))
        keys = [p["key"] for kind in ("stuck", "check", "held") for p in summary["next"][kind]["places"]] + [summary["proof"]["key"]]
        assert set(keys) <= set(places["key"])
        listed += len(keys)
    assert listed > len(SERIES)


def test_a_list_that_cannot_be_matched_raises_an_alert(tmp_path, monkeypatch):
    ledger, scores = tmp_path / "ledger", tmp_path / "scores.csv"
    ledger.mkdir()
    (ledger / "2026-12-10-nyc-heat.csv").write_text(
        "made_on,series,place_id,block,closed_on,by,score\n2026-12-10,nyc-heat,000000000000,0 block of Oak Street,2026-12-10,both,0.9\n")
    publish({s.id: rows() for s in SERIES}, tmp_path / "a", NOW, old_files, ledger=ledger, scores=scores)
    index = json.loads((tmp_path / "a" / "index.json").read_text())
    assert index["alerts"] == ["The nyc-heat list of 2026-12-10 can't be matched to its places. Has LEDGER_KEY changed?"]
    publish({s.id: rows() for s in SERIES}, tmp_path / "b", NOW, old_files, ledger=ledger, scores=scores)
    assert json.loads((tmp_path / "b" / "index.json").read_text())["alerts"] == []  # said once


def test_no_list_is_made_without_the_secret_key(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("LEDGER_KEY", raising=False)
    monkeypatch.setattr("sys.argv", ["run", "--out", str(tmp_path), "--ledger", str(tmp_path / "ledger")])
    with pytest.raises(SystemExit):
        run_module.main()
    assert "LEDGER_KEY" in capsys.readouterr().err and not (tmp_path / "ledger").exists()


def test_reports_without_an_address_are_admitted(tmp_path):
    feed = {s.id: rows() for s in SERIES}
    feed["nyc-potholes"] += [{**r, "address": None} for r in feed["nyc-potholes"]]
    publish(feed, tmp_path, NOW, old_files)
    entry = next(s for s in json.loads((tmp_path / "index.json").read_text())["series"] if s["id"] == "nyc-potholes")
    assert entry["located"] == 0.5


def test_a_surprise_in_one_series_does_not_stop_the_others(tmp_path, monkeypatch):
    real = run_module.merge
    def merge(reports, as_of=None):
        if reports[0].series == "sf-streets":
            raise ValueError("surprise")
        return real(reports, as_of)
    monkeypatch.setattr(run_module, "merge", merge)
    out = run(tmp_path)
    assert out["sf-streets"]["reason"] == "Something in this data couldn't be read"
    assert out["nyc-heat"]["status"] == "ok"


def test_old_files_are_only_given_up_when_they_do_not_exist(monkeypatch):
    def answer(code):
        def get(url):
            raise HTTPError(url, code, "", {}, None)
        return get
    monkeypatch.setattr(run_module, "get_json", answer(404))
    assert published("https://example.test/data")("a.json") is None
    monkeypatch.setattr(run_module, "get_json", answer(503))
    with pytest.raises(HTTPError):  # better no update today than losing a paused map's last good day
        published("https://example.test/data")("a.json")


def test_flagged_places_are_ringed_and_scored_when_their_time_is_up(tmp_path):
    ledger, scores = tmp_path / "ledger", tmp_path / "scores.csv"
    feed = {s.id: uneven() for s in SERIES}
    early = {k: [{**r, "closed": r["closed"] if r["closed"] and r["closed"] < "2026-12-13T09" else None}
                 for r in v if r["opened"] < "2026-12-13T09"] for k, v in feed.items()}
    publish(early, tmp_path / "a", datetime(2026, 12, 13, 9), old_files, ledger=ledger, scores=scores)
    assert sum(json.loads((tmp_path / "a" / "nyc-heat-places.json").read_text())["flag"]) == 2
    assert sum(a["expected"] for a in json.loads((tmp_path / "a" / "nyc-heat.json").read_text())["areas"]) == 1
    assert not scores.exists()
    for _ in range(2):  # a second run the same day adds nothing
        publish(feed, tmp_path / "b", NOW, old_files, ledger=ledger, scores=scores)
    lines = scores.read_text().splitlines()
    assert lines[0].startswith("made_on,series,days,") and len(lines) == 1 + len(SERIES)
    assert [l for l in lines if "nyc-heat" in l][0].startswith("2026-12-12,nyc-heat,7,")


def test_a_paused_series_makes_no_forecast(tmp_path):
    feed = {s.id: uneven() for s in SERIES}
    feed["sf-streets"] = [r for r in feed["sf-streets"] if r["opened"] < "2026-12-10"]
    publish(feed, tmp_path / "a", NOW, old_files, ledger=tmp_path / "ledger", scores=tmp_path / "scores.csv")
    assert not (tmp_path / "ledger" / "2026-12-20-sf-streets.csv").exists()
