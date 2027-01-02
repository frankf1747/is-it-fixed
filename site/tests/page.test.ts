import { expect, test } from "vitest";
import { elsewhere, forecastPanel, forecastToday, locatedText, neighborhoods, noticeText, reasonsPanel, speedPanel, staleText, streaksPanel, took, trendText } from "../src/page";
import type { Entry, SeriesFile } from "../src/types";

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const entry = (more: Partial<Entry>): Entry => ({
  id: "nyc-heat", city: "nyc", problem: "heat", label: "No heat", noun: "no-heat problems", asOf: "2026-12-20", status: "ok", reason: null,
  share: 0.429, before: 0.258, closed: [9000, 14000], quick: 0.94, yesterday: { new: 552, back: 229 }, trend: "flat", forecast: null, ...more,
});

const forecast = (more: object) => entry({ forecast: { mode: "rule", flagged: 46, since: "2026-12-20", test: { base: 0.551, ours: 0.843 }, score: null, ...more } as Entry["forecast"] });

test("before any score, the forecast gives the date of the first one and the test on past weeks", () => {
  expect(forecastToday(forecast({}))).toEqual([
    "Of the places closed on December 20, we flagged 46 as more likely than most to come back within 30 days.",
    "The first score arrives on December 28.",
  ]);
  expect(plain(forecastPanel(forecast({})))).toMatch(/Tested on six past weeks Came back Our picks 84% All closed 55%$/);
});

test("a score stands beside the simple rule and picking at random", () => {
  const score = { days: 30, flagged: 100, back: 73, ruleBack: 70, baseRate: 0.27 };
  expect(plain(forecastPanel(forecast({ mode: "model", score })))).toMatch(/Of the 100 places we flagged so far Came back Our picks 73 The simple rule 70 At random 27$/);
  const early = plain(forecastPanel(forecast({ score: { ...score, days: 7 } })));
  expect(early).toContain("Came back within 7 days");
  expect(early).not.toContain("The simple rule"); // our picks are the simple rule's here
});

test("no forecast says why", () => {
  expect(forecastToday(entry({ forecast: { mode: "none", why: "rare" } }))).toEqual(["Too few of these come back to predict."]);
  expect(forecastToday(entry({ forecast: { mode: "none", why: "weak" } }))).toEqual(["We can’t predict these much better than a guess yet, so we don’t."]);
  expect(forecastToday(entry({ status: "paused" }))).toEqual(["No forecast while this data is paused."]);
});

test("a trend is one short sentence", () => {
  expect(trendText(entry({ trend: "up" }))).toBe("That’s up from 26% four weeks earlier.");
  expect(trendText(entry({ share: 0.2, trend: "down" }))).toBe("That’s down from 26% four weeks earlier.");
  expect(trendText(entry({}))).toBe("About the same as four weeks earlier.");
  expect(trendText(entry({ before: null }))).toBe("");
});

test("a problem whose reports mostly lack an address says so", () => {
  expect(locatedText(entry({ located: 0.12 }))).toBe("Based on the 12% of reports that give a street address.");
  expect(locatedText(entry({ located: 0.97 }))).toBe("");
  expect(locatedText(entry({}))).toBe("");
});

test("a paused series says why and which day is shown", () => {
  expect(noticeText(entry({ status: "paused", reason: "Addresses changed format", asOf: "2026-12-19" })))
    .toBe("Paused: Addresses changed format. Showing the last good day, December 19.");
  expect(noticeText(entry({ status: "paused", reason: "The city hasn't published this year's data yet", asOf: null })))
    .toBe("Paused: The city hasn't published this year's data yet. There is nothing to show until it’s back.");
  expect(noticeText(entry({}))).toBe("");
});

const area = (name: string, closed: number, back: number) => ({ id: name, name, closed: [closed], back: [back], change: null, unusual: [0], expected: false });
const file = (areas: SeriesFile["areas"], more: Partial<SeriesFile> = {}): SeriesFile => ({
  id: "nyc-heat", asOf: "2026-12-20", frames: ["2026-11-20"], city: { closed: [400], back: [100] }, trend: "flat", quick: 0.9, reasons: [], speed: null, areas, ...more });

