import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import { loadIndex, loadPlaces, loadRepeats, loadSeries } from "./data";
import type { MapView, Mark } from "./map";
import { elsewhere, forecastPanel, mark, neighborhoods, noticeText, reasonsPanel, speedPanel, staleText, standoutList, streaksPanel } from "./page";
import { legend, problemPicture, type Extras } from "./pictures";
import { cityDots, placeAt, placeCalled, placeDots, type Dot, type Place } from "./places";
import { CITIES, CITY_PROBLEMS, colorOf, DOT, named } from "./problems";
import { linkTo, parse, slug, type Route } from "./route";
import { setUpSearch } from "./finder";
import { firstDay } from "./history";
import { standouts } from "./standout";
import { areaStory, cityStory, placeCard, placeStory, problemStory, results, totals } from "./story";
import { stepLists, stepsPanel } from "./steps";
import { createTimeline } from "./timeline";
import type { Entry, Listed, PlacesFile, SeriesFile } from "./types";
import { RARELY_CLOSED } from "./words";

const $ = (id: string) => document.getElementById(id)!;
const SLOW_MAP_MS = 10_000;

let view: MapView | undefined;
let draw = () => {}; // repeats the last drawing once the map is ready
let move = () => {}; // and the last camera move
let turn = 0;
let shown: Route = {};
const extras: Extras = { changes: false, forecast: false };

const put = (id: string, html: string) => void ($(id).innerHTML = html);

function picker(city: string, problem: string | undefined) {
  const focused = document.activeElement?.closest("nav")?.id; // rebuilt below; keep a keyboard user's place
  put("cities", Object.entries(CITIES).map(([id, name]) =>
    `<a href="${linkTo({ city: id, problem: problem && CITY_PROBLEMS[id]!.includes(problem) ? problem : undefined })}"${id === city ? ' aria-current="true"' : ""}>${name}</a>`).join(""));
  put("problems", `<a href="${linkTo({ city })}"${problem ? "" : ' aria-current="true"'}>Overview</a>` +
    CITY_PROBLEMS[city]!.map((id) =>
      `<a href="${linkTo({ city, problem: id })}"${id === problem ? ' aria-current="true"' : ""}>${mark(id)}${named(city, id).label}</a>`).join(""));
  for (const id of ["cities", "problems"]) $(id).querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  if (focused) $(focused).querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
}

function tell(html: string, title?: string) {
  put("story", html);
  document.title = `${title ?? $("headline").textContent!.trim()} | Is it actually fixed?`;
}

async function open() {
  const mine = ++turn;
  const index = await loadIndex();
  const route = parse(location.hash);
  const city = route.city ?? (index.lead && index.lead in CITIES ? index.lead : "nyc");
  const { problem } = route;
  const here = CITY_PROBLEMS[city]!.flatMap((id) => index.series.filter((e) => e.id === `${city}-${id}`));
  const entries = problem ? here.filter((e) => e.problem === problem) : here;
  const only = problem ? entries[0] : undefined;
  const withData = entries.filter((e) => e.asOf);
  const front = index.front[city];
  const main = only ?? here.find((e) => e.problem === front?.problem); // what the map is shaded by
  const asOf = entries.find((e) => e.status === "ok")?.asOf ?? withData[0]?.asOf ?? index.builtAt.slice(0, 10);
  const record = results(index.series);
  const opening = () => tell(cityStory(city, main, front?.place, firstDay(asOf), asOf, totals(index.series), record), CITIES[city]);

  picker(city, problem);
  search.city(city, here.filter((e) => e.asOf).map((e) => e.id));
  const notices = [staleText(index.builtAt, Date.now()), ...entries.filter((e) => e.status === "paused").map((e) => (only ? "" : `${e.label}. `) + noticeText(e))];
  $("notice").textContent = notices.filter(Boolean).join(" ");
  // The first sentence needs nothing but the index, so it is there long before the map.
  if (!route.place && !route.area) only ? tell(problemStory(only, undefined, 0)) : opening();

  const [files, places] = await Promise.all([
    Promise.all(withData.map((e) => loadSeries(e.id))), only?.asOf ? loadPlaces(only.id).catch(() => undefined) : undefined]); // without its places, a problem still has its numbers
  if (mine !== turn) return;
  const place = places && route.place ? placeCalled(places, route.place) : undefined;
  if (route.place && !place) $("notice").textContent += " That place isn’t on today’s map: nothing was closed or reported again there in the last four weeks.";
  const area = route.area ? areaStory(city, route.area, files) : "";
  if (area) tell(area);
  else if (place) tell(placeStory(city, problem!, place, places!.day0, asOf));
  else if (!only) opening();

  put("card", place ? placeCard(place, places!.day0, asOf) : "");
  const file = files.find((f) => f.id === main?.id);
  put("meaning", file ? reasonsPanel(main!.problem, file) : "");
  put("streaks", file ? streaksPanel(main!.problem, file) : "");
  put("speed", file ? speedPanel(main!.problem, file) : "");
  const lists = stepLists(entries, files);
  put("next", stepsPanel(city, lists, firstDay(asOf), asOf, record ? [] : entries));
  put("elsewhere", only ? elsewhere(index.series.filter((e) => e.problem === problem), city) : "");
  put("forecast", only ? forecastPanel(only) : "");
  $("legend").hidden = $("timeline").hidden = !file;
  camera(city, route, place, !!area);
  if (!file) {
    if (only) tell(problemStory(only, undefined, 0));
    put("areas", "");
    draw = () => {
      view?.dots([], false);
      view?.pin(null);
      view?.marks([]);
      view?.show({ city, frame: "", colors: new Map(), strength: 0, badges: [], dashed: [], rings: false, describe: () => "No data right now." });
    };
    return draw();
  }
  list(problem, files);
  const marks = lists.flatMap(({ step, places: listed }) => listed.map(({ lat, lng, block, key, problem: p }): Mark =>
    ({ lat, lng, step, href: linkTo({ city, problem: p, place: slug(block, key) }), label: block })));
  await animate({ mine, city, problem, shaded: main!.problem, file, entry: only, places, place, marks, proof: area || only ? undefined : front?.place });
}

