import { expect, test } from "vitest";
import { describeArea, keepApart, shade, topChanges } from "../src/scale";
import type { Area } from "../src/types";

const a = (id: string, change: number | null): Area => ({
  id, name: id, closed: [], back: [], change, unusual: [], expected: false,
});

test("arrows that would overlap are dropped, keeping the bigger change", () => {
  const at = [{ id: "big", x: 100, y: 100 }, { id: "hidden", x: 130, y: 105 }, { id: "below", x: 100, y: 130 }];
  expect(keepApart(at).map((p) => p.id)).toEqual(["big", "below"]);
});

test("arrows show only big changes, largest first", () => {
  const got = topChanges([a("x", 0.07), a("y", -0.12), a("z", 0.09), a("w", null)]);
  expect(got.map((v) => v.id)).toEqual(["y", "z"]);
  expect(topChanges(Array.from({ length: 20 }, (_, i) => a(`${i}`, 0.1 + i / 100)))).toHaveLength(8);
});

test("a neighborhood's percentage always matches the counts beside it", () => {
  const area = { ...a("Greenpoint", null), closed: [41, 14, 1, 0], back: [14, 5, 0, 0] };
  expect(describeArea(area, 0)).toBe("14 of the 41 problems closed here came back, 34%.");
  expect(describeArea(area, 1)).toBe("5 of the 14 problems closed here came back. Too few for a percentage.");
  expect(describeArea(area, 2)).toBe("Only 1 problem was closed here in these four weeks.");
  expect(describeArea(area, 3)).toBe("No problems were closed here in these four weeks.");
});

test("shading leans toward the city where few were closed, and stays empty under ten", () => {
  const city = { closed: [1000], back: [200] };
  expect(shade({ ...a("x", null), closed: [9], back: [9] }, 0, city)).toBeNull();
  expect(shade({ ...a("x", null), closed: [20], back: [20] }, 0, city)).toBeCloseTo(0.6);
  expect(shade({ ...a("x", null), closed: [2000], back: [1000] }, 0, city)).toBeCloseTo(0.497, 2);
});
