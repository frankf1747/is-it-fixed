/** What the map shows for one problem. */

import type { Badge, Picture } from "./map";
import { QUIET } from "./places";
import { colorOf, DOT, named, STOPS } from "./problems";
import { describeArea, shade, topChanges } from "./scale";
import type { Area, SeriesFile } from "./types";
import { capital, percent, RARELY_CLOSED } from "./words";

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

/** The few keys the map can't explain by itself. The city's opening map gets the scale alone: its marks are explained by the lists that share them. */
export function legend(city: string, problem: string, file: SeriesFile, frame: number, extras: Extras, opening: boolean): string {
  const now = frame === file.frames.length - 1;
  const top = STOPS[STOPS.length - 1]![0], dark = colorOf(problem, DOT)!;
  const can = extrasFor(file), pale = rarely(file);
  const scale = pale ? "" : `<p class="scale">${opening ? `${capital(named(city, problem).noun)} that came back` : "Came back"} <span>0%</span><span class="ramp" style="background:linear-gradient(90deg, ${STOPS.map(([s]) => `${colorOf(problem, s)} ${(100 * s) / top}%`).join(", ")})"></span><span>${percent(top)}+</span></p>`;
  if (opening) return scale;
  const box = (key: keyof Extras, text: string) =>
    can[key] ? `<label><input type="checkbox" data-extra="${key}"${extras[key] ? " checked" : ""}>${text}</label>` : "";
  const dots = (always: boolean) => (always ? "" : ' class="up-close"');
  return `${scale}
    ${now ? `<p${dots(pale)}>Last four weeks</p>
    <p${dots(pale)}><span class="dot" style="background:${dark}"></span>Came back</p>
    <p${dots(pale)}><span class="dot hollow" style="border-color:${dark}"></span>Still open</p>
    <p class="up-close"><span class="dot" style="background:${QUIET}"></span>Quiet so far</p>
    <div class="extras">${box("changes", "Four-week change")}${box("forecast", `Forecast${extras.forecast ? `<span class="dashes from-afar"></span><span class="ring up-close"></span>` : ""}`)}</div>` : ""}`;
}
