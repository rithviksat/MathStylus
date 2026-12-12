import { memo, useEffect, useMemo, useRef } from "react";
import type { PageRow } from "../db/db";
import type { PageFrame } from "./verticalLayout";
import type { InkStore } from "../ink/store";
import { PageRenderer } from "../ink/render";
import type { ActiveTool } from "../ink/types";
import { ObjectLayer } from "./ObjectLayer";
import { PaperSvg, paperOf } from "./PaperSvg";

const MAX_PX_PER_UNIT = 3.5;

/** One mounted page: vector paper + highlight canvas + ink canvas. Only a few exist at a time. */
export const PageView = memo(function PageView({ page, frame, store, quality, dpr, tool }: { page: PageRow; frame: PageFrame; store: InkStore; quality: number; dpr: number; tool: ActiveTool }) {
  const ink = useRef<HTMLCanvasElement>(null);
  const hl = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<PageRenderer | null>(null);
  const px = Math.min(MAX_PX_PER_UNIT, dpr * frame.scale * quality);
  const pxRef = useRef(px);
  pxRef.current = px;

  // Create the renderer and subscribe to this page's strokes.
  useEffect(() => {
    if (!ink.current || !hl.current) return;
    const r = new PageRenderer(ink.current, hl.current, page.width, page.height);
    renderer.current = r;
    r.setScale(pxRef.current, false);
    let cancelled = false;
    void store.ensureLoaded(page.id).then((strokes) => {
      if (!cancelled) r.renderAll(strokes);
    });
    const off = store.subscribe(page.id, (e) => {
      if (e.kind === "append") r.append(e.strokes);
      else r.renderAll(store.strokes(page.id));
    });
    return () => {
      cancelled = true;
      off();
      renderer.current = null;
      void store.evict(page.id);
    };
  }, [page.id, page.width, page.height, store]);

  // Re-rasterize when zoom settles (px changes) so ink stays sharp.
  useEffect(() => {
    const r = renderer.current;
    if (!r || !store.isLoaded(page.id)) return;
    if (Math.abs(r.scale - px) > 0.05) {
      r.setScale(px, store.strokes(page.id).some((s) => s.tool === "highlighter"));
      r.renderAll(store.strokes(page.id));
    }
  }, [px, page.id, store]);

  const paper = useMemo(() => paperOf(page), [page]);
  return (
    <div className="page" data-page-id={page.id} style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}>
      <PaperSvg paper={paper} />
      <ObjectLayer page={page} frame={frame} store={store} tool={tool} />
      <canvas ref={hl} className="page-canvas" />
      <canvas ref={ink} className="page-canvas" />
    </div>
  );
});
