import { expect, test } from "vitest";
import { areaStory, cityStory, placeStory, problemStory } from "../src/story";
import type { Entry, NewsItem, SeriesFile, Span } from "../src/types";

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const item: NewsItem = { problem: "streets", kind: "back", times: 3, gap: 1, lat: 37.7, lng: -122.4, block: "100 block of Larkin St", key: "1a2b3", day0: "2026-06-23",
  spans: [[100, 102, 1, 0], [110, 112, 1, 0], [120, 122, 1, 1], [180, null, 1]] };

test("the front page opens on one place, with its counts and a link to it", () => {
  const html = cityStory("sf", [item, { ...item, problem: "graffiti", block: "8th St & Mission St", key: "ffff0" }], "2026-12-20");
  expect(plain(html)).toContain("100 block of Larkin St Dirty‑street complaints at one address here were closed 3 times since June. They came back twice.");
  expect(html).toContain('href="#sf/streets/100-block-of-larkin-st~1a2b3"');
  expect(html).toContain('href="#sf/graffiti/8th-st-mission-st~ffff0"');
});

test("a place that held is good news", () => {
  const held: NewsItem = { ...item, kind: "held", gap: 30, spans: [[100, 102, 1, 0], [110, 112, 1, 0], [148, 150, 1, 0]] };
  expect(plain(cityStory("sf", [held], "2026-12-20"))).toContain("It has now stayed quiet for 30 days.");
});

test("a day without news still explains the site", () => {
  expect(plain(cityStory("sf", [], "2026-12-20"))).toContain("No place with a long history came back in San Francisco on December 20.");
});

test("city text can never become part of the page's code", () => {
  const evil = { ...item, block: `<img src=x onerror=alert(1)>` };
  expect(cityStory("sf", [evil], "2026-12-20")).not.toContain("<img");
  expect(placeStory("sf", "streets", evil, item.day0, "2026-12-20")).not.toContain("<img");
});

test("a place page lists what the city said each time", () => {
  const text = plain(placeStory("sf", "streets", item, item.day0, "2026-12-20"));
  expect(text).toContain("Open since December 20.");
  expect(text).toContain("Marked done 2");
  expect(text).toContain("Nothing found 1");
});

const entry: Entry = { id: "nyc-heat", city: "nyc", problem: "heat", label: "No heat", noun: "no-heat problems", asOf: "2026-12-20", status: "ok", reason: null,
  share: 0.598, before: 0.584, closed: [6838, 14543], quick: 0.938, yesterday: { new: 633, back: 295 }, trend: "flat", forecast: null };
const file: SeriesFile = { id: "nyc-heat", asOf: "2026-12-20", frames: ["2026-08-07", "2026-11-20"], city: { closed: [100, 14543], back: [20, 8700] },
  trend: "flat", quick: 0.938, reasons: [], speed: null, areas: [] };

test("a problem's story gives the exact count and warns about big buildings", () => {
  const text = plain(problemStory(entry, file, 1, []));
  expect(text).toContain("About 6 in 10 no‑heat problems in New York came back");
  expect(text).toContain("8,700 of the 14,543 closed from October 24 to November 20 came back, 60%.");
  expect(text).toContain("it can be a different apartment");
});

test("while the animation plays, the story tells that moment, not today", () => {
  const text = plain(problemStory(entry, file, 0, []));
  expect(text).toContain("About 1 in 5 no‑heat problems in New York came back");
  expect(text).toContain("20 of the 100 closed from July 11 to August 7 came back, 20%.");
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
  expect(plain(problemStory(la, undefined, 0, []))).toContain("pavement problems in Los Angeles");
  expect(plain(placeStory("la", "potholes", item, item.day0, "2026-12-20"))).toContain("Pavement complaints at one address here were closed");
});

test("lists of places put their counts under one heading instead of repeating the words", () => {
  const html = cityStory("sf", [item, { ...item, problem: "graffiti", block: "8th St & Mission St", key: "ffff0" }], "2026-12-20");
  expect(plain(html)).toMatch(/Also back on December 20 Closed Came back 8th St &#38; Mission St 3 closed 2 came back Graffiti/);
});
