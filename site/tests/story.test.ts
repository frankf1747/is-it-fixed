import { expect, test } from "vitest";
import { areaStory, cityStory, placeStory, problemStory, results, totals } from "../src/story";
import type { Entry, Listed, SeriesFile, Span } from "../src/types";

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const day0 = "2026-06-23";
const item: Listed = { n: 3, lat: 37.7, lng: -122.4, block: "100 block of Larkin St", key: "1a2b3",
  spans: [[100, 102, 1, 0], [110, 112, 1, 0], [120, 122, 1, 1], [180, null, 1]] };

const streets = { id: "sf-streets", city: "sf", problem: "streets", asOf: "2026-12-20", status: "ok", share: 0.409, closed: [19000, 19442], quick: 0.96 } as Entry;

const four = { cities: 4, closed: 93577, back: 27763 };

test("the total adds up every problem in every city, and leaves out what is far behind", () => {
  const e = (city: string, asOf: string | null, closed: number, share: number | null) => ({ ...streets, id: `${city}-x`, city, asOf, closed: [0, closed], share }) as Entry;
  const all = [e("nyc", "2026-12-21", 1000, 0.6), e("nyc", "2026-12-21", 500, 0.1), e("sf", "2026-12-20", 2000, 0.4)];
  expect(totals(all)).toEqual({ cities: 2, closed: 3500, back: 1450 });
  expect(totals([...all, e("la", "2026-12-01", 9000, 0.3), e("chi", null, 10, null)])).toEqual({ cities: 2, closed: 3500, back: 1450 });
  expect(totals(all.slice(0, 2))).toBeNull(); // one city is not a total
  expect(totals([])).toBeNull();
});

test("a city opens on the point, then how much came back everywhere, then its own number and one address", () => {
  const html = cityStory("sf", streets, item, day0, "2026-12-20", four);
  expect(plain(html)).toMatch(/^ Closed is easy to count\. Fixed is not\. In four weeks, four cities closed 93,600 problems\. 27,800 came back within a month\. In San Francisco, 41% of dirty‑street problems did\./);
  expect(plain(html)).toContain("Any team that counts closed tickets, repairs or deliveries can miss the same thing.");
  expect(plain(html)).toContain("100 block of Larkin St Dirty‑street complaints at one address here were closed 3 times since June. They came back twice.");
  expect(html).toContain('href="#sf/streets/100-block-of-larkin-st~1a2b3"');
});

test("without a total, a city still opens on its own number", () => {
  expect(plain(cityStory("sf", streets, item, day0, "2026-12-20", null))).toMatch(/Fixed is not\. In San Francisco, 41% of dirty‑street problems came back within a month of being closed\./);
});

test("a city with too little to show keeps the point and claims nothing", () => {
  expect(plain(cityStory("sf", undefined, null, day0, "2026-12-20", null))).toContain("Fixed is not. There isn’t enough recent data to say what stays fixed in San Francisco.");
  expect(plain(cityStory("sf", streets, null, day0, "2026-12-20", null))).not.toContain("complaints at one address");
});

test("city text can never become part of the page's code", () => {
  const evil = { ...item, block: `<img src=x onerror=alert(1)>` };
  expect(cityStory("sf", streets, evil, day0, "2026-12-20", four)).not.toContain("<img");
  expect(placeStory("sf", "streets", evil, day0, "2026-12-20")).not.toContain("<img");
});

test("a place page lists what the city said each time", () => {
  const text = plain(placeStory("sf", "streets", item, day0, "2026-12-20"));
  expect(text).toContain("Open since December 20.");
  expect(text).toContain("Marked done 2");
  expect(text).toContain("Nothing found 1");
});

const entry: Entry = { id: "nyc-heat", city: "nyc", problem: "heat", label: "No heat", noun: "no-heat problems", asOf: "2026-12-20", status: "ok", reason: null,
  share: 0.598, before: 0.584, closed: [6838, 14543], quick: 0.938, yesterday: { new: 633, back: 295 }, trend: "flat", forecast: null };
const file: SeriesFile = { id: "nyc-heat", asOf: "2026-12-20", frames: ["2026-08-07", "2026-11-20"], city: { closed: [100, 14543], back: [20, 8700] },
  trend: "flat", quick: 0.938, reasons: [], speed: null, areas: [] };

test("a problem's story gives the exact count and warns about big buildings", () => {
  const text = plain(problemStory(entry, file, 1));
  expect(text).toContain("About 6 in 10 no‑heat problems in New York came back");
  expect(text).toContain("8,700 came back, of 14,543 closed from October 24 to November 20.");
  expect(text).toContain("it can be a different apartment");
});