test("the neighborhood list shows percentages that match the counts beside them", () => {
  const html = neighborhoods("heat", file([area("Harlem", 40, 20), area("Tiny", 14, 11), area("Quiet", 30, 0), area("Nearly empty", 4, 4)]), false);
  expect(html).toMatch(/Harlem[\s\S]*50%[\s\S]*20 of 40/);
  expect(html).toMatch(/Tiny[\s\S]*few closed[\s\S]*11 of 14/); // 79% of 14 would say more than it knows
  expect(html).not.toContain("79%");
  expect(html).not.toContain("Quiet");
  expect(html).not.toContain("Nearly empty");
  expect(html).toContain("Show all 3");
  expect(neighborhoods("heat", file([area("Quiet", 30, 0)]), true)).toContain("Quiet");
});

test("what closed meant is shown with how often each kind came back", () => {
  const html = reasonsPanel("heat", file([], { reasons: [{ code: "done", closed: 60, back: 30 }, { code: "access", closed: 39, back: 13 }, { code: "moved", closed: 1, back: 1 }] }));
  expect(plain(html)).toBe("Even “marked done” came back 50% of the time 60% were marked done. In another 39%, no one could get in. Closings Came back Marked done 60% 50% Couldn’t get in or find it 39% 33%");
  expect(html).toMatch(/60%<\/td><td class="wide"><div class="bar" aria-hidden="true"><i style="width:50%/); // the bar shows what came back
  expect(html).not.toContain("Passed to someone else"); // one case says nothing
  const rare = reasonsPanel("heat", file([], { reasons: [{ code: "done", closed: 9000, back: 3000 }, { code: "nothing", closed: 3000, back: 900 }, { code: "moved", closed: 40, back: 9 }] }));
  expect(rare).not.toContain("Passed to someone else"); // it would read 0%
});

test("each return in a row has its own rate, where there are enough to say", () => {
  const html = streaksPanel("heat", file([], { streaks: [{ closed: 500, back: 230 }, { closed: 300, back: 207 }, { closed: 100, back: 78 }, { closed: 9, back: 9 }] }));
  expect(plain(html)).toBe("After each return, another was more likely Already back, in a row Came back again Not yet 46% Once 69% Twice 78%");
  expect(streaksPanel("heat", file([]))).toBe(""); // a file from before this was counted
});

test("neighborhoods are in the order of the percentages shown, and the ones with few closings come last", () => {
  const text = plain(neighborhoods("heat", file([area("Small", 25, 20), area("Big", 400, 310), area("Tiny", 14, 13)]), true));
  expect(text).toMatch(/Small 80%.*Big 78%.*Tiny few closed/);
});

test("fast and slow closings are compared in two columns", () => {
  const html = speedPanel("heat", file([], { speed: [{ days: 1, back: 0.59 }, { days: 6, back: 0.65 }] }));
  expect(plain(html)).toBe("Does closing faster help? Closed in Came back About a day 59% 6 days 65%");
});

test("groups that would read the same say how long they took", () => {
  expect(took([1, 2.1, 3.4, 5.7])).toEqual(["About a day", "2 days", "3 days", "6 days"]);
  expect(took([0.6, 0.9, 1, 3.2])).toEqual(["14 hours", "22 hours", "1 day", "3.2 days"]);
});

test("where a city gives no reasons there is nothing to show", () => {
  expect(reasonsPanel("lights", file([], { id: "nyc-lights", reasons: [{ code: "unsaid", closed: 100, back: 9 }] }))).toBe("");
  expect(reasonsPanel("rats", file([], { id: "chi-rats", reasons: [{ code: "done", closed: 100, back: 9 }, { code: "unsaid", closed: 1, back: 0 }] }))).toBe("");
});

test("the same problem in other cities shows how many get closed, beside how many come back", () => {
  const html = elsewhere([entry({ id: "la-lights", city: "la", problem: "lights", quick: 0.076, share: 0.03 }), entry({ id: "sf-lights", city: "sf", problem: "lights", quick: 0.9, share: 0.04 })], "la");
  expect(html).toMatch(/Los Angeles[\s\S]*8%[\s\S]*3%[\s\S]*San Francisco[\s\S]*90%[\s\S]*4%/);
  expect(elsewhere([entry({})], "nyc")).toBe("");
});

test("a page that stopped updating says so after three days", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  expect(staleText("2026-12-24T13:15", now)).toBe("");
  expect(staleText("2026-12-21T13:15", now)).toBe("These numbers were last updated on December 21. The daily update isn’t running.");
});
