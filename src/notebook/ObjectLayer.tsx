import { useEffect, useMemo, useRef, useState } from "react";
import { asBlob } from "../db/image";
import { useLiveQuery } from "dexie-react-hooks";
import type { ObjectRow, PageRow } from "../db/db";
import { objectsOf } from "../db/repo";
import { useView } from "../ink/viewStore";
import type { InkStore } from "../ink/store";
import type { ActiveTool } from "../ink/types";
import { DoubleTapDetector } from "../ui/doubleTap";
import { useObjectUrl } from "../library/cover";
import { changeObject, removeObjects } from "./objectOps";
import { FONT_FAMILIES, useObjects } from "./objectsUi";
import type { PageFrame } from "./verticalLayout";

type Corner = "nw" | "ne" | "sw" | "se";
const MIN = 24;

/** Text boxes and images on one page, drawn in page units (the layer is scaled together with the page). */
export function ObjectLayer({ page, frame, store, tool }: { page: PageRow; frame: PageFrame; store: InkStore; tool: ActiveTool }) {
  const rows = useLiveQuery(() => objectsOf(page.id), [page.id]) ?? [];
  const layer = useRef<HTMLDivElement>(null);
  const interactive = tool === "select" || tool === "text";
  return (
    <div ref={layer} className="objects" data-interactive={interactive} style={{ width: page.width, height: page.height, transform: `scale(${frame.scale})` }}>
      {rows.map((r) => <ObjectView key={r.id} row={r} page={page} frame={frame} layer={layer} store={store} interactive={interactive} tool={tool} />)}
    </div>
  );
}

function ObjectView({ row, page, frame, layer, store, interactive, tool }: {
  row: ObjectRow; page: PageRow; frame: PageFrame; layer: React.RefObject<HTMLDivElement | null>; store: InkStore; interactive: boolean; tool: ActiveTool;
}) {
  const selected = useObjects((s) => s.selectedId === row.id);
  const editing = useObjects((s) => s.editingId === row.id);
  const zoom = useView((s) => s.zoom);
  const [draft, setDraft] = useState<Partial<ObjectRow> | null>(null);
  const taps = useRef(new DoubleTapDetector(350, 24));
  const textEl = useRef<HTMLDivElement>(null);
  const imgBlob = useMemo(() => asBlob(row.image?.data), [row.image?.data]);
  const url = useObjectUrl(imgBlob);
  const live = { ...row, ...draft };
  const handle = 15 / (frame.scale * zoom); // constant on-screen size

  /** Page units per screen pixel right now (changes with zoom). */
  const unit = () => (layer.current ? layer.current.getBoundingClientRect().width / page.width : frame.scale * zoom);

  const startDrag = (e: React.PointerEvent, mode: "move" | Corner) => {
    if (e.pointerType === "touch") return; // fingers scroll and zoom the page
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const before = row, sx = e.clientX, sy = e.clientY, u = unit();
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / u, dy = (ev.clientY - sy) / u;
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true;
      if (!moved) return;
      if (mode === "move") { setDraft({ x: before.x + dx, y: before.y + dy }); return; }
      const west = mode.includes("w"), north = mode.includes("n");
      let w = Math.max(MIN, before.w + (west ? -dx : dx));
      let h = Math.max(MIN, before.h + (north ? -dy : dy));
      if (before.kind === "image") h = (w * before.h) / before.w; // keep the picture's shape
      if (before.kind === "text") h = before.h; // text boxes resize in width; height follows the text
      setDraft({ w, h, x: west ? before.x + before.w - w : before.x, y: north && before.kind === "image" ? before.y + before.h - h : before.y });
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      setDraft((d) => {
        if (d && moved) void changeObject(store, before, d);
        return null;
      });
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };

  const onBodyDown = (e: React.PointerEvent) => {
    if (!interactive || e.pointerType === "touch" || editing) return;
    useObjects.getState().select(row.id);
    const dbl = taps.current.tap(row.id, e.clientX, e.clientY, performance.now()) === "double";
    if (row.kind === "text" && (dbl || tool === "text")) { if (dbl) useObjects.getState().edit(row.id); return; }
    startDrag(e, "move");
  };

  // Enter edit mode: put the text in, focus, and select it when the box is new/empty.
  useEffect(() => {
    if (!editing || !textEl.current) return;
    const el = textEl.current;
    el.textContent = row.text?.text ?? "";
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    if (!row.text?.text) range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const commitText = () => {
    const el = textEl.current;
    if (!el || !row.text) { useObjects.getState().edit(null); return; }
    const text = el.innerText.replace(/ /g, " ").replace(/\n$/, "");
    useObjects.setState({ editingId: null });
    if (text.trim() === "") { void removeObjects(store, [row.id]); useObjects.getState().clear(); return; }
    const h = Math.max(row.text.fontSize * 1.5, el.scrollHeight);
    if (text !== row.text.text || Math.abs(h - row.h) > 1) void changeObject(store, row, { h, text: { ...row.text, text } });
  };

  const t = live.text;
  const style: React.CSSProperties = { left: live.x, top: live.y, width: live.w, height: row.kind === "image" ? live.h : undefined, minHeight: row.kind === "text" ? live.h : undefined, zIndex: live.z, transform: live.rotation ? `rotate(${live.rotation}rad)` : undefined };

  return (
    <div className={`obj kind-${row.kind}${selected ? " sel" : ""}`} data-object={row.id} style={style} onPointerDown={onBodyDown}>
      {row.kind === "text" && t && (
        <div
          ref={textEl}
          className="obj-text"
          contentEditable={editing}
          suppressContentEditableWarning
          spellCheck={false}
          role="textbox"
          aria-label="Text box"
          style={{ fontFamily: FONT_FAMILIES[t.fontKey].css, fontSize: t.fontSize, color: t.color, fontWeight: t.bold ? 700 : 400, fontStyle: t.italic ? "italic" : "normal", textAlign: t.align }}
          onBlur={commitText}
          onKeyDown={(e) => { if (e.key === "Escape") (e.currentTarget as HTMLElement).blur(); }}
        >
          {editing ? null : t.text}
        </div>
      )}
      {row.kind === "image" && url && <img className="obj-img" src={url} alt="" draggable={false} />}
      {selected && interactive && !editing && (["nw", "ne", "sw", "se"] as Corner[]).map((c) => (
        <span
          key={c}
          className={`obj-handle h-${c}`}
          data-handle={c}
          style={{ width: handle, height: handle, left: c.includes("w") ? 0 : "100%", top: c.includes("n") ? 0 : "100%", display: row.kind === "text" && c.includes("n") ? "none" : undefined }}
          onPointerDown={(e) => startDrag(e, c)}
        />
      ))}
    </div>
  );
}
