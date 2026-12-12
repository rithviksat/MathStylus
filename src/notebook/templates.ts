export type TemplateKind = "blank" | "lined" | "grid" | "dotted" | "cornell" | "graph" | "mathGrid" | "worksheet";

export const TEMPLATE_KINDS: TemplateKind[] = ["blank", "lined", "grid", "dotted", "cornell", "graph", "mathGrid", "worksheet"];

export const TEMPLATE_LABELS: Record<TemplateKind, string> = {
  blank: "Blank",
  lined: "Lined",
  grid: "Grid",
  dotted: "Dotted",
  cornell: "Cornell Notes",
  graph: "Graph Paper",
  mathGrid: "Math Grid",
  worksheet: "Worksheet"
};

export const TEMPLATE_DEFAULT_SPACING: Record<TemplateKind, number> = {
  blank: 28, lined: 28, cornell: 28, grid: 24, dotted: 24, graph: 20, mathGrid: 20, worksheet: 28
};

export type PageSizeKey = "letter" | "a4" | "a5" | "square";

export const PAGE_SIZES: Record<PageSizeKey, { label: string; width: number; height: number }> = {
  letter: { label: "US Letter", width: 612, height: 792 },
  a4: { label: "A4", width: 595, height: 842 },
  a5: { label: "A5", width: 420, height: 595 },
  square: { label: "Square", width: 700, height: 700 }
};

export function matchPageSize(width: number, height: number): PageSizeKey | null {
  const hit = (Object.keys(PAGE_SIZES) as PageSizeKey[]).find((k) => PAGE_SIZES[k].width === width && PAGE_SIZES[k].height === height);
  return hit ?? null;
}

export interface Insets { top: number; left: number; bottom: number; right: number }
export const STANDARD_INSETS: Insets = { top: 36, left: 36, bottom: 36, right: 36 };

export type LineWeight = "minor" | "major";
export interface Segment { x1: number; y1: number; x2: number; y2: number; weight: LineWeight }
export interface Dot { x: number; y: number }
export interface TemplateGeometry { segments: Segment[]; dots: Dot[] }

/**
 * Pure geometry for a page template in PAGE units (origin top-left).
 * Shared by on-screen rendering, thumbnails and PDF export so they always agree.
 */
export function makeTemplateGeometry(kind: TemplateKind, width: number, height: number, rawSpacing: number, margins: Insets): TemplateGeometry {
  const step = Math.max(rawSpacing, 4);
  const l = margins.left, r = width - margins.right;
  const t = margins.top, b = height - margins.bottom;
  const g: TemplateGeometry = { segments: [], dots: [] };
  if (!(r > l) || !(b > t)) return g;

  const horizontal = (y0: number, y1: number, x0: number, x1: number, majorEvery?: number) => {
    for (let i = 0; ; i++) {
      const y = y0 + i * step;
      if (y > y1 + 0.001) break;
      g.segments.push({ x1: x0, y1: y, x2: x1, y2: y, weight: majorEvery && i % majorEvery === 0 ? "major" : "minor" });
    }
  };
  const vertical = (x0: number, x1: number, y0: number, y1: number, majorEvery?: number) => {
    for (let i = 0; ; i++) {
      const x = x0 + i * step;
      if (x > x1 + 0.001) break;
      g.segments.push({ x1: x, y1: y0, x2: x, y2: y1, weight: majorEvery && i % majorEvery === 0 ? "major" : "minor" });
    }
  };

  switch (kind) {
    case "blank":
      break;
    case "lined":
      horizontal(t, b, l, r);
      break;
    case "grid":
      horizontal(t, b, l, r);
      vertical(l, r, t, b);
      break;
    case "dotted":
      for (let row = 0; t + row * step <= b + 0.001; row++)
        for (let col = 0; l + col * step <= r + 0.001; col++) g.dots.push({ x: l + col * step, y: t + row * step });
      break;
    case "graph":
      horizontal(t, b, l, r, 5);
      vertical(l, r, t, b, 5);
      break;
    case "mathGrid": {
      horizontal(t, b, l, r, 5);
      vertical(l, r, t, b, 5);
      const cx = l + Math.floor((r - l) / 2 / step) * step;
      const cy = t + Math.floor((b - t) / 2 / step) * step;
      g.segments.push({ x1: l, y1: cy, x2: r, y2: cy, weight: "major" });
      g.segments.push({ x1: cx, y1: t, x2: cx, y2: b, weight: "major" });
      break;
    }
    case "cornell": {
      const cueX = l + (r - l) * 0.28;
      const headerY = t + (b - t) * 0.12;
      const summaryY = t + (b - t) * 0.82;
      g.segments.push({ x1: l, y1: headerY, x2: r, y2: headerY, weight: "major" });
      g.segments.push({ x1: cueX, y1: headerY, x2: cueX, y2: summaryY, weight: "major" });
      g.segments.push({ x1: l, y1: summaryY, x2: r, y2: summaryY, weight: "major" });
      horizontal(headerY + step, summaryY - step * 0.5, cueX, r);
      break;
    }
    case "worksheet": {
      const headerY = t + 40;
      if (headerY >= b) break;
      g.segments.push({ x1: l, y1: headerY, x2: r, y2: headerY, weight: "major" });
      g.segments.push({ x1: l + 28, y1: headerY, x2: l + 28, y2: b, weight: "major" });
      const blocks = 5;
      const blockHeight = (b - headerY) / blocks;
      for (let i = 1; i < blocks; i++) {
        const y = headerY + blockHeight * i;
        g.segments.push({ x1: l, y1: y, x2: r, y2: y, weight: "minor" });
      }
      break;
    }
  }
  return g;
}
