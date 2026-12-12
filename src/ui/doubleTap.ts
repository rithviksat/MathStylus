/** Pure timing helpers for tap gestures. Clock and positions are injected so they are unit-testable. */

export class DoubleTapDetector {
  private last: { key: string; t: number; x: number; y: number } | null = null;
  constructor(private readonly maxGapMs = 350, private readonly maxDist = 24) {}

  /** Returns "double" when this tap completes a double-tap on the same target, else "single". */
  tap(key: string, x: number, y: number, now: number): "single" | "double" {
    const l = this.last;
    if (l && l.key === key && now - l.t <= this.maxGapMs && Math.hypot(x - l.x, y - l.y) <= this.maxDist) {
      this.last = null;
      return "double";
    }
    this.last = { key, t: now, x, y };
    return "single";
  }

  reset(): void { this.last = null; }
}

export const LONG_PRESS_MS = 450;
export const LONG_PRESS_SLOP = 10;

/** True once a press has been held long enough without moving more than `slop`. */
export function isLongPress(startX: number, startY: number, x: number, y: number, elapsedMs: number, ms = LONG_PRESS_MS, slop = LONG_PRESS_SLOP): boolean {
  return elapsedMs >= ms && Math.hypot(x - startX, y - startY) <= slop;
}
