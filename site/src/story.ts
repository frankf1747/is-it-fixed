/** The panel beside the map: one place, one problem or one neighborhood, told in a few sentences. */

import { firstDay, lanes, said, statusText, tally, whatTheySaid } from "./history";
import { locatedText, mark, trendText } from "./page";
import type { Place } from "./places";
import { CITIES, named, PROBLEMS } from "./problems";
import { linkTo, slug } from "./route";
import type { Entry, Listed, SeriesFile } from "./types";
import { about, capital, day, FEW, headline, month, number, percent, RARELY_CLOSED, safe, times } from "./words";

const WINDOW_DAYS = 28;

type Spot = Pick<Place, "block" | "key" | "spans" | "weekly">;
const WEEKDAYS = ["", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const placeLink = (city: string, problem: string, { block, key }: Spot) => linkTo({ city, problem, place: slug(block, key) });

export const caution = (problem: string) =>
  problem === "heat"
    ? "We count whole buildings, so it can be a different apartment each time."
    : "It can be a new problem each time.";

/** Labels show blocks, but a history belongs to a single address. */
function counts(city: string, problem: string, { spans, block }: Spot, day0: string): string {
  const { closed, back } = tally(spans);
  const complaints = `${named(city, problem).complaints}${/ block of /.test(block) ? " at one address" : ""}`;
  if (!closed) return `${complaints} here haven’t been closed since ${month(day0)}.`;
  return `${complaints} here were closed ${times(closed)} since ${month(day0)}. ${back ? `They came back ${times(back)}.` : "They haven’t come back."}`;
}

/** One address, as proof of the number above it. */
function proof(city: string, problem: string, place: Listed | null | undefined, day0: string, asOf: string): string {
  if (!place) return "";
  return `<div class="rest proof"><p><a href="${placeLink(city, problem, place)}">${safe(place.block)}</a><br>${counts(city, problem, place, day0)}</p>
    ${lanes(place.spans, day0, asOf, PROBLEMS[problem]!.color)}<p class="quiet">${caution(problem)}</p></div>`;
}

const POINT = "<span>Closed is easy to count.</span> <span>Fixed is not.</span>";

export interface Total { cities: number; closed: number; back: number }

const BEHIND_DAYS = 7;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** Everything closed in the newest four weeks, and how much of it came back. A map paused for long would mix in other weeks. */
export function totals(series: Entry[]): Total | null {
  const newest = series.map((e) => e.asOf ?? "").sort().at(-1);
  const used = series.filter((e) => e.asOf && e.share != null && e.closed && daysBetween(e.asOf, newest!) <= BEHIND_DAYS);
  const cities = new Set(used.map((e) => e.city)).size;
  if (cities < 2) return null;
  const sum = (of: (e: Entry) => number) => Math.round(used.reduce((n, e) => n + of(e), 0));
  return { cities, closed: sum((e) => e.closed![1]), back: sum((e) => e.closed![1] * e.share!) };
}

export interface Results { days: number; lists: number; flagged: number; back: number; chance: number }

const ENOUGH = 200;

/** How the places we flagged did, in every city together. `chance` is how many would have come back had we picked them at random. */
export function results(series: Entry[]): Results | null {
  const scores = series.flatMap((e) => (e.forecast?.mode !== "none" && e.forecast?.score?.flagged ? [e.forecast.score] : []));
  const per = [...new Set(scores.map((s) => s.days))].map((days) => {
    const same = scores.filter((s) => s.days === days), sum = (of: (s: (typeof same)[number]) => number) => Math.round(same.reduce((n, s) => n + of(s), 0));
    return { days, lists: Math.max(...same.map((s) => s.lists ?? 0)), flagged: sum((s) => s.flagged), back: sum((s) => s.back), chance: sum((s) => s.flagged * s.baseRate) };
  });
  const [most] = per.sort((a, b) => b.flagged - a.flagged);
  return most && most.flagged >= ENOUGH ? most : null;
}

const COUNT = ["", "one", "two", "three", "four"];
const hundreds = (n: number) => number(Math.round(n / 100) * 100);

/** One large number, and under it the part of the whole it stands for. */
const large = (n: string, words: string) => `<span class="large"><b>${n}</b> <span>${words}</span></span>`;
const partOf = (share: number, color: string) => `<span class="partof" style="--part:${(share * 100).toFixed(1)}%;--c:${color}" aria-hidden="true"></span>`;

const MANY_LISTS = 14;

function oftener({ back, chance }: Results): string {
  const ratio = back / Math.max(1, chance), n = Math.round(ratio);
  if (ratio >= 1.75) return `It did, about ${n === 2 ? "twice" : `${COUNT[n] ?? n} times`} as often`;
  return ratio >= 1.5 ? "It did, more often" : ratio > 1.1 ? "It did, a little more often" : "It came back no more often than the rest";
}

/** The forecast's results as two bars, the longer one full width. */
function foreseen(r: Results | null): string {
  if (!r) return "";
  const shares = [r.back / r.flagged, r.chance / r.flagged], top = Math.max(...shares);
  const row = (name: string, share: number, color: string) =>
    `<span>${name}</span> <i style="--part:${((100 * share) / top).toFixed(1)}%;--c:${color}" aria-hidden="true"></i> <b>${percent(share)}</b>`;
  const when = `within a ${r.days < 30 ? "week" : "month"} of closing: ${number(r.flagged)} picks${r.lists ? ` on ${number(r.lists)} daily lists` : ""}, each saved before the result was known.`;
  return `<div class="rest foreseen"><h2>We flag what’s most likely to come back. ${oftener(r)}.</h2>
    <p class="pair">${row("Flagged", shares[0]!, "var(--ink)")} ${row("At random", shares[1]!, "#b9b9b9")}</p>
    <p class="quiet">${r.lists < MANY_LISTS ? `Early result, ${when}` : capital(when)}</p></div>`;
}

/** What a city opens on: the point, how much came back everywhere, the city's strongest number, how our forecast did, and one address.
    `entry` is missing when a city has nothing to show. */
export function cityStory(city: string, entry: Entry | undefined, place: Listed | null | undefined, day0: string, asOf: string, total: Total | null, found: Results | null = null): string {
  const name = CITIES[city]!;
  const own = entry?.share
    ? `In ${name}, ${percent(entry.share)} of ${named(city, entry.problem).noun} ${total ? "did" : "came back within a month of being closed"}.`
    : `There isn’t enough recent data to say what stays fixed in ${name}.`;
  return `<div class="lead"><h1 id="headline" class="point"><span class="name">${POINT}</span> ${total
      ? `In four weeks, ${COUNT[total.cities]} cities closed ${hundreds(total.closed)} problems. ${large(hundreds(total.back), "came back within a month.")}</h1>
    ${partOf(total.back / total.closed, "var(--ink)")}<p>${own}</p>`
      : `${own}</h1>`}
    <p class="quiet">Any team that counts closed tickets, repairs or deliveries can miss the same thing.</p></div>
    ${foreseen(found)}
    ${entry ? proof(city, entry.problem, place, day0, asOf) : ""}`;
}

export function placeStory(city: string, problem: string, place: Spot, day0: string, asOf: string): string {
  const { noun } = named(city, problem), { color } = PROBLEMS[problem]!;
  return `<div class="lead"><h1 id="headline"><span class="name">${safe(place.block)}</span> ${counts(city, problem, place, day0)}</h1>
    ${lanes(place.spans, day0, asOf, color)}</div>
    <div class="rest"><p>${statusText(place.spans, day0, asOf)} ${place.weekly ? `It mostly comes back on ${WEEKDAYS[place.weekly]}, so this may be a weekly routine, not a failed fix.` : caution(problem)}</p>
    ${tally(place.spans).closed ? `<h2>What the city said when it closed them</h2>
    <table><tbody>${whatTheySaid(place.spans).map(([code, n]) => `<tr><th scope="row">${said(code)}</th> <td>${number(n)}</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="actions"><button type="button" class="share">Copy link</button> <a href="${linkTo({ city, problem })}">All ${noun} in ${CITIES[city]!}</a></p></div>`;
}

/** The phone's short version, on top of the map. */
export const placeCard = (place: Spot, day0: string, asOf: string) => {
  const { closed, back } = tally(place.spans);
  return `<b>${safe(place.block)}</b><span>Closed ${times(closed)}, came back ${times(back)}. ${statusText(place.spans, day0, asOf)}</span>`;
};

/** `frame` is the moment the map shows. */
export function problemStory(entry: Entry, file: SeriesFile | undefined, frame: number): string {
  const { city, problem } = entry;
  const now = !file || frame === file.frames.length - 1;
  const closed = file?.city.closed[frame] ?? 0, back = file?.city.back[frame] ?? 0;
  const share = file ? (closed ? back / closed : null) : entry.share;
  const rarely = entry.quick != null && entry.quick < RARELY_CLOSED;
  const last = file?.frames[frame];
  const facts = [
    now && rarely ? "Most take longer than a month to close. Hollow dots are still open." : "",
    now && !rarely ? trendText(entry) : "",
    now && file?.proof ? "" : caution(problem), locatedText(entry),
  ];
  const y = entry.yesterday;
  return `<div class="lead"><h1 id="headline">${headline(city, { problem, share, quick: now ? entry.quick : null })}</h1>
    ${last && closed ? `<p class="tally">${large(number(back), `came back, of ${number(closed)} closed from ${day(last, 1 - WINDOW_DAYS)} to ${day(last)}.`)}</p>${partOf(back / closed, PROBLEMS[problem]!.color)}` : ""}
    <p>${facts.filter(Boolean).join(" ")}</p>
    ${now && y?.new && entry.asOf ? `<p>On ${day(entry.asOf)}: ${number(y.new)} new, and ${y.back ? number(y.back) : "none"} of them had been closed within the past month.</p>` : ""}</div>
    ${now && file && entry.asOf ? proof(city, problem, file.proof, firstDay(entry.asOf), entry.asOf) : ""}`;
}

/** One neighborhood against its city, for every problem. Empty when the neighborhood doesn't exist. */
export function areaStory(city: string, id: string, files: SeriesFile[]): string {
  const rows = files.flatMap((file) => {
    const area = file.areas.find((a) => a.id === id), i = file.frames.length - 1;
    return area ? [{ name: area.name, problem: file.id.split("-")[1]!, closed: area.closed[i]!, back: area.back[i]!,
                     usual: file.city.back[i]! / Math.max(1, file.city.closed[i]!) }] : [];
  });
  if (!rows.length) return "";
  const [worst] = rows.filter((r) => r.closed >= FEW && r.back).sort((a, b) => b.back / b.closed - a.back / a.closed);
  const fraction = worst && about(worst.back / worst.closed);
  return `<div class="lead"><h1 id="headline"><span class="name">${safe(rows[0]!.name)}</span> ${worst
    ? `${capital(`${/half|all/.test(fraction!) ? "" : "about "}${fraction}`)} ${named(city, worst.problem).noun} here came back within a month of being closed.`
    : "Too few problems were closed here to say what stays fixed."}</h1></div>
    <div class="rest"><table><thead><tr><td></td> <th scope="col">Came back</th> <th scope="col">Here</th> <th scope="col">City</th></tr></thead><tbody>${rows.sort((a, b) => b.closed - a.closed).map((r) => `<tr>
      <th scope="row">${mark(r.problem)}<a href="${linkTo({ city, problem: r.problem })}">${named(city, r.problem).label}</a></th> <td>${r.closed ? `${number(r.back)} of ${number(r.closed)}` : `<span class="quiet">none closed</span>`}</td>
      <td>${r.closed < FEW ? "" : percent(r.back / r.closed)}</td> <td>${percent(r.usual)}</td></tr>`).join("")}</tbody></table>
    <p class="actions"><button type="button" class="share">Copy link</button> <a href="${linkTo({ city })}">All of ${CITIES[city]!}</a></p></div>`;
}
