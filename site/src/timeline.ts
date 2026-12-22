const STEP_MS = 700;
const short = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** A frame is named by its last day and covers the 28 days up to it. */
export function windowLabel(lastDay: string): string {
  const end = new Date(`${lastDay}T00:00:00Z`);
  const start = new Date(end.getTime() - 27 * 86_400_000);
  return `${short(start)} – ${short(end)}`;
}

export interface Timeline {
  setFrames(frames: string[]): void;
}

export function createTimeline(el: HTMLElement, frames: string[], onFrame: (i: number) => void): Timeline {
  el.innerHTML = `<button type="button" class="play">Play</button>
    <input type="range" min="0" step="1" aria-label="Four weeks of closings shown on the map">
    <output></output>`;
  const button = el.querySelector("button")!;
  const slider = el.querySelector("input")!;
  const label = el.querySelector("output")!;
  let timer: number | undefined;

  const stop = () => {
    clearInterval(timer);
    timer = undefined;
    button.textContent = "Play";
  };
  const go = (i: number) => {
    slider.value = String(i);
    label.textContent = `Closed ${windowLabel(frames[i]!)}`;
    slider.setAttribute("aria-valuetext", label.textContent);
    onFrame(i);
  };
  const setFrames = (next: string[]) => {
    stop();
    frames = next;
    slider.max = String(frames.length - 1);
    go(frames.length - 1);
  };

  slider.addEventListener("input", () => {
    stop();
    go(Number(slider.value));
  });
  button.addEventListener("click", () => {
    if (timer !== undefined) return stop();
    button.textContent = "Pause";
    go(0);
    timer = window.setInterval(() => {
      const next = Number(slider.value) + 1;
      go(next);
      if (next === frames.length - 1) stop();
    }, STEP_MS);
  });
  setFrames(frames);
  return { setFrames };
}
