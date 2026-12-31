import "@fontsource-variable/gabarito/wght.css";
import "@fontsource-variable/figtree/wght.css";
import "./styles.css";
import { Camera, type CameraState } from "./camera";
import { GESTURES } from "./config";
import { Detector, type Sighting } from "./detector";
import { byId, reducedMotion } from "./dom";
import { setUpHero } from "./hero";
import { drawSighting } from "./overlay";
import type { SlideDeck } from "./slides";
import { Stage } from "./stage";
import { setUpUpload } from "./upload";

/* ---------- Screens ---------- */

type ScreenId = "landing" | "upload" | "setup" | "done";

const ROUTES: Readonly<Record<string, ScreenId>> = { "#/upload": "upload", "#/camera": "setup", "#/done": "done" };
const TITLES: Readonly<Record<ScreenId, string>> = {
  landing: "MOVA | Present Freely.",
  upload: "Add your slides | MOVA",
  setup: "Check your camera | MOVA",
  done: "Presentation finished | MOVA",
};

let deck: SlideDeck | null = null;
let screen: ScreenId | null = null;
let cameraWasUsed = false;

function show(next: ScreenId): void {
  const first = screen === null;
  screen = next;
  document.title = TITLES[next];
  for (const id of Object.keys(TITLES)) byId(id).hidden = id !== next;
  byId("progress").hidden = next === "landing";
  const order: readonly ScreenId[] = ["upload", "setup", "done"];
  [...byId("progress").children].forEach((step, index) => {
    const position = order.indexOf(next);
    step.classList.toggle("is-done", index < position || next === "done");
    if (index === position && next !== "done") step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  });
  // Coming back to the camera for another go: no need to turn it on by hand again.
  if (next === "setup" && cameraWasUsed) void camera.start();
  if (first) return;
  window.scrollTo({ top: 0, behavior: "instant" });
  byId(next).querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
}

function route(): void {
  if (stage.isOpen) {
    // The Back button during a talk asks first instead of dropping the audience.
    history.pushState(null, "", "#/camera");
    stage.askToEnd();
    return;
  }
  let next = ROUTES[location.hash] ?? "landing";
  if ((next === "setup" || next === "done") && !deck) {
    history.replaceState(null, "", "#/upload");
    next = "upload";
  }
  if (next !== "setup" && camera.state !== "off") camera.stop();
  if (next === screen) return;

  const finish = (): void => show(next);
  if (screen !== null && document.startViewTransition && !reducedMotion()) document.startViewTransition(finish);
  else finish();
}

/* ---------- Camera setup ---------- */

const setup = byId("setup");
const cameraSelect = byId<HTMLSelectElement>("camera-select");
const CAMERA_TITLES: Readonly<Record<CameraState, string>> = {
  off: "Camera is off",
  requesting: "Waiting for permission",
  loading: "Starting camera",
  ready: "Camera ready",
  denied: "Camera is blocked",
  unavailable: "Camera unavailable",
};
const CAMERA_MESSAGES: Partial<Record<CameraState, string>> = {
  off: "Turn it on to check how you'll appear. Nothing is recorded.",
  requesting: "Choose Allow in the message from your browser.",
};

async function listCameras(): Promise<void> {
  const devices = await camera.devices();
  cameraSelect.replaceChildren(
    ...devices.map((device, index) => new Option(device.label || `Camera ${index + 1}`, device.deviceId)),
  );
  if (camera.deviceId) cameraSelect.value = camera.deviceId;
  byId("camera-choice").hidden = devices.length < 2;
}

/** Not on the page, so hand control keeps working when the presenter hides the camera. */
const watched = document.createElement("video");
watched.muted = watched.playsInline = true;

const camera = new Camera(
  [byId<HTMLVideoElement>("preview"), byId<HTMLVideoElement>("stage-video"), watched],
  (state, message) => {
    setup.dataset.camera = state;
    byId("camera-title").textContent = CAMERA_TITLES[state];
    byId("camera-status").textContent = CAMERA_TITLES[state];
    byId("camera-message").textContent = message || (CAMERA_MESSAGES[state] ?? "");
    byId("camera-start").textContent = state === "off" ? "Turn on camera" : "Try again";
    byId("start").textContent = state === "ready" ? "Start presentation" : "Present without camera";
    byId("start").classList.toggle("button-quiet", state !== "ready");
    if (state === "ready") {
      cameraWasUsed = true;
      void listCameras();
    } else if (state === "off") byId("camera-choice").hidden = true;
    stage.refreshCamera();
    updateHandControl();
  },
);

const stage = new Stage(camera, () => (location.hash = "#/done"), () => {
  if (camera.state !== "ready") return;
  handWanted = !handWanted;
  updateHandControl();
  stage.status(!handWanted ? "hand-off" : detector.state === "ready" ? "hand-on" : "initializing");
});

/* ---------- Hand control ---------- */

const overlays = [byId<HTMLCanvasElement>("preview-overlay"), byId<HTMLCanvasElement>("stage-overlay")];
const tryText = byId("try-text");
let handWanted = true;
let tryTimer = 0;

function showSighting(sighting: Sighting | null): void {
  for (const overlay of overlays) drawSighting(overlay, sighting);
}

function setTryText(text: string, state: "" | "done" | "failed" = ""): void {
  window.clearTimeout(tryTimer);
  tryText.textContent = text;
  byId("try").dataset.state = state;
}

const askToTry = (): void => setTryText("Hold up a thumbs up to try it");

const detector = new Detector(watched, {
  onState(state) {
    if (state === "loading") setTryText("Getting hand control ready…");
    else if (state === "ready") askToTry();
    else if (state === "failed") setTryText("Hand control didn't start. The arrow keys still work.", "failed");
    if (state === "ready") stage.status("hand-on");
    else if (state === "failed") stage.status("hand-failed");
  },
  onSight(sighting) {
    showSighting(sighting);
    byId("rate").textContent = sighting.looksPerSecond ? `${Math.round(sighting.looksPerSecond)} fps` : "";
    if (sighting.progress > 0 && sighting.progress < 1) stage.status("gesture-detected");
  },
  onGesture(classId) {
    stage.gesture(classId);
    const forward = GESTURES[classId]?.command === "next";
    setTryText(forward ? "Works! That moves to the next slide." : "Works! That goes back a slide.", "done");
    tryTimer = window.setTimeout(askToTry, 2500);
  },
});

function updateHandControl(): void {
  const on = handWanted && camera.state === "ready";
  detector.watch(on);
  byId("stage-hand").setAttribute("aria-pressed", String(on));
  if (!on) {
    showSighting(null);
    byId("rate").textContent = "";
  }
}

byId("camera-start").addEventListener("click", () => void camera.start());
byId("camera-stop").addEventListener("click", () => {
  cameraWasUsed = false;
  camera.stop();
});
cameraSelect.addEventListener("change", () => void camera.start(cameraSelect.value));
byId("start").addEventListener("click", () => {
  if (!deck) return;
  handWanted = true;
  stage.start(deck);
  updateHandControl();
  if (detector.isWatching && detector.state === "loading") stage.status("initializing");
});

/* ---------- Start ---------- */

setUpHero();
setUpUpload((next, name) => {
  deck = next;
  byId("done-file").textContent = name;
  // The Camera step only opens once there is something to present.
  document.querySelector("[data-step=setup] a")?.setAttribute("aria-disabled", String(!next));
});
window.addEventListener("hashchange", route);
route();
