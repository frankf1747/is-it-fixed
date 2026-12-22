import { tally } from "./history";
import { PROBLEMS } from "./problems";
import { slug } from "./route";
import type { PlacesFile, RepeatsFile, Span } from "./types";

export interface Dot {
  problem: string;
  lat: number;
  lng: number;
  times: number;
  open: number;
  flag: number;
  color: string;
}

export interface Place {
  lat: number;
  lng: number;
  times: number;
  open: number;
  flag: number;
  key: string;
  block: string;
  spans: Span[];
}

/** Closed, and nothing since. */
export const QUIET = "#8a8d88";

const at = (file: PlacesFile, i: number): Place => ({
  lat: file.lat[i]!, lng: file.lng[i]!, times: file.times[i]!, open: file.open[i]!, flag: file.flag[i]!,
  key: file.key[i]!, block: file.block[i]!, spans: file.spans[i]!,
});

export const placeDots = (problem: string, file: PlacesFile, color: string): Dot[] =>
  file.times.map((times, i) => ({
    problem, lat: file.lat[i]!, lng: file.lng[i]!, times, open: file.open[i]!, flag: file.flag[i]!, color: times || file.open[i] ? color : QUIET,
  }));

export const cityDots = (file: RepeatsFile): Dot[] =>
  Object.entries(file.problems).flatMap(([problem, { lat, lng, times }]) =>
    times.map((n, i) => ({ problem, lat: lat[i]!, lng: lng[i]!, times: n, open: 0, flag: 0, color: PROBLEMS[problem]!.color })));

export function placeAt(file: PlacesFile, dot: Pick<Dot, "lat" | "lng" | "times">): Place | undefined {
  const i = file.lat.findIndex((lat, k) => lat === dot.lat && file.lng[k] === dot.lng && file.times[k] === dot.times);
  return i < 0 ? undefined : at(file, i);
}

/** The place a link points at. */
export function placeCalled(file: PlacesFile, name: string): Place | undefined {
  const i = file.block.findIndex((block, k) => slug(block, file.key[k]!) === name);
  return i < 0 ? undefined : at(file, i);
}

/** The places that came back most often in the whole history we hold. */
export function stubborn(file: PlacesFile, n: number): Place[] {
  return file.spans
    .map((spans, i) => ({ i, back: tally(spans).back }))
    .filter(({ i, back }) => back > 1 && file.block[i] !== "Unnamed place")
    .sort((a, b) => b.back - a.back || a.i - b.i)
    .slice(0, n)
    .map(({ i }) => at(file, i));
}

export function nearest<T extends { lat: number; lng: number }>(
  places: T[], point: { x: number; y: number }, project: (at: [number, number]) => { x: number; y: number }, maxPx: number,
): T | null {
  let best: T | null = null;
  let reach = maxPx;
  for (const place of places) {
    const { x, y } = project([place.lng, place.lat]);
    const away = Math.hypot(x - point.x, y - point.y);
    if (away <= reach) [best, reach] = [place, away];
  }
  return best;
}
