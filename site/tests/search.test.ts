import { expect, test } from "vitest";
import { matches, type Findable } from "../src/search";

const item = (label: string, times: number | null, href = label): Findable => ({ label, times, href, problem: times === null ? undefined : "heat" });
const all = [item("100 block of Larkin St", 3), item("1200 block of Larkin St", 30), item("Larkin Heights", null), item("9th St & Clark St", 2), item("Harlem (North)", null)];

test("neighborhoods come first, then the places that came back most", () => {
  expect(matches("larkin", all).map((m) => m.label)).toEqual(["Larkin Heights", "1200 block of Larkin St", "100 block of Larkin St"]);
});

test("words can be typed in any order, in full or in part, the way people write addresses", () => {
  expect(matches("Larkin street 100", all).map((m) => m.label)).toEqual(["100 block of Larkin St"]);
  expect(matches("120 larkin st", all).map((m) => m.label)).toEqual(["100 block of Larkin St"]); // number 120 is in the 100 block
  expect(matches("north harl", all).map((m) => m.label)).toEqual(["Harlem (North)"]);
  expect(matches("clark & 9th", all).map((m) => m.label)).toEqual(["9th St & Clark St"]);
});

test("nothing typed finds nothing, and long lists are cut", () => {
  expect(matches("  ", all)).toEqual([]);
  expect(matches("a", Array.from({ length: 50 }, (_, i) => item(`A${i} St`, i, `${i}`)))).toHaveLength(8);
});

test("Queens house numbers find their block", () => {
  const queens = [item("98-00 block of 211 Street", 4), item("97-00 block of 211 Street", 5)];
  for (const typed of ["98-31 211 street", "98-00 211 st", "98-3 211"])
    expect(matches(typed, queens).map((m) => m.label)).toEqual(["98-00 block of 211 Street"]);
});
