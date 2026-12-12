import { describe, expect, it } from "vitest";
import { densify, fitShape, shapePolylines, type P } from "../src/ink/shapes";

const flat = (pts: P[]) => pts.flatMap((p) => [p.x, p.y, 0.5]);
/** Deterministic "hand wobble". */
const wob = (i: number, amp: number) => amp * (Math.sin(i * 12.9898) * 0.6 + Math.sin(i * 4.1414) * 0.4);
const along = (a: P, b: P, n: number, amp = 0): P[] => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n + wob(i, amp), y: a.y + ((b.y - a.y) * i) / n + wob(i + 50, amp) }));

describe("shape geometry", () => {
  const a = { x: 10, y: 20 }, b = { x: 110, y: 80 };
  it("builds each shape from two drag points", () => {
    expect(shapePolylines("line", a, b)).toEqual([[a, b]]);
    expect(shapePolylines("rectangle", a, b)[0]).toHaveLength(5);
    const rect = shapePolylines("rectangle", b, a)[0]!; // dragging up-left gives the same box
    expect(rect[0]).toEqual({ x: 10, y: 20 });
    expect(rect[2]).toEqual({ x: 110, y: 80 });
    const ell = shapePolylines("ellipse", a, b)[0]!;
    expect(ell[0]!.x).toBeCloseTo(ell[ell.length - 1]!.x, 6);
    expect(Math.max(...ell.map((p) => p.x))).toBeCloseTo(110, 5);
    expect(Math.min(...ell.map((p) => p.y))).toBeCloseTo(20, 5);
    expect(shapePolylines("triangle", a, b)[0]).toHaveLength(4);
  });

  it("an arrow is a shaft plus a head whose tip is the end point", () => {
    const [shaft, head] = shapePolylines("arrow", { x: 0, y: 0 }, { x: 100, y: 0 });
    expect(shaft).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
    expect(head).toHaveLength(3);
    expect(head![1]).toEqual({ x: 100, y: 0 });
    expect(head![0]!.x).toBeLessThan(100);
    expect(head![0]!.y).toBeCloseTo(-head![2]!.y, 6); // symmetric about the shaft
  });

  it("densify keeps the end points and limits segment length", () => {
    const d = densify([{ x: 0, y: 0 }, { x: 60, y: 0 }], 6);
    expect(d[0]).toEqual({ x: 0, y: 0 });
    expect(d[d.length - 1]).toEqual({ x: 60, y: 0 });
    expect(d.length).toBe(11);
  });
});

describe("hold-to-snap shape recognition", () => {
  it("straightens a wobbly line", () => {
    const f = fitShape(flat(along({ x: 0, y: 0 }, { x: 120, y: 10 }, 30, 1.2)));
    expect(f?.kind).toBe("line");
    expect(f!.polylines[0]).toHaveLength(2);
  });

  it("leaves a clearly curved stroke alone", () => {
    const arc: P[] = Array.from({ length: 30 }, (_, i) => ({ x: i * 4, y: 22 * Math.sin((i / 29) * Math.PI) }));
    expect(fitShape(flat(arc))).toBeNull();
  });

  it("turns a rough circle into an ellipse", () => {
    const circle: P[] = Array.from({ length: 50 }, (_, i) => {
      const t = (i / 49) * 2 * Math.PI;
      return { x: 100 + 40 * Math.cos(t) + wob(i, 1.5), y: 100 + 38 * Math.sin(t) + wob(i + 9, 1.5) };
    });
    circle[circle.length - 1] = { x: circle[0]!.x + 2, y: circle[0]!.y + 3 }; // ends near where it started
    const f = fitShape(flat(circle));
    expect(f?.kind).toBe("ellipse");
    const xs = f!.polylines[0]!.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(70);
  });

  it("turns a hand-drawn rectangle with rounded corners into a clean axis-aligned rectangle", () => {
    const corners: P[] = [{ x: 20, y: 30 }, { x: 140, y: 32 }, { x: 142, y: 100 }, { x: 22, y: 98 }, { x: 21, y: 31 }];
    const pts: P[] = [];
    for (let i = 0; i < 4; i++) pts.push(...along(corners[i]!, corners[i + 1]!, 14, 0.8));
    const f = fitShape(flat(pts));
    expect(f?.kind).toBe("rectangle");
    const poly = f!.polylines[0]!;
    expect(poly).toHaveLength(5);
    expect(poly[0]!.y).toBe(poly[1]!.y); // exactly horizontal top edge
    expect(poly[1]!.x).toBe(poly[2]!.x); // exactly vertical right edge
  });

  it("turns a rough triangle into a triangle", () => {
    const v: P[] = [{ x: 60, y: 10 }, { x: 120, y: 100 }, { x: 0, y: 98 }, { x: 61, y: 12 }];
    const pts: P[] = [];
    for (let i = 0; i < 3; i++) pts.push(...along(v[i]!, v[i + 1]!, 16, 0.8));
    expect(fitShape(flat(pts))?.kind).toBe("triangle");
  });

  it("does not 'fix' squiggles, spirals or open scribbles", () => {
    const squiggle: P[] = Array.from({ length: 60 }, (_, i) => ({ x: i * 2, y: 10 * Math.sin(i * 0.5) }));
    const spiral: P[] = Array.from({ length: 80 }, (_, i) => ({ x: 100 + (5 + i * 0.5) * Math.cos(i * 0.3), y: 100 + (5 + i * 0.5) * Math.sin(i * 0.3) }));
    const zig: P[] = Array.from({ length: 40 }, (_, i) => ({ x: (i % 2) * 40, y: i * 2 }));
    for (const s of [squiggle, spiral, zig]) expect(fitShape(flat(s))).toBeNull();
  });

  it("ignores tiny strokes", () => {
    expect(fitShape(flat(along({ x: 0, y: 0 }, { x: 5, y: 5 }, 10)))).toBeNull();
  });
});