test("while the animation plays, the story tells that moment, not today", () => {
  const text = plain(problemStory(entry, file, 0));
  expect(text).toContain("About 1 in 5 no‑heat problems in New York came back");
  expect(text).toContain("20 came back, of 100 closed from July 11 to August 7.");
  expect(text).not.toContain("four weeks earlier");
});

test("a neighborhood lists its problems against the rest of the city", () => {
  const area = { id: "BX1", name: "Highbridge", closed: [0, 50], back: [0, 40], change: null, unusual: [0, 1], expected: false };
  const text = plain(areaStory("nyc", "BX1", [{ ...file, areas: [area] }]));
  expect(text).toContain("Highbridge");
  expect(text).toMatch(/Came back Here City No heat 40 of 50 80% 60%/);
  expect(areaStory("nyc", "gone", [file])).toBe("");
});

test("a block label says it stands for one address, and an intersection doesn't", () => {
  const spans: Span[] = [[1, 5, 1, 0], [10, 12, 1, 0]];
  const page = (block: string) => placeStory("chi", "dumping", { block, key: "ffff0", spans }, "2026-06-23", "2026-12-20");
  expect(page("5500 block of N Winthrop Ave")).toContain("Dumping complaints at one address here were closed");
  expect(page("14th St & Valencia St")).not.toContain("one address");
});

test("Los Angeles pavement damage is named for what it is, everywhere", () => {
  const la: Entry = { ...entry, id: "la-potholes", city: "la", problem: "potholes" };
  expect(plain(problemStory(la, undefined, 0))).toContain("pavement problems in Los Angeles");
  expect(plain(placeStory("la", "potholes", item, day0, "2026-12-20"))).toContain("Pavement complaints at one address here were closed");
});

test("a problem's story ends with one address, for today only", () => {
  const proven = { ...file, proof: item };
  const now = plain(problemStory(entry, proven, 1));
  expect(now).toContain("100 block of Larkin St No‑heat complaints at one address here were closed 3 times");
  expect(now.match(/different apartment/g)).toHaveLength(1);
  expect(plain(problemStory(entry, proven, 0))).not.toContain("Larkin");
});

const scored = (flagged: number, back: number, baseRate: number, more = {}) =>
  ({ ...streets, forecast: { mode: "model", flagged: 9, since: "2026-12-20", test: { base: 0.2, ours: 0.5 }, score: { days: 7, lists: 4, flagged, back, ruleBack: back, baseRate, ...more } } }) as Entry;

test("the forecast's results add up, each problem against its own usual rate", () => {
  expect(results([scored(200, 120, 0.3), scored(400, 120, 0.1), { ...streets, forecast: null }])).toEqual({ days: 7, lists: 4, flagged: 600, back: 240, chance: 100 });
  expect(results([scored(50, 20, 0.1)])).toBeNull(); // too few to say
  expect(results([{ ...streets, forecast: null }])).toBeNull();
});

test("results after a week and after a month are never mixed", () => {
  expect(results([scored(300, 90, 0.1), scored(500, 300, 0.2, { days: 30, lists: 20 })])).toMatchObject({ days: 30, lists: 20, flagged: 500 });
});

const opening = (r: ReturnType<typeof results>) => plain(cityStory("sf", streets, item, day0, "2026-12-20", four, r));

test("the opening shows how the forecast did, before its one address", () => {
  const text = opening({ days: 7, lists: 4, flagged: 1194, back: 473, chance: 156 });
  expect(text).toMatch(/We flag what’s most likely to come back\. It did, about three times as often\. Flagged 40% At random 13% .*100 block of Larkin St/);
  expect(text).toContain("Early result, within a week of closing: 1,194 picks on 4 daily lists, each saved before the result was known.");
  expect(opening({ days: 30, lists: 28, flagged: 9000, back: 6000, chance: 3000 })).toContain("as often. Flagged 67% At random 33% Within a month of closing: 9,000 picks on 28 daily lists");
});

test("a forecast that does badly says so", () => {
  expect(opening({ days: 7, lists: 20, flagged: 1000, back: 130, chance: 100 })).toContain("It did, a little more often.");
  expect(opening({ days: 7, lists: 20, flagged: 1000, back: 100, chance: 100 })).toContain("It came back no more often than the rest.");
  expect(opening(null)).not.toContain("flagged");
});

test("a place that comes back on one weekday says it may be a routine", () => {
  expect(plain(placeStory("la", "dumping", { ...item, weekly: 3 }, day0, "2026-12-20"))).toContain("It mostly comes back on Wednesdays, so this may be a weekly routine, not a failed fix.");
  expect(plain(placeStory("la", "dumping", item, day0, "2026-12-20"))).not.toContain("routine");
});
