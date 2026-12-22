/** Which arrows and labels the map shows, and what a neighborhood says about itself. */

import type { Area, SeriesFile } from "./types";
import { FEW, number, percent } from "./words";

const BIG_CHANGE = 0.08;

/** Leave out anything that would sit on top of an earlier, more important label. */
export function keepApart<T extends { x: number; y: number }>(items: T[], width = 54, height = 26): T[] {
  const kept: T[] = [];
  for (const item of items)
    if (kept.every((k) => Math.abs(k.x - item.x) >= width || Math.abs(k.y - item.y) >= height)) kept.push(item);
  return kept;
}

/** The neighborhoods that moved most since last month. */
export function topChanges(areas: Area[], n = 8): Area[] {
  return areas
    .filter((a) => a.change !== null && Math.abs(a.change) >= BIG_CHANGE)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))
    .slice(0, n);
}

const MIN_CLOSED = 10;
const LEAN = 20;

/** How dark a neighborhood is. Leans toward the city's share where few were closed, so a handful can't shout. */
export function shade(area: Area, frame: number, city: SeriesFile["city"]): number | null {
  const closed = area.closed[frame] ?? 0;
  if (closed < MIN_CLOSED) return null;
  const usual = (city.back[frame] ?? 0) / Math.max(1, city.closed[frame] ?? 0);
  return ((area.back[frame] ?? 0) + LEAN * usual) / (closed + LEAN);
}

export function describeArea(area: Area, frame: number): string {
  const closed = area.closed[frame] ?? 0, back = area.back[frame] ?? 0;
  if (!closed) return "No problems were closed here in these four weeks.";
  if (closed < MIN_CLOSED) return `Only ${closed} problem${closed === 1 ? " was" : "s were"} closed here in these four weeks.`;
  const counts = `${number(back)} of the ${number(closed)} problems closed here came back`;
  return closed < FEW ? `${counts}. Too few for a percentage.` : `${counts}, ${percent(back / closed)}.`;
}
