/** The search box: neighborhoods and blocks of the city on screen. */

import { loadPlaces, loadSeries } from "./data";
import { tally } from "./history";
import { mark } from "./page";
import { CITIES } from "./problems";
import { linkTo, slug } from "./route";
import { matches, type Findable } from "./search";
import { safe, times } from "./words";

export function setUpSearch(input: HTMLInputElement, list: HTMLElement) {
  let city = "", ids: string[] = [], filled = "", ready = false;
  let all: Findable[] = [], found: Findable[] = [];
  let active = -1;

  /** The place lists are big, so they are fetched only when someone starts to search. */
  async function fill() {
    if (filled === city) return;
    const wanted = (filled = city);
    all = [];
    ready = false;
    const add = (more: Findable[]) => {
      if (wanted !== city) return;
      all = all.concat(more);
      update();
    };
    const areas = ids[0] ? (await loadSeries(ids[0])).areas : [];
    add(areas.map(({ id, name }) => ({ label: name, href: linkTo({ city: wanted, area: id }), times: null })));
    await Promise.all(ids.map(async (id) => {
      const file = await loadPlaces(id).catch(() => undefined), problem = id.split("-")[1]!;
      if (!file) return; // the other problems can still be searched
      add(file.block.map((block, i) => ({
        label: block, problem, times: tally(file.spans[i]!).back, href: linkTo({ city: wanted, problem, place: slug(block, file.key[i]!) }) })));
    }));
    ready = wanted === city;
    update();
  }

  function update() {
    const typed = input.value.trim();
    found = matches(typed, all);
    active = -1;
    list.innerHTML = found.map((item, i) =>
      `<li role="option" id="found-${i}" data-href="${item.href}" aria-selected="false">${item.problem ? mark(item.problem) : ""}<span><b>${safe(item.label)}</b>
        <span>${item.times === null ? "Neighborhood" : item.times ? `Came back ${times(item.times)}` : "Hasn’t come back"}</span></span></li>`).join("") ||
      (typed ? `<li class="none">${ready ? `No match in ${CITIES[city]!}. We list places where something was closed or reported again in the last four weeks.` : "Looking…"}</li>` : "");
    show(!!typed);
  }
  const show = (on: boolean) => {
    list.hidden = !on;
    input.setAttribute("aria-expanded", String(on));
    input.removeAttribute("aria-activedescendant");
  };
  const choose = (href: string | undefined) => {
    if (!href) return;
    location.hash = href;
    input.value = "";
    show(false);
    input.blur();
  };

  input.addEventListener("focus", () => void fill().catch(() => (filled = "")));
  input.addEventListener("input", update);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") show(false);
    if (e.key === "Enter") {
      e.preventDefault();
      choose((found[active] ?? found[0])?.href);
    }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length;
      list.querySelectorAll("[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
      input.setAttribute("aria-activedescendant", `found-${active}`);
    }
  });
  list.addEventListener("pointerdown", (e) => {
    e.preventDefault(); // keep the list open until the click lands
    choose((e.target as HTMLElement).closest<HTMLElement>("[data-href]")?.dataset.href);
  });
  input.addEventListener("blur", () => show(false));

  return {
    city(next: string, series: string[]) {
      if (next === city) return;
      city = next;
      ids = series;
      input.placeholder = "Street or neighborhood";
      if (document.activeElement === input) void fill();
    },
  };
}
