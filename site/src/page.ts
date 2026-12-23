/** The panels under the map. */

import { closedSentence, closedTitle, speedTitle, streakTitle } from "./findings";
import { said } from "./history";
import { CITIES, colorOf, named, PROBLEMS } from "./problems";
import { linkTo } from "./route";
import { shade } from "./scale";
import type { Standout } from "./standout";
import type { Entry, SeriesFile } from "./types";
import { day, FEW, number, percent, safe } from "./words";

const SHOWN = 5;

/** Today's forecast in words. How good it is goes in the columns below it. */
export function forecastToday({ forecast: f, asOf }: Entry): string[] {
  if (!f || !asOf) return ["No forecast while this data is paused."];
  if (f.mode === "none")
    return [f.why === "rare" ? "Too few of these come back to predict." : "We can’t predict these much better than a guess yet, so we don’t."];
  return [
    f.flagged
      ? `Of the places closed on ${day(asOf)}, we flagged ${number(f.flagged)} as more likely than most to come back within 30 days.`
      : `Too few of these were closed on ${day(asOf)} to flag any.`,
    ...(f.since && !f.score ? [`The first score arrives on ${day(f.since, 8)}.`] : []),
  ];
}

export function trendText({ trend, before }: Entry): string {
  if (before == null || !trend) return "";
  return trend === "flat" ? "About the same as four weeks earlier." : `That’s ${trend} from ${percent(before)} four weeks earlier.`;
}

export const locatedText = ({ located }: Entry): string =>
  located != null && located < 0.9 ? `Based on the ${percent(located)} of reports that give a street address.` : "";

export function noticeText({ status, reason, asOf }: Entry): string {
  if (status === "ok") return "";
  return `Paused: ${reason}. ${asOf ? `Showing the last good day, ${day(asOf)}.` : "There is nothing to show until it’s back."}`;
}

const STALE_DAYS = 3;

export function staleText(builtAt: string, now: number): string {
  if (now - Date.parse(`${builtAt}Z`) < STALE_DAYS * 86_400_000) return "";
  return `These numbers were last updated on ${day(builtAt.slice(0, 10))}. The daily update isn’t running.`;
}

/** The color a problem has everywhere on the page. */
export const mark = (problem: string) => `<i class="mark" style="background:${PROBLEMS[problem]!.color}"></i>`;
const bar = (share: number, of: number, color: string) => `<div class="bar" aria-hidden="true"><i style="width:${(100 * share) / of}%;background:${color}"></i></div>`;

