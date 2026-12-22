# Is it actually fixed? Design

Written 2026-12-22, before building.

## Why

Many teams share one problem: they measure whether an issue was **closed**, not whether the fix **held**. City complaint data shows the same gap in public, every day, in places people recognise.

The site answers one question for anyone: **when my city says a problem is fixed, does it stay fixed?**

## What a visitor sees

1. **A headline** about the biggest change this month, in one sentence.
2. **A real street map.** Neighborhoods are colored by how often "closed" problems come back.
3. **A Play button** that runs the last 16 weeks on the map.
4. **Street level.** Zoom in and each neighborhood turns into dots, one per place.
5. **One place's story.** Tap a dot to see each time it was reported and closed.
6. **A forecast with a public score.** Each morning it names the closed problems likely to return, and later shows how many did.

```
IS IT ACTUALLY FIXED?                                   Updated this morning
43% of New York's new no-heat problems came back within
a month of being closed.
[New York] [Los Angeles] [Chicago] [San Francisco]   [No heat v]
+-----------------------------------------------+  Yesterday
|   real streets, parks and water               |  512 new, 220 of them repeats
|   neighborhoods shaded pale yellow to red     |
|        ^ +9            (dashed outline:       |  Our forecast
|                         most expected next)    |  Flagged 100, 83 came back
|              v -6                             |  Simple rule: 80
+-----------------------------------------------+
 Came back:  0% ---- 15 ---- 30 ---- 45 ---- 60%+  [Play] ----o---- Dec 20
```

The numbers in the forecast box are placeholders.

## What the visuals mean

Each visual has one job, so nobody needs instructions.

| What you see | What it means |
|---|---|
| Pale to dark, in the problem's own color | Share of new problems that had been closed there within the past 30 days. The scale is the same for every city and problem, but a pale map can also mean few were ever closed (see the last section). |
| No color | Too few reports to say |
| Small arrow with a number | This neighborhood changed the most since last month, in percentage points |
| Dashed outline | Where we expect the most repeats next |
| Small gray dot (zoomed in) | Closed, and nothing reported since |
| Orange dot, bigger = more times | It came back |
| Dark ring around a dot | We predict it will come back within a month |

Warm colors were chosen because blue reads as water on a map, and hotter reads as worse. The color blends smoothly instead of jumping between five steps: with steps, 128 of New York's 179 colored neighborhoods looked identical. The map uses light colors only in version 1.

## The measure

- **Place:** one address and one problem type.
- **Problem:** all overlapping reports at a place, merged into one. A report within 1 day of the last close joins the same problem.
- **Came back:** a new problem starts at the same place more than 1 and up to 30 days after the last one closed.

Merging matters. The sketch counted every report, so ten neighbors calling about one cold building looked like ten repeats. Merged, the past four weeks look like this:

| Series (Nov 23 to Dec 20, 2026) | Sketch | Merged |
|---|---|---|
| New York no heat | 71% | **43%** |
| San Francisco dirty streets | 47% | **39%** |
| Los Angeles dumping | 33% | **28%** |
| Chicago rats | 20% | **19%** |
| Chicago graffiti | 18% | **14%** |
| New York dumping | 16% | **13%** |
| New York rats | 21% | **10%** |
| San Francisco graffiti | 15% | **9%** |
| Los Angeles potholes | 13% | **7%** |
| Chicago potholes | 5% | **4%** |

## The forecast

- Each morning it looks at problems closed the day before and flags the 10% most likely to come back within 30 days.
- The list is saved with its date before anyone can know the answer.
- Each list is scored twice: after 7 days as an early read ("so far"), and after 30 days as the final score.
- The score always sits next to two others: a simple rule (places with the most reports in the past 45 days) and the average for all closed problems.
- In a first test, the simple rule's flagged places came back 70% of the time for Los Angeles dumping, against 27% overall. For Chicago potholes it was 6% against 3%, so that series gets no forecast.

## What the data did while we were looking

Each of these created a false result, so the site checks for them daily and pauses a series rather than publish a wrong number.

- New York renamed "HEAT/HOT WATER" to "Heat/Hot Water" around November 30.
- San Francisco changed its address format around August 26, and its data site moved to `data.sf.gov`.
- One Los Angeles address (2230 W 6th St) holds more than 7,000 graffiti reports since November 1.
- Some New York close dates are in the future, as late as 2033.
- Los Angeles publishes a separate dataset for each year, and the 2027 one doesn't exist yet. Without a check, its reports would silently stop on January 1.

## Approaches considered

- **A. Four-city report card:** broad appeal, but static and easy to copy.
- **B. Two problems, done deeply:** strong story, narrower audience.
- **C. Forecast only:** hardest to copy, least interesting to the public.
- **Chosen: A and C together, led by a real map.** The map brings people in, and the scored forecast builds a record that takes months to copy.

