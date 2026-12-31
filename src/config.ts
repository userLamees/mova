export type Command = "next" | "previous";

/** Short messages shown at the top while presenting. */
export type FeedbackState =
  | "initializing"
  | "hand-on"
  | "hand-off"
  | "hand-failed"
  | "gesture-detected"
  | "next"
  | "previous"
  | "first-slide"
  | "last-slide"
  | "camera-unavailable";

/**
 * Class IDs must match data.yaml from the training notebook.
 * Everything in the app looks gestures up by ID, never by label text.
 */
export const GESTURES: Readonly<Record<number, { label: string; command: Command }>> = {
  0: { label: "thumbs_up", command: "next" },
  1: { label: "thumbs_down", command: "previous" },
};

export const DETECTION = {
  /** The model's input is a square of this many pixels. */
  size: 640,
  /**
   * The model learned from upright photos, where the hand is large. A wide webcam picture
   * makes it too small, so the model gets a square part: left, middle or right. It moves
   * between them until it finds a hand, then stays there until the hand is gone this long.
   */
  zoneMs: 1200,
  /** Same confidence as in the training notebook. */
  confidence: 0.5,
  /** How long a gesture has to be held before the slide changes. */
  holdMs: 600,
  /** And in how many pictures it has to be seen, so one lucky guess is never enough. */
  holdLooks: 3,
  /** The model can miss a picture or two. A hold survives gaps up to this long. */
  gapMs: 350,
  /** After a slide change: wait this long, and until the hand has been down for releaseMs. */
  cooldownMs: 1000,
  releaseMs: 450,
  /** At most about 15 looks per second. More only warms up the laptop. */
  minIntervalMs: 65,
} as const;

export const CAMERA = { width: 1280, height: 720 } as const;

/** How long the toolbar stays visible after the mouse stops, in ms. */
export const CONTROLS_IDLE_MS = 2500;

/** How many slide thumbnails the upload screen shows. */
export const MAX_THUMBNAILS = 8;
