import { useEffect, useRef, useState } from "react";
import type { PageRow } from "../db/db";
import { loadInk } from "../db/repo";
import { deserializeStrokes } from "../ink/serialize";
import { drawStroke } from "../ink/render";
import { PaperSvg, paperOf } from "./PaperSvg";
import { TEMPLATE_LABELS } from "./templates";
import { Icon } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";

/** Paper + the real handwriting, rendered small. Refreshes whenever the page's saved revision changes. */
function Thumb({ page }: { page: PageRow }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    void loadInk(page.id).then((raw) => {
      const c = canvas.current;
      if (cancelled || !c) return;
      const strokes = deserializeStrokes(raw);
      const w = 120, scale = w / page.width;
      c.width = w * 2; c.height = Math.round(page.height * scale * 2);
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.setTransform(scale * 2, 0, 0, scale * 2, 0, 0);
      for (const s of strokes) if (s.tool === "highlighter") drawStroke(ctx, s);
      for (const s of strokes) if (s.tool !== "highlighter") drawStroke(ctx, s);
    });
    return () => { cancelled = true; };
  }, [page.id, page.modifiedAt, page.width, page.height]);
  return (
    <div className="thumb" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
      <PaperSvg paper={paperOf(page)} lineScale={Math.max(1, page.width / 58)} />
      <canvas ref={canvas} className="thumb-ink" />
    </div>
  );
}

export interface SidebarActions {
  select(id: string): void;
  rename(page: PageRow): void;
  duplicate(id: string): void;
  insertAfter(id: string): void;
  bookmark(page: PageRow): void;
  paper(id: string): void;
  moveToNotebook(ids: string[]): void;
  remove(ids: string[]): void;
  move(id: string, dir: "up" | "down" | "top" | "bottom"): void;
}

export function PagesSidebar({ pages, currentId, actions }: { pages: PageRow[]; currentId: string | null; actions: SidebarActions }) {
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);

  // Drop selections for pages that no longer exist.
  useEffect(() => {
    setChosen((prev) => { const ids = new Set(pages.map((p) => p.id)); const next = new Set([...prev].filter((i) => ids.has(i))); return next.size === prev.size ? prev : next; });
  }, [pages]);

  // Keep the current page visible in the list.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${currentId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  const toggle = (id: string) => setChosen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...chosen];

  return (
    <aside className="pages-sidebar" aria-label="Pages">
      <div className="pages-head">
        <h2>Pages <span>{pages.length}</span></h2>
        <button className="btn btn-ghost small" onClick={() => { setSelecting((s) => !s); setChosen(new Set()); }}>{selecting ? "Done" : "Select"}</button>
      </div>
      <div className="pages-list" ref={listRef}>
        {pages.map((p, i) => {
          const isCurrent = p.id === currentId;
          return (
            <div key={p.id} data-row={p.id} className={`page-row${isCurrent && !selecting ? " current" : ""}${chosen.has(p.id) ? " chosen" : ""}`}>
              <button className="page-row-hit" onClick={() => (selecting ? toggle(p.id) : actions.select(p.id))} aria-label={`Page ${i + 1}${p.title ? `, ${p.title}` : ""}`}>
                {selecting && <span className={`check${chosen.has(p.id) ? " on" : ""}`}>{chosen.has(p.id) && <Icon name="check" size={14} />}</span>}
                <Thumb page={p} />
                <span className="page-row-text">
                  <strong>{p.title || `Page ${i + 1}`}</strong>
                  <small>{TEMPLATE_LABELS[p.template]}</small>
                </span>
                {p.isBookmarked && <Icon name="bookmark" fill size={14} className="page-bookmark" />}
              </button>
              {!selecting && (
                <MenuButton
                  label={`Options for page ${i + 1}`}
                  className="icon-btn small"
                  items={[
                    { label: "Rename", icon: "edit", onSelect: () => actions.rename(p) },
                    { label: "Duplicate", icon: "duplicate", onSelect: () => actions.duplicate(p.id) },
                    { label: "Insert Page After", icon: "pageAdd", onSelect: () => actions.insertAfter(p.id) },
                    { label: p.isBookmarked ? "Remove Bookmark" : "Bookmark", icon: "bookmark", onSelect: () => actions.bookmark(p) },
                    { label: "Paper Settings", icon: "paper", onSelect: () => actions.paper(p.id) },
                    { label: "Move Up", icon: "chevronUp", disabled: i === 0, divider: true, onSelect: () => actions.move(p.id, "up") },
                    { label: "Move Down", icon: "chevronDown", disabled: i === pages.length - 1, onSelect: () => actions.move(p.id, "down") },
                    { label: "Move to Notebook…", icon: "folder", onSelect: () => actions.moveToNotebook([p.id]) },
                    { label: `Delete Page ${i + 1}…`, icon: "trash", destructive: true, divider: true, onSelect: () => actions.remove([p.id]) }
                  ]}
                >
                  <Icon name="more" size={18} />
                </MenuButton>
              )}
            </div>
          );
        })}
      </div>
      {selecting && (
        <div className="pages-bulk">
          <span>{ids.length} selected</span>
          <button className="icon-btn" disabled={ids.length === 0} aria-label="Duplicate selected pages" onClick={() => { ids.forEach((id) => actions.duplicate(id)); setChosen(new Set()); }}><Icon name="duplicate" size={20} /></button>
          <button className="icon-btn" disabled={ids.length === 0} aria-label="Move selected pages to another notebook" onClick={() => actions.moveToNotebook(ids)}><Icon name="folder" size={20} /></button>
          <button className="icon-btn danger" disabled={ids.length === 0} aria-label="Delete selected pages" onClick={() => actions.remove(ids)}><Icon name="trash" size={20} /></button>
        </div>
      )}
    </aside>
  );
}
