import type { SeriesFile } from "./types";

export interface Standout {
  problem: string;
  share: number;
  usual: number;
  closed: number;
  back: number;
  /** How many times above the usual spread. Orders the icons; the pipeline decides who gets one. */
  strength: number;
}

/** For each neighborhood, the problem that comes back unusually often compared with the rest of its city. */
export function standouts(files: SeriesFile[], frame: number): Map<string, Standout> {
  const best = new Map<string, Standout>();
  for (const file of files) {
    const total = file.city.closed[frame] ?? 0;
    const usual = total ? (file.city.back[frame] ?? 0) / total : 0;
    if (!usual || usual === 1) continue;
    for (const area of file.areas) {
      const n = area.closed[frame] ?? 0;
      const back = area.back[frame] ?? 0;
      if (!area.unusual[frame]) continue; // could be luck, or one stubborn building
      const strength = (back - n * usual) / Math.sqrt(n * usual * (1 - usual));
      if (strength > (best.get(area.id)?.strength ?? 0))
        best.set(area.id, { problem: file.id.split("-")[1]!, share: back / n, usual, closed: n, back, strength });
    }
  }
  return best;
}
