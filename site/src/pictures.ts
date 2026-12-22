/** What the map shows for one problem, or for what stands out in a city. */

import type { Badge, Picture } from "./map";
import { QUIET } from "./places";
import { colorOf, DOT, PROBLEMS, STOPS } from "./problems";
import { describeArea, shade, topChanges } from "./scale";
import { standouts } from "./standout";
import type { Area, SeriesFile } from "./types";
import { percent, RARELY_CLOSED, standoutSentence } from "./words";

const make = (className: string, html: string, label: string) => {
  const el = document.createElement("div");
  el.className = className;
  el.innerHTML = html;
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
  return el;
};

function change(area: Area): Badge {
  const points = Math.round(Math.abs(area.change!) * 100);
  const up = area.change! > 0;
  return {
    area: area.id, width: 44,
    element: () => make("change", `${up ? "+" : "−"}${points}`, `${area.name}: ${up ? "up" : "down"} ${points} points in four weeks`),
  };
}

/** Extras a visitor can switch on. */
export interface Extras {
  changes: boolean;
  forecast: boolean;
}

const rarely = (file: SeriesFile) => file.quick != null && file.quick < RARELY_CLOSED;

/** Which extras would show anything at all. */
export const extrasFor = (file: SeriesFile): Extras => ({
  changes: topChanges(file.areas).length > 0,
  forecast: file.areas.some((a) => a.expected),
});

export function problemPicture(city: string, problem: string, file: SeriesFile, i: number, extras: Extras): Picture {
  const last = i === file.frames.length - 1;
  const areas = new Map(file.areas.map((a) => [a.id, a]));
  return {
    city, frame: file.frames[i]!,
    // Where few problems ever get closed, a pale map would look like good news.
    colors: new Map(file.areas.map((a) => [a.id, rarely(file) ? null : colorOf(problem, shade(a, i, file.city))])),
    strength: 0.78,
    badges: last && extras.changes ? topChanges(file.areas).map(change) : [],
    dashed: last && extras.forecast ? file.areas.filter((a) => a.expected).map((a) => a.id) : [],
    rings: last && extras.forecast,
    describe: (id) => describeArea(areas.get(id)!, i),
  };
}

/** `files` holds the city's series that have data. */
export function standoutPicture(city: string, files: SeriesFile[], i: number): Picture {
  const found = standouts(files, i);
  const strongest = [...found].sort((a, b) => b[1].strength - a[1].strength);
  return {
    city, frame: files[0]!.frames[i]!,
    colors: new Map(strongest.map(([id, s]) => [id, PROBLEMS[s.problem]!.color])),
    strength: 0.5, // light enough for the dots to show inside
    badges: [], // the names above the map are its key
    dashed: [],
    rings: false,
    describe: (id) => {
      const s = found.get(id);
      return s ? standoutSentence(city, s.problem, s) : "Nothing comes back unusually often here.";
    },
  };
}

/** The few keys the map can't explain by itself. */
export function legend(problem: string | undefined, file: SeriesFile, frame: number, extras: Extras): string {
  const now = frame === file.frames.length - 1;
  if (!problem)
    return `<p><span class="patch"></span>Comes back here more than chance</p>${now ? `<p><span class="dot"></span>Came back in the last four weeks</p>` : ""}`;
  const top = STOPS[STOPS.length - 1]![0], dark = colorOf(problem, DOT)!;
  const can = extrasFor(file), pale = rarely(file);
  const box = (key: keyof Extras, text: string) =>
    can[key] ? `<label><input type="checkbox" data-extra="${key}"${extras[key] ? " checked" : ""}>${text}</label>` : "";
  const dots = (always: boolean) => (always ? "" : ' class="up-close"');
  return `${pale ? "" : `<p class="scale">Came back <span>0%</span><span class="ramp" style="background:linear-gradient(90deg, ${STOPS.map(([s]) => `${colorOf(problem, s)} ${(100 * s) / top}%`).join(", ")})"></span><span>${percent(top)}+</span></p>`}
    ${now ? `<p${dots(pale)}>Last four weeks</p>
    <p${dots(pale)}><span class="dot" style="background:${dark}"></span>Came back</p>
    <p${dots(pale)}><span class="dot hollow" style="border-color:${dark}"></span>Still open</p>
    <p class="up-close"><span class="dot" style="background:${QUIET}"></span>Quiet so far</p>
    <div class="extras">${box("changes", "Four-week change")}${box("forecast", `Forecast${extras.forecast ? `<span class="dashes from-afar"></span><span class="ring up-close"></span>` : ""}`)}</div>` : ""}`;
}
