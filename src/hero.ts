import type { Command } from "./config";
import { byId, reducedMotion } from "./dom";
import { HeroScene } from "./scene";

const STEP_MS = 2600;
/** Plays once through, then waits for the visitor. */
const SCRIPT: readonly Command[] = ["next", "next", "previous", "next"];

export function setUpHero(): void {
  const hero = byId("hero-demo");
  let scene: HeroScene;
  try {
    scene = new HeroScene(byId<HTMLCanvasElement>("hero-canvas"));
  } catch {
    return; // No WebGL: the still picture behind the canvas stays.
  }
  hero.classList.add("is-live");

  let step = 0;
  let timer = 0;
  const play = (): void => {
    const command = SCRIPT[step++];
    if (!command) return;
    scene.run(command);
    timer = window.setTimeout(play, STEP_MS);
  };
  const take = (command: Command) => () => {
    window.clearTimeout(timer);
    scene.run(command);
  };
  byId("hero-next").addEventListener("click", take("next"));
  byId("hero-previous").addEventListener("click", take("previous"));
  const parts = { slides: "slides", camera: "camera", hand: "hand" } as const;
  for (const step of document.querySelectorAll<HTMLElement>("[data-part]")) {
    const part = parts[step.dataset.part as keyof typeof parts];
    step.addEventListener("pointerenter", () => {
      window.clearTimeout(timer);
      scene.point(part);
    });
  }
  if (!reducedMotion()) timer = window.setTimeout(play, STEP_MS);
}
