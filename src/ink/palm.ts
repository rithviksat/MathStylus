export type PalmMode = "off" | "standard" | "strict";

export const PALM_LABELS: Record<PalmMode, { name: string; hint: string }> = {
  off: { name: "Off", hint: "Fingers always scroll and zoom, even while the Pencil is writing." },
  standard: { name: "Standard", hint: "Ignore fingers while the Pencil is touching the screen and for a moment afterwards." },
  strict: { name: "Strict", hint: "Standard, plus a longer wait and ignoring unusually large contacts (a resting palm or wrist)." }
};

export interface PalmDecision { ignore: boolean; reason: string }

const WINDOW_MS: Record<PalmMode, number> = { off: 0, standard: 350, strict: 900 };
/** If the pen has been "down" with no events for this long, assume we missed its pointerup. */
const STUCK_MS = 1500;
const MIN_LIMIT = 60;
const MAX_LIMIT = 160;

/**
 * Decides whether a finger touch should be ignored because it is probably a resting palm/wrist.
 * Pure and clock-injected so it can be unit tested. Never looks at contact size in "off"/"standard":
 * Safari reports large finger contact sizes, so size-based rejection is opt-in (strict) and adaptive.
 */
export class PalmFilter {
  private penIsDown = false;
  private lastPenEvent = -Infinity;
  private fingerSizes: number[] = [];

  constructor(private readonly getMode: () => PalmMode) {}

  penDown(now: number): void { this.penIsDown = true; this.lastPenEvent = now; }
  penMove(now: number): void { this.lastPenEvent = now; }
  penUp(now: number): void { this.penIsDown = false; this.lastPenEvent = now; }

  get isPenDown(): boolean { return this.penIsDown; }

  /** Median of recent accepted finger contacts (0 = unknown). */
  get medianFingerSize(): number {
    if (this.fingerSizes.length === 0) return 0;
    const s = [...this.fingerSizes].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)] as number;
  }

  /** Contact size above which strict mode treats a touch as a palm. */
  get strictLimit(): number {
    const m = this.medianFingerSize;
    return m === 0 ? MAX_LIMIT : Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, m * 1.8));
  }

  decide(width: number, height: number, now: number): PalmDecision {
    const mode = this.getMode();
    if (mode === "off") return { ignore: false, reason: "palm rejection off" };

    // Recover from a lost pointerup.
    if (this.penIsDown && now - this.lastPenEvent > STUCK_MS) this.penIsDown = false;

    if (this.penIsDown) return { ignore: true, reason: "Pencil is down" };
    const since = now - this.lastPenEvent;
    if (since < WINDOW_MS[mode]) return { ignore: true, reason: `Pencil used ${Math.round(since)} ms ago` };

    if (mode === "strict") {
      const size = Math.max(width, height);
      // Many devices report 0/1 when they don't know the contact size: never reject on that.
      if (size > 1 && size > this.strictLimit) return { ignore: true, reason: `contact ${Math.round(size)} px > ${Math.round(this.strictLimit)} px` };
    }
    return { ignore: false, reason: "finger accepted" };
  }

  /** Call for touches that were accepted so strict mode can learn what a normal finger looks like here. */
  recordAccepted(width: number, height: number): void {
    const size = Math.max(width, height);
    if (size <= 1) return;
    this.fingerSizes.push(size);
    if (this.fingerSizes.length > 24) this.fingerSizes.shift();
  }

  reset(): void {
    this.penIsDown = false;
    this.lastPenEvent = -Infinity;
    this.fingerSizes = [];
  }
}
