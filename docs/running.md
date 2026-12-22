# Running it

## Put it online

1. In the repository's settings, add a secret named `LEDGER_KEY`: a long random string. Keep a copy somewhere safe. If it changes, lists already published can't be matched to their places, and links people shared to single places stop working.
2. In the Pages settings, choose GitHub Actions as the source.
3. Run the "Every morning" workflow once by hand. After that it runs daily.

Until the first two steps are done, the daily run stops with an error.

## How "came back" is counted

Someone reported the same problem at the same place, more than a day and up to 30 days after the city closed it.

- Reports that overlap, or arrive within a day of closing, count as one problem.
- Reports closed as duplicates are left out. Closing a duplicate is paperwork, and the first report may still be open.
- If a city never closes one report but closes a later one at the same place, both count as closed.
- Percentages cover problems closed in a four-week window that ended 30 days ago, so every one has had its full 30 days to come back.
- A neighborhood is highlighted when it has more repeats than all but 1 in 250 random groups of places from its city.
- "Up" or "down" needs a change of at least 3 points that is also bigger than chance would explain.

## Check a forecast's date

Each list in [`ledger/`](../ledger) covers one problem in one city, for the closings of one day. It is committed on the morning that day's records are complete, usually the next one, and never edited. To see when a list was published:

```bash
git log --format="%ad %s" -- ledger/
```

After 7 and 30 days, the number that came back is added to `scores/scores.csv`, next to a simple rule and the average for all closed problems. Lists show blocks and a scrambled ID for each place, never an exact address.

## When a map pauses

A daily check compares each feed with its own recent past. If something looks wrong, that map pauses, says why, and keeps its last good day.

A map paused for a sudden drop or new address format stays paused until a person clears it, because after a few weeks broken data starts to look normal. To clear one:

1. Compare the city's data page with an older download. If a category was renamed, fix `pipeline/fixed/series.py`. If addresses changed, fix `pipeline/fixed/clean.py`.
2. Delete that map's line from [`paused.csv`](../paused.csv) and commit. If it was only a quiet week, this is the only step.

## When a list can't be matched

Restore the old `LEDGER_KEY`, delete the rows marked `not_found` from `scores/scores.csv`, and run it again.

## Tests

The browser tests need Chrome.

```bash
cd pipeline && uv run pytest
```

```bash
cd site && npm test && npm run e2e
```
