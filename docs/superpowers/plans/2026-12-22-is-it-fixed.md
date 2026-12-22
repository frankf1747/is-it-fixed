# Is It Actually Fixed? Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public site that updates every morning and shows, on a real street map, whether problems four cities marked "closed" came back.

**Architecture:** A Python job downloads the last 180 days of reports each morning, merges them into problems, checks the data for silent changes, and writes small JSON files plus a dated forecast list. A static MapLibre site reads those files. GitHub Actions runs the job, commits the forecast list as public proof, and publishes to GitHub Pages. There is no server and no database.

**Tech Stack:** Python 3.12 with `uv`, `pytest`, `shapely`, `scikit-learn`. TypeScript 7.1, Vite 8.4, MapLibre GL JS 6.23, Vitest 5.1, Playwright 1.66. OpenFreeMap `positron` tiles.

**Spec:** `docs/superpowers/specs/2026-12-22-is-it-fixed-design.md`

## The plan in plain words

| Task | What exists when it's done |
|---|---|
| 1. Download | Real reports from all four cities on disk |
| 2. Measure | The honest "came back" number |
| 3. Neighborhoods | One small data file per city and problem |
| 4. **Real map** | **Colored neighborhoods and Play. The owner looks at it here.** |
| 5. Street level | Dots, and one place's story when tapped |
| 6. Safety checks | A changed feed pauses instead of publishing a false trend |
| 7. Forecast | Dated predictions and public scores |
| 8. Page | Headline, picker, score, method, phone layout |
| 9. Launch | Runs by itself every morning |

## Global Constraints

- Repo: `~/Documents/GitHub/is-it-fixed`, Python package `fixed` in `pipeline/`, site in `site/`.
- Came back = a new problem at the same place more than 1 and up to 30 days after the last one closed.
- Reports at one place that overlap, or arrive within 1 day of the last close, are one problem.
- Color scale, identical for every city and problem: blended between `0 #fdebc8`, `0.05 #fbd38a`, `0.15 #f7a94a`, `0.30 #ee7430`, `0.45 #cf3f22`, `0.60 #8a1a1b` (and that last color above 60%). *Replaced December 22: each problem has its own hue with the same darkness at the same share; see the design's update and `site/src/problems.ts`.* Never a separate scale per series.
- A neighborhood needs at least 10 new problems in the 28-day window to get a color.
- No apartment number, exact house number or reporter detail in any published file or the ledger. Places show as a block.
- Copy never says the city "failed". A repeat is "reported again" or "came back".
- No paid service, API key or tracking. Requests use the User-Agent `is-it-fixed`.
- Map credit (OpenFreeMap, OpenMapTiles, OpenStreetMap) stays visible.
- City times are local and carry no timezone. A city's `as_of` is the day before its newest report, because the newest day is incomplete.
- Ask the owner before creating the public GitHub repo, the first push, and turning on Pages.

## Review Focus

1. **A city's feed is late or empty:** the page keeps the last good data and shows its date. Test in Task 6.
2. **January 1, no Los Angeles 2027 dataset yet:** Los Angeles pauses with a reason, and the other cities update. Test in Task 1.
3. **No WebGL, or the map tiles are down:** the neighborhood list still answers the question. Test in Task 8.
4. **The daily job runs twice in one day:** no duplicate forecast rows, and the first list is never rewritten. Test in Task 7.
5. **A finger on a 5-pixel dot:** a tap within 12 pixels opens the nearest place. Test in Task 5.

## File Structure

```
pipeline/fixed/series.py      cities, fields and problems (the only place names are typed)
pipeline/fixed/fetch.py       download from the four data sites
pipeline/fixed/clean.py       addresses, blocks, dates, single-address floods
pipeline/fixed/episodes.py    merge reports into problems; the came-back test
pipeline/fixed/areas.py       which neighborhood a point is in
pipeline/fixed/summarize.py   28-day windows, shares, changes, place files, story
pipeline/fixed/guard.py       has the feed changed under us?
pipeline/fixed/forecast.py    rule, model, daily list, scoring
pipeline/fixed/run.py         one command that does all of it
geo/build.sh                  fetch and simplify boundaries (run once, output committed)
site/public/geo/*.geojson     nyc, la, chi, sf; properties {id, name}
site/public/data/             written by the job, not committed
site/src/{types,data,scale,map,places,card,timeline,page,main}.ts
ledger/YYYY-MM-DD.csv         one forecast list per day, never edited
scores/scores.csv             one row per list, series and horizon
.github/workflows/{ci,daily}.yml
```

---

### Task 1: Repo and download