/** Columns that say once what every row would otherwise repeat. "wide" columns hold bars and have no name. */
const table = (heads: string[], rows: string[]) =>
  `<table><thead><tr>${heads.map((h) => (h ? `<th scope="col">${h}</th>` : "<td></td>")).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;

const cityOf = (file: SeriesFile) => CITIES[file.id.split("-")[0]!]!;

/** What the city meant by "closed", and how often each kind came back. */
export function reasonsPanel(problem: string, file: SeriesFile): string {
  const total = file.reasons.reduce((sum, r) => sum + r.closed, 0);
  if (!total) return "";
  const shown = file.reasons.filter((r) => r.closed >= 0.01 * total && (r.closed >= FEW || r.closed >= 0.05 * total));
  if (shown.length < 2 || shown[0]!.closed > 0.97 * total)
    return `<h3>What “closed” meant</h3><p>${cityOf(file)}’s records ${shown[0]?.code === "unsaid" ? "don’t say what was done" : "only say these were completed"}.</p>`;
  const color = colorOf(problem, 0.45)!, sentence = closedSentence(problem, file.reasons);
  return `<h3>${closedTitle(file.reasons)}</h3>${sentence && `<p>${sentence}</p>`}${table(["", "", "Closings", "Came back"], shown.map((r) => `<tr><th scope="row">${said(r.code)}</th><td class="wide">${bar(r.closed / total, shown[0]!.closed / total, color)}</td>
    <td>${percent(r.closed / total)}</td><td>${r.closed < FEW ? `<span class="quiet">too few</span>` : percent(r.back / r.closed)}</td></tr>`))}`;
}

const IN_A_ROW = ["Not yet", "Once", "Twice", "3 or more"];

/** How likely the next return is, after each return in a row. */
export function streaksPanel(problem: string, file: SeriesFile): string {
  const groups = file.streaks ?? [], title = groups.length ? streakTitle(groups) : "";
  if (!title) return "";
  return `<h3>${title}</h3>${table(["Already back, in a row", "", "Came back again"], groups.flatMap((g, i) => (g.closed < FEW ? [] : [
    `<tr><th scope="row">${IN_A_ROW[i]}</th><td class="wide">${bar(g.back / g.closed, 1, colorOf(problem, 0.45)!)}</td><td>${percent(g.back / g.closed)}</td></tr>`])))}`;
}

const roughly = (days: number) => (days < 0.5 ? "Hours" : days < 1.5 ? "About a day" : `${Math.round(days)} days`);
const exactly = (days: number) => (days < 1 ? `${Math.max(1, Math.round(days * 24))} hours` : `${days} day${days === 1 ? "" : "s"}`).replace(/^1 hours$/, "1 hour");

/** How long each group took, in rough words unless two groups would read the same. */
export function took(groups: number[]): string[] {
  const rough = groups.map(roughly);
  return new Set(rough).size === rough.length ? rough : groups.map(exactly);
}

/** The closings in four equal groups, quickest first. */
export function speedPanel(problem: string, file: SeriesFile): string {
  if (!file.speed) return "";
  const times = took(file.speed.map((g) => g.days));
  return `<h3>${speedTitle(file.speed)}</h3>${table(["Closed in", "", "Came back"], file.speed.map((g, i) =>
    `<tr><th scope="row">${times[i]}</th><td class="wide">${bar(g.back, 1, colorOf(problem, 0.45)!)}</td><td>${percent(g.back)}</td></tr>`))}`;
}

/** The same problem in every city that has it. Closed and came back belong side by side: few return where few are closed. */
export function elsewhere(entries: Entry[], city: string): string {
  const others = entries.filter((e) => e.asOf && e.share != null && e.quick != null);
  if (others.length < 2) return "";
  return `<h2>The same problem in other cities</h2>${table(["", "Closed within a month", "Came back"], others.map((e) =>
    `<tr${e.city === city ? ' class="here"' : ""}><th scope="row"><a href="${linkTo({ city: e.city, problem: e.problem })}">${CITIES[e.city]!}</a></th><td>${percent(e.quick!)}</td><td>${percent(e.share!)}</td></tr>`))}`;
}

/** How our picks do next to everything that was closed. A test on past weeks is never shown as a score. */
export const forecastPanel = (entry: Entry): string =>
  `<h2>Our forecast</h2>${forecastToday(entry).map((p) => `<p>${p}</p>`).join("")}${record(entry)}`;

function record({ forecast: f, problem }: Entry): string {
  if (!f || f.mode === "none") return "";
  const { color } = PROBLEMS[problem]!, s = f.score?.flagged ? f.score : undefined;
  const lines: [string, number, string][] = s
    ? [["Our picks", s.back, number(s.back)], ...(f.mode === "model" ? [["The simple rule", s.ruleBack, number(s.ruleBack)] as [string, number, string]] : []),
       ["At random", s.flagged * s.baseRate, number(Math.round(s.flagged * s.baseRate))]]
    : [["Our picks", f.test.ours, percent(f.test.ours)], ["All closed", f.test.base, percent(f.test.base)]];
  return table([s ? `Of the ${number(s.flagged)} places we flagged so far` : "Tested on six past weeks", "", s && s.days < 30 ? `Came back within ${s.days} days` : "Came back"],
    lines.map(([name, n, text], i) => `<tr><th scope="row">${name}</th><td class="wide">${bar(n, s ? s.flagged : 1, i ? "#b9b9b9" : color)}</td><td>${text}</td></tr>`));
}

const goTo = (id: string, name: string) => `<button type="button" class="place" data-area="${safe(id)}">${safe(name)}</button>`;

/** The map's numbers as text, for people who can't use the map. */
export function neighborhoods(problem: string, file: SeriesFile, all: boolean): string {
  const i = file.frames.length - 1;
  const ranked = file.areas.flatMap((a) => {
    const lean = shade(a, i, file.city);
    return lean === null ? [] : [{ a, lean, closed: a.closed[i]!, back: a.back[i]! }];
  }).sort((x, y) => y.lean - x.lean || y.closed - x.closed);
  if (!ranked.length) return `<h2>By neighborhood</h2><p>No neighborhood had enough problems closed to compare yet.</p>`;
  // Neighborhoods with few closings lean toward the city's average when picking the top five, so luck doesn't fill it.
  const share = (r: (typeof ranked)[number]) => (r.closed < FEW ? -1 : r.back / r.closed);
  const listed = (all ? ranked : ranked.filter((r) => r.back).slice(0, SHOWN)).sort((x, y) => share(y) - share(x) || y.closed - x.closed);
  const rows = listed.map((r) => `<tr><th scope="row">${goTo(r.a.id, r.a.name)}</th>
    <td class="wide">${r.closed < FEW ? "" : bar(share(r), 1, colorOf(problem, Math.max(0.3, share(r)))!)}</td>
    <td>${r.closed < FEW ? `<span class="quiet">few closed</span>` : percent(share(r))}</td><td class="quiet">${number(r.back)} of ${number(r.closed)}</td></tr>`);
  return `<h2>Where it keeps coming back</h2>${table(["", "", "Came back", ""], rows)}
    ${ranked.length > listed.length ? `<button type="button" class="more">Show all ${ranked.length}</button>` : ""}`;
}

export function standoutList(city: string, found: Map<string, Standout>, names: Map<string, string>, all: boolean): string {
  const ranked = [...found].sort((a, b) => b[1].strength - a[1].strength), listed = all ? ranked : ranked.slice(0, SHOWN);
  const rows = listed.map(([id, s]) =>
    `<tr><th scope="row">${goTo(id, names.get(id) ?? id)}</th><td class="what">${mark(s.problem)}${named(city, s.problem).label}</td><td>${s.closed < FEW ? `${s.back} of ${s.closed}` : percent(s.share)}</td><td>${percent(s.usual)}</td></tr>`);
  return `<h2>What stands out, by neighborhood</h2>${rows.length ? table(["", "", "Came back here", "Across the city"], rows) : "<p>Nothing comes back unusually often in one neighborhood right now.</p>"}
    ${ranked.length > listed.length ? `<button type="button" class="more">Show all ${ranked.length}</button>` : ""}`;
}
