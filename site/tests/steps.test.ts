import { expect, test } from "vitest";
import { stepLists, stepsPanel } from "../src/steps";
import type { Entry, Listed, SeriesFile, Step } from "../src/types";

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const place = (block: string, n: number): Listed => ({ block, key: "1a2b3", lat: 40.7, lng: -73.9, n, spans: [[100, 102, 1, 0], [180, null, 1]] });
const entry = (problem: string, more: Partial<Entry> = {}): Entry => ({
  id: `nyc-${problem}`, city: "nyc", problem, label: problem, noun: problem, asOf: "2026-12-20", status: "ok", reason: null, share: 0.5, before: 0.5, closed: [900, 900], quick: 0.9,
  yesterday: null, trend: "flat", forecast: { mode: "rule", flagged: 9, since: "2026-12-20", test: { base: 0.56, ours: 0.86 }, score: null }, ...more } as Entry);
const none = { count: 0, places: [] };
const file = (problem: string, next: Partial<Record<Step, { count: number; places: Listed[] }>>): SeriesFile => ({
  id: `nyc-${problem}`, asOf: "2026-12-20", frames: [], city: { closed: [], back: [] }, trend: "flat", quick: 0.9, reasons: [], speed: null, areas: [],
  next: { stuck: none, check: none, held: none, ...next } });
const panel = (entries: Entry[], files: SeriesFile[]) => stepsPanel("nyc", stepLists(entries, files), "2026-06-23", "2026-12-20", entries);

test("a city's lists mix its problems, longest first, and count every place", () => {
  const heat = file("heat", { stuck: { count: 107, places: [place("A St", 11), place("B St", 9), place("C St", 9), place("D St", 8)] } });
  const dumping = file("dumping", { stuck: { count: 1, places: [place("E St", 13)] } });
  const [stuck, ...others] = stepLists([entry("heat"), entry("dumping")], [heat, dumping]);
  expect(others).toEqual([]); // an empty list is not shown
  expect([stuck!.count, ...stuck!.places.map((p) => `${p.block} ${p.n} ${p.problem}`)]).toEqual([108, "E St 13 dumping", "A St 11 heat", "B St 9 heat", "C St 9 heat"]);
  const html = panel([entry("heat"), entry("dumping")], [heat, dumping]);
  expect(plain(html)).toMatch(/^What to do next Try something different 108 places came back on December 20 for at least the third time in a row\. In a row E St 13/);
  expect(plain(html)).toContain("Dumping");
  expect(html).toContain('href="#nyc/heat/a-st~1a2b3"');
});

test("a paused problem's lists are old news", () => {
  expect(stepLists([entry("heat", { status: "paused" })], [file("heat", { stuck: { count: 1, places: [place("A St", 3)] } })])).toEqual([]);
  expect(panel([entry("heat")], [])).toBe("");
});

const picked = (problem: string, n = 1) => file(problem, { check: { count: n, places: Array.from({ length: n }, (_, i) => place(`${problem} ${i} St`, 5)) } });

test("the forecast's record is quoted for the problem most of its picks have, as a test until there is a score", () => {
  const rats = entry("rats", { forecast: { mode: "model", flagged: 1, since: "2026-12-20", test: { base: 0.11, ours: 0.3 }, score: null } as Entry["forecast"] });
  expect(plain(panel([entry("heat"), rats], [picked("heat"), picked("rats", 3)])))
    .toContain("Closed on December 20, and more likely than most to come back. In tests on past weeks, 30% of our picks for rat problems did, against 11% of all closed.");
  const scored = entry("heat", { forecast: { ...entry("heat").forecast!, score: { days: 7, flagged: 50, back: 20, ruleBack: 20, baseRate: 0.3 } } as Entry["forecast"] });
  expect(plain(panel([scored, rats], [picked("heat")]))).toContain("So far, 40% of our picks for no‑heat problems came back within 7 days, against 30% of all closed.");
});

test("a problem's own page has a panel for the record, so the list doesn't repeat it", () => {
  const text = plain(panel([entry("heat")], [picked("heat")]));
  expect(text).toContain("more likely than most to come back. In a row");
  expect(text).not.toContain("No heat"); // nor the problem's name on every row
});

test("a place that held is shown with the returns before it", () => {
  expect(plain(panel([entry("heat")], [file("heat", { held: { count: 1, places: [place("A St", 6)] } })])))
    .toContain("Holding so far One place reached 30 quiet days on December 20, after coming back at least three times. Came back A St 6 returns before that");
});

test("city text can never become part of the lists' code", () => {
  expect(panel([entry("heat")], [file("heat", { stuck: { count: 1, places: [place("<img src=x>", 3)] } })])).not.toContain("<img");
});

test("a place that comes back weekly is labeled, and the list says what that means once", () => {
  const list = (weekly: number) => plain(panel([entry("dumping")], [file("dumping", { stuck: { count: 2, places: [{ ...place("A St", 9), weekly }, place("B St", 8)] } })]));
  expect(list(3)).toContain("third time in a row. Weekly means mostly on the same weekday, so it may be a routine, not a failed fix. In a row A St Weekly 9 returns in a row B St 8");
  expect(list(0)).not.toContain("eekly");
  const week = { count: 1, places: [{ ...place("A St", 9), weekly: 3 }] };
  expect(plain(panel([entry("dumping")], [file("dumping", { stuck: week, check: week })])).match(/Weekly means/g)).toHaveLength(1);
  expect(plain(panel([entry("dumping")], [file("dumping", { held: { count: 1, places: [{ ...place("A St", 9), weekly: 3 }] } })]))).not.toContain("eekly"); // it stopped
});
