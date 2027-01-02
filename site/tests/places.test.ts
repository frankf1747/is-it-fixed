import { expect, test } from "vitest";
import { cityDots, nearest, placeAt, placeCalled, placeDots, QUIET } from "../src/places";
import { PROBLEMS } from "../src/problems";
import type { PlacesFile } from "../src/types";

const file: PlacesFile = {
  id: "nyc-heat", day0: "2026-06-23", lat: [40.1, 40.2, 40.2], lng: [-73.1, -73.2, -73.2], times: [0, 1, 3],
  open: [1, 0, 0], flag: [0, 1, 0], key: ["aaaaa", "bbbbb", "ccccc"], block: ["1 A St", "2 B St", "2 B St"], spans: [[], [[1, 2, 1, 0]], []],
};
const identity = ([x, y]: [number, number]) => ({ x, y });

test("places that came back or are still open wear the problem's color, quiet ones are gray", () => {
  const quiet = { ...file, open: [0, 0, 0] };
  expect(placeDots("heat", file, "#123456").map((d) => [d.lat, d.times, d.open, d.flag, d.color]))
    .toEqual([[40.1, 0, 1, 0, "#123456"], [40.2, 1, 0, 1, "#123456"], [40.2, 3, 0, 0, "#123456"]]);
  expect(placeDots("heat", quiet, "#123456")[0]!.color).toBe(QUIET);
});

test("on the opening map every dot wears its problem's color", () => {
  const dots = cityDots({
    id: "nyc", asOf: "2026-12-20",
    problems: { heat: { lat: [40.1], lng: [-73.1], times: [2] }, rats: { lat: [40.2], lng: [-73.2], times: [1] } },
  });
  expect(dots.map((d) => [d.problem, d.color, d.times])).toEqual([["heat", PROBLEMS.heat!.color, 2], ["rats", PROBLEMS.rats!.color, 1]]);
});

test("a dot leads back to its own place, even when two share a corner", () => {
  expect(placeAt(file, { lat: 40.2, lng: -73.2, times: 3 })?.key).toBe("ccccc");
  expect(placeAt(file, { lat: 40.2, lng: -73.2, times: 1 })).toEqual({ lat: 40.2, lng: -73.2, times: 1, open: 0, flag: 1, weekly: 0, key: "bbbbb", block: "2 B St", spans: [[1, 2, 1, 0]] });
  expect(placeAt(file, { lat: 1, lng: 1, times: 1 })).toBeUndefined();
});

test("a tap near a dot finds the closest one, a tap far away finds nothing", () => {
  const dots = [{ lng: 100, lat: 100 }, { lng: 108, lat: 100 }];
  expect(nearest(dots, { x: 111, y: 100 }, identity, 12)).toBe(dots[1]);
  expect(nearest(dots.slice(0, 1), { x: 111, y: 100 }, identity, 12)).toBe(dots[0]);
  expect(nearest(dots.slice(0, 1), { x: 113, y: 100 }, identity, 12)).toBeNull();
});

test("a link finds its place again", () => {
  expect(placeCalled(file, "2-b-st~ccccc")?.times).toBe(3);
  expect(placeCalled(file, "2-b-st~bbbbb")?.times).toBe(1);
  expect(placeCalled(file, "9-gone-st")).toBeUndefined();
});
