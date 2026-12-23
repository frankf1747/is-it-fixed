/** How each problem looks and what it is called. */

import { oklch } from "./color";

export interface Problem {
  label: string;
  noun: string;
  /** "Rat complaints", for what people reported at one place. */
  complaints: string;
  /** What "nothing found" means for this problem. */
  nothing: string;
  /** Used when several problems share the map. Chosen to stay apart for color-blind visitors. */
  color: string;
  hue: number;
  chroma: number;
}

const p = (label: string, noun: string, nothing: string, color: string, hue: number, chroma: number): Problem =>
  ({ label, noun, complaints: `${noun.charAt(0).toUpperCase()}${noun.slice(1).replace("problems", "complaints")}`, nothing, color, hue, chroma });

export const PROBLEMS: Record<string, Problem> = {
  heat: p("No heat", "no‑heat problems", "inspectors found no violation", "#1532b4", 268, 0.2),
  rats: p("Rats", "rat problems", "inspectors found no violation", "#532706", 52, 0.09),
  dumping: p("Dumping", "dumping problems", "crews found nothing there", "#187041", 153, 0.13),
  graffiti: p("Graffiti", "graffiti problems", "crews found nothing there", "#c13c8c", 348, 0.2),
  lights: p("Streetlights", "streetlight problems", "crews found nothing wrong", "#fecd2a", 88, 0.17),
  potholes: p("Potholes", "pothole problems", "crews found nothing there", "#eb7839", 40, 0.19),
  streets: p("Dirty streets", "dirty‑street problems", "no work was needed", "#2fb5ab", 190, 0.11),
};

/** What a problem is called in one city. Los Angeles counts all pavement damage together. */
export function named(city: string, problem: string): Pick<Problem, "label" | "noun" | "complaints"> {
  return city === "la" && problem === "potholes" ? { label: "Pavement", noun: "pavement problems", complaints: "Pavement complaints" } : PROBLEMS[problem]!;
}

export const CITIES: Record<string, string> = { nyc: "New York", la: "Los Angeles", chi: "Chicago", sf: "San Francisco" };

export const CITY_PROBLEMS: Record<string, string[]> = {
  nyc: ["heat", "dumping", "rats", "lights", "graffiti", "potholes"],
  la: ["dumping", "potholes", "lights"],
  chi: ["graffiti", "rats", "dumping", "lights", "potholes"],
  sf: ["streets", "graffiti", "lights"],
};

/** How dark a single place's dot is. */
export const DOT = 0.6;
/** Share that came back, and how dark it looks. The same for every problem. */
export const STOPS = [[0, 0.955], [0.05, 0.9], [0.15, 0.81], [0.3, 0.71], [0.5, 0.59], [0.7, 0.42], [0.9, 0.25]] as const;

export function colorOf(problem: string, share: number | null): string | null {
  if (share === null) return null;
  const { hue, chroma } = PROBLEMS[problem]!;
  const next = STOPS.findIndex(([at]) => at > share);
  const last = STOPS[STOPS.length - 1]!;
  let light: number = last[1];
  if (next > 0) {
    const [low, from] = STOPS[next - 1]!;
    const [high, to] = STOPS[next]!;
    light = from + ((to - from) * (share - low)) / (high - low);
  }
  return oklch(light, chroma * Math.min(1, 0.25 + share / 0.2), hue);
}
