# Decisions made while building

Each line says what was decided, why, and what it costs if it was wrong. Later lines replace earlier ones.

- **Task 6:** Report gains a 'raw' field — needed to detect format changes — cost if wrong: one extra field.
- **Setup:** work on branch 'build' in the new repo, no separate worktree — the repo is new and nobody else uses it — cost if wrong: none.
- **Task 1:** full download took 2:03, plan said under 2 minutes — accepted, it runs once a day — cost if wrong: a slightly slower morning run.
- **Task 3:** la-dumping-places.json is 2.0 MB raw, plan said 1.5 MB — accepted, it is 0.36 MB compressed and loads only on zoom — cost if wrong: slower zoom on weak phones.
- **Task 4:** smooth color blend from pale yellow to deep red replaces the five orange steps — with steps most of a city landed on one color, which failed the user's "meaningful and intuitive" request — cost if wrong: change one list in scale.ts.
- **Task 4:** color covers ordinary streets but sits under highways and names — thick white streets hid downtown San Francisco — cost if wrong: one layer position.
- **Task 4:** arrows that overlap are dropped, keeping the bigger change — cost if wrong: a visitor sees fewer than 8 arrows until they zoom.
- **Task 4:** Vitest 4.1.12 instead of 5.1.2 — version 5 needs Node 22, this Mac has Node 20 — cost if wrong: none.
- **Task 4:** browser tests use installed Chrome, no separate browser download — cost if wrong: none, GitHub's machines include Chrome.
- **Task 4b:** each problem has its own color and icon, darkness still means how often it comes back — the user asked for it after seeing the map — cost if wrong: one table in problems.ts.
- **Task 4b:** the site opens on "What stands out" instead of one problem — shows every problem at once — cost if wrong: change the default in main.ts.
- **Task 4b:** an icon needs a result luck would give under 1 time in 100 — the first rule (1.5 spreads) would have shown about 45 lucky icons out of 95 — cost if wrong: fewer icons than exist.
- **Task 4b:** new small {city}-repeats.json file, under 30 KB compressed — the opening map needs dots for all problems at once — cost if wrong: one extra file.
- **Task 4b:** dots show only for the newest four weeks, not during playback — older dots are not published — cost if wrong: playback looks plainer.
- **Task 5:** dots wear the problem's color, not orange — follows the look the user asked for — cost if wrong: one color argument.
- **Task 5:** places load when a problem is picked, not only when zoomed in — the dots are part of the picture from afar — cost if wrong: up to 0.4 MB more per view.
- **Task 5:** a tap on a neighborhood zooms to its streets — nothing told visitors that street level exists — cost if wrong: one handler.
- **Task 5:** the card shows month marks and its three newest stretches in words, not a date under every bar — busy places have 40 bars — cost if wrong: older dates are not spelled out.
- **Task 6:** addresses are compared after cleanup, not as the city wrote them — a format change the cleanup already handles should not pause a city — cost if wrong: a pause comes only when repeats would really be miscounted, which is the point.
- **Task 6:** volume limit 30% of usual instead of 50%, and address check only when 40+ familiar addresses a week are expected — replay of Aug 28 to Dec 20 gave 14 false alarms with the planned limits, 2 with these; both real changes still caught within 6 days — cost if wrong: tuned on the same months it was tested on, so real false alarms may be a little higher.
- **Task 6:** replay fed the real renamed/reformatted reports through the check in a script, not kept as a test — it needs the 225 MB cache — cost if wrong: rerun by hand.
- **Task 7:** features(), rule_score() and fit() take a History object instead of raw reports — same facts, indexed, so six test weeks over 850,000 reports take under a minute — cost if wrong: none, names differ from the plan.
- **Task 7:** "came back" for scoring means any report more than 1 and up to N days after closing — a list made that night can't know which later reports will be merged — cost if wrong: a problem reported again on day 2 and still open counts as back.
- **Task 7:** one ledger file per city per day, not one per day — cities can finish different days, and a file is never reopened — cost if wrong: four small files a day.
- **Task 7:** the back-test flags a whole week of closings per date, not one day — one day has too few in small categories — cost if wrong: slightly easier test than daily use.
- **Task 7:** ledger `score` is the model's chance, blank without a model — the two methods' scores are not comparable — cost if wrong: rule counts must be recomputed.
- **Task 8:** "up" or "down" is only claimed when closed problems also return at least a fifth more or less often; otherwise the page says the change comes from how many were reported and closed — San Francisco graffiti fell from 14% to 8% mostly because fewer were closed — cost if wrong: some real changes are described cautiously.
- **Task 8:** headline wording is "are repeats, back within a month of being closed" instead of the plan's "came back within a month of being closed" — the number is the share of new problems that are repeats, not the share of closed ones that returned — cost if wrong: slightly longer sentence.
- **Task 8:** opening city is the one with the day's story, not always New York — the page changes when the news does — cost if wrong: a returning visitor may land on another city.
- **Task 8:** a first score arrives 8 days after the day a list covers (7 full days, counted the next morning), not 7 — cost if wrong: none.
- **Task 9:** CI uses the tests' own small builders and the site's New York fixtures instead of a new sample folder — they already run without any live site — cost if wrong: a change in a city's raw format is only seen by the daily guard.
- **Task 9:** outside workflow steps are pinned to exact commits — a hijacked tag can't change what runs with write access — cost if wrong: updates are manual.
- **Task 9:** the newest day is never later than yesterday — one future-dated report would otherwise move a whole city forward — cost if wrong: none.
- **Review:** luck is counted by building, and an icon needs a result that random groups of places reach less than 1 time in 250. Replaces the 1-in-100 rule — counting reports made one stubborn building look like a neighborhood — cost if wrong: fewer icons.
- **Review:** a map paused for a sudden drop or new address format waits for a person — after about two weeks broken data looked normal again — cost if wrong: a false alarm needs one line deleted, about once every two months.
- **Review:** one forecast list per map per day. Replaces one per city — a map that recovered later the same morning never got its list — cost if wrong: up to 17 small files a day.
- **Review:** ledger IDs use a secret key, and dots sit near their block — plain IDs and exact spots could be traced to one address — cost if wrong: if the key is lost, lists still waiting for a score can't be scored.
- **Audit:** the headline share counts closed problems that came back, not new problems that are repeats. Replaces the Task 8 wording — it answers the site's own question, and every closing gets its full 30 days — cost if wrong: the newest window ends a month ago.
- **Audit:** a report open for more than 30 days takes the next closing at its place — one forgotten report hid some of the busiest buildings — cost if wrong: a few problems count as closed that weren't.
- **Audit:** days are counted by the calendar, not in 24-hour steps — the site only has dates, so both must agree — cost if wrong: a return can be counted up to a day earlier or later.
- **Audit:** the page opens on a place with a long history that came back that day, and avoids repeating a problem — a percentage isn't something people retell — cost if wrong: change `front_page` in news.py.
- **Audit:** the color scale runs to 90%, not 60% — most of New York's heat map had hit the top color — cost if wrong: low shares look a little closer together.
- **Audit:** where a city closes under half of a problem within a month, the map isn't shaded — pale would look like good news — cost if wrong: one number in words.ts.
- **Audit:** a missing places file no longer takes the page or the search down — the numbers don't need it — cost if wrong: none.
- **Second review:** a report needs a house number or a crossing — "Queens Boulevard" or "Central Park" is too big to say the same problem came back — cost if wrong: more New York pothole and streetlight reports are left out.
- **Second review:** each place's link ends in five characters made with the ledger's secret, not a count — counted links drifted to other addresses as old reports expired — cost if wrong: links break if the secret changes.
- **Second review:** records opened and closed within a minute are left out when comparing fast and slow closings — 42% of Chicago's graffiti records look like work logged after it was done, and they alone made fast closing look better — cost if wrong: one panel.
- **Second review:** places in the day's news are always in the places file — "quiet for a month" places had just left it, so their links were dead — cost if wrong: none.
- **Minimal look:** one typeface (Instrument Sans) in two weights, no icons, no plates or shadows; color appears only in data — the user found the first redesign toy-like — cost if wrong: style.css and one import.
- **Minimal look:** the map no longer writes a problem's name on each neighborhood; the row of colored names above it is the key — the names repeated themselves and covered the data — cost if wrong: people who can't tell two colors apart need the hover text or the table below.
- **Minimal look:** neighborhoods are listed in the order of the percentages shown, and those with few closings come last — the old order needed a sentence to explain it — cost if wrong: "Show all" can put a small neighborhood first.
- **Minimal look:** the "how it works" text is folded away, and each story keeps one short caution — cost if wrong: fewer people read the method.

## Known and left for later

- On the opening map, a paused problem's older weeks play under the other problems' dates.
- The daily job installs the page's packages with the same permissions it uses to save and publish. Splitting it in two is safer.
- Back-tests treat a closing as known on its date, even if the city recorded it late.
