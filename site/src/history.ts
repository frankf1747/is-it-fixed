/** One place's past, as a strip of bars and in words. */

import type { Span } from "./types";
import { day } from "./words";

const DAY = 86_400_000;
const COMEBACK_DAYS = 30;
/** Same order as OUTCOMES in pipeline/fixed/outcomes.py. */
const CODES = ["done", "nothing", "access", "violation", "moved", "silence", "unsaid", "warm"];
const SAID: Record<string, string> = {
  done: "Marked done", nothing: "Nothing found", access: "Couldn’t get in or find it", violation: "Violation issued",
  moved: "Passed to someone else", silence: "Closed after no response", unsaid: "No clear reason given",
  warm: "Too warm for the heat law",
};

export const said = (code: string) => SAID[code] ?? SAID.unsaid!;
const isoAt = (day0: string, n: number) => new Date(Date.parse(`${day0}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** Where every history on the page starts. HISTORY_DAYS in pipeline/fixed/summarize.py. */
export const firstDay = (asOf: string) => isoAt(asOf, -180);
const daysBetween = (day0: string, asOf: string) => (Date.parse(asOf) - Date.parse(day0)) / DAY;

const backAt = (spans: Span[], i: number) => {
  const before = spans[i - 1]?.[1];
  return before != null && spans[i]![0] - before <= COMEBACK_DAYS;
};

export const tally = (spans: Span[]) => ({
  closed: spans.filter(([, end]) => end !== null).length,
  back: spans.filter((_, i) => backAt(spans, i)).length,
});

export function statusText(spans: Span[], day0: string, asOf: string): string {
  const [start, end] = spans[spans.length - 1]!;
  if (end === null) return `Open since ${day(isoAt(day0, start))}.`;
  return daysBetween(day0, asOf) - end <= COMEBACK_DAYS
    ? `Closed ${day(isoAt(day0, end))}. Too soon to say if it holds.`
    : `Nothing reported since it was closed on ${day(isoAt(day0, end))}.`;
}

/** What the city said when it closed each one, most common first. */
export function whatTheySaid(spans: Span[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const [, end, , outcome] of spans)
    if (end !== null) {
      const code = CODES[outcome ?? -1] ?? "unsaid";
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

const across = (day0: string, asOf: string) => {
  const days = daysBetween(day0, asOf) + 1;
  const at = (n: number) => +((100 * n) / days).toFixed(2);
  const bar = (from: number, to: number) => (to > from ? `<i style="left:${at(from)}%;width:${at(to - from)}%"></i>` : "");
  return { days, at, bar };
};
const HOURS = 0.6; // something closed the day it was reported still shows

/** The months under a history. Every strip on the page covers the same days, so one row can serve several. */
export function months(day0: string, asOf: string): string {
  const { days, at } = across(day0, asOf);
  return `<div class="months" aria-hidden="true">${Array.from({ length: days }, (_, n) => isoAt(day0, n)).flatMap((iso, n) =>
    iso.endsWith("-01") && at(n) < 94 ? [`<span style="left:${at(n)}%">${day(iso).slice(0, 3)}</span>`] : []).join("")}</div>`;
}

const open = (spans: Span[], day0: string, asOf: string) => {
  const { days, bar } = across(day0, asOf);
  return spans.map(([start, end]) => bar(start, end === null ? days : end + HOURS)).join("");
};

/** A bar for each time the problem was open. */
export const strip = (spans: Span[], day0: string, asOf: string, color: string) =>
  `<div class="strip" style="--c:${color}" aria-hidden="true">${open(spans, day0, asOf)}</div>`;

/** One place's history: a row for open and a row for closed. */
export function lanes(spans: Span[], day0: string, asOf: string, color: string): string {
  const { days, bar } = across(day0, asOf);
  const closed = spans.map(([, end], i) => (end === null ? "" : bar(end + HOURS, spans[i + 1]?.[0] ?? days))).join("");
  return `<div class="lanes" style="--c:${color}" aria-hidden="true"><span>Open</span><div class="strip">${open(spans, day0, asOf)}</div>
    <span>Closed</span><div class="strip">${closed}</div>${months(day0, asOf)}</div>`;
}
