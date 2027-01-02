import { expect, test } from "@playwright/test";
import { fixture, lead, offline } from "./offline";

test("the opening page makes its point, proves it, says why, and says what to do next", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#headline")).toContainText("Closed is easy to count. Fixed is not.");
  await expect(page.locator("#headline")).toContainText(/In four weeks, (two|three|four) cities closed [\d,]+00 problems\.\s*[\d,]+00\s*came back within a month\./);
  await expect(page.locator("#story")).toContainText("In New York, 60% of no‑heat problems did.");
  await expect(page.locator("#story .proof a")).toHaveAttribute("href", `#nyc/heat/${lead}`);
  await expect(page.locator("#story .strip i").first()).toBeAttached();
  await expect(page.locator("#meaning h3")).toHaveText("Even “marked done” came back 60% of the time");
  await expect(page.locator("#meaning")).toContainText("Only 40% were marked done.");
  await expect(page.locator("#meaning")).toContainText("In another 51%");
  await expect(page.locator("#streaks")).toContainText("After each return, another was more likely");
  await expect(page.locator("#speed")).toContainText("Closing faster barely helped");
  await expect(page.locator("#next h3")).toHaveText(["Try something different", "Check first", "Holding so far"]);
  await expect(page.locator("#next li")).toHaveCount(12);
  await expect(page.locator("#next")).toContainText("86% of our picks for no‑heat problems did, against 56% of all closed");
  await expect(page.locator("#areas tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: /^Show all/ }).click();
  expect(await page.locator("#areas tbody tr").count()).toBeGreaterThan(5);
});

test("the opening shows how the forecast did, once there are enough results", async ({ page }) => {
  await offline(page);
  const data = JSON.parse(fixture("index.json"));
  data.series.find((s: { id: string }) => s.id === "nyc-heat").forecast.score = { days: 7, lists: 4, flagged: 1194, back: 473, ruleBack: 470, baseRate: 0.13 };
  await page.route("**/data/index.json", (r) => r.fulfill({ json: data }));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator(".foreseen h2")).toHaveText("We flag what’s most likely to come back. It did, about three times as often.");
    const [ours, chance] = await Promise.all([0, 1].map((i) => page.locator(".foreseen i").nth(i).boundingBox()));
    expect(ours!.width / chance!.width).toBeCloseTo(0.396 / 0.13, 0);
    await expect(page.locator("#next li")).toHaveCount(12);
    await expect(page.locator("#next")).not.toContainText("of our picks"); // said once, at the top
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("the page says who made it and leads back to the rest of their work", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Frank Fu", exact: true })).toHaveAttribute("href", "https://frankfu.me/");
  await expect(page.getByRole("link", { name: "Code", exact: true })).toHaveAttribute("href", "https://github.com/frankf1747/is-it-fixed");
  for (const name of ["Back", "Projects", "More projects by Frank Fu"])
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", "https://frankfu.me/#work");
});

test("on a phone the way back leads to the projects there, from any view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offline(page);
  await page.goto("/#nyc/heat");
  const back = page.getByRole("link", { name: "Back", exact: true });
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute("href", "https://frankfu.me/#m-work"); // the phone home page has its own list
});

for (const [name, width] of [["computer", 1440], ["phone", 390]] as const) {
  test(`on a ${name} the way back has its own row, away while scrolling down and back when scrolling up`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await offline(page);
    await page.goto("/");
    await expect(page.locator("#next li")).toHaveCount(12);
    const back = page.getByRole("link", { name: "Back", exact: true });
    const here = page.locator(".trail .this-page"); // not said twice while the title is in view
    expect((await here.boundingBox())!.width).toBeLessThan(2);
    const [row, title, headline] = await Promise.all([back, page.locator(".brand"), page.locator("#headline")].map((l) => l.boundingBox()));
    expect(title!.x).toBe(headline!.x); // the title sits on the page's left edge
    expect(row!.y + row!.height).toBeLessThanOrEqual(title!.y);
    await page.evaluate(() => scrollTo(0, 900));
    await expect(back).not.toBeInViewport();
    await page.evaluate(() => scrollTo(0, 700));
    await expect(back).toBeInViewport({ ratio: 1 });
    expect((await here.boundingBox())!.width).toBeGreaterThan(100);
    await page.evaluate(() => scrollTo(0, 900));
    await expect(back).not.toBeInViewport();
    await back.focus(); // someone using a keyboard can still see where they are
    await expect(back).toBeInViewport({ ratio: 1 });
  });
}

test("Back returns to the page someone came from, whatever they opened here", async ({ page }) => {
  await offline(page);
  await page.goto("/share.png"); // any other page of the same site
  await page.goto("/");
  await page.locator("#problems").getByRole("link", { name: "Dumping" }).click();
  await expect(page.locator("#headline")).toContainText("dumping");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/share\.png$/);
});

test("every bar in a table sits inside its own row", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#streaks tbody tr")).toHaveCount(4);
  await page.locator("#streaks").evaluate((e) => e.scrollIntoView());
  await expect(page.locator("html")).toHaveClass(/down/);
  await page.waitForTimeout(400); // the row at the top has finished leaving, and nothing else left with it
  const stray = await page.evaluate(() => [...document.querySelectorAll("tbody tr")].flatMap((row) => {
    const r = row.getBoundingClientRect();
    return [...row.querySelectorAll("*")].filter((c) => { const b = c.getBoundingClientRect(); return b.top < r.top - 1 || b.bottom > r.bottom + 1; }).map((c) => c.className);
  }));
  expect(stray).toEqual([]);
});

