export interface PageDescriptor { id: string; width: number; height: number }

export interface PageFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** displayed size / page units. Stroke coordinates always stay in page units. */
  scale: number;
  maxY: number;
}

export interface VerticalLayout { frames: PageFrame[]; contentWidth: number; contentHeight: number }

export interface LayoutOptions {
  maxPageWidth?: number;
  horizontalMargin?: number;
  spacing?: number;
  topInset?: number;
  bottomInset?: number;
}

/** Continuous vertical stack of pages. Pure math. */
export function computeVerticalLayout(pages: readonly PageDescriptor[], viewportWidth: number, o: LayoutOptions = {}): VerticalLayout {
  const { maxPageWidth = 900, horizontalMargin = 24, spacing = 22, topInset = 16, bottomInset = 140 } = o;
  const usable = Math.max(120, viewportWidth - 2 * horizontalMargin);
  const displayWidth = Math.min(maxPageWidth, usable);
  let y = topInset;
  const frames: PageFrame[] = [];
  for (const page of pages) {
    const scale = displayWidth / Math.max(page.width, 1);
    const height = Math.max(page.height, 1) * scale;
    frames.push({ id: page.id, x: (viewportWidth - displayWidth) / 2, y, width: displayWidth, height, scale, maxY: y + height });
    y += height + spacing;
  }
  const last = frames[frames.length - 1];
  return { frames, contentWidth: viewportWidth, contentHeight: (last ? last.maxY : topInset) + bottomInset };
}

/** Index range [start, end) of pages intersecting [minY - overscan, maxY + overscan]. Keeps few canvases alive. */
export function visibleRange(frames: readonly PageFrame[], minY: number, maxY: number, overscan: number): [number, number] {
  const lo = minY - overscan, hi = maxY + overscan;
  const first = frames.findIndex((f) => f.maxY >= lo);
  if (first < 0) return [0, 0];
  let end = first;
  while (end < frames.length && (frames[end] as PageFrame).y <= hi) end++;
  return [first, Math.max(first, end)];
}

/** The page the reader is "on": containing centerY, else the nearest. */
export function currentPageIndex(frames: readonly PageFrame[], centerY: number): number | null {
  if (frames.length === 0) return null;
  const hit = frames.findIndex((f) => centerY >= f.y && centerY <= f.maxY);
  if (hit >= 0) return hit;
  let best = 0, bestDistance = Infinity;
  frames.forEach((f, i) => {
    const d = Math.min(Math.abs(centerY - f.y), Math.abs(centerY - f.maxY));
    if (d < bestDistance) { bestDistance = d; best = i; }
  });
  return best;
}
