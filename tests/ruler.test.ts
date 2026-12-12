import { describe, expect, it } from "vitest";
import { projectOnSnap, rulerSnapAt, type RulerState } from "../src/ink/ruler";

const flat: RulerState = { cx: 400, cy: 300, angle: 0, length: 400, thickness: 60 };

describe("ruler snapping", () => {
  it("snaps a pen that starts near the top edge and projects points onto it", () => {
    const snap = rulerSnapAt(flat, { x: 380, y: 262 })!; // 8 px above the top edge (y = 270)
    expect(snap).not.toBeNull();
    const q = projectOnSnap(snap, { x: 380, y: 300 }); // later pen position drifts away from the edge
    expect(q.y).toBeCloseTo(270, 6);
    expect(q.x).toBeCloseTo(380, 6);
  });

  it("snaps to the bottom edge when closer to it", () => {
    const snap = rulerSnapAt(flat, { x: 400, y: 335 })!;
    expect(projectOnSnap(snap, { x: 450, y: 10 }).y).toBeCloseTo(330, 6);
  });

  it("does not snap when the pen starts far from the ruler", () => {
    expect(rulerSnapAt(flat, { x: 400, y: 100 })).toBeNull();
    expect(rulerSnapAt(flat, { x: 900, y: 270 })).toBeNull(); // past the end
  });

  it("clamps the line to the ruler's length", () => {
    const snap = rulerSnapAt(flat, { x: 590, y: 270 })!;
    const q = projectOnSnap(snap, { x: 900, y: 270 });
    expect(q.x).toBeCloseTo(600, 6); // cx + length / 2
  });

  it("works for a rotated ruler (45 degrees)", () => {
    const r: RulerState = { cx: 300, cy: 300, angle: Math.PI / 4, length: 400, thickness: 60 };
    const dir = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    const nrm = { x: -dir.y, y: dir.x };
    const onEdge = { x: 300 + nrm.x * 30 + dir.x * 50, y: 300 + nrm.y * 30 + dir.y * 50 };
    const snap = rulerSnapAt(r, { x: onEdge.x + nrm.x * 6, y: onEdge.y + nrm.y * 6 })!;
    expect(snap).not.toBeNull();
    const a = projectOnSnap(snap, { x: 250, y: 100 }), b = projectOnSnap(snap, { x: 400, y: 450 });
    // both projected points lie on the same 45 degree line
    expect(Math.atan2(b.y - a.y, b.x - a.x)).toBeCloseTo(Math.PI / 4, 6);
  });
});
