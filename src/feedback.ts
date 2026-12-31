import type { FeedbackState } from "./config";
import { byId } from "./dom";

const LABELS: Readonly<Record<FeedbackState, string>> = {
  initializing: "Starting hand control",
  "hand-on": "Hand control is on",
  "hand-off": "Hand control is off",
  "hand-failed": "Hand control didn't start. Use the arrow keys",
  "gesture-detected": "Hold still",
  next: "Next slide",
  previous: "Previous slide",
  "first-slide": "This is the first slide",
  "last-slide": "This is the last slide",
  "camera-unavailable": "Camera unavailable",
};

/** These clear themselves. The others stay until something replaces them. */
const TEMPORARY_MS: Partial<Record<FeedbackState, number>> = {
  "hand-on": 1600,
  "hand-off": 1600,
  "hand-failed": 5000,
  "gesture-detected": 700,
  next: 1200,
  previous: 1200,
  "first-slide": 1600,
  "last-slide": 1600,
  "camera-unavailable": 5000,
};

const pill = byId("feedback");
let timer = 0;

/** Only call this with something that really happened. */
export function showFeedback(state: FeedbackState): void {
  window.clearTimeout(timer);
  pill.dataset.state = state;
  byId("feedback-text").textContent = LABELS[state];
  pill.hidden = false;
  const duration = TEMPORARY_MS[state];
  if (duration) timer = window.setTimeout(hideFeedback, duration);
}

export function hideFeedback(): void {
  window.clearTimeout(timer);
  pill.hidden = true;
}
