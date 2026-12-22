/** The panels under the map. */

import type { Finding } from "./findings";
import { said } from "./history";
import { CITIES, colorOf, named, PROBLEMS } from "./problems";
import { linkTo } from "./route";
import { shade } from "./scale";
import type { Standout } from "./standout";
import type { Entry, SeriesFile } from "./types";
import { day, FEW, number, percent, safe } from "./words";

const SHOWN = 10;

/** Today's forecast in words. How good it is goes in the columns below it. */
export function forecastToday({ forecast: f, asOf }: Entry): string[] {
  if (!f || !asOf) return ["No forecast while this data is paused."];
  if (f.mode === "none")
    return [f.why === "rare" ? "Too few of these come back to predict." : "We can’t predict these much better than a guess yet, so we don’t."];
  return [
    f.flagged
      ? `Of the places closed on ${day(asOf)}, we flagged ${number(f.flagged)} as likely to come back within 30 days.`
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
const called = (e: Entry) => `${mark(e.problem)}${safe(named(e.city, e.problem).label)}`;
const bar = (share: number, of: number, color: string) => `<div class="bar" aria-hidden="true"><i style="width:${(100 * share) / of}%;background:${color}"></i></div>`;

/** Columns that say once what every row would otherwise repeat. "wide" columns hold bars and have no name. */
const table = (heads: string[], rows: string[]) =>
  `<table><thead><tr>${heads.map((h) => (h ? `<th scope="col">${h}</th>` : "<td></td>")).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;

/** The newest day. Bars share one scale; the solid part is repeats. */
export function newestDay(entries: Entry[]): string {
  const asOf = entries.find((e) => e.status === "ok")?.asOf;
  const most = Math.max(1, ...entries.map((e) => e.yesterday?.new ?? 0));
  const rows = entries.map((e) => {
    const { color } = PROBLEMS[e.problem]!, y = e.yesterday;
    if (!y?.new) return `<tr><th scope="row">${called(e)}</th><td class="quiet" colspan="3">${y ? "None yet" : "Paused"}</td></tr>`;
    return `<tr><th scope="row">${called(e)}</th><td class="wide"><div class="bar" aria-hidden="true"><i style="width:${(100 * y.new) / most}%;background:${color}40"><i style="width:${(100 * y.back) / y.new}%;background:${color}"></i></i></div></td>
      <td>${number(y.new)}</td><td>${number(y.back)}</td></tr>`;
  });
  return `<h2>${asOf ? `Reported on ${day(asOf)}` : "The newest day"}</h2>${table(["", "", "New", "Repeats"], rows)}`;
}

/** Two or three sentences a visitor would repeat to someone. */
export function findingsPanel(city: string, found: Finding[]): string {
  if (!found.length) return "";
  return `<h2>What ${CITIES[city]!}’s records show</h2><ul class="findings">${found.map(({ problem, text }) =>
    `<li>${mark(problem)}<a href="${linkTo({ city, problem })}">${safe(text)}</a></li>`).join("")}</ul>`;
}

const cityOf = (file: SeriesFile) => CITIES[file.id.split("-")[0]!]!;

/** What the city meant by "closed", and how often each kind came back. */
export function reasonsPanel(problem: string, file: SeriesFile): string {
  const total = file.reasons.reduce((sum, r) => sum + r.closed, 0);
  if (!total) return "";
  const title = "<h2>What “closed” meant</h2>";
  const shown = file.reasons.filter((r) => r.closed >= FEW || r.closed >= 0.05 * total);
  if (shown.length < 2 || shown[0]!.closed > 0.97 * total)
    return `${title}<p>${cityOf(file)}’s records ${shown[0]?.code === "unsaid" ? "don’t say what was done" : "only say these were completed"}.</p>`;
  const color = colorOf(problem, 0.45)!;
  return `${title}${table(["", "", "Closings", "Came back"], shown.map((r) => `<tr><th scope="row">${said(r.code)}</th><td class="wide">${bar(r.closed / total, shown[0]!.closed / total, color)}</td>
    <td>${percent(r.closed / total)}</td><td>${r.closed < FEW ? `<span class="quiet">too few</span>` : percent(r.back / r.closed)}</td></tr>`))}`;
}

const took = (days: number) => (days < 0.5 ? "Hours" : days < 1.5 ? "About a day" : `${Math.round(days)} days`);

/** The closings in four equal groups, quickest first. */
export function speedPanel(problem: string, file: SeriesFile): string {
  if (!file.speed) return "";
  const most = Math.max(0.1, ...file.speed.map((g) => g.back));
  return `<h2>Does closing faster help?</h2>${table(["Closed in", "", "Came back"], file.speed.map((g) =>
    `<tr><th scope="row">${took(g.days)}</th><td class="wide">${bar(g.back, most, colorOf(problem, 0.45)!)}</td><td>${percent(g.back)}</td></tr>`))}`;
}

/** The same problem in every city that has it. Closed and came back belong side by side: few return where few are closed. */
export function elsewhere(entries: Entry[], city: string): string {
  const others = entries.filter((e) => e.asOf && e.share != null && e.quick != null);
  if (others.length < 2) return "";
  return `<h2>The same problem in other cities</h2>${table(["", "Closed within a month", "Came back"], others.map((e) =>
    `<tr${e.city === city ? ' class="here"' : ""}><th scope="row"><a href="${linkTo({ city: e.city, problem: e.problem })}">${CITIES[e.city]!}</a></th><td>${percent(e.quick!)}</td><td>${percent(e.share!)}</td></tr>`))}`;
}

/** How our picks do next to everything that was closed. A test on past weeks is never shown as a score. */
export function forecastPanel(entries: Entry[], one: boolean): string {
  if (one) return `<h2>Our forecast</h2>${forecastToday(entries[0]!).map((p) => `<p>${p}</p>`).join("")}${record(entries[0]!)}`;
  const scored = entries.some((e) => e.forecast && e.forecast.mode !== "none" && e.forecast.score);
  const rows = entries.map((e) => {
    const f = e.forecast, name = `<th scope="row">${called(e)}</th>`;
    if (!f || f.mode === "none")
      return `<tr>${name}<td class="quiet" colspan="2">${!f ? "Paused" : f.why === "rare" ? "Too few come back to predict" : "Can’t beat a guess yet"}</td></tr>`;
    const s = f.score?.flagged ? f.score : undefined;
    return `<tr>${name}<td>${percent(s ? s.back / s.flagged : f.test.ours)}${scored && !s ? ` <span class="quiet">in a test</span>` : ""}</td><td>${percent(s ? s.baseRate : f.test.base)}</td></tr>`;
  });
  return `<h2>${scored ? "Our forecast so far" : "Our forecast, tested on six past weeks"}</h2>${table(["", "Our picks that came back", "All that came back"], rows)}`;
}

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
  // Neighborhoods with few closings lean toward the city's average when picking the top ten, so luck doesn't fill it.
  const share = (r: (typeof ranked)[number]) => (r.closed < FEW ? -1 : r.back / r.closed);
  const listed = (all ? ranked : ranked.filter((r) => r.back).slice(0, SHOWN)).sort((x, y) => share(y) - share(x) || y.closed - x.closed);
  const rows = listed.map((r) => `<tr><th scope="row">${goTo(r.a.id, r.a.name)}</th>
    <td class="wide">${r.closed < FEW ? "" : bar(share(r), 1, colorOf(problem, Math.max(0.3, share(r)))!)}</td>
    <td>${r.closed < FEW ? `<span class="quiet">few closed</span>` : percent(share(r))}</td><td class="quiet">${number(r.back)} of ${number(r.closed)}</td></tr>`);
  return `<h2>Where it keeps coming back</h2>${table(["", "", "Came back", ""], rows)}
    ${ranked.length > listed.length ? `<button type="button" class="more">Show all ${ranked.length}</button>` : ""}`;
}

export function standoutList(city: string, found: Map<string, Standout>, names: Map<string, string>): string {
  const rows = [...found].sort((a, b) => b[1].strength - a[1].strength).map(([id, s]) =>
    `<tr><th scope="row">${goTo(id, names.get(id) ?? id)}</th><td class="what">${mark(s.problem)}${named(city, s.problem).label}</td><td>${s.closed < FEW ? `${s.back} of ${s.closed}` : percent(s.share)}</td><td>${percent(s.usual)}</td></tr>`);
  return `<h2>What stands out, by neighborhood</h2>${rows.length ? table(["", "", "Came back here", "Across the city"], rows) : "<p>Nothing comes back unusually often in one neighborhood right now.</p>"}`;
}
