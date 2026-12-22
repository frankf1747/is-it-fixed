import { expect, test } from "vitest";
import { lanes, said, statusText, strip, tally, whatTheySaid } from "../src/history";
import type { Span } from "../src/types";

const DAY0 = "2026-06-23", AS_OF = "2026-12-20"; // day 180
const spans: Span[] = [[100, 102, 3, 0], [110, 112, 1, 1], [150, 160, 1, 0], [170, 175, 2, 0]];

test("a history is told as two counts", () => {
  expect(tally(spans)).toEqual({ closed: 4, back: 2 }); // 112 to 150 is longer than 30 days
  expect(tally([[1, 5, 1, 0], [35, 40, 1, 0], [71, null, 1]])).toEqual({ closed: 2, back: 1 }); // day 30 counts, day 31 doesn't
});

test("the last line never calls something fixed too early", () => {
  expect(statusText(spans, DAY0, AS_OF)).toBe("Closed December 15. Too soon to say if it holds.");
  expect(statusText([[100, 102, 3, 0]], DAY0, AS_OF)).toBe("Nothing reported since it was closed on October 3.");
  expect(statusText([...spans, [178, null, 1]], DAY0, AS_OF)).toBe("Open since December 18.");
});

test("what the city said is counted, most common first", () => {
  expect(whatTheySaid(spans)).toEqual([["done", 3], ["nothing", 1]]);
  expect(said("nothing")).toBe("Nothing found");
});

test("a history has a row for open and a row for closed, over the same months", () => {
  const html = lanes(spans, DAY0, AS_OF, "#123456");
  const [open, closed] = [...html.matchAll(/<span>(Open|Closed)<\/span><div class="strip">(.*?)<\/div>/g)];
  expect(open![1]).toBe("Open");
  expect(open![2]!.match(/<i /g)).toHaveLength(4);
  expect(closed![1]).toBe("Closed");
  expect(closed![2]!.match(/<i /g)).toHaveLength(4); // after each closing, until the next report or today
  expect(html).toContain("Jul");
});

test("nothing is drawn as closed while the problem is still open, or before anyone reported it", () => {
  const html = lanes([[178, null, 1]], DAY0, AS_OF, "#123456");
  expect(html.match(/<i /g)).toHaveLength(1);
});

test("a small history is only its open bars", () => {
  expect(strip(spans, DAY0, AS_OF, "#123456").match(/<i /g)).toHaveLength(4);
});
