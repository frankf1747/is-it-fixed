/** The files the daily job writes (pipeline/fixed/summarize.py and news.py). */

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
  speed: { days: number; back: number }[] | null;
  areas: Area[];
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

/** One place that made the news: it came back yesterday, or has now held for a month. */
export interface NewsItem {
  problem: string;
  kind: "back" | "held";
  times: number;
  gap: number;
  lat: number;
  lng: number;
  block: string;
  key: string;
  day0: string;
  spans: Span[];
}

export interface Index {
  builtAt: string;
  /** The city that opens the site today. */
  lead: string | null;
  news: Record<string, NewsItem[]>;
  alerts: string[];
  series: Entry[];
}
