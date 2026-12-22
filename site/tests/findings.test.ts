import { expect, test } from "vitest";
import { findings } from "../src/findings";
import type { Entry, SeriesFile } from "../src/types";

const entry = (id: string, over: Partial<Entry> = {}): Entry => ({
  id, city: id.split("-")[0]!, problem: id.split("-")[1]!, label: "x", noun: "x", asOf: "2026-12-20", status: "ok", reason: null,
  share: 0.3, before: 0.3, closed: [5000, 5000], quick: 0.95, yesterday: null, trend: "flat", forecast: null, ...over,
});
const file = (id: string, over: Partial<SeriesFile> = {}): SeriesFile => ({
  id, asOf: "2026-12-20", frames: [], city: { closed: [], back: [] }, trend: "flat", quick: 0.95, speed: null, areas: [],
  reasons: [{ code: "done", closed: 5000, back: 1500 }], ...over,
});
const one = (id: string, e: Partial<Entry>, f: Partial<SeriesFile>) => findings([entry(id, e)], [file(id, f)]).map((x) => x.text);

test("fast closings that come back just as often", () => {
  expect(one("nyc-heat", { share: 0.6 }, { speed: [{ days: 1, back: 0.59 }, { days: 2.1, back: 0.6 }, { days: 3.4, back: 0.56 }, { days: 5.7, back: 0.62 }] }))
    .toEqual(["Closing faster didn’t help. No‑heat problems closed in about a day came back as often as those that took 6 days."]);
});

test("fast closings that did hold better", () => {
  expect(one("chi-graffiti", {}, { speed: [{ days: 0, back: 0.09 }, { days: 0, back: 0.12 }, { days: 0.8, back: 0.16 }, { days: 2, back: 0.19 }] }))
    .toEqual(["Faster closings came back less often. Graffiti problems closed within hours came back 9% of the time. Those that took 2 days came back 19% of the time."]);
});

test("cases closed because nothing was found", () => {
  expect(one("la-dumping", {}, { reasons: [{ code: "done", closed: 6800, back: 1836 }, { code: "nothing", closed: 2800, back: 784 }] }))
    .toEqual(["29% of dumping cases were closed because crews found nothing there. They came back as often as the ones marked done."]);
});

test("problems that mostly never get closed", () => {
  expect(one("la-lights", { share: 0.03, quick: 0.076 }, { quick: 0.076 }))
    .toEqual(["About 1 in 13 streetlight problems gets closed within a month."]);
});

test("small numbers and paused maps make no findings", () => {
  const speed = [{ days: 1, back: 0.6 }, { days: 2, back: 0.6 }, { days: 3, back: 0.6 }, { days: 5, back: 0.6 }];
  expect(one("nyc-heat", { status: "paused" }, { speed })).toEqual([]);
  expect(one("nyc-potholes", {}, { reasons: [{ code: "done", closed: 60, back: 1 }, { code: "nothing", closed: 60, back: 1 }] })).toEqual([]);
  expect(one("nyc-rats", { share: 0.05 }, { speed: speed.map((s) => ({ ...s, back: 0.05 })) })).toEqual([]); // too rare for "as often" to mean much
});

test("Los Angeles counts all pavement damage, so it isn't called potholes", () => {
  expect(one("la-potholes", {}, { speed: [1, 2, 3, 5].map((days) => ({ days, back: 0.3 })) })[0]).toContain("Pavement problems closed");
});