**Files:**
- Create: `pipeline/pyproject.toml`, `pipeline/fixed/series.py`, `pipeline/fixed/fetch.py`, `.gitignore`, `README.md`
- Move in: this plan and its spec, to `docs/superpowers/`
- Test: `pipeline/tests/test_fetch.py`

**Interfaces:**
- Produces:
  - `City(id, name, domain, datasets, id_f, opened_f, closed_f, address_f, lat_f, lng_f, note_f, zip_f)` and `CITIES: dict[str, City]`
  - `Series(id, city, problem, label, noun, where)` and `SERIES: tuple[Series, ...]`
  - `fetch.build_query(city: City, series: Series, since: date, limit: int, offset: int) -> str`
  - `fetch.la_datasets(since: date, today: date, catalog: list[dict]) -> tuple[str, ...]`, raising `MissingDataset`
  - `fetch.fetch_series(series: Series, since: date, today: date) -> list[dict]` with keys `id, opened, closed, address, lat, lng, note, zip`

**City settings (all checked against the live sites on 2026-12-22):**

| | nyc | la | chi | sf |
|---|---|---|---|---|
| domain | data.cityofnewyork.us | data.lacity.org | data.cityofchicago.org | data.sf.gov |
| dataset | erm2-nwe9 | 2026: 2cy6-i7zn | v6vf-nfxy | vw6y-z8j6 |
| id | unique_key | casenumber | sr_number | service_request_id |
| opened | created_date | createddate | created_date | requested_datetime |
| closed | closed_date | closeddate | closed_date | closed_date |
| address | incident_address | locator_gis_returned_address | street_address | address |
| lat, lng | latitude, longitude | geolocation__latitude__s, geolocation__longitude__s | latitude, longitude | lat, long |
| note | resolution_description | resolution_code__c | status | status_notes |
| zip | incident_zip | none | none | none |

**Problems (`id`: filter). Every type is compared in lower case:**

- `nyc-heat`: `lower(complaint_type)='heat/hot water'`
- `nyc-rats`: `'rodent'`; `nyc-dumping`: `'illegal dumping'`; `nyc-graffiti`: `'graffiti'`; `nyc-lights`: `'street light condition'`
- `nyc-potholes`: `'street condition'` and `lower(descriptor)='pothole'`
- `la-dumping`: `lower(type)='illegal dumping item pickup'`; `la-potholes`: `'street pavement issues'`, label "Potholes and pavement"; `la-lights`: `'streetlight repair services'`
- `chi-*`, all with `duplicate=false`: graffiti `'graffiti removal request'`, rats `'rodent baiting/rat complaint'`, potholes `'pothole in street complaint'`, dumping `'fly dumping complaint'`, lights `'street light out complaint'`
- `sf-graffiti`: `lower(service_name)='graffiti public'`; `sf-streets`: `'street and sidewalk cleaning'`; `sf-lights`: `'streetlights'`

- [ ] **Step 1: Create the local repo**, move the two docs in, add `pyproject.toml` (Python `>=3.12`; `shapely`, `scikit-learn`; dev `pytest`). Ignore `site/public/data/`, `node_modules/`, `.venv/`, `cache/`.

- [ ] **Step 2: Write the failing tests**

```python
def test_type_match_ignores_case():
    q = build_query(CITIES["nyc"], series("nyc-heat"), date(2026, 6, 24), 50000, 0)
    assert "lower(complaint_type)='heat/hot water'" in q

def test_old_cases_that_closed_recently_are_included():
    q = build_query(CITIES["chi"], series("chi-potholes"), date(2026, 6, 24), 50000, 0)
    assert "created_date>='2026-06-24'" in q and "closed_date>='2026-06-24'" in q and " or " in q.lower()

CATALOG = [{"id": "73a2-6ar5", "name": "MyLA311 Cases March 2025 to December 2025"},
           {"id": "2cy6-i7zn", "name": "MyLA311 Cases 2026"}]

def test_la_uses_every_year_in_the_window():
    assert la_datasets(date(2025, 12, 1), date(2026, 5, 1), CATALOG) == ("73a2-6ar5", "2cy6-i7zn")

def test_la_missing_year_is_an_error_not_an_empty_result():
    with pytest.raises(MissingDataset, match="2027"):
        la_datasets(date(2026, 7, 5), date(2027, 1, 1), CATALOG)

def test_series_ids_are_unique_and_point_at_real_cities():
    assert len({s.id for s in SERIES}) == len(SERIES) == 17
    assert all(s.city in CITIES for s in SERIES)
```

- [ ] **Step 3: Run** `cd pipeline && uv run pytest tests/test_fetch.py -v`. Expected: FAIL on import.

