import { expect, test } from "vitest";
import { closedLead, closedSentence, closedTitle, speedTitle, streakTitle } from "../src/findings";

const heat = [{ code: "done", closed: 5759, back: 3444 }, { code: "access", closed: 3414, back: 1823 }, { code: "warm", closed: 2800, back: 1700 },
  { code: "nothing", closed: 1185, back: 740 }, { code: "violation", closed: 746, back: 492 }, { code: "unsaid", closed: 639, back: 515 }];

test("the title says how often even finished work came back, and the sentence under it how much was finished", () => {
  expect(closedTitle(heat)).toBe("Even “marked done” came back 60% of the time");
  expect(closedLead("heat", heat)).toBe("Only 40% were marked done. In another 51%, no one could get in, inspectors found no violation, or it was too warm for the heat law to apply.");
});

test("where finished work mostly holds, the title is how much was finished", () => {
  const few = [{ code: "done", closed: 68, back: 1 }, { code: "nothing", closed: 32, back: 1 }];
  expect(closedTitle(few)).toBe("68% were marked done");
  expect(closedLead("dumping", few)).toBe("In another 32%, crews found nothing there.");
  expect(closedTitle([{ code: "done", closed: 9, back: 9 }, { code: "nothing", closed: 91, back: 1 }])).toBe("Only 9% were marked done"); // nine cases prove nothing
  expect(closedTitle([{ code: "unsaid", closed: 90, back: 1 }, { code: "done", closed: 10, back: 1 }])).toBe("What “closed” meant"); // the city mostly doesn't say
});

test("a sentence says why the others were closed, without blaming the inspectors", () => {
  expect(closedSentence("heat", heat)).toBe("In another 51%, no one could get in, inspectors found no violation, or it was too warm for the heat law to apply.");
  expect(closedSentence("dumping", [{ code: "done", closed: 70, back: 1 }, { code: "nothing", closed: 30, back: 1 }])).toBe("In another 30%, crews found nothing there.");
  expect(closedSentence("streets", [{ code: "done", closed: 52, back: 1 }, { code: "nothing", closed: 24, back: 1 }, { code: "access", closed: 4, back: 1 }, { code: "unsaid", closed: 20, back: 1 }]))
    .toBe("In another 28%, no work was needed, or no one could find it.");
  expect(closedSentence("dumping", [{ code: "done", closed: 95, back: 1 }, { code: "nothing", closed: 5, back: 1 }])).toBe("");
});

const groups = (...backs: number[]) => backs.map((back, i) => ({ days: i + 1, back, closed: 3600 }));

test("closing faster gets only the credit the numbers give it", () => {
  expect(speedTitle(groups(0.588, 0.601, 0.565, 0.645))).toBe("Closing faster barely helped"); // New York, no heat
  expect(speedTitle(groups(0.6, 0.6, 0.6, 0.605))).toBe("Closing faster made no difference");
  expect(speedTitle(groups(0.09, 0.12, 0.16, 0.19))).toBe("Faster closings came back less often");
  expect(speedTitle(groups(0.65, 0.6, 0.6, 0.6))).toBe("Closing faster didn’t help");
  expect(speedTitle(groups(0.4, 0.3, 0.25, 0.2))).toBe("Faster closings came back more often");
});

test("a gap between small groups can be luck", () => {
  expect(speedTitle([{ days: 1, back: 0.1, closed: 100 }, { days: 9, back: 0.15, closed: 100 }])).toBe("Closing faster made no clear difference");
  expect(speedTitle([{ days: 1, back: 0.1 }, { days: 9, back: 0.4 }])).toBe("Does closing faster help?"); // an older file without group sizes
});

test("the more it came back, the likelier another return: said only when it is so", () => {
  expect(streakTitle([{ closed: 7671, back: 3529 }, { closed: 3366, back: 2322 }, { closed: 1744, back: 1360 }, { closed: 1762, back: 1498 }])).toBe("After each return, another was more likely");
  expect(streakTitle([{ closed: 500, back: 50 }, { closed: 90, back: 20 }, { closed: 6, back: 0 }, { closed: 0, back: 0 }])).toBe("After one return, another was more likely");
  expect(streakTitle([{ closed: 500, back: 50 }, { closed: 5, back: 2 }, { closed: 0, back: 0 }, { closed: 0, back: 0 }])).toBe("");
  expect(streakTitle([{ closed: 500, back: 50 }, { closed: 200, back: 60 }, { closed: 100, back: 20 }, { closed: 0, back: 0 }])).toBe("What happened after it came back");
});
