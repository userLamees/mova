import { loadModelFiles } from "#model-files";
import { DETECTION } from "./config";
import type { FromWorker, ToWorker } from "./detector.worker";
import DetectorWorker from "./detector.worker?worker&inline";
import { GestureGate, type Detection } from "./gestures";

export type DetectorState = "idle" | "loading" | "ready" | "failed";

export interface Sighting {
  detection: Detection | null;
  /** Size of the camera picture the detection refers to. */
  width: number;
  height: number;
  progress: number;
  looksPerSecond: number;
}

interface Listeners {
  onState(state: DetectorState): void;
  onSight(sighting: Sighting): void;
  onGesture(classId: number): void;
}

/** Watches the camera and reports deliberate gestures. The model runs off the main thread. */
export class Detector {
  private readonly gate = new GestureGate();
  private worker: Worker | null = null;
  private current: DetectorState = "idle";
  private watching = false;
  private busy = false;
  private sentAt = 0;
  private lastReply = 0;
  private rate = 0;
  private zone = 1;
  private handSeenAt = -Infinity;
  private picture = { width: 1, height: 1 };

  constructor(private readonly video: HTMLVideoElement, private readonly listeners: Listeners) {}

  get state(): DetectorState {
    return this.current;
  }

  get isWatching(): boolean {
    return this.watching;
  }

  watch(on: boolean): void {
    if (on === this.watching) return;
    this.watching = on;
    this.gate.reset();
    this.lastReply = 0;
    this.rate = 0;
    if (!on) return;
    if (this.current === "idle" || this.current === "failed") void this.load();
    else void this.look();
  }

  private async load(): Promise<void> {
    this.set("loading");
    try {
      const files = await loadModelFiles();
      this.worker?.terminate();
      this.worker = new DetectorWorker();
      this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
      this.worker.onerror = () => this.fail("worker error");
      this.send({ type: "load", ...files, allowGpu: !new URLSearchParams(location.search).has("cpu") }, [files.model, files.runtime]);
    } catch (error) {
      this.fail(String(error));
    }
  }

  private receive(message: FromWorker): void {
    if (message.type === "failed") return this.fail(message.reason);
    this.busy = false;
    if (message.type === "ready") {
      console.info(`Hand control runs on the ${message.engine === "gpu" ? "graphics chip" : "processor"}.`);
      this.set("ready");
    } else if (this.watching) {
      const now = performance.now();
      if (this.lastReply) {
        const rate = 1000 / (now - this.lastReply);
        this.rate = this.rate ? this.rate * 0.85 + rate * 0.15 : rate;
      }
      this.lastReply = now;
      // Judge by when the picture was taken, not by when the answer came back.
      const { progress, fired } = this.gate.read(message.detection, this.sentAt, this.rate ? 1000 / this.rate : 0);
      const { detection } = message;
      if (detection) this.handSeenAt = now;
      this.listeners.onSight({ detection, ...this.picture, progress, looksPerSecond: this.rate });
      if (fired !== null) this.listeners.onGesture(fired);
    }
    const wait = Math.max(0, DETECTION.minIntervalMs - (performance.now() - this.sentAt));
    window.setTimeout(() => void this.look(), wait);
  }

  /** Sends the newest picture. Only one is ever on its way, so delay can't build up. */
  private async look(): Promise<void> {
    if (!this.watching || this.busy || this.current !== "ready") return;
    this.busy = true;
    if (this.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      this.busy = false;
      window.setTimeout(() => void this.look(), 150);
      return;
    }
    try {
      const { videoWidth: width, videoHeight: height } = this.video;
      const side = Math.min(width, height);
      if (performance.now() - this.handSeenAt > DETECTION.zoneMs) this.zone = (this.zone + 1) % 3;
      const left = Math.round(((width - side) * this.zone) / 2);
      const top = Math.round((height - side) / 2);
      const frame = await createImageBitmap(this.video, left, top, side, side);
      this.picture = { width, height };
      this.sentAt = performance.now();
      this.send({ type: "look", frame, left, top }, [frame]);
    } catch {
      // The camera stopped between the check and the picture.
      this.busy = false;
      if (this.watching) window.setTimeout(() => void this.look(), 150);
    }
  }

  private send(message: ToWorker, transfer: Transferable[]): void {
    this.worker?.postMessage(message, transfer);
  }

  private fail(reason: string): void {
    console.error("Hand control stopped:", reason);
    this.busy = false;
    this.worker?.terminate();
    this.worker = null;
    this.set("failed");
  }

  private set(state: DetectorState): void {
    this.current = state;
    this.listeners.onState(state);
  }
}
