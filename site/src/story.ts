/** The panel beside the map: one place, one problem or one neighborhood, told in a few sentences. */

import { lanes, months, said, statusText, strip, tally, whatTheySaid } from "./history";
import { locatedText, mark, trendText } from "./page";
import type { Place } from "./places";
import { CITIES, named, PROBLEMS } from "./problems";
import { linkTo, slug } from "./route";
import type { Entry, NewsItem, SeriesFile } from "./types";
import { about, capital, day, FEW, headline, month, number, percent, RARELY_CLOSED, safe, times } from "./words";

const WINDOW_DAYS = 28;

type Spot = Pick<Place, "block" | "key" | "spans">;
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

const latest = (item: NewsItem, asOf: string) =>
  item.kind === "held"
    ? `It has now stayed quiet for ${item.gap} days.`
    : `It came back again on ${day(asOf)}, ${item.gap === 1 ? "one day" : `${item.gap} days`} after the city closed it.`;

/** A short list of places under shared columns, each with its own strip. */
function placeList(title: string, city: string, items: (Spot & { problem: string })[], day0: string, asOf: string, mixed: boolean): string {
  return `<div class="places${mixed ? " mixed" : ""}"><div class="heads"><h2>${title}</h2><span>Closed</span><span>Came back</span></div>
    <ul>${items.map((item) => {
    const { closed, back } = tally(item.spans);
    return `<li><a href="${placeLink(city, item.problem, item)}"><b>${safe(item.block)}</b>
      <span>${number(closed)}<span class="unseen"> closed</span></span> <span>${number(back)}<span class="unseen"> came back</span></span>
      ${mixed ? `<small>${named(city, item.problem).label}</small>` : ""}${strip(item.spans, day0, asOf, PROBLEMS[item.problem]!.color)}</a></li>`;
  }).join("")}</ul>${mixed ? "" : months(day0, asOf)}</div>`;
}

export function cityStory(city: string, news: NewsItem[], asOf: string): string {
  const name = CITIES[city]!;
  const [lead, ...rest] = news;
  if (!lead)
    return `<div class="lead"><h1 id="headline">What won’t stay fixed in ${name}?</h1></div>
      <div class="rest"><p>No place with a long history came back in ${name} on ${day(asOf)}. The map shows where problems keep coming back.</p></div>`;
  const back = rest.filter((i) => i.kind === "back"), held = rest.filter((i) => i.kind === "held");
  const href = placeLink(city, lead.problem, lead);
  return `<div class="lead"><h1 id="headline"><a class="name" href="${href}">${safe(lead.block)}</a> ${counts(city, lead.problem, lead, lead.day0)}</h1>
    ${lanes(lead.spans, lead.day0, asOf, PROBLEMS[lead.problem]!.color)}</div>
    <div class="rest"><p>${latest(lead, asOf)} ${caution(lead.problem)}</p>
    <p><a href="${href}">Show it on the map</a></p>
    ${back.length ? placeList(`Also back on ${day(asOf)}`, city, back, lead.day0, asOf, true) : ""}
    ${held.length ? placeList("Quiet for a month now", city, held, lead.day0, asOf, true) : ""}</div>`;
}

export function placeStory(city: string, problem: string, place: Spot, day0: string, asOf: string): string {
  const { noun } = named(city, problem), { color } = PROBLEMS[problem]!;
  return `<div class="lead"><h1 id="headline"><span class="name">${safe(place.block)}</span> ${counts(city, problem, place, day0)}</h1>
    ${lanes(place.spans, day0, asOf, color)}</div>
    <div class="rest"><p>${statusText(place.spans, day0, asOf)} ${caution(problem)}</p>
    ${tally(place.spans).closed ? `<h2>What the city said when it closed them</h2>
    <table><tbody>${whatTheySaid(place.spans).map(([code, n]) => `<tr><th scope="row">${said(code)}</th> <td>${number(n)}</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="actions"><button type="button" class="share">Copy link</button> <a href="${linkTo({ city, problem })}">All ${noun} in ${CITIES[city]!}</a></p></div>`;
}

/** The phone's short version, on top of the map. */
export const placeCard = (place: Spot, day0: string, asOf: string) => {
  const { closed, back } = tally(place.spans);
  return `<b>${safe(place.block)}</b><span>Closed ${times(closed)}, came back ${times(back)}. ${statusText(place.spans, day0, asOf)}</span>`;
};

/** `frame` is the moment the map shows; `most` holds the places that came back most often. */
export function problemStory(entry: Entry, file: SeriesFile | undefined, frame: number, most: Place[], day0 = ""): string {
  const { city, problem } = entry;
  const now = !file || frame === file.frames.length - 1;
  const closed = file?.city.closed[frame] ?? 0, back = file?.city.back[frame] ?? 0;
  const share = file ? (closed ? back / closed : null) : entry.share;
  const rarely = entry.quick != null && entry.quick < RARELY_CLOSED;
  const last = file?.frames[frame];
  const facts = [
    last && closed ? `${number(back)} of the ${number(closed)} closed from ${day(last, 1 - WINDOW_DAYS)} to ${day(last)} came back, ${percent(back / closed)}.` : "",
    now && rarely ? "Most take longer than a month to close. Hollow dots are still open." : "",
    now && !rarely ? trendText(entry) : "",
    caution(problem), locatedText(entry),
  ];
  const y = entry.yesterday;
  return `<div class="lead"><h1 id="headline">${headline(city, { problem, share, quick: now ? entry.quick : null })}</h1>
    <p>${facts.filter(Boolean).join(" ")}</p></div>
    <div class="rest">
    ${now && y?.new && entry.asOf ? `<p>On ${day(entry.asOf)}: ${number(y.new)} new, and ${y.back ? number(y.back) : "none"} of them had been closed within the past month.</p>` : ""}
    ${most.length && entry.asOf ? placeList("Still active, most returns", city, most.map((p) => ({ ...p, problem })), day0, entry.asOf, false) : ""}</div>`;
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
