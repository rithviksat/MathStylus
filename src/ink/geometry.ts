import type { Bounds, Stroke } from "./types";
import { newId } from "../core/ids";

export function strokeBounds(s: Stroke): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < s.pts.length; i += 3) {
    const x = s.pts[i]!, y = s.pts[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const h = s.width / 2;
  return { minX: minX - h, minY: minY - h, maxX: maxX + h, maxY: maxY + h };
}

export function unionBounds(list: readonly Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  return list.reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY)
  }));
}

export function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function distPointSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

export function segmentsIntersect(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = ccw(cx, cy, dx, dy, ax, ay), d2 = ccw(cx, cy, dx, dy, bx, by);
  const d3 = ccw(ax, ay, bx, by, cx, cy), d4 = ccw(ax, ay, bx, by, dx, dy);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Minimum distance between segment AB and segment CD. */
export function distSegmentSegment(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    distPointSegment(ax, ay, cx, cy, dx, dy), distPointSegment(bx, by, cx, cy, dx, dy),
    distPointSegment(cx, cy, ax, ay, bx, by), distPointSegment(dx, dy, ax, ay, bx, by)
  );
}

/** Does the eraser sweep from (ax,ay) to (bx,by) with radius r touch this stroke? */
export function sweepHitsStroke(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const reach = r + s.width / 2;
  const bb = strokeBounds(s);
  if (Math.max(ax, bx) + reach < bb.minX || Math.min(ax, bx) - reach > bb.maxX || Math.max(ay, by) + reach < bb.minY || Math.min(ay, by) - reach > bb.maxY) return false;
  const p = s.pts;
  if (p.length === 3) return distPointSegment(p[0]!, p[1]!, ax, ay, bx, by) <= reach;
  for (let i = 0; i + 5 < p.length; i += 3) {
    if (distSegmentSegment(ax, ay, bx, by, p[i]!, p[i + 1]!, p[i + 3]!, p[i + 4]!) <= reach) return true;
  }
  return false;
}

/**
 * Partial ("pixel") erase: drops points the eraser sweep touches and splits the stroke into the surviving runs.
 * Returns null if nothing was touched; [] if everything was erased.
 */
export function erasePartOfStroke(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): Stroke[] | null {
  const p = s.pts;
  const n = p.length / 3;
  const reach = r + s.width / 2;
  const hit: boolean[] = new Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const h = distPointSegment(p[i * 3]!, p[i * 3 + 1]!, ax, ay, bx, by) <= reach;
    hit[i] = h;
    if (h) any = true;
  }
  // A segment can cross the sweep without either endpoint inside it (sparse points): split there too.
  const cut: boolean[] = new Array(Math.max(0, n - 1)).fill(false);
  for (let i = 0; i + 1 < n; i++) {
    if (!hit[i] && !hit[i + 1] && distSegmentSegment(ax, ay, bx, by, p[i * 3]!, p[i * 3 + 1]!, p[(i + 1) * 3]!, p[(i + 1) * 3 + 1]!) <= reach) {
      cut[i] = true; any = true;
    }
  }
  if (!any) return null;
  const out: Stroke[] = [];
  let run: number[] = [];
  const flush = () => {
    if (run.length >= 6) out.push({ ...s, id: newId(), pts: run });
    run = [];
  };
  for (let i = 0; i < n; i++) {
    if (hit[i]) { flush(); continue; }
    run.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
    if (cut[i]) flush();
  }
  flush();
  return out;
}

export function pointInPolygon(x: number, y: number, poly: readonly number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2]!, yi = poly[i * 2 + 1]!, xj = poly[j * 2]!, yj = poly[j * 2 + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Fraction of a stroke's points inside the polygon (flat [x,y,...]). */
export function fractionInside(s: Stroke, poly: readonly number[]): number {
  const n = s.pts.length / 3;
  let inside = 0;
  for (let i = 0; i < n; i++) if (pointInPolygon(s.pts[i * 3]!, s.pts[i * 3 + 1]!, poly)) inside++;
  return n === 0 ? 0 : inside / n;
}

export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number } // x' = a x + c y + e ; y' = b x + d y + f

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function transformStroke(s: Stroke, m: Affine, widthScale = 1): Stroke {
  const pts = s.pts.slice();
  for (let i = 0; i < pts.length; i += 3) {
    const x = s.pts[i]!, y = s.pts[i + 1]!;
    pts[i] = m.a * x + m.c * y + m.e;
    pts[i + 1] = m.b * x + m.d * y + m.f;
  }
  return { ...s, pts, width: s.width * widthScale };
}

export function rotateScaleAbout(cx: number, cy: number, angle: number, scale: number, dx = 0, dy = 0): Affine {
  const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale;
  return { a: cos, b: sin, c: -sin, d: cos, e: cx - cos * cx + sin * cy + dx, f: cy - sin * cx - cos * cy + dy };
}
