/** The files the daily job writes (pipeline/fixed/summarize.py and steps.py). */

export interface Area {
  id: string;
  name: string;
  /** Problems closed here in each frame's four weeks, and how many of those came back within 30 days. */
  closed: number[];
  back: number[];
  /** Only when it moved more than luck could explain. */
  change: number | null;
  /** For each frame, 1 when more came back here than luck explains, counted by building. */
  unusual: number[];
  expected: boolean;
}

export interface SeriesFile {
  id: string;
  asOf: string;
  /** The last closing day of each frame. */
  frames: string[];
  city: { closed: number[]; back: number[] };
  trend: Trend;
  /** Share of reported problems the city closes within 30 days. */
  quick: number | null;
  /** What the city meant by "closed", most common first. */
  reasons: { code: string; closed: number; back: number }[];
  /** Four equal groups of closings, quickest first. */
  speed: { days: number; back: number; closed?: number }[] | null;
  /** Closings after 0, 1, 2, and 3 or more returns in a row. Files saved before December 2026 have none of these three. */
  streaks?: { closed: number; back: number }[];
  next?: Record<Step, { count: number; places: Listed[] }>;
  /** One address with a long history. */
  proof?: Listed | null;
  areas: Area[];
}

/** Came back again; closed, but expected back; and quiet for a month at last. */
export type Step = "stuck" | "check" | "held";

/** One place on a list. `n` is what the list is ordered by. */
export interface Listed {
  block: string;
  key: string;
  lat: number;
  lng: number;
  n: number;
  /** The weekday it mostly comes back on, 1 for Monday to 7 for Sunday. 0 for most places, none in older files. */
  weekly?: number;
  spans: Span[];
}

export type Trend = "up" | "down" | "flat";

/** [first day, closing day or null while open, reports, what "closed" meant], days counted from day0 */
export type Span = [number, number | null, number, number?];

export interface PlacesFile {
  id: string;
  day0: string;
  lat: number[];
  lng: number[];
  /** How often it came back in the last four weeks. */
  times: number[];
  open: number[];
  flag: number[];
  /** As in Listed. */
  weekly?: number[];
  /** Tells apart places on one block, in links. */
  key: string[];
  block: string[];
  spans: Span[][];
}

/** Only the places that came back, for every problem in one city. */
export interface RepeatsFile {
  id: string;
  asOf: string;
  problems: Record<string, Pick<PlacesFile, "lat" | "lng" | "times">>;
}

export interface Score {
  days: number;
  /** How many daily lists it adds up. */
  lists?: number;
  flagged: number;
  back: number;
  ruleBack: number;
  baseRate: number;
}

export type Forecast =
  | { mode: "none"; why: "rare" | "weak" }
  | { mode: "model" | "rule"; flagged: number; since: string | null; test: { base: number; ours: number }; score: Score | null };

/** One city and problem, as listed in index.json. */
export interface Entry {
  id: string;
  city: string;
  problem: string;
  label: string;
  noun: string;
  asOf: string | null;
  status: "ok" | "paused";
  reason: string | null;
  /** Share of the city's reports that give an address we can follow. */
  located?: number;
  share?: number | null;
  before?: number | null;
  closed?: [number, number];
  quick?: number | null;
  yesterday?: { new: number; back: number } | null;
  trend: Trend | null;
  forecast: Forecast | null;
}

export interface Index {
  builtAt: string;
  /** The city with the strongest number. It opens the site. */
  lead: string | null;
  /** The problem each city opens on, and one address that proves the point. */
  front: Record<string, { problem: string; place: Listed | null } | null>;
  alerts: string[];
  series: Entry[];
}
