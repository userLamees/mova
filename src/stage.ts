import type { Camera } from "./camera";
import { CONTROLS_IDLE_MS, GESTURES, type Command, type FeedbackState } from "./config";
import { byId, reducedMotion } from "./dom";
import { hideFeedback, showFeedback } from "./feedback";
import type { SlideDeck } from "./slides";

type CameraLayout = "floating" | "side" | "hidden";

const stage = byId("stage");
const slideArea = byId("slide-area");
const tile = byId("camera-tile");
const dialog = byId<HTMLDialogElement>("end-dialog");
const button = (id: string) => byId<HTMLButtonElement>(id);

export class Stage {
  private deck: SlideDeck | null = null;
  private layout: CameraLayout = "floating";
  private idleTimer = 0;
  private drawId = 0;
  private shown: HTMLCanvasElement | null = null;
  private leavingFullscreenOnPurpose = false;

  constructor(
    private readonly camera: Camera,
    private readonly onEnd: () => void,
    private readonly onToggleHand: () => void,
  ) {
    button("stage-next").addEventListener("click", () => this.run("next"));
    button("stage-previous").addEventListener("click", () => this.run("previous"));
    button("stage-camera").addEventListener("click", () => this.toggleCamera());
    button("stage-hand").addEventListener("click", () => this.onToggleHand());
    button("stage-side").addEventListener("click", () => this.toggleSide());
    button("stage-fullscreen").addEventListener("click", () => this.toggleFullscreen());
    button("stage-end").addEventListener("click", () => this.askToEnd());
    button("keep-presenting").addEventListener("click", () => {
      dialog.close();
      this.enterFullscreen();
    });
    button("end-presentation").addEventListener("click", () => {
      dialog.close();
      this.end();
    });
    dialog.addEventListener("close", () => stage.focus());

    stage.addEventListener("pointermove", () => this.wakeToolbar());
    stage.addEventListener("focusin", () => this.wakeToolbar());
    // After a mouse click, give the keys back to the slides. Otherwise Space
    // would press the last button again instead of moving on.
    byId("toolbar").addEventListener("click", (event) => {
      if (event.detail > 0 && !dialog.open) stage.focus();
    });

    document.addEventListener("keydown", (event) => this.onKey(event));
    document.addEventListener("fullscreenchange", () => this.onFullscreenChange());
    window.addEventListener("beforeunload", (event) => {
      if (this.isOpen) event.preventDefault();
    });
    new ResizeObserver(() => void this.draw(null)).observe(slideArea);
    this.makeTileDraggable();
  }

  get isOpen(): boolean {
    return !stage.hidden;
  }

  start(deck: SlideDeck): void {
    this.deck = deck;
    deck.goTo(1);
    this.layout = "floating";
    slideArea.replaceChildren();
    hideFeedback();
    stage.hidden = false;
    byId("site").inert = true;
    document.body.classList.add("is-presenting");
    this.refreshCamera();
    stage.focus();
    this.wakeToolbar();
    void this.draw(null);
    this.enterFullscreen();
  }

  end(): void {
    if (!this.isOpen) return;
    stage.hidden = true;
    byId("site").inert = false;
    document.body.classList.remove("is-presenting");
    window.clearTimeout(this.idleTimer);
    hideFeedback();
    if (document.fullscreenElement) void document.exitFullscreen();
    this.onEnd();
  }

  askToEnd(): void {
    if (!dialog.open) dialog.showModal();
  }

  /** Called whenever the camera turns on, off or fails. */
  refreshCamera(): void {
    const on = this.camera.state === "ready";
    stage.dataset.camera = on ? this.layout : "hidden";
    button("stage-camera").setAttribute("aria-pressed", String(on && this.layout !== "hidden"));
    button("stage-side").setAttribute("aria-pressed", String(on && this.layout === "side"));
    if (this.isOpen && (this.camera.state === "denied" || this.camera.state === "unavailable")) {
      showFeedback("camera-unavailable");
    }
  }

  /** A gesture was held long enough. */
  gesture(classId: number): void {
    const gesture = GESTURES[classId];
    if (!gesture || !this.isOpen || dialog.open) return;
    if (this.run(gesture.command)) showFeedback(gesture.command);
    else showFeedback(gesture.command === "next" ? "last-slide" : "first-slide");
  }

  /** A message about hand control. Never covers the question about ending. */
  status(state: FeedbackState): void {
    if (this.isOpen && !dialog.open) showFeedback(state);
  }

  private run(command: Command): boolean {
    if (!this.deck) return false;
    const moved = this.deck.goTo(this.deck.page + (command === "next" ? 1 : -1));
    if (moved) void this.draw(command);
    else this.nudge(command);
    return moved;
  }

