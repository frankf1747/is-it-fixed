import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Index, PlacesFile, RepeatsFile, SeriesFile } from "./types";

export type Boundaries = FeatureCollection<Polygon | MultiPolygon, { id: string; name: string }>;

const seen = new Map<string, Promise<unknown>>();

/** Each file is fetched once per visit. A failed fetch can be tried again. */
function load<T>(path: string): Promise<T> {
  let file = seen.get(path) as Promise<T> | undefined;
  if (!file) {
    file = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path} answered ${r.status}`);
      return r.json() as Promise<T>;
    });
    file.catch(() => seen.delete(path));
    seen.set(path, file);
  }
  return file;
}

export const loadIndex = () => load<Index>("./data/index.json");
export const loadSeries = (id: string) => load<SeriesFile>(`./data/${id}.json`);
export const loadPlaces = (id: string) => load<PlacesFile>(`./data/${id}-places.json`);
export const loadRepeats = (city: string) => load<RepeatsFile>(`./data/${city}-repeats.json`);
export const loadOutside = (city: string) => load<Feature<Polygon | MultiPolygon>>(`./geo/${city}-outside.geojson`);
export const loadBoundaries = (city: string) => load<Boundaries>(`./geo/${city}.geojson`);
