import { pointInPolygon, strokeBounds, sweepHitsStroke } from "./geometry";
import { area, clusterStrokes, overlapArea, referenceHeight, type Cluster } from "./grouping";
import type { Bounds, Stroke } from "./types";

export type ScribbleMode = "intersected" | "words" | "sentences" | "expressions" | "auto";

export interface ScribbleSettings {
  enabled: boolean;
  mode: ScribbleMode;
  /** 0.5 (hard to trigger) ... 1.5 (easy to trigger). 1 = default. */
  sensitivity: number;
  /** Minimum total scribble length, in page units. */
  minMovement: number;
  /** Expand to whole words / lines / drawings. Off = only strokes the scribble actually crosses or covers. */
  autoGrouping: boolean;
}

export const DEFAULT_SCRIBBLE: ScribbleSettings = { enabled: true, mode: "auto", sensitivity: 1, minMovement: 50, autoGrouping: true };

export const SCRIBBLE_MODE_LABELS: Record<ScribbleMode, string> = {
  auto: "Smart (words and drawings)",
  words: "Whole words",
  sentences: "Whole sentences / lines",
  expressions: "Whole math expressions",
  intersected: "Only the strokes I cross"
};

export interface ScribbleAnalysis {
  isScribble: boolean;
  /** Number of back-and-forth sweeps across the scribble's main axis. */
  flips: number;
  /** Path length divided by the extent along the main axis (1 = a straight line). */
  ratio: number;
  length: number;
  bounds: Bounds;
  /** What the current settings ask for, so the diagnostics can say "3 of 4 sweeps". */
  needed: { flips: number; ratio: number };
}

interface P { x: number; y: number }

/** Re-samples a path at even spacing so detection does not depend on how fast the hand moved or the event rate. */
export function resample(flat: readonly number[], step: number): P[] {
  const raw: P[] = [];
  for (let i = 0; i + 1 < flat.length; i += 3) raw.push({ x: flat[i]!, y: flat[i + 1]! });
  if (raw.length === 0) return [];
  const out: P[] = [raw[0]!];
  let prev = raw[0]!, acc = 0;
  for (let i = 1; i < raw.length; i++) {
    const cur = raw[i]!;
    let d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    while (acc + d >= step && d > 0) {
      const t = (step - acc) / d;
      prev = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t };
      out.push(prev);
      acc = 0;
      d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    }
    acc += d;
    prev = cur;
  }
  const last = raw[raw.length - 1]!, tail = out[out.length - 1]!;
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 0.5) out.push(last);
  return out;
}

const emptyBounds: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

function thresholds(s: ScribbleSettings): { minFlips: number; minRatio: number } {
  const sens = Math.min(1.5, Math.max(0.5, s.sensitivity));
  return { minFlips: Math.min(9, Math.max(3, Math.round(4 / sens))), minRatio: Math.min(6, Math.max(2, 3 / sens)) };
}

/**
 * Decides whether a just-finished pen stroke is a scribble-out gesture.
 * A scribble sweeps back and forth across a fixed span (it oscillates about a centre); ordinary handwriting,
 * even cursive with loops, progresses along the line, and circles/underlines/ticks do not oscillate.
 * `pts` must be the pen's RAW samples (flat x,y,p in page units): smoothing would round off the turnarounds.
 */
