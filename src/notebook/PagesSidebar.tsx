import { useEffect, useRef, useState } from "react";
import type { PageRow } from "../db/db";
import { loadInk } from "../db/repo";
import { deserializeStrokes } from "../ink/serialize";
import { drawStroke } from "../ink/render";
import { PaperSvg, paperOf } from "./PaperSvg";
import { TEMPLATE_LABELS } from "./templates";
import { Icon } from "../ui/Icon";
import { MenuButton } from "../ui/Menu";
import { LONG_PRESS_MS, LONG_PRESS_SLOP } from "../ui/doubleTap";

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
  changeType(ids: string[]): void;
  insertAfter(id: string): void;
  /** Adds a fresh blank page at the end of the notebook. */
  addAtEnd(): void;
  bookmark(page: PageRow): void;
  paper(id: string): void;
  moveToNotebook(ids: string[]): void;
  remove(ids: string[]): void;
  move(id: string, dir: "up" | "down" | "top" | "bottom"): void;
}

/** Touch-and-hold opens the page menu (iOS does not fire `contextmenu` reliably). */
function useLongPress(onLong: () => void) {
  const timer = useRef<number>(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => { window.clearTimeout(timer.current); start.current = null; };
  return {
    fired,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => { fired.current = true; start.current = null; onLong(); }, LONG_PRESS_MS);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > LONG_PRESS_SLOP) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear
    }
  };
}

function PageRowItem({ page, index, count, current, selecting, chosen, actions, onToggle }: {
  page: PageRow; index: number; count: number; current: boolean; selecting: boolean; chosen: boolean; actions: SidebarActions; onToggle: () => void;
}) {
  const menuBtn = useRef<HTMLButtonElement | null>(null);
  const lp = useLongPress(() => { if (!selecting) menuBtn.current?.click(); });
  const n = index + 1;
  return (
    <div data-row={page.id} className={`page-row${current && !selecting ? " current" : ""}${chosen ? " chosen" : ""}`}>
      <button
        className="page-row-hit"
        aria-label={`Page ${n}${page.title ? `, ${page.title}` : ""}`}
        {...lp.handlers}
        onClick={() => {
          if (lp.fired.current) { lp.fired.current = false; return; } // the hold already opened the menu
          if (selecting) onToggle(); else actions.select(page.id);
        }}
      >
        {selecting && <span className={`check${chosen ? " on" : ""}`}>{chosen && <Icon name="check" size={14} />}</span>}
        <Thumb page={page} />
        <span className="page-row-text">
          <strong>{page.title || `Page ${n}`}</strong>
          <small>{TEMPLATE_LABELS[page.template]}</small>
        </span>
        {page.isBookmarked && <Icon name="bookmark" fill size={14} className="page-bookmark" />}
      </button>
      {!selecting && (
        <MenuButton
          label={`Options for page ${n}`}
          className="icon-btn small"
          buttonRef={menuBtn}
          items={[
            { label: "Duplicate", icon: "duplicate", onSelect: () => actions.duplicate(page.id) },
            { label: "Change Page Type…", icon: "paper", onSelect: () => actions.changeType([page.id]) },
            { label: "Rename", icon: "edit", onSelect: () => actions.rename(page) },
            { label: "Insert Page After", icon: "pageAdd", onSelect: () => actions.insertAfter(page.id) },
            { label: page.isBookmarked ? "Remove Bookmark" : "Bookmark", icon: "bookmark", onSelect: () => actions.bookmark(page) },
            { label: "Paper Settings", icon: "paper", onSelect: () => actions.paper(page.id) },
            { label: "Move Up", icon: "chevronUp", disabled: index === 0, divider: true, onSelect: () => actions.move(page.id, "up") },
            { label: "Move Down", icon: "chevronDown", disabled: index === count - 1, onSelect: () => actions.move(page.id, "down") },
            { label: "Move to Notebook…", icon: "folder", onSelect: () => actions.moveToNotebook([page.id]) },
            { label: `Delete Page ${n}…`, icon: "trash", destructive: true, divider: true, onSelect: () => actions.remove([page.id]) }
          ]}
        >
          <Icon name="more" size={18} />
        </MenuButton>
      )}
    </div>
  );
}

export function PagesSidebar({ pages, currentId, actions }: { pages: PageRow[]; currentId: string | null; actions: SidebarActions }) {
  const [selecting, setSelecting] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);
  const lastCount = useRef(pages.length);

  // Drop selections for pages that no longer exist.
  useEffect(() => {
    setChosen((prev) => { const ids = new Set(pages.map((p) => p.id)); const next = new Set([...prev].filter((i) => ids.has(i))); return next.size === prev.size ? prev : next; });
  }, [pages]);

  // Keep the current page visible in the list (this also reveals a page that was just added).
  useEffect(() => {
    const grew = pages.length > lastCount.current;
    lastCount.current = pages.length;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-row="${currentId}"]`);
    row?.scrollIntoView({ block: grew ? "center" : "nearest" });
  }, [currentId, pages.length]);

  const toggle = (id: string) => setChosen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = [...chosen];

  return (
    <aside className="pages-sidebar" aria-label="Pages">
      <div className="pages-head">
        <h2>Pages <span>{pages.length}</span></h2>
        <button className="btn btn-ghost small" onClick={() => { setSelecting((s) => !s); setChosen(new Set()); }}>{selecting ? "Done" : "Select"}</button>
      </div>
      <div className="pages-list" ref={listRef}>
        {pages.map((p, i) => (
          <PageRowItem key={p.id} page={p} index={i} count={pages.length} current={p.id === currentId} selecting={selecting} chosen={chosen.has(p.id)} actions={actions} onToggle={() => toggle(p.id)} />
        ))}
        {!selecting && (
          <button className="page-add" aria-label="Add blank page at end" onClick={actions.addAtEnd}>
            <Icon name="plus" size={20} />
            <span>Add page</span>
          </button>
        )}
      </div>
      {selecting && (
        <div className="pages-bulk">
          <span>{ids.length} selected</span>
          <button className="icon-btn" disabled={ids.length === 0} aria-label="Duplicate selected pages" onClick={() => { ids.forEach((id) => actions.duplicate(id)); setChosen(new Set()); }}><Icon name="duplicate" size={20} /></button>
          <button className="icon-btn" disabled={ids.length === 0} aria-label="Change page type of selected pages" onClick={() => actions.changeType(ids)}><Icon name="paper" size={20} /></button>
          <button className="icon-btn" disabled={ids.length === 0} aria-label="Move selected pages to another notebook" onClick={() => actions.moveToNotebook(ids)}><Icon name="folder" size={20} /></button>
          <button className="icon-btn danger" disabled={ids.length === 0} aria-label="Delete selected pages" onClick={() => actions.remove(ids)}><Icon name="trash" size={20} /></button>
        </div>
      )}
    </aside>
  );
}
