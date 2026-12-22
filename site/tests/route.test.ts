import { expect, test } from "vitest";
import { linkTo, parse, slug } from "../src/route";

test("a block becomes a readable link, and two places on one block stay apart", () => {
  expect(slug("100 block of Larkin St", "1a2b3")).toBe("100-block-of-larkin-st~1a2b3");
  expect(slug("8th St & Concord St", "ffff0")).toBe("8th-st-concord-st~ffff0");
});

test("every view has a link that leads back to it", () => {
  for (const route of [{ city: "sf" }, { city: "sf", problem: "streets" }, { city: "sf", problem: "streets", place: "100-block-of-larkin-st~1a2b3" }, { city: "nyc", area: "BX0701" }])
    expect(parse(linkTo(route))).toEqual(route);
});

test("a broken or outdated link falls back to what still makes sense", () => {
  expect(parse("")).toEqual({});
  expect(parse("#paris/heat")).toEqual({});
  expect(parse("#constructor")).toEqual({});
  expect(parse("#toString/x")).toEqual({});
  expect(parse("#la/heat/somewhere")).toEqual({ city: "la" }); // Los Angeles has no heat complaints
  expect(parse("#nyc/%E0%A4%A")).toEqual({ city: "nyc" });
});
