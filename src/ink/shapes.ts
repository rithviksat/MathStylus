export type ShapeKind = "line" | "arrow" | "rectangle" | "ellipse" | "triangle";

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  line: "Straight line",
  arrow: "Arrow",
  rectangle: "Rectangle",
  ellipse: "Ellipse / circle",
  triangle: "Triangle"
};

export interface P { x: number; y: number }

/** Polylines (each a list of points, in page units) that draw the shape dragged from corner/end `a` to `b`. */
export function shapePolylines(kind: ShapeKind, a: P, b: P): P[][] {
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  switch (kind) {
    case "line":
      return [[a, b]];
    case "arrow": {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) return [[a, b]];
      const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
      const head = Math.min(26, Math.max(9, len * 0.16));
      const rot = (deg: number): P => {
        const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        return { x: b.x - head * (ux * c - uy * s), y: b.y - head * (ux * s + uy * c) };
      };
      return [[a, b], [rot(28), b, rot(-28)]];
    }
    case "rectangle":
      return [[{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }, { x: minX, y: minY }]];
    case "ellipse": {
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = (maxX - minX) / 2, ry = (maxY - minY) / 2;
      const N = 64;
      return [Array.from({ length: N + 1 }, (_, i) => ({ x: cx + rx * Math.cos((i / N) * 2 * Math.PI), y: cy + ry * Math.sin((i / N) * 2 * Math.PI) }))];
    }
    case "triangle":
      return [[{ x: (minX + maxX) / 2, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }, { x: (minX + maxX) / 2, y: minY }]];
  }
}

/** Adds points along long segments so the partial eraser and lasso can work on straight shapes. */
export function densify(poly: readonly P[], step = 6): P[] {
  const out: P[] = [];
  poly.forEach((p, i) => {
    if (i === 0) { out.push(p); return; }
    const q = poly[i - 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / step));
    for (let k = 1; k <= n; k++) out.push({ x: q.x + ((p.x - q.x) * k) / n, y: q.y + ((p.y - q.y) * k) / n });
  });
  return out;
}

// ───────────── Hold-to-snap: recognize a rough shape ─────────────

export interface FittedShape { kind: "line" | "ellipse" | "rectangle" | "triangle"; polylines: P[][] }

function perp(p: P, a: P, b: P): number {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}

function rdp(pts: P[], eps: number): P[] {
  if (pts.length < 3) return pts;
  let maxD = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perp(pts[i]!, pts[0]!, pts[pts.length - 1]!);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD <= eps) return [pts[0]!, pts[pts.length - 1]!];
  const left = rdp(pts.slice(0, idx + 1), eps), right = rdp(pts.slice(idx), eps);
  return [...left.slice(0, -1), ...right];
}

/** Interior turn at vertex b between a-b-c, in degrees (0 = straight on, 180 = U-turn). */
function turn(a: P, b: P, c: P): number {
  const a1 = Math.atan2(b.y - a.y, b.x - a.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = Math.abs(a2 - a1) * (180 / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}

/**
 * Tries to turn a rough hand-drawn stroke (flat [x,y,p,...]) into a clean line, ellipse, rectangle or triangle.
 * Conservative: returns null unless the fit is clearly good (so a squiggle is never "corrected" into something else).
 */
export function fitShape(flat: readonly number[]): FittedShape | null {
  const pts: P[] = [];
  for (let i = 0; i + 1 < flat.length; i += 3) {
    const p = { x: flat[i]!, y: flat[i + 1]! };
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 0.5) pts.push(p);
  }
  if (pts.length < 8) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, length = 0;
  pts.forEach((p, i) => {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    if (i > 0) length += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
  });
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (diag < 14) return null;
  const first = pts[0]!, last = pts[pts.length - 1]!;
  const chord = Math.hypot(last.x - first.x, last.y - first.y);

  // Straight line: open, and every point stays close to the chord.
  if (chord > 0.85 * length * 0.9 && chord >= 14) {
    const maxDev = Math.max(...pts.map((p) => perp(p, first, last)));
    if (maxDev <= Math.max(3, 0.06 * chord)) return { kind: "line", polylines: [[first, last]] };
    return null;
  }

  // Closed shapes: the stroke must end near where it started.
  const closed = chord <= 0.22 * length;
  if (!closed) return null;

  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, a = (maxX - minX) / 2, b = (maxY - minY) / 2;
  if (a < 6 || b < 6) return null;
  const rs = pts.map((p) => Math.hypot((p.x - cx) / a, (p.y - cy) / b));
  const mean = rs.reduce((s, r) => s + r, 0) / rs.length;
  const sd = Math.sqrt(rs.reduce((s, r) => s + (r - mean) ** 2, 0) / rs.length);
  if (sd <= 0.09 && mean >= 0.88 && mean <= 1.12) return { kind: "ellipse", polylines: shapePolylines("ellipse", { x: minX, y: minY }, { x: maxX, y: maxY }) };

  // Polygons: simplify, then prune near-straight vertices.
  const ring = [...pts, pts[0]!];
  let v = rdp(ring, Math.max(3, 0.06 * diag));
  v = v.slice(0, -1);
  let changed = true;
  while (changed && v.length > 3) {
    changed = false;
    for (let i = 0; i < v.length; i++) {
      if (turn(v[(i + v.length - 1) % v.length]!, v[i]!, v[(i + 1) % v.length]!) < 25) { v.splice(i, 1); changed = true; break; }
    }
  }
  if (v.length === 3) return { kind: "triangle", polylines: [[...v, v[0]!]] };
  if (v.length === 4) {
    const turns = v.map((p, i) => turn(v[(i + 3) % 4]!, p, v[(i + 1) % 4]!));
    if (turns.every((t) => t > 60 && t < 120)) {
      const axisAligned = v.every((p, i) => {
        const q = v[(i + 1) % 4]!;
        const ang = Math.abs(Math.atan2(q.y - p.y, q.x - p.x) * (180 / Math.PI)) % 90;
        return ang < 12 || ang > 78;
      });
      if (axisAligned) return { kind: "rectangle", polylines: shapePolylines("rectangle", { x: minX, y: minY }, { x: maxX, y: maxY }) };
      return { kind: "rectangle", polylines: [[...v, v[0]!]] };
    }
  }
  return null;
}