/** Down to the place or neighborhood in the link, or back out to the whole city. */
function camera(city: string, route: Route, place: Place | undefined, area: boolean) {
  const wasClose = shown.city === city && (shown.place || shown.area);
  shown = { ...route, city };
  move = () => {
    if (place) view?.goToPlace(city, place);
    else if (area) view?.goTo(city, route.area!);
    else if (wasClose) view?.goToCity(city);
  };
  move();
}

function list(problem: string | undefined, files: SeriesFile[], all = false) {
  const file = files[0];
  if (!file) return put("areas", "");
  put("areas", problem
    ? neighborhoods(problem, file, all)
    : standoutList(shown.city!, standouts(files, file.frames.length - 1), new Map(file.areas.map((a) => [a.id, a.name])), all));
  $("areas").querySelector(".more")?.addEventListener("click", () => {
    const listed = $("areas").querySelectorAll(".place").length;
    list(problem, files, true);
    $("areas").querySelectorAll<HTMLElement>(".place")[listed]?.focus();
  });
}

/** What the pin points at: the address beside the map, or the place in the link. */
function pinFor({ city, shaded, place, proof }: Scene): [Place | Listed, HTMLElement] | undefined {
  if (place) return [place, Object.assign(document.createElement("div"), { className: "here" })];
  if (!proof) return undefined;
  const a = Object.assign(document.createElement("a"), {
    className: "pin", href: linkTo({ city, problem: shaded, place: slug(proof.block, proof.key) }), textContent: proof.block });
  a.dataset.anchor = "bottom";
  return [proof, a];
}

interface Scene {
  mine: number;
  city: string;
  /** Missing on a city's opening page, whose map is shaded by its main problem. */
  problem: string | undefined;
  shaded: string;
  file: SeriesFile;
  entry: Entry | undefined;
  places: PlacesFile | undefined;
  place: Place | undefined;
  marks: Mark[];
  proof: Listed | null | undefined;
}

const PLAIN: Extras = { changes: false, forecast: false };

