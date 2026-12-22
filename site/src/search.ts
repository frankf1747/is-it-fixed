/** Finds a neighborhood or a block by the words people type. */

export interface Findable {
  label: string;
  href: string;
  /** Only for places, not neighborhoods. */
  problem?: string;
  /** How often it came back; null for a neighborhood. */
  times: number | null;
}

const SHOWN = 8;
const SHORT: Record<string, string> = {
  street: "st", avenue: "ave", av: "ave", boulevard: "blvd", road: "rd", drive: "dr", place: "pl", lane: "ln", court: "ct", terrace: "ter",
  parkway: "pkwy", highway: "hwy", west: "w", east: "e", north: "n", south: "s",
};
const words = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((w) => SHORT[w] ?? w.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1"));

function fits(typed: string[], label: string): boolean {
  const block = /^(\d+) block of/.exec(label)?.[1];
  const have = words(block ? label.slice(block.length) : label);
  return typed.every((w) =>
    have.some((h) => h.startsWith(w) || (w.length > 2 && w.startsWith(h) && h.length > 1 && !/\d/.test(w + h))) ||
    (/^\d+$/.test(w) && block === String(Math.floor(Number(w) / 100) * 100)));
}

export function matches(query: string, all: Findable[]): Findable[] {
  const typed = words(query.replace(/\b(\d+)-\d{1,2}\b/g, "$1-00")); // in Queens, 98-31 is house 31 on block 98
  if (!typed.length) return [];
  return all.filter((item) => fits(typed, item.label))
    .sort((a, b) => (b.times ?? Infinity) - (a.times ?? Infinity) || a.label.localeCompare(b.label))
    .slice(0, SHOWN);
}
