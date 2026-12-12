import { describe, expect, it } from "vitest";
import { PalmFilter, type PalmMode } from "../src/ink/palm";
import { DoubleTapDetector, isLongPress } from "../src/ui/doubleTap";

const make = (mode: PalmMode) => { let m = mode; const f = new PalmFilter(() => m); return { f, set: (x: PalmMode) => { m = x; } }; };

describe("PalmFilter", () => {
  it("accepts a normal finger when the pen was never used, whatever its reported size (the iPad bug)", () => {
    for (const mode of ["standard", "off"] as const) {
      const { f } = make(mode);
      expect(f.decide(70, 70, 1000).ignore).toBe(false);
      expect(f.decide(200, 200, 1000).ignore).toBe(false); // size is NOT used outside strict mode
    }
  });

  it("standard: ignores touches while the pen is down and for 350 ms afterwards", () => {
    const { f } = make("standard");
    f.penDown(1000);
    expect(f.decide(40, 40, 1100).ignore).toBe(true);
    f.penUp(1200);
    expect(f.decide(40, 40, 1400).ignore).toBe(true); // 200 ms after
    expect(f.decide(40, 40, 1600).ignore).toBe(false); // 400 ms after
  });

  it("off: never ignores", () => {
    const { f } = make("off");
    f.penDown(0);
    expect(f.decide(10, 10, 10).ignore).toBe(false);
  });

  it("strict: longer window and rejects contacts much larger than a normal finger", () => {
    const { f } = make("strict");
    f.penUp(1000);
    expect(f.decide(40, 40, 1800).ignore).toBe(true); // within 900 ms
    expect(f.decide(40, 40, 2000).ignore).toBe(false);
    // learn what fingers look like on this device (about 50 px)
    for (let i = 0; i < 6; i++) f.recordAccepted(50, 48);
    expect(f.medianFingerSize).toBe(50);
    expect(f.strictLimit).toBeCloseTo(90, 5);
    expect(f.decide(55, 52, 3000).ignore).toBe(false);
    expect(f.decide(150, 120, 3000)).toEqual({ ignore: true, reason: "contact 150 px > 90 px" });
  });

  it("strict: before any finger is learned the limit is generous, and unknown sizes (0/1) are never rejected", () => {
    const { f } = make("strict");
    expect(f.strictLimit).toBe(160);
    expect(f.decide(120, 120, 5000).ignore).toBe(false);
    expect(f.decide(0, 0, 5000).ignore).toBe(false);
    expect(f.decide(1, 1, 5000).ignore).toBe(false);
    expect(f.decide(200, 200, 5000).ignore).toBe(true);
  });

  it("recovers when a pen pointerup was lost", () => {
    const { f } = make("standard");
    f.penDown(0);
    expect(f.decide(10, 10, 1000).ignore).toBe(true);
    expect(f.decide(10, 10, 2000).ignore).toBe(false); // > 1.5 s with no pen events
    expect(f.isPenDown).toBe(false);
  });

  it("pen movement keeps the window alive and mode changes apply immediately", () => {
    const { f, set } = make("standard");
    f.penDown(0);
    f.penMove(1000);
    expect(f.decide(10, 10, 1200).ignore).toBe(true);
    set("off");
    expect(f.decide(10, 10, 1200).ignore).toBe(false);
  });
});

describe("DoubleTapDetector", () => {
  it("detects a double tap on the same target within the window", () => {
    const d = new DoubleTapDetector();
    expect(d.tap("pen", 100, 100, 0)).toBe("single");
    expect(d.tap("pen", 104, 101, 200)).toBe("double");
    expect(d.tap("pen", 104, 101, 300)).toBe("single"); // a third tap starts over
  });
  it("does not pair taps on different targets, too slow, or too far apart", () => {
    const d = new DoubleTapDetector();
    d.tap("pen", 0, 0, 0);
    expect(d.tap("eraser", 0, 0, 100)).toBe("single");
    expect(d.tap("eraser", 0, 0, 600)).toBe("single");
    expect(d.tap("eraser", 100, 0, 700)).toBe("single");
  });
});

describe("long press", () => {
  it("needs time and stillness", () => {
    expect(isLongPress(0, 0, 2, 2, 500)).toBe(true);
    expect(isLongPress(0, 0, 2, 2, 300)).toBe(false);
    expect(isLongPress(0, 0, 30, 0, 600)).toBe(false);
  });
});
