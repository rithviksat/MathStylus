import { describe, expect, it } from "vitest";
import { analyzeScribble, findScribbleTargets, DEFAULT_SCRIBBLE, type ScribbleSettings } from "../src/ink/scribble";
import { clusterStrokes, referenceHeight } from "../src/ink/grouping";
import type { Stroke } from "../src/ink/types";

let n = 0;
const flat = (pts: [number, number][]) => pts.flatMap(([x, y]) => [x, y, 0.5]);
const stroke = (pts: [number, number][], id = `s${++n}`, tool: Stroke["tool"] = "pen"): Stroke => ({ id, tool, color: "#000000", width: 2, opacity: 1, pts: flat(pts) });
const line = (x0: number, y0: number, x1: number, y1: number, steps = 12): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps] as [number, number]);
/** A "word": `count` letter-like vertical bars, 12 units apart. */
const word = (prefix: string, x0: number, y0: number, count = 5, h = 26): Stroke[] =>
  Array.from({ length: count }, (_, i) => stroke(line(x0 + i * 12, y0, x0 + i * 12, y0 + h, 8), `${prefix}${i}`));
/** Back-and-forth scribble over [x0,x1] drifting from y0 to y1. */
const zigzag = (x0: number, y0: number, x1: number, y1: number, passes = 6): [number, number][] => {
  const out: [number, number][] = [];
  for (let k = 0; k < passes; k++) {
    const ya = y0 + ((y1 - y0) * k) / passes, yb = y0 + ((y1 - y0) * (k + 1)) / passes;
    const [a, b] = k % 2 === 0 ? [x0, x1] : [x1, x0];
    for (let i = 0; i <= 8; i++) out.push([a + ((b - a) * i) / 8, ya + ((yb - ya) * i) / 8]);
  }
  return out;
};
const bounds = (pts: [number, number][]) => ({ minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])), minY: Math.min(...pts.map((p) => p[1])), maxY: Math.max(...pts.map((p) => p[1])) });
const targets = (pts: [number, number][], page: Stroke[], s: Partial<ScribbleSettings> = {}) => findScribbleTargets(flat(pts), page, { ...DEFAULT_SCRIBBLE, ...s }, bounds(pts));
const ids = (t: { ids: Set<string> }) => [...t.ids].sort();

describe("scribble detection", () => {
  it("recognizes a back-and-forth scribble, horizontal or vertical", () => {
    expect(analyzeScribble(flat(zigzag(95, 98, 155, 128, 6)), DEFAULT_SCRIBBLE).isScribble).toBe(true);
    const vertical = zigzag(95, 98, 155, 128, 6).map(([x, y]) => [y, x] as [number, number]);
    expect(analyzeScribble(flat(vertical), DEFAULT_SCRIBBLE).isScribble).toBe(true);
  });

  it("does NOT trigger for ordinary handwriting and simple shapes", () => {
    const cursive: [number, number][] = Array.from({ length: 90 }, (_, t) => [t * 2 + 6 * Math.cos(t * 0.8), 8 * Math.sin(t * 0.8)]); // looping cursive line
    const circle: [number, number][] = Array.from({ length: 41 }, (_, i) => [50 + 25 * Math.cos((i / 40) * 2 * Math.PI), 50 + 25 * Math.sin((i / 40) * 2 * Math.PI)]);
    const underline = line(0, 0, 120, 2, 30);
    const tick = [...line(0, 10, 10, 22, 8), ...line(10, 22, 40, -10, 20)];
    const W = [...line(0, 0, 15, 30, 10), ...line(15, 30, 30, 0, 10), ...line(30, 0, 45, 30, 10), ...line(45, 30, 60, 0, 10)];
    const twoPass = zigzag(0, 0, 60, 20, 2);
    const tiny = zigzag(0, 0, 4, 4, 8);
    for (const [name, pts] of Object.entries({ cursive, circle, underline, tick, W, twoPass, tiny })) {
      expect(analyzeScribble(flat(pts), DEFAULT_SCRIBBLE).isScribble, name).toBe(false);
    }
  });

  it("sensitivity changes how many passes are needed", () => {
    const three = flat(zigzag(0, 0, 60, 24, 3)); // three sweeps
    expect(analyzeScribble(three, { ...DEFAULT_SCRIBBLE, sensitivity: 1 }).isScribble).toBe(false);
    expect(analyzeScribble(three, { ...DEFAULT_SCRIBBLE, sensitivity: 1.5 }).isScribble).toBe(true);
    const six = flat(zigzag(0, 0, 60, 24, 6));
    expect(analyzeScribble(six, { ...DEFAULT_SCRIBBLE, sensitivity: 0.5 }).isScribble).toBe(false);
  });

  it("recognizes a narrow scribble that travels a long way down (e.g. over one tall letter)", () => {
    const narrowTall = zigzag(86, 108, 108, 162, 8);
    expect(analyzeScribble(flat(narrowTall), DEFAULT_SCRIBBLE).isScribble).toBe(true);
    // ...but a single W (four strokes) or a row of cursive humps is still just writing
    const W = [...line(0, 0, 15, 30, 10), ...line(15, 30, 30, 0, 10), ...line(30, 0, 45, 30, 10), ...line(45, 30, 60, 0, 10)];
    const humps: [number, number][] = Array.from({ length: 80 }, (_, t) => [t * 2.2, 5 * Math.abs(Math.sin(t * 0.55))]);
    expect(analyzeScribble(flat(W), DEFAULT_SCRIBBLE).isScribble).toBe(false);
    expect(analyzeScribble(flat(humps), DEFAULT_SCRIBBLE).isScribble).toBe(false);
  });

  it("respects the minimum movement setting", () => {
    const z = flat(zigzag(0, 0, 30, 10, 6));
    expect(analyzeScribble(z, { ...DEFAULT_SCRIBBLE, minMovement: 50 }).isScribble).toBe(true);
    expect(analyzeScribble(z, { ...DEFAULT_SCRIBBLE, minMovement: 400 }).isScribble).toBe(false);
  });
});