- [ ] **Step 4: Implement `series.py` and `fetch.py`.** Page by 50,000 rows ordered by the id field, with 6 downloads at once, a 55-second timeout and 3 tries with a growing wait. A 403 or 429 stops that city at once; never retry around a block. The Los Angeles catalog is `https://data.lacity.org/api/catalog/v1?domains=data.lacity.org&q=MyLA311 Cases`.

- [ ] **Step 5: Run the tests.** Expected: 5 passed.

- [ ] **Step 6: Try it for real:** `uv run python -m fixed.fetch --since 2026-06-24 --out cache/`. Expected: 17 non-empty files in under 2 minutes; `nyc-heat` has rows on both sides of 2026-11-30.

- [ ] **Step 7: Commit** `feat: download reports from four cities`

---

### Task 2: The measure

**Files:**
- Create: `pipeline/fixed/clean.py`, `pipeline/fixed/episodes.py`
- Test: `pipeline/tests/test_clean.py`, `pipeline/tests/test_episodes.py`

**Interfaces:**
- Consumes: rows from `fetch_series`
- Produces:
  - `Report(series, place, block, lat, lng, opened, closed, note)`; `closed` is `None` when open
  - `clean.place_key(address: str, zip_code: str | None) -> str | None`
  - `clean.block_label(address: str) -> str`
  - `clean.to_reports(rows: list[dict], series: Series, now: datetime) -> list[Report]`
  - `clean.drop_floods(reports: list[Report]) -> tuple[list[Report], list[str]]`
  - `Episode(series, place, block, lat, lng, start, end, reports, note, back)`; `back` is true when it came back from the previous one
  - `episodes.merge(reports: list[Report]) -> list[Episode]`, sorted by place then start
  - `episodes.returned(ep: Episode, following: Episode | None, days: int) -> bool`

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("a,b", [
    ("445 LEAVENWORTH ST, SAN FRANCISCO, CA 94102", "445 LEAVENWORTH ST, SAN FRANCISCO, CA 94102, US"),
    ("625 EDDY ST, Virtual, SAN FRANCISCO, CA 94109, US", "625 Eddy St, SAN FRANCISCO, CA 94109"),
    ("610 WEST  145 STREET", "610 West 145 Street"),
])
def test_same_place_despite_format_changes(a, b):
    assert place_key(a, None) == place_key(b, None)

def test_same_street_in_two_zips_is_two_places():
    assert place_key("10 MAIN STREET", "10044") != place_key("10 MAIN STREET", "11354")

@pytest.mark.parametrize("address,label", [
    ("610 WEST  145 STREET", "600 block of West 145 Street"),
    ("30-70 34 STREET", "30-00 block of 34 Street"),
    ("8 GOUGH ST, SAN FRANCISCO, CA 94103, US", "0 block of Gough St"),
    ("WILSHIRE BLVD & ALVARADO ST", "Wilshire Blvd & Alvarado St"),
])
def test_block_hides_the_house_number(address, label):
    assert block_label(address) == label

def test_close_dates_in_the_future_or_before_opening_count_as_open():
    now = datetime(2026, 12, 21)
    assert report(opened="2026-12-01", closed="2033-03-01", now=now).closed is None
    assert report(opened="2026-12-01", closed="2026-11-30", now=now).closed is None

def test_one_address_flooding_a_series_is_dropped_and_named():
    kept, dropped = drop_floods(reports_at("2230 W 6TH ST", 300) + reports_spread(700))
    assert len(kept) == 700 and dropped == [place_key("2230 W 6TH ST", None)]

def test_ten_neighbors_one_cold_building_is_one_problem():
    eps = merge([rep("2026-12-01", "2026-12-04") for _ in range(10)])
    assert len(eps) == 1 and eps[0].reports == 10

def test_report_within_a_day_of_closing_is_the_same_problem():
    assert len(merge([rep("2026-12-01", "2026-12-04"), rep("2026-12-04T20:00", "2026-12-06")])) == 1

def test_report_nine_days_later_came_back():
    first, second = merge([rep("2026-12-01", "2026-12-04"), rep("2026-12-13", None)])
    assert second.back and returned(first, second, 30) and not returned(first, second, 7)

def test_report_31_days_later_is_a_new_problem():
    first, second = merge([rep("2026-11-01", "2026-11-04"), rep("2026-12-05", None)])
    assert not second.back
```

- [ ] **Step 2: Run** `uv run pytest tests/test_clean.py tests/test_episodes.py -v`. Expected: FAIL on import.

- [ ] **Step 3: Implement.** Rows without an address or coordinates are skipped and counted. A flood is one place with more than 200 reports and more than 10% of its series in the last 28 days. `merge` is one pass per place:

```python
if current and r.opened <= current.end + timedelta(days=1):
    current.end = max(current.end, r.closed or FOREVER)   # joins the open problem
