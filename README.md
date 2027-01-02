# Is it actually fixed?

Cities close thousands of complaints a day. This map shows which ones come back.

**[Open the live map](https://frankfu.me/works/is-it-fixed/)**, updated every day.

![The opening page for New York: 26,700 of the 88,300 problems four cities closed came back within a month. Below that, 40% of the places the forecast flagged came back, against 13% at random. Beside it, a map shaded by how often no-heat problems came back](docs/images/opening.png)

On the 100 block of Larkin Street in San Francisco, dirty-street complaints at one address were closed 40 times in six months. They came back 39 times.

On paper, that is 40 problems solved. Many teams keep score this way: tickets closed, repairs completed, cases resolved on time. **Closed is easy to count. Fixed is not.** This project looks at what happens after the case is closed, using the public 311 records of New York, Los Angeles, Chicago and San Francisco.

## What it found

**In four weeks, the four cities closed about 88,300 problems. About 26,700 came back within a month.** That counts each problem once, however many people reported it. The rates differ a lot:

| Closed in the four weeks to December 1 or 2, 2026 | Problems closed | Came back within 30 days |
|---|---:|---:|
| No heat, New York | 14,947 | **56%** |
| Dirty streets, San Francisco | 18,723 | **41%** |
| Illegal dumping, Los Angeles | 27,675 | **29%** |
| Graffiti, Chicago | 5,651 | **14%** |
| Rats, Chicago | 3,887 | **12%** |
| Potholes, Los Angeles | 2,253 | **7%** |

**Even "marked done" didn't last.** In New York, 56% of the no-heat problems marked done came back within a month. And only 39% of closings were marked done. In another 52%, no one could get in, inspectors found no violation, or it was too warm outside for the heat law to apply. That isn't always a failure, since sometimes there was nothing to fix. But it still counts as closed.

**After each return, another was more likely.** A no-heat problem with no recent return came back 41% of the time. After three or more returns in a row, it was 79%.

**Closing faster barely helped.** The quickest quarter of New York's no-heat closings came back 57% of the time, and the slowest quarter 59%.

![New York's no-heat problems by neighborhood, darker where more of them came back](docs/images/new-york-heat.png)

## What to do next

A number tells you there is a problem. A list tells you where to go. Each day, every city gets three:

- **Try something different:** places that just came back for at least the third time in a row. Doing the same thing again usually isn't enough there.
- **Check first:** places closed that day that the forecast expects back more than most.
- **Holding so far:** places that kept coming back and have now been quiet for 30 days.

![Three lists for New York: places to treat differently, places to check first, and places that are holding](docs/images/what-to-do-next.png)

Some places come back mostly on the same weekday. They are marked **Weekly**, because that may be a routine, like trash put out on the same day, and not a failed fix.

The same lists would work for support tickets, equipment repairs or failed deliveries: anything that gets closed and can come back.

## How it works

1. **Read** the public 311 records of all four cities.
2. **Merge** reports about the same problem at the same place.
3. **Watch** each closed problem for 30 days to see if it comes back.
4. **Map** where that happens most.
5. **Forecast** which closed problems will come back next, then score the forecast 7 and 30 days later.

Each color is a problem, and darker means more of it came back. A city opens on the problem that comes back most, with the places from its lists marked on the map. Zoom in, and every dot is a place with its own history.

![Street level in San Francisco: filled dots came back, open dots are still open, gray dots are quiet so far](docs/images/street-level.png)

## The hard part is counting fairly

The map is the easy half. Most of the work went into not fooling ourselves.

- **Ten neighbors calling about one cold building are one problem.** For problems closed from October 24 to November 20, counting every report separately puts New York's no-heat figure at 76%. Merge the overlapping ones and drop the duplicates, and it is 60%.
- **Cities change their data without warning.** Between August and December 2026, San Francisco rewrote its addresses and New York renamed its heat category. Either would have drawn a trend that wasn't real. Every feed is now checked against its own past, and a map that looks wrong pauses and says why.
- **Some neighborhoods look bad by luck.** We dealt the same places to neighborhoods at random, and about 4 lit up. On the real map, 44 do.
- **Some records were never really open.** 42% of Chicago's graffiti records were opened and closed within a minute, as if logged after the work was done. They are left out when comparing fast and slow closings.

## A forecast you can check

Each day it flags the tenth of closed problems most likely to come back, then counts how many did. In tests on six past weeks:

| | All closed problems | The ones it flagged |
|---|---:|---:|
| Dirty streets, San Francisco | 41% | **91%** |
| No heat, New York | 58% | **85%** |
| Illegal dumping, Los Angeles | 27% | **73%** |
| Graffiti, Chicago | 15% | **44%** |

**Since it went live, 40% of its picks have come back within a week, against 13% for picking at random.** That is an early result: 1,194 picks on the first 4 daily lists.

A simple rule, "the places reported most often lately," is hard to beat. The model is used only where it wins by at least 2 points, and five of the 17 maps show no forecast because those problems come back too rarely. [All the results](docs/backtest.md), including where it lost.

Each forecast is saved to [`ledger/`](ledger) before its answer is known, and its score is added to [`scores/`](scores), right or wrong. The commit history shows which came first.

## What it can't tell you

- **Coming back doesn't prove the first fix failed.** It can be a new problem, or another apartment in the same building.
- **It shows reports, not everything that is broken.** Some neighborhoods report more than others.
- **Compare cities roughly.** Each decides for itself what "closed" means. Los Angeles closes only about 1 in 13 streetlight problems within a month, so few get the chance to come back.
- **Some reports can't be followed.** They need a house number or a crossing. That leaves out about 9 in 10 New York pothole reports and more than half of its streetlight reports.
- **Places are shown by block, never by exact address.** The cities' own records do list addresses, so someone could match many entries there.

## Run it

To run it on your own computer, you need [uv](https://docs.astral.sh/uv/) and Node 20.19 or newer. The first command downloads about six months of reports from the four cities, which takes a few minutes. No account or key is needed.

```bash
cd pipeline && uv run python -m fixed.run --download --out ../site/public/data
```

```bash
cd site && npm install && npm run dev
```

| Folder | What's in it |
|---|---|
| [`pipeline/`](pipeline) | Python: download, clean, merge, measure, forecast, and check the feeds |
| [`site/`](site) | TypeScript and [MapLibre](https://maplibre.org): the page and the map |
| [`docs/decisions.md`](docs/decisions.md) | Every judgment call, why it was made, and what it costs if it was wrong |
| [`docs/running.md`](docs/running.md) | Putting it online, the daily run, tests, and what to do when a map pauses |

## Credits

Data: [NYC Open Data](https://data.cityofnewyork.us), [Los Angeles Open Data](https://data.lacity.org), [Chicago Data Portal](https://data.cityofchicago.org), [DataSF](https://data.sf.gov). Map: [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, data from OpenStreetMap. Typeface: [Instrument Sans](https://github.com/Instrument/instrument-sans).