export function analyzeScribble(pts: readonly number[], s: ScribbleSettings): ScribbleAnalysis {
  const { minFlips, minRatio } = thresholds(s);
  const needed = { flips: minFlips, ratio: minRatio };
  const NOT = (bounds: Bounds, length = 0, flips = 0, ratio = 0): ScribbleAnalysis => ({ isScribble: false, flips, ratio, length, bounds, needed });

  const P = resample(pts, 2);
  if (P.length < 6) return NOT(emptyBounds);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, length = 0;
  P.forEach((p, i) => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    if (i > 0) length += Math.hypot(p.x - P[i - 1]!.x, p.y - P[i - 1]!.y);
  });
  const bounds: Bounds = { minX, minY, maxX, maxY };
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (length < s.minMovement || diag < 14) return NOT(bounds, length);

  const n = P.length;
  const mx = P.reduce((acc, p) => acc + p.x, 0) / n, my = P.reduce((acc, p) => acc + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of P) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);

  /** Sweeps back and forth along an axis (hysteresis keeps jitter from counting). */
  const sweepsAlong = (ax: number, ay: number) => {
    const proj = P.map((p) => (p.x - mx) * ax + (p.y - my) * ay);
    const lo = Math.min(...proj), hi = Math.max(...proj), range = hi - lo;
    const mid = (lo + hi) / 2, upT = mid + 0.15 * range, dnT = mid - 0.15 * range;
    let state = 0, flips = 0;
    for (const v of proj) {
      if (v > upT) { if (state === -1) flips++; state = 1; }
      else if (v < dnT) { if (state === 1) flips++; state = -1; }
    }
    return { flips, range, ratio: range > 0 ? length / range : 0 };
  };

  const main = sweepsAlong(Math.cos(ang), Math.sin(ang));
  if (main.range < 10) return NOT(bounds, length);
  const across = sweepsAlong(-Math.sin(ang), Math.cos(ang));

  // 1) Sweeping back and forth along the longest direction.
  const classic = main.flips >= minFlips && main.ratio >= minRatio;
  // 2) Short, energetic scribble: one sweep fewer is fine when the path is very long for its size.
  const energetic = main.flips >= Math.max(3, minFlips - 1) && main.ratio >= minRatio * 1.6;
  // 3) A narrow scribble that also travels a long way (e.g. down a tall letter): the sweeping is across the main
  //    direction. Held to a higher bar so letters like W, or rows of m/w, are not mistaken for it.
  const drifting = across.range >= 10 && across.range >= 0.25 * main.range && across.flips >= minFlips + 1 && across.ratio >= minRatio + 0.5;

  const best = drifting && !classic && !energetic ? across : main;
  return { isScribble: classic || energetic || drifting, flips: best.flips, ratio: best.ratio, length, bounds, needed };
}

export interface ScribbleTargets {
  /** Strokes to remove. Empty means "nothing under the scribble": keep the scribble as ink. */
  ids: Set<string>;
  /** Number of word/line/drawing groups completed. */
  expanded: number;
  reason: string;
  crossed: number;
  covered: number;
  /** Strokes that were close to the scribble (so an empty result was a near miss, not blank paper). */
  nearby: number;
}

const covers = (scribble: Bounds, g: Bounds): boolean => {
  const gw = g.maxX - g.minX, gh = g.maxY - g.minY;
  if (area(g) <= 0) return true;
  const cover = overlapArea(scribble, g) / area(g);
  const cx = Math.max(0, Math.min(scribble.maxX, g.maxX) - Math.max(scribble.minX, g.minX)) / Math.max(1, gw);
  const cy = Math.max(0, Math.min(scribble.maxY, g.maxY) - Math.max(scribble.minY, g.minY)) / Math.max(1, gh);
  return cover >= 0.5 || (cx >= 0.8 && cy >= 0.45);
};

const looksLikeDrawing = (c: Cluster): boolean => {
  const w = c.bounds.maxX - c.bounds.minX, h = c.bounds.maxY - c.bounds.minY;
  const aspect = Math.max(w, h) / Math.max(1, Math.min(w, h));
  return c.ids.length >= 5 && w >= 40 && h >= 40 && aspect < 5;
};

/** Convex hull (monotone chain) of the scribble, pushed outwards by `margin`, as a flat polygon. */
function inflatedHull(points: P[], margin: number): number[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return [];
  const cross = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: P[] = [], upper: P[] = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop(); upper.push(p); }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (hull.length < 3) return [];
  const cx = hull.reduce((a, p) => a + p.x, 0) / hull.length, cy = hull.reduce((a, p) => a + p.y, 0) / hull.length;
  return hull.flatMap((p) => {
    const d = Math.hypot(p.x - cx, p.y - cy) || 1;
    return [p.x + ((p.x - cx) / d) * margin, p.y + ((p.y - cy) / d) * margin];
  });
}

/**
 * Chooses what a scribble erases (never a big bounding rectangle):
 *  1. strokes the scribble crosses, plus strokes it mostly COVERS (inside its outline) even if it never touched them;
 *  2. if auto-grouping is on, a word / line / expression / drawing is completed once most of its strokes are erased.
 * Returns an empty set when nothing is under the scribble, so a "scribble" over empty paper stays as ordinary ink.
 */
