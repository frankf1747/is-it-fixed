import { expect, test } from "vitest";
import { windowLabel } from "../src/timeline";

test("each frame names the four weeks it covers", () => {
  expect(windowLabel("2026-12-20")).toBe("Nov 23 – Dec 20");
  expect(windowLabel("2026-09-06")).toBe("Aug 10 – Sep 6");
});
