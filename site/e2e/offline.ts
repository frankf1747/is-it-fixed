import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const at = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
export const fixture = (name: string) => readFileSync(at(name), "utf8");

/** The place New York opens on, as it appears in links. */
const first = JSON.parse(fixture("index.json")).front.nyc.place as { block: string; key: string };
export const lead = `${first.block.toLowerCase().replaceAll(" ", "-")}~${first.key}`;

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/** Real New York data and the real map style, but nothing from the internet. */
export async function offline(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-21T18:00:00Z")); // the day the test data was made
  await page.route("https://tiles.openfreemap.org/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("/styles/positron")) return route.fulfill({ contentType: "application/json", body: fixture("positron.json") });
    if (url.endsWith("/planet"))
      return route.fulfill({ json: { tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf"], maxzoom: 14 } });
    if (url.endsWith(".png")) return route.fulfill({ contentType: "image/png", body: PIXEL });
    if (url.endsWith(".json")) return route.fulfill({ json: {} });
    return route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/data/*.json", (route) => {
    const name = route.request().url().split("/").pop()!;
    return existsSync(at(name)) ? route.fulfill({ contentType: "application/json", body: fixture(name) }) : route.fulfill({ status: 404 });
  });
}
