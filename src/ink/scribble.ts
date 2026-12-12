import { strokeBounds, sweepHitsStroke } from "./geometry";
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
  /** Expand to whole words / lines / drawings. Off = only strokes the scribble actually crosses. */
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
}

const NOT = (bounds: Bounds, length = 0, flips = 0, ratio = 0): ScribbleAnalysis => ({ isScribble: false, flips, ratio, length, bounds });

/**
 * Decides whether a just-finished pen stroke is a scribble-out gesture.
 * A scribble sweeps back and forth across a fixed span (it oscillates about a centre); ordinary handwriting,
 * even cursive with loops, progresses along the line, and circles/underlines/ticks do not oscillate.
 * Works on the stroke's flat [x,y,p,...] points in page units.
 */
export function analyzeScribble(pts: readonly number[], s: ScribbleSettings): ScribbleAnalysis {
  const P: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i += 3) {
    const x = pts[i]!, y = pts[i + 1]!;
    const last = P[P.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) >= 0.5) P.push([x, y]);
  }
  const zero: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  if (P.length < 8) return NOT(zero);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, length = 0;
  for (let i = 0; i < P.length; i++) {
    const [x, y] = P[i]!;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (i > 0) length += Math.hypot(x - P[i - 1]![0], y - P[i - 1]![1]);
  }
  const bounds: Bounds = { minX, minY, maxX, maxY };
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (length < s.minMovement || diag < 14) return NOT(bounds, length);

  // Principal axis of the point cloud.
  const n = P.length;
  const mx = P.reduce((acc, p) => acc + p[0], 0) / n, my = P.reduce((acc, p) => acc + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);

  /** Sweeps back and forth along an axis (hysteresis keeps jitter from counting). */
  const sweepsAlong = (ax: number, ay: number) => {
    const proj = P.map(([x, y]) => (x - mx) * ax + (y - my) * ay);
    const lo = Math.min(...proj), hi = Math.max(...proj), range = hi - lo;
    const mid = (lo + hi) / 2, upT = mid + 0.2 * range, dnT = mid - 0.2 * range;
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

  const sens = Math.min(1.5, Math.max(0.5, s.sensitivity));
  const minFlips = Math.min(9, Math.max(3, Math.round(4 / sens)));
  const minRatio = Math.min(6, Math.max(2, 3 / sens));

  // 1) The classic scribble: sweeping back and forth along its longest direction.
  const classic = main.flips >= minFlips && main.ratio >= minRatio;
  // 2) A narrow scribble that also travels a long way (e.g. down a tall letter): the sweeping is across the main
  //    direction. Held to a higher bar so letters like W, or rows of m/w, are not mistaken for it.
  const drifting = across.range >= 10 && across.range >= 0.25 * main.range && across.flips >= minFlips + 2 && across.ratio >= minRatio + 1;

  const best = drifting && !classic ? across : main;
  return { isScribble: classic || drifting, flips: best.flips, ratio: best.ratio, length, bounds };
}

export interface ScribbleTargets {
  /** Strokes to remove. Empty means "not sure / nothing under the scribble": keep the scribble as ink. */
  ids: Set<string>;
  /** Number of word/line/drawing groups that were expanded to completion. */
  expanded: number;
  reason: string;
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

/**
 * Chooses what a scribble erases. Starts from the strokes the scribble actually crosses (never a big bounding
 * rectangle). If auto-grouping is on and the scribble covers most of a word / line / drawing, the whole group goes.
 * Returns an empty set when nothing is crossed, so a "scribble" over empty paper stays as ordinary ink.
 */
export function findScribbleTargets(scribblePts: readonly number[], strokes: readonly Stroke[], s: ScribbleSettings, scribbleBounds: Bounds): ScribbleTargets {
  const none = (reason: string): ScribbleTargets => ({ ids: new Set(), expanded: 0, reason });
  const margin = 4;
  const area0 = { minX: scribbleBounds.minX - margin, minY: scribbleBounds.minY - margin, maxX: scribbleBounds.maxX + margin, maxY: scribbleBounds.maxY + margin };

  // Thin the scribble so the crossing test stays cheap on big pages.
  const poly: number[] = [];
  for (let i = 0; i + 1 < scribblePts.length; i += 3) {
    const x = scribblePts[i]!, y = scribblePts[i + 1]!;
    const n = poly.length;
    if (n === 0 || Math.hypot(x - poly[n - 2]!, y - poly[n - 1]!) >= 2) poly.push(x, y);
  }
  const candidates = strokes.filter((st) => {
    const b = strokeBounds(st);
    return b.maxX >= area0.minX && b.minX <= area0.maxX && b.maxY >= area0.minY && b.minY <= area0.maxY;
  });

  const crossed = (include: (st: Stroke) => boolean): Set<string> => {
    const hit = new Set<string>();
    for (const st of candidates) {
      if (!include(st)) continue;
      for (let i = 0; i + 3 < poly.length; i += 2) {
        if (sweepHitsStroke(st, poly[i]!, poly[i + 1]!, poly[i + 2]!, poly[i + 3]!, 2)) { hit.add(st.id); break; }
      }
    }
    return hit;
  };

  // Highlighter is only a target when no real ink was crossed (scribbling out highlighted text erases the text).
  let hits = crossed((st) => st.tool !== "highlighter");
  if (hits.size === 0) hits = crossed((st) => st.tool === "highlighter");
  if (hits.size === 0) return none("nothing under the scribble");

  const grouping = s.autoGrouping && s.mode !== "intersected";
  if (!grouping) return { ids: hits, expanded: 0, reason: "strokes crossed" };

  const ref = referenceHeight(strokes);
  const region: Bounds = { minX: area0.minX - 160, minY: area0.minY - 160, maxX: area0.maxX + 160, maxY: area0.maxY + 160 };
  const out = new Set<string>();
  let expanded = 0;
  const expandWith = (clusters: Cluster[], accept: (c: Cluster) => boolean) => {
    for (const c of clusters) {
      if (!c.ids.some((id) => hits.has(id))) continue;
      if (accept(c) && covers(scribbleBounds, c.bounds)) {
        c.ids.forEach((id) => out.add(id));
        expanded++;
      }
    }
  };

  const mode = s.mode === "words" ? "word" : s.mode === "sentences" ? "line" : s.mode === "expressions" ? "expression" : "word";
  // Drawings first (auto only): a large touching blob is erased as one object.
  if (s.mode === "auto") expandWith(clusterStrokes(strokes, "drawing", ref, region), looksLikeDrawing);
  expandWith(clusterStrokes(strokes, mode, ref, region), () => true);

  // Always remove what was actually crossed.
  hits.forEach((id) => out.add(id));

  // Safety: never wipe most of a busy page because of one gesture; fall back to just the crossed strokes.
  const real = strokes.filter((st) => st.tool !== "highlighter").length;
  if (out.size > 25 && out.size > 0.6 * real) return { ids: hits, expanded: 0, reason: "too much would be erased; only crossed strokes" };
  return { ids: out, expanded, reason: expanded > 0 ? "whole group" : "strokes crossed" };
}
