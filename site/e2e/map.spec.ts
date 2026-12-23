import { expect, test } from "@playwright/test";
import { offline } from "./offline";

test("New York opens with every neighborhood, streets above the color, and playback", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");

  const map = await page.evaluate(() => {
    const libre = window.isItFixed!.libre;
    const ids = libre.getStyle().layers.map((l) => l.id);
    const source = libre.getStyle().sources.areas as { data: { features: unknown[] } };
    return { areas: source.data.features.length, fill: ids.indexOf("areas-fill"), street: ids.indexOf("highway-name-major"),
             color: libre.getFeatureState({ source: "areas", id: "BX0701" })?.color };
  });
  expect(map.areas).toBe(262);
  expect(map.fill).toBeGreaterThan(0);
  expect(map.street).toBeGreaterThan(map.fill);
  expect(map.color).toMatch(/^#/);

  await expect(page.locator("#headline")).toContainText("About 6 in 10 no‑heat problems in New York came back");
  await expect(page.locator("#timeline output")).toHaveText("Closed Oct 24 – Nov 20");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("#timeline output")).not.toHaveText("Closed Oct 24 – Nov 20");
  await page.getByRole("button", { name: "Pause" }).click();
  // The story tells the moment on the map, not today.
  await expect(page.locator("#story")).not.toContainText("October 24 to November 20");
  await expect(page.locator("#story .proof")).toHaveCount(0);
  await expect(page.locator("#map .spot")).toHaveCount(0); // today's lists don't belong on an older month
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "0"); // dots belong to the newest weeks only
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await expect(page.locator("#story")).toContainText("October 24 to November 20");
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "58");
  expect(problems).toEqual([]);
});

test("the city map is shaded by how often fixes didn't hold, and marks the places on the lists", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  await expect(page.locator("#map .pin")).toHaveText("3300 block of Broadway");
  await expect(page.locator("#legend")).toContainText("No‑heat problems that came back");
  const color = (id: string) => page.evaluate((id) => window.isItFixed!.libre.getFeatureState({ source: "areas", id })?.color as string, id);
  const light = (hex: string) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);
  await expect.poll(() => color("BX0904")).toMatch(/^#/);
  expect(light(await color("BX0904"))).toBeLessThan(light(await color("MN0603")) - 60); // Parkchester 87%, Murray Hill 32%

  for (const step of ["stuck", "check", "held"]) await expect(page.locator(`#map .spot.${step}`)).toHaveCount(4);
  const listed = await page.locator("#next li a").evaluateAll((all) => all.map((a) => a.getAttribute("href")).sort());
  expect(await page.locator("#map .spot").evaluateAll((all) => all.map((a) => a.getAttribute("href")).sort())).toEqual(listed);

  await page.locator("#problems").getByRole("link", { name: "No heat" }).click();
  await expect(page.locator("#headline")).toContainText("no‑heat");
  await expect(page.locator("#map .pin")).toHaveCount(0);
  await expect(page.locator("#map .spot")).toHaveCount(12);
});

test("a tap on a mark opens that place", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  const mark = page.locator("#map .spot.stuck").first();
  const href = await mark.getAttribute("href");
  await mark.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator("#map .here")).toHaveCount(1);
  await expect(page.locator("#map .spot").filter({ visible: true })).toHaveCount(0); // down here, only this place is marked
});

test("the forecast appears on the map only when asked for", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  const dashed = () => page.evaluate(() => JSON.stringify(window.isItFixed!.libre.getFilter("areas-expected")));
  const none = await dashed();
  const box = page.getByRole("checkbox", { name: "Forecast" });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect.poll(dashed).not.toBe(none);
  await box.uncheck();
  await expect.poll(dashed).toBe(none);
});

test("switching problems while playing stops the old animation", async ({ page }) => {
  await offline(page);
  await page.goto("/#nyc/heat");
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "58");
  await expect(page.locator("#map")).toHaveAttribute("data-frame", /^20/);
  const newest = await page.locator("#map").getAttribute("data-frame");
  await page.getByRole("button", { name: "Play" }).click();
  await page.locator("#problems").getByRole("link", { name: "Graffiti" }).click();
  await expect(page.locator("#headline")).toContainText("graffiti");
  await page.waitForTimeout(1600); // two steps of the old animation
  await expect(page.locator("#map")).toHaveAttribute("data-frame", newest!);
});
