import { expect, test } from "@playwright/test";
import { lead, offline } from "./offline";

const zoom = (page: import("@playwright/test").Page) => page.evaluate(() => window.isItFixed!.libre.getZoom());

test("the day's place leads to its history, on the map and in words, and back again", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#headline")).toContainText("3300 block of Broadway");
  await expect(page.locator("#headline")).toContainText("They came back 14 times.");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  const before = await zoom(page);
  await page.getByRole("link", { name: "Show it on the map" }).click();
  await expect(page).toHaveURL(/#nyc\/heat\/3300-block-of-broadway~[0-9a-f]{5}$/);
  await expect(page.locator("#map .here")).toHaveCount(1);
  await expect.poll(() => zoom(page)).toBeGreaterThan(14.5);
  await expect(page.locator("#story")).toContainText("What the city said when it closed them");
  await expect(page).toHaveTitle(/3300 block of Broadway/);

  await page.getByRole("link", { name: /^All no.heat problems/ }).click();
  await expect(page.locator("#map .here")).toHaveCount(0);
  await expect.poll(() => zoom(page)).toBeCloseTo(before, 0);
});

test("a tap on a dot opens that place", async ({ page }) => {
  await offline(page);
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("nyc-heat-places.json")) asked++; });
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "66");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  const spot = await page.evaluate(async () => {
    const file = await (await fetch("./data/nyc-heat-places.json")).json();
    const i = file.times.findIndex((n: number, at: number) => at > 0 && n > 1);
    const map = window.isItFixed!.libre;
    map.jumpTo({ center: [file.lng[i], file.lat[i]], zoom: 15 });
    await map.once("idle");
    const box = map.getContainer().getBoundingClientRect();
    const at = map.project([file.lng[i], file.lat[i]]);
    return { x: box.x + at.x, y: box.y + at.y, block: file.block[i] as string };
  });
  await expect(page.locator("#legend")).toContainText("Quiet so far");
  await page.mouse.click(spot.x, spot.y);
  await expect(page.locator("#headline")).toContainText(spot.block);
  await expect(page.locator("#story .strip i").first()).toBeAttached();
  expect(asked).toBe(2); // once by the page, once by this test
});

test("on the city map, a tap on a neighborhood tells its story and goes down to its streets", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  await page.evaluate(() => {
    const map = window.isItFixed!.libre;
    map.triggerRepaint(); // it may already be idle, and then it wouldn't say so again
    return map.once("idle");
  }); // neighborhoods are drawn and can be tapped
  const before = await zoom(page);
  const at = await page.evaluate(() => {
    const map = window.isItFixed!.libre;
    const box = map.getContainer().getBoundingClientRect();
    const p = map.project([-73.9626, 40.6409]); // Flatbush
    return { x: box.x + p.x, y: box.y + p.y };
  });
  await page.mouse.click(at.x, at.y);
  await expect(page).toHaveURL(/#nyc\/in\/BK/);
  await expect(page.locator("#headline")).toContainText("Flatbush");
  await expect(page.locator("#story")).toContainText("City");
  await expect.poll(() => zoom(page)).toBeGreaterThan(before + 2);
});

test("search finds a block and a neighborhood, with the keyboard alone", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "Find a street or neighborhood" });
  await box.fill("3340 broadway");
  await expect(page.getByRole("option").first()).toContainText("3300 block of Broadway");
  await expect(page.getByRole("option").first()).toContainText("Came back 14 times");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(page).toHaveURL(/#nyc\/heat\/3300-block-of-broadway~[0-9a-f]{5}$/);
  await box.fill("astoria");
  await expect(page.getByRole("option").first()).toContainText("Neighborhood");
  await box.press("Enter");
  await expect(page.locator("#headline")).toContainText("Astoria");
  await box.fill("zzzz");
  await expect(page.locator("#found")).toContainText("No match in New York");
  await box.press("Escape");
  await expect(page.locator("#found")).toBeHidden();
});

test("a link to a place that is no longer listed says so and still opens the city", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat/1-block-of-nowhere");
  await expect(page.locator("#notice")).toContainText("That place isn’t on today’s map");
  await expect(page.locator("#headline")).toContainText("no‑heat problems in New York");
});

test("a place's link can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await offline(page);
  await page.goto(`/#nyc/heat/${lead}`);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#nyc\/heat\/3300-block-of-broadway~[0-9a-f]{5}$/);
});

test("every place in the news can be opened", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  const links = page.locator('#story a[href^="#nyc/heat/"]');
  await expect(links.first()).toBeVisible();
  const hrefs = [...new Set(await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")!)))];
  expect(hrefs.length).toBeGreaterThan(1); // the lead, and one that has now held for a month
  for (const href of hrefs) {
    await page.goto(`/${href}`);
    await expect(page.locator("#story")).toContainText("Copy link");
    await expect(page.locator("#notice")).not.toContainText("isn’t on today’s map");
  }
});

test("a link into another city goes all the way down to its place or neighborhood", async ({ page }) => {
  await offline(page);
  for (const target of [`nyc/heat/${lead}`, "nyc/in/BX0701"]) {
    await page.goto("/#la/dumping");
    await expect(page.locator("#map")).toHaveAttribute("data-city", "la");
    await page.evaluate((hash) => { location.hash = hash; }, target);
    await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
    await expect.poll(() => zoom(page)).toBeGreaterThan(12.5);
  }
});
