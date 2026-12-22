/** Every view has a link: a city, one problem, one place, or one neighborhood. */

import { CITIES, CITY_PROBLEMS } from "./problems";

export interface Route {
  city?: string;
  problem?: string;
  place?: string;
  area?: string;
}

/** `key` tells apart places on one block. The daily job makes it, and it never changes. */
export const slug = (block: string, key: string) =>
  `${block.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}~${key}`;

export const linkTo = ({ city = "", problem, place, area }: Route) =>
  `#${[city, ...(area ? ["in", encodeURIComponent(area)] : [problem, place])].filter(Boolean).join("/")}`;

export function parse(hash: string): Route {
  const [city = "", second, third] = hash.replace(/^#/, "").split("/");
  if (!Object.hasOwn(CITIES, city)) return {};
  if (second === "in" && third) {
    try {
      return { city, area: decodeURIComponent(third) };
    } catch {
      return { city };
    }
  }
  if (!second || !CITY_PROBLEMS[city]!.includes(second)) return { city };
  return third ? { city, problem: second, place: third } : { city, problem: second };
}