else:
    start a new episode; back = previous is not None and r.opened - previous.end <= timedelta(days=30)
```

`FOREVER` becomes `None` in the finished `Episode`.

- [ ] **Step 4: Run the tests.** Expected: all pass.

- [ ] **Step 5: Check against the numbers in the spec.** Run `uv run python -m fixed.episodes cache/ --from 2026-11-23 --to 2026-12-20`. Expected, within 3 points: nyc-heat 43%, sf-streets 39%, la-dumping 28%, chi-rats 19%, chi-graffiti 14%, nyc-dumping 13%, nyc-rats 10%, sf-graffiti 9%, la-potholes 7%, chi-potholes 4%. `nyc-potholes`, `nyc-graffiti`, `chi-dumping` and the four streetlight series are new, so record what they show. If one misses, find out why before going on.

- [ ] **Step 6: Commit** `feat: merge reports into problems and measure what comes back`

---

### Task 3: Neighborhoods and data files

**Files:**
- Create: `geo/build.sh`, `site/public/geo/{nyc,la,chi,sf}.geojson`, `pipeline/fixed/areas.py`, `pipeline/fixed/summarize.py`, `pipeline/fixed/run.py`
- Test: `pipeline/tests/test_summarize.py`

**Interfaces:**
- Consumes: `Episode`, `SERIES`
- Produces:
  - `areas.AreaIndex(path).find(lat: float, lng: float) -> str | None`
  - `summarize.shrunk_share(new: int, back: int, city_share: float) -> float | None`
  - `summarize.series_file(series, episodes, areas, as_of) -> dict`
  - `summarize.places_file(series, episodes, as_of) -> dict`
  - `run.py`: `python -m fixed.run --out DIR [--cache DIR] [--as-of DATE]`

**File shapes (the contract with the site):**

```jsonc
// {series}.json
{ "id": "nyc-heat", "asOf": "2026-12-20",
  "frames": ["2026-09-06", "…16 dates, one a week, last = asOf"],
  "city": { "new": [16 ints], "back": [16 ints] },
  "areas": [{ "id": "BK0101", "name": "Greenpoint", "new": [16], "back": [16],
              "share": [16 of number|null], "change": 0.09, "expected": false }] }
// {series}-places.json: columns, one entry per place
{ "day0": "2026-06-24", "lat": [], "lng": [], "times": [], "flag": [], "block": [],
  "spans": [[[132, 134, 1], [143, null, 2]]] }   // [startDay, endDay|null, reports]
```

**Boundaries:**

| City | Source | Areas | id, name |
|---|---|---|---|
| nyc | `data.cityofnewyork.us/resource/9nt8-h7nd.geojson` | 262 | nta2020, ntaname |
| chi | `data.cityofchicago.org/resource/igwz-8jzy.geojson` | 77 | area_numbe, community (title case) |
| sf | `data.sf.gov/resource/j2bu-swwd.geojson` | 41 | nhood, nhood |
| la | ArcGIS `Neighborhood_Council_Boundaries_(2018)` on `services5.arcgis.com/7nsPwEMP38bSkCjy` | 99 | FID, Name |

- [ ] **Step 1: Write and run `geo/build.sh`** using `npx mapshaper@0.8.25 … -simplify keep-shapes`, keeping only `id` and `name`. Expected: the four counts above, each file under 400 KB.

- [ ] **Step 2: Write the failing tests**

```python
def test_small_neighborhoods_get_no_color():
    assert shrunk_share(9, 9, 0.30) is None

def test_small_samples_lean_toward_the_city_average():
    assert shrunk_share(20, 20, 0.20) == pytest.approx(0.60)       # (20 + 20*0.20) / (20 + 20)
    assert shrunk_share(2000, 1000, 0.20) == pytest.approx(0.497, abs=0.001)

def test_sixteen_weekly_frames_each_cover_28_days():
    f = series_file(HEAT, EPISODES, AREAS, as_of=date(2026, 12, 20))
    assert len(f["frames"]) == 16 and f["frames"][-1] == "2026-12-20" and f["frames"][0] == "2026-09-06"
    assert f["city"]["new"][-1] == count_started(EPISODES, "2026-11-23", "2026-12-20")

def test_change_needs_enough_problems_in_both_months():
    assert area(f_with(new_now=19, new_before=50))["change"] is None
    assert area(f_with(new_now=20, new_before=20))["change"] is not None

def test_places_never_carry_an_exact_address():
    text = json.dumps(places_file(HEAT, EPISODES, as_of=date(2026, 12, 20)))
    assert "600 block of West 145 Street" in text and "610 West" not in text