export function findScribbleTargets(scribblePts: readonly number[], strokes: readonly Stroke[], s: ScribbleSettings, scribbleBounds: Bounds): ScribbleTargets {
  const none = (reason: string, nearby = 0): ScribbleTargets => ({ ids: new Set(), expanded: 0, reason, crossed: 0, covered: 0, nearby });
  const margin = 4;
  const area0 = { minX: scribbleBounds.minX - margin, minY: scribbleBounds.minY - margin, maxX: scribbleBounds.maxX + margin, maxY: scribbleBounds.maxY + margin };

  const poly = resample(scribblePts, 2);
  const flatPoly: number[] = poly.flatMap((p) => [p.x, p.y]);
  const candidates = strokes.filter((st) => {
    const b = strokeBounds(st);
    return b.maxX >= area0.minX && b.minX <= area0.maxX && b.maxY >= area0.minY && b.minY <= area0.maxY;
  });
  if (candidates.length === 0) return none("nothing under the scribble");

  const ref = referenceHeight(strokes);
  const hull = inflatedHull(poly, 1.5); // just the stroke width: covering means "inside the scribble", not "near it"

  const crossedSet = (include: (st: Stroke) => boolean): Set<string> => {
    const hit = new Set<string>();
    for (const st of candidates) {
      if (!include(st)) continue;
      for (let i = 0; i + 3 < flatPoly.length; i += 2) {
        if (sweepHitsStroke(st, flatPoly[i]!, flatPoly[i + 1]!, flatPoly[i + 2]!, flatPoly[i + 3]!, 2)) { hit.add(st.id); break; }
      }
    }
    return hit;
  };
  const coveredSet = (include: (st: Stroke) => boolean, already: Set<string>): Set<string> => {
    const cov = new Set<string>();
    if (hull.length < 6) return cov;
    for (const st of candidates) {
      if (!include(st) || already.has(st.id)) continue;
      let inside = 0;
      const total = st.pts.length / 3;
      for (let i = 0; i < total; i++) if (pointInPolygon(st.pts[i * 3]!, st.pts[i * 3 + 1]!, hull)) inside++;
      if (total > 0 && inside / total >= 0.6) cov.add(st.id);
    }
    return cov;
  };

  // Highlighter is only a target when no real ink was hit (scribbling out highlighted text erases the text).
  const ink = (st: Stroke) => st.tool !== "highlighter";
  let crossed = crossedSet(ink), covered = coveredSet(ink, crossed);
  if (crossed.size + covered.size === 0) {
    const hl = (st: Stroke) => st.tool === "highlighter";
    crossed = crossedSet(hl); covered = coveredSet(hl, crossed);
  }
  const direct = new Set<string>([...crossed, ...covered]);
  if (direct.size === 0) return none("nothing under the scribble", candidates.length);

  const result = (ids: Set<string>, expanded: number, reason: string): ScribbleTargets => ({ ids, expanded, reason, crossed: crossed.size, covered: covered.size, nearby: candidates.length });

  const grouping = s.autoGrouping && s.mode !== "intersected";
  if (!grouping) return result(direct, 0, "strokes crossed or covered");

  const region: Bounds = { minX: area0.minX - 160, minY: area0.minY - 160, maxX: area0.maxX + 160, maxY: area0.maxY + 160 };
  const out = new Set<string>(direct);
  let expanded = 0;
  const complete = (clusters: Cluster[], accept: (c: Cluster) => boolean, minFraction: number) => {
    for (const c of clusters) {
      const hitCount = c.ids.filter((id) => direct.has(id)).length;
      if (hitCount === 0 || !accept(c)) continue;
      // Finish the group once most of its strokes are already going (counted by strokes, not by box area).
      if (hitCount / c.ids.length >= minFraction || covers(scribbleBounds, c.bounds)) {
        c.ids.forEach((id) => out.add(id));
        expanded++;
      }
    }
  };

  const unit = s.mode === "sentences" ? "line" : s.mode === "expressions" ? "expression" : "word";
  if (s.mode === "auto") complete(clusterStrokes(strokes, "drawing", ref, region), looksLikeDrawing, 0.5);
  complete(clusterStrokes(strokes, unit, ref, region), () => true, unit === "word" ? 0.5 : 0.6);

  // Safety: never wipe most of a busy page because of one gesture; fall back to just what was crossed/covered.
  const real = strokes.filter(ink).length;
  if (out.size > 25 && out.size > 0.6 * real) return result(direct, 0, "too much would be erased; only crossed/covered strokes");
  return result(out, expanded, expanded > 0 ? "whole group" : "strokes crossed or covered");
}
