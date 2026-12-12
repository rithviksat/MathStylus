import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type TextData } from "../db/db";
import type { InkStore } from "../ink/store";
import { INK_COLORS, useTool } from "../ink/toolState";
import { Icon } from "../ui/Icon";
import { changeObject, duplicateWithUndo, removeObjects } from "./objectOps";
import { FONT_FAMILIES, useObjects } from "./objectsUi";

interface Rect { x: number; y: number; w: number; h: number }

/** Formatting taps are applied strictly one after another, each starting from the latest saved state. */
let styleQueue: Promise<unknown> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => { styleQueue = styleQueue.then(job, job); return styleQueue; };

/** Floating actions for the selected text box or image (move/resize are done on the object itself). */
export function ObjectBar({ store }: { store: InkStore }) {
  const selectedId = useObjects((s) => s.selectedId);
  const editingId = useObjects((s) => s.editingId);
  const row = useLiveQuery(() => (selectedId ? db.objects.get(selectedId) : undefined), [selectedId]);
  const [rect, setRect] = useState<Rect | null>(null);
  const [colors, setColors] = useState(false);
  const setTextStyle = useTool((s) => s.setTextStyle);

  // Follow the object on screen while it moves, or the page scrolls/zooms.
  useEffect(() => {
    if (!selectedId) { setRect(null); return; }
    let raf = 0;
    const loop = () => {
      const el = document.querySelector(`[data-object="${selectedId}"]`);
      const wrap = el?.closest(".viewport-wrap");
      if (el && wrap) {
        const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
        const next = { x: r.left - w.left, y: r.top - w.top, w: r.width, h: r.height };
        setRect((p) => (p && Math.abs(p.x - next.x) < 0.5 && Math.abs(p.y - next.y) < 0.5 && Math.abs(p.w - next.w) < 0.5 && Math.abs(p.h - next.h) < 0.5 ? p : next));
      } else setRect(null);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [selectedId]);

  if (!row || !rect) return null;

  /** While editing, the typed text only exists in the DOM until the box loses focus. */
  const liveText = (): string => {
    const el = document.querySelector<HTMLElement>(`[data-object="${row.id}"] .obj-text`);
    return editingId === row.id && el ? el.innerText.replace(/\n$/, "") : row.text?.text ?? "";
  };
  const style = (change: Partial<TextData> | ((t: TextData) => Partial<TextData>)) =>
    enqueue(async () => {
      const cur = (await db.objects.get(row.id)) ?? row;
      if (!cur.text) return;
      const patch = typeof change === "function" ? change(cur.text) : change;
      const next = { ...cur.text, text: liveText() || cur.text.text, ...patch };
      await changeObject(store, cur, { text: next });
      const { text: _t, ...defaults } = next;
      void _t;
      setTextStyle(defaults);
    });

  const t = row.text;
  const left = Math.max(150, Math.min((document.querySelector(".viewport-wrap")?.clientWidth ?? 900) - 150, rect.x + rect.w / 2));
  const top = rect.y > 70 ? rect.y - 58 : rect.y + rect.h + 10;

  return (
    <div className="obj-bar" role="toolbar" aria-label="Object actions" style={{ left, top }} onPointerDown={(e) => { if ((e.target as HTMLElement).tagName !== "SELECT") e.preventDefault(); }}>
      {t && (
        <>
          <button aria-label="Smaller text" onClick={() => void style((c) => ({ fontSize: Math.max(8, c.fontSize - 2) }))}><span className="obj-bar-a small">A</span></button>
          <button aria-label="Larger text" onClick={() => void style((c) => ({ fontSize: Math.min(96, c.fontSize + 2) }))}><span className="obj-bar-a">A</span></button>
          <button aria-label="Bold" aria-pressed={t.bold} className={t.bold ? "on" : ""} onClick={() => void style((c) => ({ bold: !c.bold }))}><b>B</b></button>
          <button aria-label="Italic" aria-pressed={t.italic} className={t.italic ? "on" : ""} onClick={() => void style((c) => ({ italic: !c.italic }))}><i>I</i></button>
          <button aria-label="Align" onClick={() => void style((c) => ({ align: c.align === "left" ? "center" : c.align === "center" ? "right" : "left" }))}>{t.align === "left" ? "⇤" : t.align === "center" ? "↔" : "⇥"}</button>
          <select aria-label="Font" value={t.fontKey} onChange={(e) => void style({ fontKey: e.target.value as TextData["fontKey"] })}>
            {(Object.keys(FONT_FAMILIES) as TextData["fontKey"][]).map((k) => <option key={k} value={k}>{FONT_FAMILIES[k].label}</option>)}
          </select>
          <button aria-label="Text color" aria-pressed={colors} onClick={() => setColors((c) => !c)}><span className="dot small" style={{ background: t.color }} /></button>
          {editingId !== row.id && <button aria-label="Edit text" onClick={() => useObjects.getState().edit(row.id)}><Icon name="edit" size={19} /></button>}
        </>
      )}
      <button aria-label="Duplicate object" onClick={async () => { const c = await duplicateWithUndo(store, row.id); if (c) useObjects.getState().select(c.id); }}><Icon name="duplicate" size={19} /></button>
      <button aria-label="Delete object" className="danger" onClick={() => { void removeObjects(store, [row.id]); useObjects.getState().clear(); }}><Icon name="trash" size={19} /></button>
      {colors && t && (
        <div className="sel-colors">
          {INK_COLORS.map((c) => <button key={c} className="dot" style={{ background: c }} aria-label={`Text color ${c}`} onClick={() => { void style({ color: c }); setColors(false); }} />)}
        </div>
      )}
    </div>
  );
}
