import { CITIES, named } from "./problems";
import type { Standout } from "./standout";

export const percent = (share: number) => `${Math.round(share * 100)}%`;
export const number = (n: number) => n.toLocaleString("en-US");
export const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${number(n)} times`);
/** "December 20" */
export const day = (iso: string, plus = 0) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + plus * 86_400_000).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
export const month = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
export const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Below this many closings, a percentage says more than it knows. */
export const FEW = 20;
/** Below this share closed within a month, "few came back" means little. */
export const RARELY_CLOSED = 0.5;

/** The nearest easy fraction: "6 in 10", "1 in 8". */
export function about(share: number): string {
  if (share <= 0) return "none";
  if (share >= 0.96) return "almost all";
  if (Math.abs(share - 0.5) < 0.02) return "half";
  const tenths = Array.from({ length: 8 }, (_, i) => [(i + 2) / 10, `${i + 2} in 10`] as const);
  const ones = Array.from({ length: 98 }, (_, i) => [1 / (i + 3), `1 in ${i + 3}`] as const);
  return [...ones, ...tenths].reduce((best, next) => (Math.abs(next[0] - share) < Math.abs(best[0] - share) ? next : best))[1];
}

export function headline(city: string, of: { problem: string; share?: number | null; quick?: number | null }): string {
  const name = CITIES[city]!, { noun } = named(city, of.problem);
  if (of.quick != null && of.quick < RARELY_CLOSED) return `${name} closes only about ${about(of.quick)} ${noun} within a month.`;
  if (of.share == null) return `Do ${noun} in ${name} stay fixed?`;
  return of.share ? `${capital(`${/half|all/.test(about(of.share)) ? "" : "about "}${about(of.share)}`)} ${noun} in ${name} came back within a month of being closed.`
    : `No ${noun} in ${name} came back within a month of being closed.`;
}

export function standoutSentence(city: string, problem: string, s: Pick<Standout, "share" | "usual" | "closed" | "back">): string {
  return `${named(city, problem).label}: ${number(s.back)} of the ${number(s.closed)} problems closed here came back, ${percent(s.share)}. Across the city it’s ${percent(s.usual)}.`;
}