describe("what a scribble erases", () => {
  const A = word("a", 100, 100); // x 100..148
  const B = word("b", 200, 100); // x 200..248, a separate word on the same line
  const page = [...A, ...B];

  it("erases the whole word under the scribble and nothing else", () => {
    const t = targets(zigzag(92, 96, 156, 130), page);
    expect(ids(t)).toEqual(A.map((s) => s.id).sort());
    expect(t.expanded).toBe(1);
    expect(page.filter((s) => !t.ids.has(s.id))).toEqual(B);
  });

  it("a small scribble erases only the strokes it crosses, even if auto-grouping is on", () => {
    const t = targets(zigzag(106, 96, 118, 130), page); // crosses only the bar at x=112
    expect(ids(t)).toEqual(["a1"]);
    expect(t.expanded).toBe(0);
  });

  it("with auto-grouping off, only the crossed strokes are erased even for a full-word scribble", () => {
    const narrow = targets(zigzag(106, 96, 130, 130), page, { autoGrouping: false });
    expect(ids(narrow)).toEqual(["a1", "a2"]);
    const intersected = targets(zigzag(92, 96, 156, 130), page, { mode: "intersected" });
    expect(intersected.expanded).toBe(0);
  });

  it("an almost-complete word is erased whole when most of it is covered", () => {
    const t = targets(zigzag(96, 96, 138, 130), page); // covers the first four bars of five
    expect(ids(t)).toEqual(A.map((s) => s.id).sort());
  });

  it("a scribble over empty paper erases nothing (so it stays as ordinary ink)", () => {
    const t = targets(zigzag(400, 300, 460, 330), page);
    expect(t.ids.size).toBe(0);
  });

  it("sentence mode erases a whole line only when the scribble covers it, and never the next line", () => {
    const line2 = [...word("c", 100, 150), ...word("d", 200, 150)];
    const all = [...page, ...line2];
    const whole = targets(zigzag(92, 96, 256, 130, 8), all, { mode: "sentences" });
    expect(ids(whole)).toEqual([...A, ...B].map((s) => s.id).sort());
    const partial = targets(zigzag(92, 96, 156, 130), all, { mode: "sentences" });
    expect(partial.ids.size).toBeLessThan(10);
    expect([...partial.ids].every((i) => i.startsWith("a"))).toBe(true);
  });

  it("expression mode erases a stacked fraction as one unit", () => {
    const fraction = [
      stroke(line(100, 100, 100, 110, 6), "num1"), stroke(line(112, 100, 112, 110, 6), "num2"),
      stroke(line(98, 114, 150, 114, 10), "bar"),
      stroke(line(100, 118, 100, 128, 6), "den1"), stroke(line(112, 118, 112, 128, 6), "den2")
    ];
    const t = targets(zigzag(94, 98, 154, 130, 6), [...fraction, ...B], { mode: "expressions" });
    expect(ids(t)).toEqual(["bar", "den1", "den2", "num1", "num2"]);
  });

  it("auto mode erases a touching drawing as one object but leaves a neighbouring word alone", () => {
    const house = [
      stroke(line(300, 300, 380, 300), "base"), stroke(line(380, 300, 380, 360), "right"), stroke(line(380, 360, 300, 360), "top"),
      stroke(line(300, 360, 300, 300), "left"), stroke(line(300, 300, 340, 270), "roofL"), stroke(line(340, 270, 380, 300), "roofR"),
      stroke(line(330, 360, 330, 330), "door")
    ];
    const near = word("w", 420, 300);
    const t = targets(zigzag(296, 280, 384, 362, 8), [...house, ...near]);
    expect(ids(t)).toEqual(house.map((s) => s.id).sort());
    expect(near.every((s) => !t.ids.has(s.id))).toBe(true);
  });

  it("highlighter is not erased when real ink is crossed, but is when it is all there is", () => {
    const hl = stroke(line(95, 113, 155, 113, 20), "hl", "highlighter");
    hl.width = 16;
    const both = targets(zigzag(92, 96, 156, 130), [hl, ...A]);
    expect(both.ids.has("hl")).toBe(false);
    expect(both.ids.size).toBe(5);
    const only = targets(zigzag(92, 96, 156, 130), [hl]);
    expect(ids(only)).toEqual(["hl"]);
  });
});