## Goals

- Something new every morning without anyone touching it.
- Someone with no data background understands the map in ten seconds.
- A dated public record of forecasts, including the wrong ones.

## Not in version 1

Accounts, alerts, dark mode, more cities, a chatbot, or rankings by income or race.

## What would make this a failure

- Publishing a trend that came from a data change.
- Implying a repeat proves the city did bad work. It may be a new problem, and it depends on who reports.
- Exposing a person. Places are shown by block, never by apartment.

## Launch problems

| Problem | Cities |
|---|---|
| Dumping | New York, Los Angeles, Chicago |
| Potholes | New York, Los Angeles, Chicago |
| Streetlights | All four |
| Graffiti | New York, Chicago, San Francisco |
| Rats | New York, Chicago |
| No heat | New York |
| Dirty streets | San Francisco |

Los Angeles graffiti is left out because of the single address above. San Francisco potholes are left out because there were only 193 pavement reports in four weeks. Los Angeles's category covers all pavement damage, so its label says "Potholes and pavement".

## Calls I made for you to check

- **Its own repo and site**, hosted free on GitHub Pages and linked from the portfolio. This changes what I said earlier about adding a page to the portfolio: a daily update shouldn't rebuild that whole site.
- **The repo is public**, because the dated history is the proof that forecasts came first.
- **No paid services or keys.** The map comes from OpenFreeMap and the data from the cities.
- **The forecast must earn its place.** If a model can't beat the simple rule, the site shows the simple rule and says so.

## Update, December 22: each problem has its own look

Asked for after seeing the first real map: "different color or visual design can represent different problems or information".

- **Color says which problem, darkness says how often it comes back.** No heat blue, rats brown, dumping green, graffiti pink, streetlights yellow, potholes orange, dirty streets teal. A given percentage is equally dark in every color, so maps still compare. Every problem also has an icon, and the colors that share a map stay apart for color-blind visitors.
- **The opening map is "What stands out".** One dot for every place where a problem came back in the last 28 days, in that problem's color. A neighborhood is shaded and gets an icon when one problem comes back there more than in the rest of its city, and an ordinary neighborhood would look that bad by luck less than 1 time in 100. On December 20 that gave 51 icons, of which about 5 may still be luck. The method page must say so.
- **Picking a problem** shows its shares by neighborhood, its dots, and arrows for the biggest changes since last month.

## Changed after the final review

- **Luck is counted by building, not by report.** One stubborn building used to light up a whole neighborhood. Icons and arrows now need more than chance would explain.
- **A changed feed stays paused until a person clears it.** The first version started again by itself after about two weeks, once broken data looked normal.
- **Dots sit near their block, not on the building, and ledger IDs use a secret key.** Exact spots and plain scrambled IDs could be traced back to one address.
- **One forecast list per map per day.** The page always shows the saved list.

## Changed after the audit

Four reviewers looked at the site as a first-time visitor, a fact-checker, a hiring manager and an engineer. This section replaces anything above that disagrees with it.

**The measure**

- The headline share is now "of the problems closed in a four-week window, how many came back within 30 days". The window ends 30 days ago, so every closing has had its full 30 days.
- Reports closed as duplicates are left out, and a report the city never closed takes the next closing at the same place. Before this, one forgotten report could hide the worst buildings.
- By this measure New York heat is 60%, San Francisco dirty streets 41% and Los Angeles dumping 28%.

**The page**

- **It opens on one place, not a percentage.** The place name is set like a street sign, above a strip that shows every time it was open and closed. The place changes daily.
- **It shows what "closed" meant,** using each city's own closing reasons, and whether closing faster helped.
- **Every place and neighborhood has its own link,** and a search box finds them.
- **Dots stay out of the way** until you zoom in, except on the city's opening map and where a city closes few problems. Those maps show what is still open instead of a misleading pale color.
- Changes and the forecast are switches on the map, off at first.

**The claims**

- Published lists don't print addresses, but someone could match many rows to one address in the cities' own records. The README and the page say so.
- Other projects already measure repeat 311 complaints in one city, so this one doesn't claim to be first.

## Minimal look

Asked for after the redesign: "i dont like the current font and some ui. it looks a bit too toy, i want minimalism. and try to use layout to do the explaining instead of unnecessary secondary labels or descriptions." This section replaces anything above that disagrees with it.

- **One typeface, two weights, four sizes.** Instrument Sans. No icons, street-sign plates, filled buttons, rounded corners or shadows.
- **Color belongs to the data.** Each problem keeps its color. The names above the map are the map's key.
- **A history has two rows, Open and Closed, over the months.** This replaces the sentence that explained the bars.
- **Columns say things once.** Panels that repeated "came back" or "of closings" on every row are now tables with a heading.
- **One short caution per story.** The method is folded under "How this works".
