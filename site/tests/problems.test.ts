import { expect, test } from "vitest";
import { lightness } from "../src/color";
import { CITY_PROBLEMS, colorOf, PROBLEMS } from "../src/problems";

const ids = Object.keys(PROBLEMS);

test("every problem has its own color and name", () => {
  expect(new Set(ids.map((id) => PROBLEMS[id]!.color)).size).toBe(7);
  expect(new Set(ids.map((id) => PROBLEMS[id]!.label)).size).toBe(7);
  for (const list of Object.values(CITY_PROBLEMS)) for (const id of list) expect(ids).toContain(id);
});

test("the same share is equally dark for every problem, so maps can be compared", () => {
  for (const share of [0, 0.05, 0.15, 0.3, 0.5, 0.7, 0.9]) {
    const all = ids.map((id) => lightness(colorOf(id, share)!));
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.015);
  }
});

test("more repeats always look darker, and the scale ends at 90%", () => {
  for (const id of ids) {
    const steps = [0, 0.1, 0.2, 0.32, 0.36, 0.5, 0.6, 0.75, 0.9].map((s) => lightness(colorOf(id, s)!));
    expect([...steps].sort((a, b) => b - a)).toEqual(steps);
    expect(colorOf(id, 0.95)).toBe(colorOf(id, 0.9));
  }
  expect(colorOf("heat", null)).toBeNull();
});