```

- [ ] **Step 3: Run them.** Expected: FAIL on import.

- [ ] **Step 4: Implement.** `share = (back + 20 * city_share) / (new + 20)`, and `None` below 10 new problems. `change` is the last frame's share minus the share 4 frames earlier, and needs 20 new problems in both. Points outside every boundary count for the city only. `places_file` lists places where a problem closed or came back in the last 28 days, so a first report that is still open gets no dot; `times` counts how often each came back in that window; coordinates are rounded to 4 decimals.

- [ ] **Step 5: Run the tests, then** `uv run python -m fixed.run --cache cache/ --as-of 2026-12-20 --out ../site/public/data`. Expected: 34 files, each `-places.json` under 1.5 MB.

- [ ] **Step 6: Commit** `feat: neighborhood and place files`

---

### Task 4: The real map

**Files:**
- Create: `site/package.json`, `site/index.html`, `site/src/{types,data,scale,map,timeline,main}.ts`, `site/src/style.css`
- Test: `site/tests/scale.test.ts`, `site/e2e/map.spec.ts`

**Interfaces:**
- Consumes: the Task 3 files
- Produces:
  - `types.ts`: `SeriesFile`, `PlacesFile`, `Area`, matching the shapes above
  - `scale.ts`: `BREAKS`, `COLORS`, `bucket(share: number | null): number | null`, `colorOf(share): string | null`, `topChanges(areas: Area[], n?: number): Area[]`
  - `map.ts`: `createMap(el: HTMLElement): Promise<MapView>`, `MapView.show(city: string, file: SeriesFile, frame: number): void`, `MapView.on("area", cb)`
  - `timeline.ts`: `createTimeline(el, frames: string[], onFrame: (i: number) => void)`

**How it should look:**
- `https://tiles.openfreemap.org/styles/positron`, with neighborhoods drawn **below the first label layer** at 0.72 opacity, so street and place names stay readable on top.
- Neighborhoods with no share are left unfilled, with a thin gray border.
- Up to 8 arrows for changes of 8 points or more, as HTML markers: `▲ 9` or `▼ 6` in dark text on a white pill.
- `expected` neighborhoods get a 2 px dark dashed outline, on the last frame only.
- The map fills the width and at least 62% of the screen height. The legend sits on the map in one line: "Came back: under 5% · 5–15% · 15–30% · 30–45% · 45% or more".
- Hover or tap a neighborhood: "Greenpoint. 14 of 41 new problems had just been closed."
- Play moves one week every 700 ms and stops at the end. Under `prefers-reduced-motion`, colors change without fading.

- [ ] **Step 1: Write the failing unit tests**

```ts
test("the same share gets the same color everywhere", () => {
  expect([0, 0.049, 0.05, 0.15, 0.30, 0.45, 1].map(bucket)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  expect(bucket(null)).toBeNull();
});
test("arrows show only big changes, largest first", () => {
  const got = topChanges([a("x", 0.07), a("y", -0.12), a("z", 0.09), a("w", null)]);
  expect(got.map(v => v.id)).toEqual(["y", "z"]);
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement the files above.** `main.ts` opens `nyc-heat` for now. Set Vite's `base` to `"./"` so the site works under a GitHub Pages path.

- [ ] **Step 4: Write and run the browser test** (`npx playwright test e2e/map.spec.ts`): the map loads, 262 New York areas exist in the source, a street label layer is above the fill layer, Play moves the date, and there are no console errors. Expected: PASS.

- [ ] **Step 5: Look at it.** Screenshot all four cities at 1280 and 390 px wide. Check that streets are readable through the color, no arrow covers a city name, and the legend matches the colors as drawn on the map.

- [ ] **Step 6: Commit** `feat: real map with neighborhoods and playback`

- [ ] **Step 7: STOP and show the owner** the four screenshots and a running local copy. Ask whether a friend would understand it without help. Don't start Task 5 until he answers.

---

### Task 5: Street level and one place's story

**Files:**
- Create: `site/src/places.ts`, `site/src/card.ts`
- Modify: `site/src/map.ts`
- Test: `site/tests/card.test.ts`, `site/e2e/places.spec.ts`

**Interfaces:**
- Consumes: `PlacesFile`, `MapView`
- Produces:
  - `places.ts`: `Place { lat, lng, times, flag, block, spans }`, `toPlaces(file: PlacesFile): Place[]`, `nearest(places, point, project, maxPx: number): Place | null`
  - `card.ts`: `describe(place: Place): string`, `renderCard(place: Place, day0: string, asOf: string): HTMLElement`

**How it should look:**
- From zoom 12.5, neighborhood color fades to an outline and dots appear. Places load only then.
- Gray `#8a8d88`, 2.5 px: closed, nothing since. Orange `#c9641a`, 4 px plus 1.5 px for each return, up to 10 px. Forecast ring: 2 px `#191919`.
- The legend swaps to match: "Closed, quiet since · Came back · We expect it back".
- The card is a strip of the last 180 days: a bar for each stretch when the problem was open, a gap while it was closed. Dates are written under each bar.

