import { describe, expect, it } from "vitest";
import { StrokeStabilizer, stabilizerParams, type Point3, type Sample } from "../src/ink/stabilize";

/** Deterministic "hand jitter". */
const noise = (i: number, amp: number) => amp * (Math.sin(i * 12.9898) * 0.6 + Math.sin(i * 78.233) * 0.4);

/** Circle of radius 50 drawn at `speed` units/s, sampled at 60 Hz with jitter and noisy pressure. */
function circleSamples(n = 120, speed = 150, jitter = 0.7, pressureNoise = 0.15): { raw: Sample[]; clean: Point3[] } {
  const raw: Sample[] = [], clean: Point3[] = [];
  const dtMs = 1000 / 60;
  for (let i = 0; i < n; i++) {
    const a = ((i * dtMs) / 1000) * (speed / 50); // angular position from speed
    const cx = 100 + 50 * Math.cos(a), cy = 100 + 50 * Math.sin(a);
    clean.push({ x: cx, y: cy, p: 0.5 });
    raw.push({ x: cx + noise(i, jitter), y: cy + noise(i + 500, jitter), p: 0.5 + noise(i + 900, pressureNoise), t: 1000 + i * dtMs });
  }
  return { raw, clean };
}

/** Mean absolute second difference: how "bumpy" a polyline is. */
const roughness = (pts: { x: number; y: number }[]) => {
  let s = 0;
  for (let i = 1; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1]!.x - 2 * pts[i]!.x + pts[i - 1]!.x, pts[i + 1]!.y - 2 * pts[i]!.y + pts[i - 1]!.y);
  return s / (pts.length - 2);
};
const variance = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length; };
const run = (raw: Sample[], strength: number): Point3[] => {
  const st = new StrokeStabilizer(strength);
  const out = raw.map((s) => st.add(s));
  return [...out, ...st.finish(raw[raw.length - 1]!)];
};

describe("stroke stabilization", () => {
  it("makes a jittery stroke much smoother at the default strength", () => {
    const { raw } = circleSamples();
    const smooth = run(raw, 0.5);
    expect(roughness(smooth)).toBeLessThan(0.55 * roughness(raw));
  });

  it("stays faithful to the intended path (small lag/deviation)", () => {
    const { raw, clean } = circleSamples();
    const smooth = run(raw, 0.5);
    // distance from each smoothed point to the true circle
    const dev = smooth.slice(0, clean.length).map((p) => Math.abs(Math.hypot(p.x - 100, p.y - 100) - 50));
    expect(Math.max(...dev)).toBeLessThan(3);
  });

  it("more strength smooths more", () => {
    const { raw } = circleSamples();
    expect(roughness(run(raw, 0.9))).toBeLessThan(roughness(run(raw, 0.5)));
    expect(roughness(run(raw, 0.5))).toBeLessThan(roughness(run(raw, 0.1)));
  });

  it("strength 0 returns the raw samples untouched", () => {
    const { raw } = circleSamples(40);
    const out = run(raw, 0);
    raw.forEach((s, i) => { expect(out[i]).toEqual({ x: s.x, y: s.y, p: s.p }); });
  });

  it("keeps the first point and ends exactly where the pen lifted", () => {
    const { raw } = circleSamples(60);
    const st = new StrokeStabilizer(0.7);
    const first = st.add(raw[0]!);
    expect(first.x).toBeCloseTo(raw[0]!.x, 6);
    raw.slice(1).forEach((s) => st.add(s));
    const tail = st.finish(raw[raw.length - 1]!);
    const last = tail[tail.length - 1]!;
    expect(last.x).toBe(raw[raw.length - 1]!.x);
    expect(last.y).toBe(raw[raw.length - 1]!.y);
  });

  it("does not lag far behind during a fast stroke", () => {
    const raw: Sample[] = Array.from({ length: 40 }, (_, i) => ({ x: i * (1000 / 60) * 1.0, y: 50, p: 0.5, t: i * (1000 / 60) })); // 1000 units/s
    const st = new StrokeStabilizer(0.5);
    const out = raw.map((s) => st.add(s));
    const lag = raw[raw.length - 1]!.x - out[out.length - 1]!.x;
    expect(lag).toBeLessThan(8);
    expect(lag).toBeGreaterThanOrEqual(0);
  });

  it("keeps a fast straight diagonal stroke straight, all the way to its end (no hook)", () => {
    for (const strength of [0.3, 0.5, 0.9]) {
      const st = new StrokeStabilizer(strength);
      const raw: Sample[] = Array.from({ length: 9 }, (_, i) => ({ x: i * 22.5, y: i * 5, p: 0.5, t: i * 8 })); // line y = x * 0.222
      const out = [...raw.map((s) => st.add(s)), ...st.finish(raw[raw.length - 1]!)];
      // perpendicular distance of every output point from the true line through the origin
      const slope = 5 / 22.5;
      const dev = out.map((q) => Math.abs(q.y - slope * q.x) / Math.hypot(1, slope));
      expect(Math.max(...dev)).toBeLessThan(0.6);
    }
  });

  it("smooths pressure so the width stops flickering", () => {
    const { raw } = circleSamples();
    const smooth = run(raw, 0.5);
    expect(variance(smooth.slice(5, 100).map((p) => p.p))).toBeLessThan(0.5 * variance(raw.slice(5, 100).map((s) => s.p)));
  });

  it("survives identical, zero and out-of-order timestamps", () => {
    const st = new StrokeStabilizer(0.6);
    const samples: Sample[] = [0, 0, 0, 5, 3, 3, 100, 101].map((t, i) => ({ x: i, y: i * 2, p: 0.5, t }));
    for (const s of samples) {
      const o = st.add(s);
      expect(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.p)).toBe(true);
    }
  });

  it("parameters move in the right direction", () => {
    expect(stabilizerParams(0.9).minCutoff).toBeLessThan(stabilizerParams(0.1).minCutoff);
    expect(stabilizerParams(0.9).pressureTau).toBeGreaterThan(stabilizerParams(0.1).pressureTau);
  });
});
