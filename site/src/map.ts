import {
  LngLatBounds, Map as LibreMap, Marker, NavigationControl, setWorkerUrl,
  type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Position } from "geojson";
import { loadBoundaries, loadOutside, type Boundaries } from "./data";
import { nearest, type Dot } from "./places";
import { keepApart } from "./scale";
import type { Step } from "./types";

setWorkerUrl(workerUrl);

const STYLE = "https://tiles.openfreemap.org/styles/positron";
/** From this zoom on, the map is about single places instead of neighborhoods. */
const STREETS = 12.5;
const TAP_PX = 12;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
/** What each city should open on. Outlying corners can be panned to. */
const VIEWS: Record<string, LngLatBoundsLike> = {
  nyc: [[-74.11, 40.56], [-73.75, 40.91]],
  la: [[-118.64, 33.78], [-118.16, 34.33]],
  chi: [[-87.82, 41.65], [-87.53, 42.02]],
  sf: [[-122.515, 37.707], [-122.365, 37.812]],
};

/** Something small that sits on a neighborhood, such as how much it changed. Earlier ones win when space is short. */
export interface Badge {
  area: string;
  element: () => HTMLElement;
  width: number;
}

/** Everything the map draws for one city at one moment. */
export interface Picture {
  city: string;
  frame: string;
  colors: Map<string, string | null>;
  /** How strongly the colors cover the map, 0 to 1. */
  strength: number;
  badges: Badge[];
  dashed: string[];
  /** Circle the single places we expect to return. */
  rings: boolean;
  describe(area: string): string;
}

/** A place on one of the lists, as a link. */
export interface Mark {
  lat: number;
  lng: number;
  step: Step;
  href: string;
  label: string;
}

export interface MapView {
  marks(places: Mark[]): void;
  show(picture: Picture): void;
  /** From afar, a problem's map is about neighborhoods; its places appear up close. The others show places at any distance. */
  dots(places: Dot[], fromAfar: boolean): void;
  onPlace(callback: (dot: Dot) => void): void;
  onArea(callback: (area: string) => void): void;
  /** Points at one place. Null takes the pointer away. */
  pin(at: { lng: number; lat: number } | null, element?: HTMLElement): void;
  goToPlace(city: string, at: { lng: number; lat: number }): void;
  /** Back to the whole city. */
  goToCity(city: string): void;
  /** Down to one neighborhood's streets. */
  goTo(city: string, area: string): void;
  readonly libre: LibreMap;
}

const extent = (g: Boundaries["features"][number]["geometry"]) => {
  const bounds = new LngLatBounds();
  for (const at of (g.type === "Polygon" ? [g.coordinates] : g.coordinates).flat(2)) bounds.extend(at as [number, number]);
  return bounds;
};

/** Middle of the biggest piece of a neighborhood, where its arrow goes. */
function centers(geo: Boundaries): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const { geometry, properties } of geo.features) {
    const rings: Position[][] = geometry.type === "Polygon" ? [geometry.coordinates[0]!] : geometry.coordinates.map((p) => p[0]!);
    let best = 0;
    for (const ring of rings) {
      let twice = 0, x = 0, y = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const [x0, y0] = ring[i]! as [number, number];
        const [x1, y1] = ring[i + 1]! as [number, number];
        const cross = x0 * y1 - x1 * y0;
        twice += cross;
        x += (x0 + x1) * cross;
        y += (y0 + y1) * cross;
      }
      if (Math.abs(twice) > best) {
        best = Math.abs(twice);
        out.set(properties.id, [x / (3 * twice), y / (3 * twice)]);
      }
    }
  }
  return out;
}