  private async draw(command: Command | null): Promise<void> {
    const { deck } = this;
    const width = slideArea.clientWidth;
    const height = slideArea.clientHeight;
    if (!deck || !this.isOpen || width === 0 || height === 0) return;

    const { page, count } = deck;
    byId("stage-count").textContent = `${page} / ${count}`;
    button("stage-previous").disabled = page === 1;
    button("stage-next").disabled = page === count;

    // A fast presenter can reach page 5 while page 4 is still drawing.
    const id = ++this.drawId;
    const canvas = await deck.renderCached(page, width, height);
    if (id !== this.drawId) return;

    this.shown = canvas;
    if (canvas !== slideArea.lastElementChild) slideArea.append(canvas);
    // Pages are reused from the cache, so always check against the slide showing now,
    // not the one that was showing when this animation began.
    const removeOld = (): void => {
      for (const item of [...slideArea.children]) if (item !== this.shown) item.remove();
    };
    if (command && !reducedMotion()) {
      const from = command === "next" ? 48 : -48;
      const animation = canvas.animate(
        [{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: "none" }],
        { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
      animation.onfinish = removeOld;
    } else {
      removeOld();
    }

    if (page < count) void deck.renderCached(page + 1, width, height).catch(() => undefined);
    if (page > 1) void deck.renderCached(page - 1, width, height).catch(() => undefined);
  }

  /** First or last slide: a small push shows the key worked but there's nowhere to go. */
  private nudge(command: Command): void {
    if (reducedMotion()) return;
    const offset = command === "next" ? -14 : 14;
    slideArea.lastElementChild?.animate(
      [{ transform: "none" }, { transform: `translateX(${offset}px)` }, { transform: "none" }],
      { duration: 220, easing: "ease-out" },
    );
  }

  private setLayout(layout: CameraLayout): void {
    this.layout = layout;
    if (layout !== "hidden" && this.camera.state !== "ready") void this.camera.start();
    this.refreshCamera();
  }

  private toggleCamera(): void {
    const visible = this.camera.state === "ready" && this.layout !== "hidden";
    this.setLayout(visible ? "hidden" : "floating");
  }

  private toggleSide(): void {
    const beside = this.camera.state === "ready" && this.layout === "side";
    this.setLayout(beside ? "floating" : "side");
  }

  private enterFullscreen(): void {
    // Some browsers refuse; the stage still fills the window then.
    if (!document.fullscreenElement) void stage.requestFullscreen?.().catch(() => undefined);
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) return this.enterFullscreen();
    this.leavingFullscreenOnPurpose = true;
    void document.exitFullscreen();
  }

  private onFullscreenChange(): void {
    if (document.fullscreenElement) return;
    // The browser handles Esc itself in full screen, so this is how we hear about it.
    if (this.isOpen && !this.leavingFullscreenOnPurpose) this.askToEnd();
    this.leavingFullscreenOnPurpose = false;
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.isOpen || dialog.open || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === "Space" && event.target instanceof HTMLButtonElement) return;
    // event.code keeps the letters working when the keyboard is set to Arabic.
    const actions: Record<string, () => void> = {
      ArrowRight: () => this.run("next"),
      PageDown: () => this.run("next"),
      Space: () => this.run("next"),
      ArrowLeft: () => this.run("previous"),
      PageUp: () => this.run("previous"),
      KeyC: () => this.toggleCamera(),
      KeyS: () => this.toggleSide(),
      KeyG: () => this.onToggleHand(),
      KeyF: () => this.toggleFullscreen(),
      Escape: () => this.askToEnd(),
    };
    const action = actions[event.code];
    if (!action) return;
    event.preventDefault();
    action();
  }

  private wakeToolbar(): void {
    stage.classList.remove("is-idle");
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => stage.classList.add("is-idle"), CONTROLS_IDLE_MS);
  }

  /** Drag the camera anywhere; it settles in the nearest corner. */
  private makeTileDraggable(): void {
    let start: { x: number; y: number } | null = null;

    tile.addEventListener("pointerdown", (event) => {
      if (stage.dataset.camera !== "floating") return;
      start = { x: event.clientX, y: event.clientY };
      tile.setPointerCapture(event.pointerId);
      tile.classList.add("is-dragging");
    });
    tile.addEventListener("pointermove", (event) => {
      if (start) tile.style.transform = `translate(${event.clientX - start.x}px, ${event.clientY - start.y}px)`;
    });
    const drop = (): void => {
      if (!start) return;
      start = null;
      const before = tile.getBoundingClientRect();
      const middleX = before.left + before.width / 2;
      const middleY = before.top + before.height / 2;
      tile.dataset.corner =
        `${middleY < window.innerHeight / 2 ? "top" : "bottom"}-${middleX < window.innerWidth / 2 ? "left" : "right"}`;
      tile.classList.remove("is-dragging");
      tile.style.transform = "";
      if (reducedMotion()) return;
      const after = tile.getBoundingClientRect();
      tile.animate(
        [{ transform: `translate(${before.left - after.left}px, ${before.top - after.top}px)` }, { transform: "none" }],
        { duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    };
    tile.addEventListener("pointerup", drop);
    tile.addEventListener("pointercancel", drop);
  }
}
