export type InkTool = "pen" | "pencil" | "highlighter";

/** One stroke. Coordinates are in PAGE units (e.g. 612 x 792), never screen pixels. */
export interface Stroke {
  id: string;
  tool: InkTool;
  color: string; // #RRGGBB
  width: number; // page units
  opacity: number; // 0...1
  /** Flat [x, y, pressure, x, y, pressure, ...] */
  pts: number[];
  /** Exact geometry (shapes): drawn without pen smoothing or pressure thinning. */
  fixed?: boolean;
}

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** A reversible change to one page's stroke list. */
export interface PagePatch {
  pageId: string;
  /** Strokes removed; `index` = position in the list BEFORE the change. */
  removed: { index: number; stroke: Stroke }[];
  /** Strokes added; `index` = position in the list AFTER the change. */
  added: { index: number; stroke: Stroke }[];
}

export type ActiveTool = InkTool | "eraser" | "lasso" | "laser" | "hand" | "shape" | "text" | "select";
