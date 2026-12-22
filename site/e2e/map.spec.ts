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
  await expect(page.locator("#story")).not.toContainText("Still active");
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "0"); // dots belong to the newest weeks only
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await expect(page.locator("#story")).toContainText("October 24 to November 20");
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "66");
  expect(problems).toEqual([]);
});

test("the city map marks today's place and what stands out, and picking a problem changes it", async ({ page }) => {
  await offline(page);
  await page.goto("/");
  await expect(page.locator("#map")).toHaveAttribute("data-city", "nyc");
  await expect(page.locator("#map .pin")).toHaveText("3300 block of Broadway");
  // Neighborhoods wear the color of the problem that stands out there, the same one as its name above the map.
  const shaded = () => page.evaluate(() => {
    const map = window.isItFixed!.libre;
    const { data } = map.getStyle().sources.areas as unknown as { data: { features: { properties: { id: string } }[] } };
    return data.features.map((f) => map.getFeatureState({ source: "areas", id: f.properties.id })?.color as string).filter(Boolean);
  });
  await expect.poll(async () => (await shaded()).length).toBeGreaterThan(4);
  const key = await page.locator("#problems .mark").evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor));
  expect(key.length).toBe(6);
  const colors = [...new Set(await shaded())];
  expect(colors.length).toBeGreaterThan(1);
  const rgb = await page.evaluate((all) => all.map((c) => { const el = document.createElement("i"); el.style.background = c; return el.style.backgroundColor; }), colors);
  for (const c of rgb) expect(key).toContain(c);
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "6135"); // one per place, all six problems

  await page.locator("#problems").getByRole("link", { name: "No heat" }).click();
  await expect(page.locator("#headline")).toContainText("no‑heat");
  await expect(page.locator("#map .pin")).toHaveCount(0);
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "66");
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
  await expect(page.locator("#map")).toHaveAttribute("data-dots", "66");
  await expect(page.locator("#map")).toHaveAttribute("data-frame", /^20/);
  const newest = await page.locator("#map").getAttribute("data-frame");
  await page.getByRole("button", { name: "Play" }).click();
  await page.locator("#problems").getByRole("link", { name: "Graffiti" }).click();
  await expect(page.locator("#headline")).toContainText("graffiti");
  await page.waitForTimeout(1600); // two steps of the old animation
  await expect(page.locator("#map")).toHaveAttribute("data-frame", newest!);
});