async function animate(scene: Scene) {
  const { mine, city, problem, shaded, file, entry, places, place, marks } = scene;
  const newest = file.frames.length - 1;
  const fromAfar = file.quick != null && file.quick < RARELY_CLOSED;
  let dots: Dot[] = [];
  let frame = newest;
  const showDots = () => {
    view?.dots(frame === newest ? dots : [], fromAfar);
    const pin = frame === newest ? pinFor(scene) : undefined;
    view?.pin(pin?.[0] ?? null, pin?.[1]);
    view?.marks(frame === newest ? marks : []);
  };
  const showFrame = () => {
    view?.show(problemPicture(city, shaded, file, frame, problem ? extras : PLAIN));
    put("legend", legend(city, shaded, file, frame, extras, !problem));
    if (entry && !place) tell(problemStory(entry, file, frame));
  };
  draw = () => {
    showFrame();
    showDots();
  };
  $("legend").onchange = (e) => {
    const box = e.target as HTMLInputElement;
    extras[box.dataset.extra as keyof Extras] = box.checked;
    view?.show(problemPicture(city, shaded, file, frame, extras));
    put("legend", legend(city, shaded, file, frame, extras, false));
    $("legend").querySelector<HTMLElement>(`[data-extra="${box.dataset.extra}"]`)?.focus();
  };
  createTimeline($("timeline"), file.frames, (i) => {
    if (mine !== turn) return; // an older animation still ticking
    const wasNewest = frame === newest;
    frame = i;
    showFrame();
    if (wasNewest !== (i === newest)) showDots();
  });
  const loaded = places ? placeDots(problem!, places, colorOf(problem!, DOT)!) : cityDots(await loadRepeats(city));
  if (mine !== turn) return;
  dots = loaded;
  showDots();
}

function start() {
  open().catch((error) => {
    console.warn(error);
    $("notice").textContent = "Today’s numbers didn’t load. Please try again in a minute.";
  });
}

async function share(button: HTMLElement) {
  const { href } = location;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) return void navigator.share({ title: document.title, url: href }).catch(() => {});
  await navigator.clipboard.writeText(href);
  button.textContent = "Link copied";
}

const search = setUpSearch($("find") as HTMLInputElement, $("found"));
addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const area = target.closest<HTMLElement>("[data-area]")?.dataset.area;
  if (area && view) {
    $("map").scrollIntoView({ block: "nearest" });
    view.goTo(shown.city!, area);
  }
  const button = target.closest<HTMLElement>(".share");
  if (button) void share(button);
});
addEventListener("hashchange", start);
start();

/* The portfolio's phone page keeps its projects in a different place. Same rule as its own layout. */
const phone = matchMedia("(max-width: 720px), (hover: none) and (max-height: 500px)");
const pointBack = () => document.querySelectorAll<HTMLAnchorElement>("[data-projects]")
  .forEach((a) => { a.href = `https://frankfu.me/#${phone.matches ? "m-work" : "work"}`; });
phone.addEventListener("change", pointBack);
pointBack();

/* Back means back: to the page of the site they came from, where they left it, however much they opened here.
   Someone who arrived straight on this page follows the link itself, to the projects. */
$("back").addEventListener("click", (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || !window.navigation?.currentEntry) return;
  const before = navigation.entries().slice(0, navigation.currentEntry!.index)
    .filter((entry) => new URL(entry.url!).pathname !== location.pathname).at(-1);
  if (!before) return;
  e.preventDefault();
  navigation.traverseTo(before.key);
});

/* Reading down hides the row that leads away; scrolling up brings it back. */
const NUDGE = 6; // smaller moves are a resting thumb
let seen = 0;
addEventListener("scroll", () => {
  const page = document.documentElement, row = document.querySelector<HTMLElement>(".wayback")!.offsetHeight;
  page.classList.toggle("past", document.querySelector(".brand")!.getBoundingClientRect().bottom < row);
  const y = Math.min(Math.max(scrollY, 0), page.scrollHeight - innerHeight); // a phone can bounce past either end
  if (y > row && Math.abs(y - seen) < NUDGE) return;
  page.classList.toggle("down", y > row && y > seen);
  seen = y;
}, { passive: true });

const slow = setTimeout(() => $("map").classList.add("slow"), SLOW_MAP_MS);
import("./map").then(({ createMap }) => createMap($("map"))).then((ready) => {
  view = ready;
  window.isItFixed = ready; // for the browser tests and for curious people with a console
  ready.onPlace(async (dot) => {
    const { city } = shown, mine = turn;
    const place = placeAt(await loadPlaces(`${city}-${dot.problem}`), dot);
    if (place && mine === turn) location.hash = linkTo({ city, problem: dot.problem, place: slug(place.block, place.key) });
  });
  ready.onArea((area) => {
    if (shown.problem) ready.goTo(shown.city!, area);
    else location.hash = linkTo({ city: shown.city, area });
  });
  draw();
  move();
}, () => {
  put("map", `<p class="no-map">The map can’t load here. The numbers below are the same.</p>`);
  document.querySelector(".mapside")!.classList.add("without-map");
}).finally(() => {
  clearTimeout(slow);
  $("map").classList.remove("slow");
});

declare global {
  interface Window { isItFixed?: MapView }
}
