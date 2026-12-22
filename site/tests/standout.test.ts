import { expect, test } from "vitest";
import { standouts } from "../src/standout";
import type { SeriesFile } from "../src/types";

const file = (id: string, city: [number, number], areas: Record<string, [number, number, number]>): SeriesFile => ({
  id, asOf: "2026-12-20", frames: ["2026-12-20"], city: { closed: [city[0]], back: [city[1]] }, trend: "flat", quick: 0.9, reasons: [], speed: null,
  areas: Object.entries(areas).map(([a, [n, b, unusual]]) => ({ id: a, name: a, closed: [n], back: [b], change: null, unusual: [unusual], expected: false })),
});

test("a neighborhood is named for the problem most unusual there, not the most common one", () => {
  const got = standouts([
    file("nyc-heat", [1000, 430], { Harlem: [100, 60, 1] }), // common everywhere
    file("nyc-rats", [1000, 100], { Harlem: [40, 16, 1] }), // four times the usual
  ], 0);
  expect(got.get("Harlem")).toEqual({ problem: "rats", share: 0.4, usual: 0.1, closed: 40, back: 16, strength: expect.any(Number) });
});

test("only neighborhoods the pipeline found to be more than luck get an icon", () => {
  const got = standouts([file("nyc-rats", [1000, 100], { OneBuilding: [40, 16, 0], Real: [40, 10, 1] })], 0);
  expect([...got.keys()]).toEqual(["Real"]);
});
