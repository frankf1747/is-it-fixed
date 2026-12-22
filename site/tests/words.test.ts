import { expect, test } from "vitest";
import { about, headline, standoutSentence } from "../src/words";

test("a share becomes the nearest easy fraction", () => {
  expect([0.598, 0.409, 0.277, 0.121, 0.048, 0.5, 0.99, 0].map(about))
    .toEqual(["6 in 10", "4 in 10", "3 in 10", "1 in 8", "1 in 21", "half", "almost all", "none"]);
});

test("the headline counts closed problems, because that is what a city calls fixed", () => {
  const e = { problem: "heat", share: 0.598, quick: 0.94 };
  expect(headline("nyc", e)).toBe("About 6 in 10 no‑heat problems in New York came back within a month of being closed.");
  expect(headline("la", { problem: "lights", share: 0.03, quick: 0.076 })).toBe("Los Angeles closes only about 1 in 13 streetlight problems within a month.");
  expect(headline("nyc", { problem: "heat", share: null, quick: null })).toBe("Do no‑heat problems in New York stay fixed?");
});

test("a standout is explained against the rest of the city", () => {
  expect(standoutSentence("la", "potholes", { share: 0.4, usual: 0.1, closed: 40, back: 16 })).toMatch(/^Pavement: /);
  expect(standoutSentence("chi", "rats", { share: 0.4, usual: 0.1, closed: 40, back: 16 }))
    .toBe("Rats: 16 of the 40 problems closed here came back, 40%. Across the city it’s 10%.");
});
