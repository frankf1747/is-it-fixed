/** What the numbers say, as short titles. Each claims only as much as its numbers support. */

import { PROBLEMS } from "./problems";
import type { SeriesFile } from "./types";
import { FEW, percent } from "./words";

type Reason = SeriesFile["reasons"][number];
type Speed = NonNullable<SeriesFile["speed"]>[number];
type Streak = NonNullable<SeriesFile["streaks"]>[number];

const share = (closed: number, of: Reason[]) => closed / Math.max(1, of.reduce((sum, r) => sum + r.closed, 0));
const closedAs = (code: string, reasons: Reason[]) => share(reasons.find((r) => r.code === code)?.closed ?? 0, reasons);

const OFTEN = 0.25; // below this, most finished work held

const howMuchDone = (reasons: Reason[]) => `${closedAs("done", reasons) < 0.5 ? "Only " : ""}${percent(closedAs("done", reasons))} were marked done`;
const mostlyUnsaid = (reasons: Reason[]) => closedAs("unsaid", reasons) > 0.5;

/** How often finished work came back. Null when that is too few cases, or too seldom, to be the point. */
function doneCameBack(reasons: Reason[]): number | null {
  const done = reasons.find((r) => r.code === "done");
  return done && done.closed >= FEW && done.back >= OFTEN * done.closed && !mostlyUnsaid(reasons) ? done.back / done.closed : null;
}

export function closedTitle(reasons: Reason[]): string {
  const back = doneCameBack(reasons);
  if (back !== null) return `Even “marked done” came back ${percent(back)} of the time`;
  return mostlyUnsaid(reasons) ? "What “closed” meant" : howMuchDone(reasons);
}

/** Under the title: how much was finished, unless the title says it, and why the rest was closed. */
export const closedLead = (problem: string, reasons: Reason[]): string =>
  [doneCameBack(reasons) === null ? "" : `${howMuchDone(reasons)}.`, closedSentence(problem, reasons)].filter(Boolean).join(" ");

const WORTH_SAYING = 0.1;
const TOO_SMALL = 0.02;

/** The closings where nobody found or reached a problem. Violations are left out: there, someone did. */
export function closedSentence(problem: string, reasons: Reason[]): string {
  const why: Record<string, string> = {
    access: problem === "heat" ? "no one could get in" : "no one could find it",
    nothing: PROBLEMS[problem]!.nothing,
    warm: "it was too warm for the heat law to apply",
    silence: "no one answered",
  };
  const order = Object.keys(why).filter((code) => closedAs(code, reasons) >= TOO_SMALL);
  if (problem !== "heat") order.sort((a, b) => closedAs(b, reasons) - closedAs(a, reasons));
  const together = order.reduce((sum, code) => sum + (reasons.find((r) => r.code === code)?.closed ?? 0), 0);
  if (share(together, reasons) < WORTH_SAYING) return "";
  const said = order.map((code) => why[code]!);
  const list = said.length === 1 ? said[0] : `${said.slice(0, -1).join(", ")}, or ${said[said.length - 1]}`;
  return `In another ${percent(share(together, reasons))}, ${list}.`;
}

const REAL = 0.25; // a quarter more or less often is a difference people would notice

/** Compares the slowest quarter with the quickest. */
export function speedTitle(groups: Speed[]): string {
  const [fast, slow] = [groups[0]!, groups[groups.length - 1]!];
  if (!fast.closed || !slow.closed) return "Does closing faster help?";
  const gap = slow.back - fast.back;
  const usual = (fast.back * fast.closed + slow.back * slow.closed) / (fast.closed + slow.closed);
  const luck = 2 * Math.sqrt(usual * (1 - usual) * (1 / fast.closed + 1 / slow.closed));
  if (Math.abs(gap) <= luck) return Math.abs(gap) > REAL * usual ? "Closing faster made no clear difference" : "Closing faster made no difference";
  const real = Math.max(fast.back, slow.back) >= (1 + REAL) * Math.min(fast.back, slow.back);
  if (gap > 0) return real ? "Faster closings came back less often" : "Closing faster barely helped";
  return real ? "Faster closings came back more often" : "Closing faster didn’t help";
}

/** Groups are closings after 0, 1, 2, and 3 or more returns in a row. Empty when too few came back to compare. */
export function streakTitle(groups: Streak[]): string {
  const known = groups.filter((g) => g.closed >= FEW).map((g) => g.back / g.closed);
  if (known.length < 2 || groups[1]!.closed < FEW) return "";
  if (known.some((s, i) => i > 0 && s <= known[i - 1]!)) return "What happened after it came back";
  return known.length > 2 ? "After each return, another was more likely" : "After one return, another was more likely";
}