- [ ] **Step 1: Write the failing tests**

```ts
test("a place's story in one sentence", () => {
  expect(describe(place({ spans: [[100, 104, 1], [111, 115, 3], [130, null, 2]] })))
    .toBe("Closed 2 times, came back 2 times. Open now.");
  expect(describe(place({ spans: [[100, 104, 1]] }))).toBe("Closed once. Nothing reported since.");
});
test("a tap near a dot finds it, a tap far away does not", () => {
  expect(nearest([dotAt(100, 100)], { x: 111, y: 100 }, identity, 12)).not.toBeNull();
  expect(nearest([dotAt(100, 100)], { x: 113, y: 100 }, identity, 12)).toBeNull();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** A "came back" in `describe` follows the 30-day rule, not just the number of bars.
- [ ] **Step 4: Browser test:** zooming to 13 in the Bronx requests `nyc-heat-places.json` once and shows dots; a tap opens a card with a block name; Escape closes it. Expected: PASS.
- [ ] **Step 5: Look at it** at 390 px: the card must not cover the tapped dot.
- [ ] **Step 6: Commit** `feat: street-level dots and place stories`

---

### Task 6: Pause instead of publishing a false trend

**Files:**
- Create: `pipeline/fixed/guard.py`
- Modify: `pipeline/fixed/run.py`
- Test: `pipeline/tests/test_guard.py`, `pipeline/tests/test_run.py`

**Interfaces:**
- Consumes: `Report`, `MissingDataset`
- Produces:
  - `guard.check(reports: list[Report], as_of: date, today: date) -> str | None`, a plain reason or `None`
  - `run.py --previous-url URL`: where to get the last good files for a paused series
  - `index.json`, first version: `{ builtAt, series: [{ id, city, problem, label, asOf, status: "ok" | "paused", reason: string | null }] }`. Task 8 adds to it.

| Check | Pauses when | Reason shown |
|---|---|---|
| Volume | The last 7 days have under half the usual week (median of the 4 before) | "Reports dropped suddenly" |
| Addresses | The share of the last 7 days' places also seen in the 30 days before is under half the usual (median of the 4 weeks before) | "Addresses changed format" |
| Freshness | `as_of` is more than 4 days before today | "No new data since {date}" |
| Dataset | `MissingDataset` | "The city hasn't published this year's data yet" |

- [ ] **Step 1: Write the failing tests**

```python
def test_renamed_category_pauses():      # New York heat, week after Nov 30
    assert check(steady(100, days=60) + steady(10, days=7), ...) == "Reports dropped suddenly"

def test_new_address_format_pauses():    # San Francisco, Aug 26
    assert check(steady_places(days=60) + same_places_new_spelling(days=7), ...) == "Addresses changed format"

def test_quiet_holiday_week_does_not_pause():
    assert check(steady(100, days=60) + steady(60, days=7), ...) is None

def test_paused_series_keeps_last_good_data_and_others_still_update(tmp_path):
    out = run(tmp_path, broken="sf-streets", previous=GOOD_FILES)
    assert out["sf-streets"]["status"] == "paused" and out["sf-streets"]["asOf"] == "2026-12-19"
    assert out["nyc-heat"]["status"] == "ok" and out["nyc-heat"]["asOf"] == "2026-12-20"

def test_nothing_is_published_if_every_series_fails(tmp_path):
    with pytest.raises(SystemExit):
        run(tmp_path, broken="all", previous=None)
