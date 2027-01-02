/** What someone could do next: three short lists, new each morning. Their marks are the same on the map. */

import { months, strip } from "./history";
import { named, PROBLEMS } from "./problems";
import { linkTo, slug } from "./route";
import type { Entry, Listed, SeriesFile, Step } from "./types";
import { day, number, percent, safe } from "./words";

export interface StepList {
  step: Step;
  count: number;
  places: (Listed & { problem: string })[];
}

const SHOWN = 4;
const TITLE: Record<Step, string> = { stuck: "Try something different", check: "Check first", held: "Holding so far" };
const COLUMN: Record<Step, string> = { stuck: "In a row", check: "In a row", held: "Came back" };

/** The city's lists, from the lists of its problems. A paused problem's lists are old news, so they stay out. */
export function stepLists(entries: Entry[], files: SeriesFile[]): StepList[] {
  const live = entries.flatMap((e) => {
    const next = e.status === "ok" ? files.find((f) => f.id === e.id)?.next : undefined;
    return next ? [{ problem: e.problem, next }] : [];
  });
  return (["stuck", "check", "held"] as const).map((step) => ({
    step,
    count: live.reduce((sum, { next }) => sum + next[step].count, 0),
    places: live.flatMap(({ problem, next }) => next[step].places.map((p) => ({ ...p, problem }))).sort((a, b) => b.n - a.n).slice(0, SHOWN),
  })).filter((list) => list.places.length);
}

const many = (n: number) => (n === 1 ? "One place" : `${number(n)} places`);

/** How often the forecast's picks for one problem came back. A test on past weeks is never called a score. */
function record(entry: Entry | undefined): string {
  const f = entry?.forecast;
  if (!f || f.mode === "none") return "";
  const { noun } = named(entry.city, entry.problem), s = f.score?.flagged ? f.score : undefined;
  const picks = `picks for ${noun}`;
  return s
    ? ` So far, ${percent(s.back / s.flagged)} of our ${picks} came back within ${s.days} days, against ${percent(s.baseRate)} of all closed.`
    : ` In tests on past weeks, ${percent(f.test.ours)} of our ${picks} did, against ${percent(f.test.base)} of all closed.`;
}

const ROUTINE = " Weekly means mostly on the same weekday, so it may be a routine, not a failed fix.";

/** A place that has gone quiet needs no such label. */
const routine = (step: Step, place: Listed) => !!place.weekly && step !== "held";

function why({ step, count, places }: StepList, asOf: string, quoted: Entry | undefined): string {
  return told(step, count, asOf, quoted) + (places.some((p) => routine(step, p)) ? ROUTINE : "");
}

function told(step: Step, count: number, asOf: string, quoted: Entry | undefined): string {
  if (step === "stuck") return `${many(count)} came back on ${day(asOf)} for at least the third time in a row.`;
  if (step === "check") return `Closed on ${day(asOf)}, and more likely than most to come back.${record(quoted)}`;
  return `${many(count)} reached 30 quiet days on ${day(asOf)}, after coming back at least three times.`;
}

/** `entries` are the ones whose forecast may be quoted, which is for the problem most of its listed picks have. A problem's own page has a panel for that. */
export function stepsPanel(city: string, lists: StepList[], day0: string, asOf: string, entries: Entry[]): string {
  if (!lists.length) return "";
  const picks = lists.find((l) => l.step === "check")?.places.map((p) => p.problem) ?? [];
  const most = [...picks].sort((a, b) => picks.filter((p) => p === b).length - picks.filter((p) => p === a).length)[0];
  const quoted = entries.length > 1 ? entries.find((e) => e.problem === most) : undefined;
  const mixed = new Set(lists.flatMap((l) => l.places.map((p) => p.problem))).size > 1;
  return `<h2>What to do next</h2><div class="steps">${lists.map((list) => `<section class="places${mixed ? " mixed" : ""}">
    <h3><i class="spot ${list.step}"></i>${TITLE[list.step]}</h3><p>${why(list, asOf, quoted)}</p>
    <div class="heads"><span>${COLUMN[list.step]}</span></div>
    <div><ul>${list.places.map((p) => `<li><a href="${linkTo({ city, problem: p.problem, place: slug(p.block, p.key) })}"><b>${safe(p.block)}${routine(list.step, p) ? ` <em>Weekly</em>` : ""}</b>
      <span>${number(p.n)}<span class="unseen"> ${list.step === "held" ? "returns before that" : "returns in a row"}</span></span>
      ${mixed ? `<small>${named(city, p.problem).label}</small>` : ""}${strip(p.spans, day0, asOf, PROBLEMS[p.problem]!.color)}</a></li>`).join("")}</ul>
    ${months(day0, asOf)}</div></section>`).join("")}</div>`;
}
