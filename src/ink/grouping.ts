import { boundsOverlap, strokeBounds, unionBounds } from "./geometry";
import type { Bounds, Stroke } from "./types";

export type GroupMode = "word" | "line" | "expression" | "drawing";

export interface Cluster { ids: string[]; bounds: Bounds }

const w = (b: Bounds) => b.maxX - b.minX;
const h = (b: Bounds) => b.maxY - b.minY;
export const area = (b: Bounds) => Math.max(0, w(b)) * Math.max(0, h(b));

export function overlapArea(a: Bounds, b: Bounds): number {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

function gap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.max(a0, b0) - Math.min(a1, b1));
}
function overlapLen(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/**
 * Typical handwriting height on the page (median stroke height, ignoring dots and giant drawings).
 * Word/line gaps are measured relative to it so grouping adapts to small and large handwriting.
 */
export function referenceHeight(strokes: readonly Stroke[]): number {
  const hs = strokes.filter((s) => s.tool !== "highlighter").map((s) => h(strokeBounds(s))).filter((x) => x >= 4 && x <= 120).sort((a, b) => a - b);
  if (hs.length === 0) return 20;
  const med = hs[Math.floor(hs.length / 2)] as number;
  return Math.min(40, Math.max(8, med));
}

function linked(a: Bounds, b: Bounds, mode: GroupMode, ref: number): boolean {
  const gx = gap(a.minX, a.maxX, b.minX, b.maxX);
  const gy = gap(a.minY, a.maxY, b.minY, b.maxY);
  if (mode === "drawing") return gx <= 3 && gy <= 3;

  const hA = h(a), hB = h(b);
  const overlapY = overlapLen(a.minY, a.maxY, b.minY, b.maxY) / Math.max(1, Math.min(hA, hB));
  const overlapX = overlapLen(a.minX, a.maxX, b.minX, b.maxX) / Math.max(1, Math.min(w(a), w(b)));
  const small = Math.min(hA, hB) < 0.4 * ref; // dots, accents, periods, fraction bars' ends

  const wordGap = 0.45 * ref;
  if (mode === "word") {
    if (overlapY >= 0.25 && gx <= wordGap) return true;
    if (small && gx <= wordGap && gy <= 0.7 * ref) return true; // i-dots, accents
    return false;
  }
  const lineGap = 2.2 * ref;
  const sameLine = (overlapY >= 0.3 && gx <= lineGap) || (small && gx <= lineGap && gy <= 0.8 * ref);
  if (mode === "line") return sameLine;
  // expression: also stacked parts (fractions, exponents, subscripts, roots)
  return sameLine || (gy <= 0.9 * ref && overlapX >= 0.15) || (gx <= 0.5 * ref && gy <= 0.9 * ref);
}

/** Groups strokes into clusters with union-find. Only strokes inside `region` (if given) are considered. */
export function clusterStrokes(strokes: readonly Stroke[], mode: GroupMode, ref = referenceHeight(strokes), region?: Bounds): Cluster[] {
  const items = strokes
    .filter((s) => s.tool !== "highlighter")
    .map((s) => ({ id: s.id, b: strokeBounds(s) }))
    .filter((it) => !region || boundsOverlap(it.b, region));
  const parent = items.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i] as number] as number; i = parent[i] as number; } return i; };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (linked(items[i]!.b, items[j]!.b, mode, ref)) {
        const a = find(i), b = find(j);
        if (a !== b) parent[a] = b;
      }
    }
  }
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => { const r = find(i); (groups.get(r) ?? groups.set(r, []).get(r)!).push(i); });
  return [...groups.values()].map((idxs) => ({ ids: idxs.map((i) => items[i]!.id), bounds: unionBounds(idxs.map((i) => items[i]!.b))! }));
}