```

- [ ] **Step 2: Run them.** Expected: FAIL on import.
- [ ] **Step 3: Implement**, comparing raw spellings from before `place_key` in the address check.
- [ ] **Step 4: Replay history.** Run the checks for every day from August 28 to December 20 on `cache/`, using the original case-sensitive heat name and unnormalized addresses. Expected: `nyc-heat` pauses within 7 days of November 30 and `sf-streets` within 7 days of August 26. With the fixes on, count the false pauses. More than 2 across all series means a limit is too tight.
- [ ] **Step 5: Commit** `feat: pause a series when its feed changes`

---

### Task 7: Forecast with a public score

**Files:**
- Create: `pipeline/fixed/forecast.py`, `ledger/.gitkeep`, `scores/scores.csv`
- Modify: `pipeline/fixed/run.py`, `pipeline/fixed/summarize.py` (fill `expected` and `flag`)
- Test: `pipeline/tests/test_forecast.py`

**Interfaces:**
- Consumes: `Episode`, `Report`, `returned`
- Produces:
  - `rule_score(ep: Episode, reports: list[Report]) -> int`, reports at that place in the 45 days before it closed
  - `fit(episodes, reports, as_of) -> Model | None`, `None` under 500 examples or 50 returns
  - `flag(episodes: list[Episode], scores: list[float]) -> list[Episode]`, the top 10%, at least 1, ties by place
  - `backtest(episodes, reports, as_ofs: list[date]) -> Backtest(base, rule, model)`
  - `choose(b: Backtest) -> Literal["model", "rule", "none"]`
  - `write_ledger(path: Path, rows) -> bool`, `False` if that day's file exists
  - `features(ep: Episode, reports: list[Report]) -> list[float]`
  - `due(made_on: date, as_of: date, days: int) -> bool`
  - `score(ledger_rows, episodes, days: int) -> ScoreRow`

**Ledger columns:** `made_on, series, place_id, block, closed_on, by, score`. `place_id` is the first 12 characters of `sha256(series|place)`; `by` is `model`, `rule` or `both`.

**Score columns:** `made_on, series, days, flagged_model, back_model, flagged_rule, back_rule, closed_all, back_all`

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("base,rule,model,want", [
    (0.03, 0.06, 0.08, "none"),    # Chicago potholes: too rare to forecast
    (0.27, 0.70, 0.71, "rule"),    # a tie goes to the simple rule
    (0.27, 0.70, 0.73, "model"),
    (0.55, 0.83, 0.80, "rule"),
    (0.40, 0.50, 0.52, "none"),    # barely better than average
])
def test_the_forecast_must_earn_its_place(base, rule, model, want):
    assert choose(Backtest(base, rule, model)) == want

def test_features_use_only_what_was_known_that_day():
    later = REPORTS + [report_at(PLACE, "2026-12-15")]
    assert features(EP_CLOSED_DEC_10, REPORTS) == features(EP_CLOSED_DEC_10, later)

def test_second_run_in_a_day_never_rewrites_the_list(tmp_path):
    f = tmp_path / "2026-12-20.csv"
    assert write_ledger(f, ROWS) is True
    before = f.read_bytes()
    assert write_ledger(f, OTHER_ROWS) is False and f.read_bytes() == before

def test_a_list_is_scored_only_when_its_time_is_up():
    assert due(made_on=date(2026, 12, 20), as_of=date(2026, 12, 26), days=7) is False
    assert due(made_on=date(2026, 12, 20), as_of=date(2026, 12, 27), days=7) is True

def test_ledger_has_no_exact_address(tmp_path):
    assert "610 WEST 145" not in ledger_text(tmp_path).upper()
```

- [ ] **Step 2: Run them.** Expected: FAIL on import.

- [ ] **Step 3: Implement.** The model is scikit-learn logistic regression on scaled inputs, one per series, trained on problems that closed 31 to 120 days before `as_of`. Inputs: reports in the past 45 days, problems in the past 90 days, days it stayed open, reports merged into it, the place's own past return rate, and its neighborhood's share. `choose` returns `none` when `base < 0.05` or the better method is under 1.4 times `base`, and `model` only when it beats the rule by 0.02 or more.

- [ ] **Step 4: Run the tests, then the backtest** on six weekly dates from October 11 to November 15: `uv run python -m fixed.forecast backtest cache/`. Save the table to `docs/backtest.md`, including where the model lost. Expected: the rule lands near the spec's first test (Los Angeles dumping about 70% against 27%).

- [ ] **Step 5: Wire it into `run.py`.** Each day it flags problems closed on `as_of`, writes the ledger, and scores lists due at 7 and 30 days. Rings show unreturned places flagged in the last 7 days. `expected` marks the 5 neighborhoods with the most of them. A paused series makes no forecast.

- [ ] **Step 6: Commit** `feat: daily forecast with a dated ledger and scores`

---

### Task 8: The page around the map

**Files:**
- Create: `site/src/page.ts`
- Modify: `site/src/main.ts`, `site/index.html`, `site/src/style.css`, `pipeline/fixed/summarize.py` (`pick_story`, `index_file`)
- Test: `pipeline/tests/test_story.py`, `site/tests/page.test.ts`, `site/e2e/page.spec.ts`

