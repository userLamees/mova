import { GESTURES } from "./config";
import type { Sighting } from "./detector";

const COLORS = { next: "#ffbf3f", previous: "#35cfe8" } as const;

/** Draws the tilted box over a mirrored video that fills its frame (object-fit: cover). */
export function drawSighting(canvas: HTMLCanvasElement, sighting: Sighting | null): void {
  const { clientWidth, clientHeight } = canvas;
  if (clientWidth === 0) return; // hidden
  const ratio = window.devicePixelRatio;
  const [w, h] = [Math.round(clientWidth * ratio), Math.round(clientHeight * ratio)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });

  const context = canvas.getContext("2d")!;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, w, h);
  const detection = sighting?.detection;
  const gesture = detection && GESTURES[detection.classId];
  if (!sighting || !gesture) return;

  const scale = Math.max(w / sighting.width, h / sighting.height);
  context.translate(w / 2, h / 2);
  context.scale(-scale, scale);
  context.translate(detection.x - sighting.width / 2, detection.y - sighting.height / 2);
  context.rotate(detection.angle);

  const line = (3 * ratio) / scale;
  const [bw, bh] = [detection.width, detection.height];
  const radius = Math.min(bw, bh) * 0.12;
  context.strokeStyle = COLORS[gesture.command];
  context.fillStyle = COLORS[gesture.command];
  context.lineWidth = line;
  context.beginPath();
  context.roundRect(-bw / 2, -bh / 2, bw, bh, radius);
  context.stroke();

  // The box fills up from the bottom while the gesture is held.
  context.globalAlpha = 0.35;
  context.clip();
  context.fillRect(-bw / 2, bh / 2 - bh * sighting.progress, bw, bh * sighting.progress);
}
