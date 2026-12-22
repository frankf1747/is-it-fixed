/** What a city's own records show about closing problems. Each sentence appears only when the numbers support it. */

import { named, PROBLEMS } from "./problems";
import type { Entry, SeriesFile } from "./types";
import { about, capital, percent, RARELY_CLOSED } from "./words";

export interface Finding {
  problem: string;
  text: string;
}

const MIN_CLOSED = 400;
const MIN_SHARE = 0.1; // rarer than this, "as often" doesn't mean much
const COMMON = 0.2;
const SAME = 0.2; // how far apart shares may be, relative to their average, and still count as the same

const took = (days: number) => (days < 0.5 ? "hours" : days < 1.5 ? "about a day" : `${Math.round(days)} days`);

function speed(noun: string, groups: NonNullable<SeriesFile["speed"]>): string | undefined {
  const shares = groups.map((g) => g.back);
  const [first, last] = [groups[0]!, groups[groups.length - 1]!];
  const mean = shares.reduce((a, b) => a + b) / shares.length;
  const quickly = first.days < 0.5 ? "within hours" : `in ${took(first.days)}`;
  if (Math.max(...shares) - Math.min(...shares) <= SAME * mean && took(first.days) !== took(last.days))
    return `Closing faster didn’t help. ${capital(noun)} closed ${quickly} came back as often as those that took ${took(last.days)}.`;
  if (last.back >= 1.5 * first.back && last.back - first.back >= 0.05)
    return `Faster closings came back less often. ${capital(noun)} closed ${quickly} came back ${percent(first.back)} of the time. Those that took ${took(last.days)} came back ${percent(last.back)} of the time.`;
  return undefined;
}

function nothingFound(noun: string, why: string, reasons: SeriesFile["reasons"]): string | undefined {
  const total = reasons.reduce((sum, r) => sum + r.closed, 0);
  const none = reasons.find((r) => r.code === "nothing"), done = reasons.find((r) => r.code === "done");
  if (!none || !done || total < MIN_CLOSED || none.closed < COMMON * total) return undefined;
  const [a, b] = [none.back / none.closed, done.back / done.closed];
  const compared = Math.abs(a - b) <= SAME * ((a + b) / 2)
    ? "They came back as often as the ones marked done."
    : `They came back ${percent(a)} of the time, against ${percent(b)} for the ones marked done.`;
  return `${percent(none.closed / total)} of ${noun.replace("problems", "cases")} were closed because ${why}. ${compared}`;
}

export function findings(entries: Entry[], files: SeriesFile[]): Finding[] {
  return entries.filter((e) => e.status === "ok").flatMap(({ id, city, problem, share, quick }) => {
    const file = files.find((f) => f.id === id);
    if (!file) return [];
    const { noun } = named(city, problem), { nothing } = PROBLEMS[problem]!;
    if (quick != null && quick < RARELY_CLOSED)
      return [{ problem, text: `About ${about(quick)} ${noun} gets closed within a month.` }];
    if ((share ?? 0) < MIN_SHARE) return [];
    return [file.speed && speed(noun, file.speed), nothingFound(noun, nothing, file.reasons)]
      .flatMap((text) => (text ? [{ problem, text }] : []));
  });
}
