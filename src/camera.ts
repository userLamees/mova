import { CAMERA } from "./config";

export type CameraState = "off" | "requesting" | "loading" | "ready" | "denied" | "unavailable";

/** One webcam stream shown in several <video> elements. */
export class Camera {
  private stream: MediaStream | null = null;
  private attempt = 0;
  private current: CameraState = "off";

  constructor(
    private readonly views: readonly HTMLVideoElement[],
    private readonly onChange: (state: CameraState, message: string) => void,
  ) {}

  get state(): CameraState {
    return this.current;
  }

  get deviceId(): string | undefined {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId;
  }

  async start(deviceId?: string): Promise<void> {
    const attempt = ++this.attempt;
    this.release();

    if (!navigator.mediaDevices?.getUserMedia) {
      this.set("unavailable", "Browsers only allow the camera on https pages or localhost. Open MOVA from its https link.");
      return;
    }

    const granted = await permissionGranted();
    if (attempt !== this.attempt) return;
    this.set(granted ? "loading" : "requesting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: CAMERA.width },
          height: { ideal: CAMERA.height },
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
      });
      if (attempt !== this.attempt) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.set("loading");
      // Fires when the webcam is unplugged or access is taken away mid-talk.
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (this.stream !== stream) return;
        this.release();
        this.set("unavailable", "The camera disconnected. Check it, then try again.");
      });
      for (const view of this.views) view.srcObject = stream;
      await Promise.all(this.views.map((view) => view.play().catch(() => undefined)));
      if (attempt === this.attempt && this.stream === stream) this.set("ready");
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.release();
      const { state, message } = describeError(error);
      this.set(state, message);
    }
  }

  stop(): void {
    this.attempt++;
    this.release();
    this.set("off");
  }

  async devices(): Promise<MediaDeviceInfo[]> {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((device) => device.kind === "videoinput");
  }

  private set(state: CameraState, message = ""): void {
    this.current = state;
    this.onChange(state, message);
  }

  private release(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    for (const view of this.views) view.srcObject = null;
  }
}

async function permissionGranted(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: "camera" as PermissionName });
    return status.state === "granted";
  } catch {
    return false; // Some browsers can't be asked about the camera.
  }
}

function describeError(error: unknown): { state: CameraState; message: string } {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
      return { state: "denied", message: "Click the camera icon in the address bar, choose Allow, then try again." };
    case "NotFoundError":
    case "OverconstrainedError":
      return { state: "unavailable", message: "No camera was found. Connect one, then try again." };
    case "NotReadableError":
      return { state: "unavailable", message: "Another app is using the camera. Close it, then try again." };
    default:
      return { state: "unavailable", message: "The camera didn't start. Reload the page, then try again." };
  }
}