test("a problem page shows its forecast, and the same problem in other cities", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#speed")).toContainText("Closing faster barely helped");
  await expect(page.locator("#forecast")).toContainText(/Our picks\s*86%/);
  await expect(page.locator("#next")).not.toContainText("86%"); // said once
  await page.goto("/#nyc/dumping");
  await expect(page.locator("#elsewhere")).toContainText("Los Angeles");
  await expect(page.locator("#elsewhere tr.here")).toContainText("New York");
});

test("a paused problem says so and shows its last good day", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/rats");
  await expect(page.locator("#notice")).toContainText("Reports dropped suddenly");
  await expect(page.locator("#notice")).toContainText("December 19");
  await expect(page.locator("#forecast")).toContainText("No forecast while this data is paused.");
});

test("when the daily update stops, the page says so", async ({ page }) => {
  await offline(page);
  await page.clock.setFixedTime(new Date("2026-12-22T18:00:00Z"));
  await page.goto("/");
  await expect(page.locator("#headline")).toContainText("Fixed is not.");
  await expect(page.locator("#notice")).not.toContainText("last updated");
  await page.clock.setFixedTime(new Date("2026-12-26T18:00:00Z"));
  await page.reload();
  await expect(page.locator("#notice")).toContainText("last updated on December 21");
});

test("a shared link opens that city, and the back button works", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#headline")).toContainText("no‑heat");
  await page.locator("#problems").getByRole("link", { name: "Dumping" }).click();
  await expect(page.locator("#headline")).toContainText("dumping");
  await page.goBack();
  await expect(page.locator("#headline")).toContainText("no‑heat");
});

for (const [name, block] of [["the map site is down", true], ["this browser can't draw maps", false]] as const) {
  test(`when ${name}, the numbers are still there`, async ({ page }) => {
    await offline(page);
    if (block) await page.route("https://tiles.openfreemap.org/**", (r) => r.abort());
    else await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    await page.goto("/#nyc/heat");
    await expect(page.locator(".no-map")).toBeVisible();
    await expect(page.locator("#areas tbody tr")).toHaveCount(5);
    await expect(page.locator("#areas tbody tr").first()).toContainText("%");
    await page.getByRole("button", { name: /^Show all/ }).click();
    expect(await page.locator("#areas tbody tr").count()).toBeGreaterThan(100);
  });
}

test("a few missing map tiles do not take the map away", async ({ page }) => {
  await offline(page);
  let n = 0;
  await page.route("https://tiles.openfreemap.org/t/**", async (r) => {
    if (n++ === 0) return r.fulfill({ status: 503 });
    await new Promise((done) => setTimeout(done, 600)); // the others are still on their way when the first one fails
    await r.fulfill({ status: 204, body: "" });
  });
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  await expect(page.locator(".no-map")).toHaveCount(0);
  expect(n).toBeGreaterThan(1);
});

test("a problem with nothing to show has no dead controls", async ({ page }) => {
  await offline(page);
  const data = JSON.parse(fixture("index.json"));
  Object.assign(data.series.find((s: { id: string }) => s.id === "nyc-rats"), { reason: "The city sent no reports", asOf: null });
  await page.route("**/data/index.json", (r) => r.fulfill({ json: data }));
  await page.goto("/#nyc/heat");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.locator("#problems").getByRole("link", { name: "Rats" }).click();
  await expect(page.locator("#notice")).toContainText("nothing to show");
  await expect(page.getByRole("button", { name: "Play" })).toBeHidden();
});

test("a missing data file is explained, not a blank page", async ({ page }) => {
  await offline(page);
  await page.route("**/data/index.json", (r) => r.fulfill({ status: 500 }));
  await page.goto("/");
  await expect(page.locator("#notice")).toContainText("didn’t load");
  await expect(page.getByText("Why closed isn’t fixed")).toBeHidden(); // no heading over nothing
});

test("on a phone nothing scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offline(page);
  for (const hash of ["", "#nyc/heat", `#nyc/heat/${lead}`, "#nyc/in/BX0701"]) {
    await page.goto(`/${hash}`);
    await expect(page.locator("#areas .place").first()).toBeAttached();
    await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test("everything works from the keyboard", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  await page.locator("#problems").getByRole("link", { name: "Graffiti" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#headline")).toContainText("graffiti");
  await expect(page.locator("#problems").getByRole("link", { name: "Graffiti" })).toBeFocused();
  await page.getByRole("button", { name: "Play" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Pause" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("slider", { name: /Four weeks/ }).focus();
  await page.keyboard.press("End");
  await expect(page.locator("#timeline output")).toHaveText("Closed Oct 24 – Nov 20");
  const place = page.locator("#areas .place").first();
  await place.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.isItFixed!.libre.getZoom())).toBeGreaterThan(12);
});

test("how it works is one click away", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.getByText("What does “came back” mean?")).toBeHidden();
  await page.getByText("How this works").click();
  await expect(page.getByText("What does “came back” mean?")).toBeVisible();
  await expect(page.getByText("Does coming back mean the city did a bad job?")).toBeVisible();
});