**Interfaces:**
- Produces:
  - `summarize.pick_story(entries: list[dict], as_of: date) -> dict` with keys `series` and `text`
  - `index.json`: `{ builtAt, story, series: [{ id, city, problem, label, asOf, status, reason, share, change, yesterday: {new, back}, forecast: {mode, days, flagged, back, ruleBack, baseRate} | null }] }`
  - `page.ts`: `scoreText(f: Forecast): string`
  - Links like `#nyc/heat` that open that map directly
- The score adds up every list that came due in the last 28 days. It uses 30-day scores once any exist, and 7-day scores before that. `baseRate` is `back_all / closed_all`.

**Page order:** headline, city and problem picker, map, "Yesterday" and "Our forecast" side by side, neighborhood list, "How this works".

**Fixed copy:**
- Headline: "{share}% of {city}'s new {noun} came back within a month of being closed." When the change is 3 points or more, add: "That's up from {before}% a month ago." (or "down from")
- Before the first score: "Our first forecast was made on {date}. Its first score arrives on {date + 7 days}."
- No forecast: "Too few of these come back to predict."
- Paused: "{city} changed how it publishes this data. Showing the last good day, {date}."
- Method: "A repeat doesn't prove the first fix failed. It can be a new problem, and some neighborhoods report more than others."

- [ ] **Step 1: Write the failing tests**

```python
def test_story_is_the_biggest_change():
    assert pick_story([e("la-dumping", 0.01), e("nyc-heat", 0.09), e("chi-rats", -0.05)], D)["series"] == "nyc-heat"

def test_paused_or_tiny_series_never_lead():
    assert pick_story([e("sf-streets", 0.30, status="paused"), e("nyc-graffiti", 0.20, new=120), e("chi-rats", 0.04)], D)["series"] == "chi-rats"

def test_quiet_weeks_rotate_so_the_page_still_changes():
    quiet = [e("la-dumping", 0.01), e("sf-streets", 0.0)]
    assert pick_story(quiet, D)["series"] != pick_story(quiet, D + timedelta(days=1))["series"]
```

```ts
test("the score shows the rule and the average beside ours", () => {
  expect(scoreText({ mode: "model", days: 30, flagged: 100, back: 73, ruleBack: 70, baseRate: 0.27 }))
    .toBe("We flagged 100 places. 73 came back. The simple rule got 70. Picking at random would get about 27.");
});
test("an early score says so", () => {
  expect(scoreText({ mode: "rule", days: 7, flagged: 100, back: 31, ruleBack: 31, baseRate: 0.11 }))
    .toBe("We flagged 100 places with a simple rule. 31 came back so far. Picking at random would get about 11.");
});
```

- [ ] **Step 2: Run both.** Expected: FAIL.
- [ ] **Step 3: Implement.** A series needs 300 new problems in both months to lead. If none moved by 3 points, rotate through the healthy ones by day of the year.
- [ ] **Step 4: Browser tests:** a shared `#sf/streets` link opens San Francisco; a paused series shows its notice; with WebGL off, and separately with `tiles.openfreemap.org` blocked, the neighborhood list still shows names and shares; at 390 px nothing scrolls sideways; every control works by keyboard. Expected: PASS.
- [ ] **Step 5: Read every sentence on the page aloud** against the Global Constraints. Fix any that blame a city or need a data background.
- [ ] **Step 6: Commit** `feat: headline, picker, score and method`

---

### Task 9: Launch and run every morning

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/daily.yml`
- Modify: `README.md`

- [ ] **Step 1: Write `ci.yml`:** `pytest`, `npm test` and Playwright on each push, using a small committed sample in `pipeline/tests/fixtures/`, never the live sites.

- [ ] **Step 2: Write `daily.yml`:** cron `15 13 * * *`. San Francisco's was the last feed to refresh when checked, at 11:28 UTC. Steps in order: run the job with `--previous-url`, commit `ledger/` and `scores/`, build the site, deploy to Pages. The last step fails the run if any series is paused, so GitHub emails the owner after the site is already live. Permissions: `contents: write`, `pages: write`, `id-token: write`. Only one run at a time.

- [ ] **Step 3: Write the README:** what it shows, the measure, the limits, how to check that a forecast came before its answer (the ledger's commit date), and how to run it locally.

- [ ] **Step 4: ASK THE OWNER** before creating the public repo, pushing, and turning on Pages.

- [ ] **Step 5: Run the workflow by hand twice.** Expected: the first run publishes and commits one ledger file; the second changes no ledger file.

- [ ] **Step 6: Check the live site** on a computer and a phone-sized screen. Compare one neighborhood's count with the city's own data page.

- [ ] **Step 7: After 7 mornings,** confirm 7 ledger files and the first early score. After 30 days, confirm the first final score.

- [ ] **Step 8: Ask the owner** whether to link it from the portfolio. It's a separate change.
