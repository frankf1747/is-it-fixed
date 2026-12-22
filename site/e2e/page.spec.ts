import { expect, test } from "@playwright/test";
import { fixture, lead, offline } from "./offline";

test("the opening page tells one place's story, what the records show, the newest day and the forecast", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#headline .name")).toHaveAttribute("href", `#nyc/heat/${lead}`);
  await expect(page.locator("#story .strip i").first()).toBeAttached();
  await expect(page.locator("#story")).toContainText("Also back on December 20");
  await expect(page.locator("#meaning")).toContainText("What New York’s records show");
  await expect(page.locator("#speed")).toContainText("Reported on December 20");
  await expect(page.locator("#speed tbody tr")).toHaveCount(6);
  await expect(page.locator("#forecast tbody tr").first()).toHaveText(/No heat\s*86%\s*56%/);
  await expect(page.locator("#areas .place").first()).toBeVisible();
});

test("a problem page shows what closed meant, whether speed helps, and other cities", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#meaning")).toContainText("What “closed” meant");
  await expect(page.locator("#speed")).toContainText("Does closing faster help?");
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
  await expect(page.locator("#headline")).toContainText("Broadway");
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
    await expect(page.locator("#areas tbody tr")).toHaveCount(10);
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