describe("grouping", () => {
  it("separates words by their gap and measures size relative to the handwriting", () => {
    const strokes = [...word("a", 100, 100), ...word("b", 200, 100)];
    expect(referenceHeight(strokes)).toBeCloseTo(28, 0);
    const words = clusterStrokes(strokes, "word");
    expect(words).toHaveLength(2);
    expect(words.map((c) => c.ids.length).sort()).toEqual([5, 5]);
    expect(clusterStrokes(strokes, "line")).toHaveLength(1); // same line, 51 units apart
  });
  it("keeps an i-dot with its letter", () => {
    const body = stroke(line(100, 110, 100, 126, 6), "body");
    const dot = stroke([[100, 102], [100.5, 102.5]], "dot");
    expect(clusterStrokes([body, dot, ...word("x", 112, 100, 2)], "word").some((c) => c.ids.includes("body") && c.ids.includes("dot"))).toBe(true);
  });
});

describe("scribble reliability (round 2)", () => {
  const A = word("a", 100, 100); // bars at x = 100, 112, 124, 136, 148 (y 100..126)

  it("detects a fast scribble that only produced a handful of pen samples", () => {
    const sevenPoints: [number, number][] = [[90, 100], [150, 104], [90, 108], [150, 112], [90, 116], [150, 120], [90, 124]];
    expect(sevenPoints).toHaveLength(7);
    expect(analyzeScribble(flat(sevenPoints), DEFAULT_SCRIBBLE).isScribble).toBe(true);
  });

  it("detects a loose, looping (circular) scribble", () => {
    const loops: [number, number][] = Array.from({ length: 150 }, (_, i) => {
      const t = (i / 149) * 6 * Math.PI; // three full loops
      return [120 + 30 * Math.cos(t) + t * 0.6, 113 + 13 * Math.sin(t)];
    });
    expect(analyzeScribble(flat(loops), DEFAULT_SCRIBBLE).isScribble).toBe(true);
    const oneCircle: [number, number][] = Array.from({ length: 41 }, (_, i) => [100 + 30 * Math.cos((i / 40) * 2 * Math.PI), 100 + 30 * Math.sin((i / 40) * 2 * Math.PI)]);
    expect(analyzeScribble(flat(oneCircle), DEFAULT_SCRIBBLE).isScribble).toBe(false);
  });

  it("detects a diagonal scribble", () => {
    const base = zigzag(0, 0, 70, 28, 7);
    const a = (35 * Math.PI) / 180;
    const rotated = base.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a) + 100, x * Math.sin(a) + y * Math.cos(a) + 100] as [number, number]);
    expect(analyzeScribble(flat(rotated), DEFAULT_SCRIBBLE).isScribble).toBe(true);
  });

  it("scribbling only the middle band over most of a word still erases the whole word", () => {
    const t = targets(zigzag(94, 108, 132, 118, 8), [...A, ...word("b", 200, 100)]); // crosses bars 0-2 (3 of 5)
    expect(ids(t)).toEqual(A.map((s) => s.id).sort());
  });

  it("erases strokes the scribble covers even if it never touched them (a loop around a small mark)", () => {
    const mark = stroke([[120, 112], [120.6, 118]], "mark");
    const loops: [number, number][] = Array.from({ length: 120 }, (_, i) => {
      const t = (i / 119) * 6 * Math.PI;
      return [120 + 30 * Math.cos(t), 115 + 14 * Math.sin(t)];
    });
    const t = targets(loops, [mark, ...word("w", 200, 100)]);
    expect(t.ids.has("mark")).toBe(true);
    expect(t.crossed).toBe(0);
    expect(t.covered).toBe(1);
  });

  it("does not erase a neighbouring stroke that is only close to the scribble", () => {
    const t = targets(zigzag(152, 96, 192, 130), A);
    expect(t.ids.size).toBe(0);
    expect(t.nearby).toBeGreaterThan(0); // a near miss, which the app reports instead of staying silent
  });

  it("reports blank paper as nothing nearby", () => {
    const t = targets(zigzag(400, 300, 460, 330), A);
    expect(t.ids.size).toBe(0);
    expect(t.nearby).toBe(0);
  });

  it("explains itself: how many sweeps it saw versus what it needed", () => {
    const a = analyzeScribble(flat(zigzag(0, 0, 60, 24, 2)), DEFAULT_SCRIBBLE);
    expect(a.isScribble).toBe(false);
    expect(a.flips).toBe(2);
    expect(a.needed.flips).toBe(4);
  });
});
