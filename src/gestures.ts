import { DETECTION, GESTURES } from "./config";

export interface Detection {
  classId: number;
  confidence: number;
  /** Middle, size and angle, in camera pixels and radians. */
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
}

export interface GestureReading {
  /** From 0 to 1 while a gesture is being held. */
  progress: number;
  /** Class ID, once, at the moment the hold completes. */
  fired: number | null;
}

/**
 * Turns noisy detections into single, deliberate commands: a gesture must be held,
 * fires once, and only counts again after the hand has been lowered.
 */
export class GestureGate {
  private held: { classId: number; since: number; lastSeen: number; looks: number } | null = null;
  private locked: { classId: number; firedAt: number; lastSeen: number } | null = null;

  /** `interval` is the usual time between two looks, so slow computers get longer gaps. */
  read(detection: Detection | null, now: number, interval = 0): GestureReading {
    const classId = detection && GESTURES[detection.classId] ? detection.classId : null;

    if (this.locked) {
      if (classId === this.locked.classId) this.locked.lastSeen = now;
      const cooled = now - this.locked.firedAt >= DETECTION.cooldownMs;
      const lowered = now - this.locked.lastSeen >= Math.max(DETECTION.releaseMs, interval * 1.5);
      if (!cooled || !lowered) return { progress: 0, fired: null };
      this.locked = null;
    }

    if (this.held && now - this.held.lastSeen > Math.max(DETECTION.gapMs, interval * 2.5)) this.held = null;
    if (classId === null) return { progress: this.progress(), fired: null };

    if (this.held?.classId !== classId) this.held = { classId, since: now, lastSeen: now, looks: 0 };
    this.held.lastSeen = now;
    this.held.looks++;
    if (now - this.held.since < DETECTION.holdMs || this.held.looks < DETECTION.holdLooks) return { progress: this.progress(), fired: null };

    this.held = null;
    this.locked = { classId, firedAt: now, lastSeen: now };
    return { progress: 1, fired: classId };
  }

  reset(): void {
    this.held = null;
    this.locked = null;
  }

  /** Counts only time in which the hand was really seen. */
  private progress(): number {
    return this.held ? Math.min((this.held.lastSeen - this.held.since) / DETECTION.holdMs, 1) : 0;
  }
}
