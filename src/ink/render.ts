import { getStroke } from "perfect-freehand";
import type { Stroke } from "./types";

const pathCache = new WeakMap<Stroke, Path2D>();

interface StyleParams { thinning: number; smoothing: number; streamline: number }

const STYLE: Record<Stroke["tool"], StyleParams> = {
  // Smoothing of positions/pressure happens in ink/stabilize.ts; these keep the outline itself calm.
  pen: { thinning: 0.42, smoothing: 0.75, streamline: 0.3 },
  pencil: { thinning: 0.3, smoothing: 0.65, streamline: 0.3 },
  highlighter: { thinning: 0, smoothing: 0.7, streamline: 0.35 }
};

function toPoints(pts: readonly number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 2 < pts.length; i += 3) out.push([pts[i]!, pts[i + 1]!, pts[i + 2]!]);
  return out;
}

/** True when every sample has the same pressure, i.e. a mouse or a device without pressure. */
export function hasFlatPressure(pts: readonly number[]): boolean {
  const first = pts[2];
  for (let i = 2; i < pts.length; i += 3) if (Math.abs(pts[i]! - (first as number)) > 0.002) return false;
  return true;
}

export function outlinePolygon(tool: Stroke["tool"], width: number, pts: readonly number[], complete: boolean, fixed = false): number[][] {
  const st = fixed ? { thinning: 0, smoothing: 0, streamline: 0 } : STYLE[tool];
  return getStroke(toPoints(pts), {
    size: width,
    thinning: st.thinning,
    smoothing: st.smoothing,
    streamline: st.streamline,
    simulatePressure: !fixed && hasFlatPressure(pts) && tool !== "highlighter",
    last: complete
  });
}

/** Builds a smooth closed path through the outline polygon (midpoint quadratic smoothing). */
export function polygonToPath(poly: number[][], offsetX = 0, offsetY = 0, scale = 1): Path2D {
  const path = new Path2D();
  const n = poly.length;
  if (n === 0) return path;
  const X = (i: number) => (poly[i % n]![0]! + offsetX) * scale;
  const Y = (i: number) => (poly[i % n]![1]! + offsetY) * scale;
  if (n < 3) {
    const r = 1 * scale;
    path.arc(X(0), Y(0), r, 0, Math.PI * 2);
    return path;
  }
  path.moveTo((X(0) + X(1)) / 2, (Y(0) + Y(1)) / 2);
  for (let i = 1; i <= n; i++) path.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
  path.closePath();
  return path;
}

export function strokePath(s: Stroke): Path2D {
  let p = pathCache.get(s);
  if (!p) {
    p = polygonToPath(outlinePolygon(s.tool, s.width, s.pts, true, s.fixed === true));
    pathCache.set(s, p);
  }
  return p;
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke): void {
  ctx.globalAlpha = s.opacity;
  ctx.fillStyle = s.color;
  ctx.fill(strokePath(s));
}

/**
 * Draws the ink of ONE page into two canvases: highlighters underneath, pens on top.
 * Coordinates are page units; `pxPerUnit` maps them to canvas pixels.
 */
export class PageRenderer {
  private pxPerUnit = 1;
  constructor(
    private readonly ink: HTMLCanvasElement,
    private readonly highlight: HTMLCanvasElement,
    private readonly pageW: number,
    private readonly pageH: number
  ) {}

  get scale(): number { return this.pxPerUnit; }

  /** Resizes backing stores. Returns true if the size changed (caller should redraw). */
  setScale(pxPerUnit: number, needsHighlight: boolean): boolean {
    const w = Math.max(1, Math.round(this.pageW * pxPerUnit));
    const h = Math.max(1, Math.round(this.pageH * pxPerUnit));
    let changed = false;
    if (this.ink.width !== w || this.ink.height !== h) { this.ink.width = w; this.ink.height = h; changed = true; }
    const hw = needsHighlight ? w : 0, hh = needsHighlight ? h : 0;
    if (this.highlight.width !== hw || this.highlight.height !== hh) { this.highlight.width = hw; this.highlight.height = hh; changed = true; }
    this.pxPerUnit = w / this.pageW;
    return changed;
  }

  renderAll(strokes: readonly Stroke[]): void {
    const needsHl = strokes.some((s) => s.tool === "highlighter");
    this.setScale(this.pxPerUnit, needsHl);
    for (const [canvas, wantHl] of [[this.highlight, true], [this.ink, false]] as const) {
      if (canvas.width === 0) continue;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(this.pxPerUnit, 0, 0, this.pxPerUnit, 0, 0);
      for (const s of strokes) if ((s.tool === "highlighter") === wantHl) drawStroke(ctx, s);
    }
  }

  append(strokes: readonly Stroke[]): void {
    const needsHl = strokes.some((s) => s.tool === "highlighter");
    if (needsHl && this.highlight.width === 0) {
      // First highlighter on this page: allocate its canvas (a full redraw happens via the caller on next reset).
      this.setScale(this.pxPerUnit, true);
    }
    for (const s of strokes) {
      const canvas = s.tool === "highlighter" ? this.highlight : this.ink;
      if (canvas.width === 0) continue;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(this.pxPerUnit, 0, 0, this.pxPerUnit, 0, 0);
      drawStroke(ctx, s);
    }
  }
}