export async function createMap(el: HTMLElement): Promise<MapView> {
  const libre = new LibreMap({
    container: el, style: STYLE, bounds: VIEWS.nyc!, fitBoundsOptions: { padding: 16 },
    minZoom: 8, maxZoom: 17, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: { compact: false }, cooperativeGestures: true,
  });
  libre.touchZoomRotate.disableRotation();
  libre.addControl(new NavigationControl({ showCompass: false }), "top-right");
  await new Promise<void>((resolve, reject) => {
    libre.once("load", () => resolve());
    let styled = false;
    libre.once("style.load", () => (styled = true));
    libre.on("error", (e) => {
      if (styled) return console.warn(e.error?.message); // one missing tile is not a missing map
      libre.remove();
      reject(e.error);
    });
  });

  // Color covers ordinary streets lightly, and stays under highways and names, so the map stays a map.
  const layers = libre.getStyle().layers;
  const under = (layers.find((l) => l.type === "line" && /^highway_motorway/.test(l.id)) ??
    layers.find((l) => l.type === "symbol"))?.id;
  libre.addSource("areas", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id" });
  libre.addLayer({
    id: "areas-fill", type: "fill", source: "areas",
    paint: { "fill-color": ["to-color", ["feature-state", "color"], "rgba(0,0,0,0)"], "fill-opacity": 0.86 },
  }, under);
  libre.addLayer({
    id: "areas-line", type: "line", source: "areas",
    paint: {
      "line-color": ["case", ["boolean", ["feature-state", "hover"], false], "#191919", "#8d908b"],
      "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 2, 0.6],
    },
  }, layers.find((l) => l.type === "symbol")?.id);
  libre.addLayer({
    id: "areas-expected-edge", type: "line", source: "areas", filter: ["in", ["get", "id"], ["literal", []]],
    paint: { "line-color": "#fff", "line-width": 4.5 },
  }, layers.find((l) => l.type === "symbol")?.id);
  libre.addLayer({
    id: "areas-expected", type: "line", source: "areas", filter: ["in", ["get", "id"], ["literal", []]],
    paint: { "line-color": "#191919", "line-width": 2, "line-dasharray": [2, 1.5] },
  }, layers.find((l) => l.type === "symbol")?.id);

  // One dot per place. Fine grain from afar, real places up close; quiet places only up close.
  libre.addSource("dots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const size = (base: number) => ["*", base, ["min", 2.2, ["sqrt", ["max", 1, ["get", "times"]]]]] as ExpressionSpecification;
  const labels = layers.find((l) => l.type === "symbol")?.id;
  libre.addLayer({
    id: "dots-quiet", type: "circle", source: "dots", minzoom: STREETS, filter: ["all", ["==", ["get", "times"], 0], ["==", ["get", "open"], 0]],
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 2.5, 16, 5], "circle-color": ["get", "color"], "circle-opacity": 0.75 },
  }, labels);
  libre.addLayer({
    id: "dots-open", type: "circle", source: "dots", minzoom: STREETS, filter: ["all", ["==", ["get", "times"], 0], ["==", ["get", "open"], 1]],
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 1.2, 12, 2.2, 13, 3, 16, 6],
      "circle-color": ["interpolate", ["linear"], ["zoom"], 12, ["get", "color"], 13, "#fff"],
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 0.85],
      "circle-stroke-color": ["get", "color"],
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11.5, 0, 13, 1.8],
    },
  }, labels);
  libre.addLayer({
    id: "dots", type: "circle", source: "dots", filter: [">", ["get", "times"], 0],
    paint: {
      "circle-radius": ["interpolate", ["exponential", 1.5], ["zoom"], 9, size(1.25), 12, size(2.4), 16, size(8)],
      "circle-color": ["get", "color"],
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.55, 13, 0.9],
      "circle-stroke-color": "#fff",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11.5, 0, 13, 1.2],
    },
  }, labels);
  libre.addLayer({
    id: "dots-expected", type: "circle", source: "dots", minzoom: STREETS, filter: ["==", ["get", "flag"], 1],
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 7, 16, 14], "circle-opacity": 0, "circle-stroke-color": "#191919", "circle-stroke-width": 2 },
  }, labels);

  // Fades everything outside the city. Names fade whole, so none is cut in half at the border.
  libre.addSource("outside", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  libre.addLayer({ id: "outside", type: "fill", source: "outside", paint: { "fill-color": "#fff", "fill-opacity": 0.74, "fill-antialias": false } }, labels);
  const placeNames = layers.filter((l) => l.type === "symbol" && l["source-layer"] === "place").map((l) => l.id);
  libre.addLayer({
    id: "areas-chosen", type: "line", source: "areas", filter: ["==", ["get", "id"], ""],
    paint: { "line-color": "#191919", "line-width": 3 },
  }, labels);
  const outline = (id: string) => libre.setFilter("areas-chosen", ["==", ["get", "id"], id]);

  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  el.append(tip);

  let city = "";
  let wanted = "";
  let picture: Picture | undefined;
  let names = new Map<string, string>();
  let middle = new Map<string, [number, number]>();
  let extents = new Map<string, LngLatBounds>();
  let markers: Marker[] = [];
  let hovered: string | undefined;
  let shown: Dot[] = [];
  let pin: Marker | undefined;
  let listed: Marker[] = [];
  let waiting: { city: string; move: () => void } | undefined; // a move asked for before its city was drawn
  const listeners: ((dot: Dot) => void)[] = [];
  const areaListeners: ((area: string) => void)[] = [];
  const onStreets = () => libre.getZoom() >= STREETS;

  const placeBadges = () => {
    markers.forEach((m) => m.remove());
    const spots = (picture?.badges ?? []).flatMap((badge) => {
      const at = middle.get(badge.area);
      if (!at) return [];
      const { x, y } = libre.project(at);
      return [{ badge, at, x, y }];
    });
    markers = keepApart(spots, spots[0]?.badge.width)
      .map(({ badge, at }) => new Marker({ element: badge.element() }).setLngLat(at).addTo(libre));
  };
  libre.on("zoomend", placeBadges);
  const markLevel = () => el.closest(".mapside")!.classList.toggle("streets", onStreets());
  libre.on("zoom", markLevel);
  markLevel();

  const paint = () => {
    if (!picture) return;
    for (const id of names.keys())
      libre.setFeatureState({ source: "areas", id }, { color: picture.colors.get(id) ?? null });
    libre.setPaintProperty("areas-fill", "fill-opacity",
      ["interpolate", ["linear"], ["zoom"], STREETS - 1, picture.strength, STREETS + 0.5, 0.1]);
    for (const layer of ["areas-expected-edge", "areas-expected"])
      libre.setFilter(layer, ["in", ["get", "id"], ["literal", picture.dashed]]);
    libre.setLayoutProperty("dots-expected", "visibility", picture.rings ? "visible" : "none");
    placeBadges();
    el.dataset.frame = picture.frame;
  };

  const hover = (id: string | undefined) => {
    if (hovered === id) return;
    if (hovered) libre.setFeatureState({ source: "areas", id: hovered }, { hover: false });
    if (id) libre.setFeatureState({ source: "areas", id }, { hover: true });
    hovered = id;
  };

  const leave = () => {
    hover(undefined);
    tip.hidden = true;
  };
  libre.on("mousemove", "areas-fill", (e) => {
    const id = e.features?.[0]?.id as string | undefined;
    if (!id || !picture) return;
    if (onStreets()) return leave();
    hover(id);
    tip.replaceChildren(Object.assign(document.createElement("b"), { textContent: names.get(id) ?? "" }), picture.describe(id));
    tip.hidden = false;
    const { width, height } = el.getBoundingClientRect();
    tip.style.left = `${Math.min(e.point.x + 14, width - 250)}px`;
    tip.style.top = `${Math.min(e.point.y + 14, height - 90)}px`;
  });
  libre.on("mouseleave", "areas-fill", leave);
  for (const layer of ["dots", "dots-quiet", "dots-open"]) {
    libre.on("mouseenter", layer, () => void (libre.getCanvas().style.cursor = onStreets() ? "pointer" : ""));
    libre.on("mouseleave", layer, () => void (libre.getCanvas().style.cursor = ""));
  }

  // From afar a tap goes down to that neighborhood's streets. On the streets it picks a place.
  libre.on("click", (e) => {
    if (onStreets()) {
      const dot = nearest(shown, e.point, (at) => libre.project(at), TAP_PX);
      if (dot) listeners.forEach((l) => l(dot));
      return;
    }
    const id = libre.queryRenderedFeatures(e.point, { layers: ["areas-fill"] })[0]?.id as string | undefined;
    if (id) areaListeners.forEach((l) => l(id));
  });
  const fitCity = (animate: boolean) =>
    libre.fitBounds(new LngLatBounds(VIEWS[city] as [[number, number], [number, number]]), { padding: 14, animate, duration: calm ? 0 : 900 });
  /** Runs now, or as soon as that city is on the map. */
  const whenDrawn = (where: string, move: () => void) => {
    waiting = undefined;
    if (where === city) move();
    else waiting = { city: where, move };
  };
  const goTo = (id: string) => {
    const bounds = extents.get(id);
    if (!bounds) return;
    leave();
    outline(id);
    const camera = libre.cameraForBounds(bounds, { padding: 24 });
    if (camera) libre.easeTo({ center: camera.center!, zoom: Math.min(15, Math.max(STREETS + 0.3, camera.zoom ?? 0)), duration: calm ? 0 : 900 });
  };

  return {
    libre,
    onPlace: (callback) => void listeners.push(callback),
    onArea: (callback) => void areaListeners.push(callback),
    dots(places, fromAfar) {
      shown = places;
      for (const layer of ["dots", "dots-open"]) libre.setLayerZoomRange(layer, fromAfar ? 0 : STREETS - 0.5, 24);
      (libre.getSource("dots") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: places.map(({ lng, lat, times, open, flag, color }) =>
          ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: { times, open, flag, color } })),
      });
      el.dataset.dots = String(places.filter((p) => p.times).length);
    },
    marks(places) {
      listed.forEach((m) => m.remove());
      listed = places.map(({ lat, lng, step, href, label }) => {
        const element = Object.assign(document.createElement("a"), { className: `spot ${step}`, href, title: label });
        element.setAttribute("aria-label", label);
        element.tabIndex = -1; // the same links are in the lists, in reading order
        return new Marker({ element }).setLngLat([lng, lat]).addTo(libre);
      });
    },
    pin(at, element) {
      pin?.remove();
      pin = at && element ? new Marker({ element, anchor: element.dataset.anchor === "bottom" ? "bottom" : "center" }).setLngLat([at.lng, at.lat]).addTo(libre) : undefined;
    },
    goToPlace: (where, at) => whenDrawn(where, () => {
      leave();
      outline("");
      libre.easeTo({ center: [at.lng, at.lat], zoom: Math.max(15, libre.getZoom()), duration: calm ? 0 : 1100 });
    }),
    goToCity: (where) => whenDrawn(where, () => {
      outline("");
      fitCity(true);
    }),
    goTo: (where, id) => whenDrawn(where, () => goTo(id)),
    show(next) {
      picture = next;
      if (next.city === city) {
        wanted = city;
        return paint();
      }
      if (next.city === wanted) return; // its boundaries are on the way
      wanted = next.city;
      void Promise.all([loadBoundaries(next.city), loadOutside(next.city)]).then(([geo, outside]) => {
        if (wanted !== next.city) return;
        libre.removeFeatureState({ source: "areas" });
        hovered = undefined;
        (libre.getSource("areas") as GeoJSONSource).setData(geo);
        names = new Map(geo.features.map((f) => [f.properties.id, f.properties.name]));
        middle = centers(geo);
        extents = new Map(geo.features.map((f) => [f.properties.id, extent(f.geometry)]));
        (libre.getSource("outside") as GeoJSONSource).setData(outside);
        for (const id of placeNames)
          for (const part of ["text-opacity", "icon-opacity"] as const)
            libre.setPaintProperty(id, part, ["case", ["within", outside], 0.35, 1] as ExpressionSpecification);
        city = next.city;
        fitCity(false);
        paint();
        if (waiting?.city === city) waiting.move();
        waiting = undefined;
        el.dataset.city = city;
      });
    },
  };
}
